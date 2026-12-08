// ============================================================================
// ARKA EX — Stage 1 Edge Function: essential-notifications-dispatch
// Scope: Stage 1 events ONLY (membership_decided, prayer_response_received)
// Enforces JWT iss/aud/capability, idempotency (event_key), opt-out preference,
// and rejects Stage 4 video events.
// ============================================================================

import {
  JwtValidationConfig,
  SlidingWindowRateLimiter,
  assertRouteCapability,
  extractBearerToken,
  getJwtValidationConfig,
  getRuntimeEnv,
  rateLimit429Response,
  registerDenoServe,
  verifyHs256Jwt,
} from '../_shared/security.ts';

export type Stage1NotificationEvent = 'membership_decided' | 'prayer_response_received';

export interface NotificationDispatchDeps {
  jwtSecret: string;
  jwtConfig?: JwtValidationConfig;
  rateLimiter: SlidingWindowRateLimiter;
  enqueueIdempotentNotification: (input: {
    recipientAccountId: string;
    eventKey: string;
    eventType: Stage1NotificationEvent;
    churchId: string;
    referenceId: string;
    payload: Record<string, unknown>;
  }) => Promise<{ id: string; optedOut: boolean }>;
}

const ALLOWED_STAGE1_EVENTS = new Set<string>([
  'membership_decided',
  'prayer_response_received',
]);

export async function handleEssentialNotificationsDispatch(
  req: Request,
  deps: NotificationDispatchDeps,
  nowMs: number = Date.now(),
): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const rl = deps.rateLimiter.check('edge_base', `notif:${clientIp}`, nowMs);
  if (!rl.allowed) {
    return rateLimit429Response(rl);
  }

  const token = extractBearerToken(req);
  if (!token) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const jwtConfig = deps.jwtConfig ?? getJwtValidationConfig();
  let claims;
  try {
    claims = await verifyHs256Jwt(token, deps.jwtSecret, {
      nowSeconds: Math.floor(nowMs / 1000),
      jwtConfig,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
    return new Response(JSON.stringify({ error: code }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // Institutional notification dispatch is restricted strictly to web_admin capability with matching iss/aud
  // ('mobile' and 'web_consumer' tokens deterministically receive 403)
  const capCheck = assertRouteCapability(claims, 'web_admin', jwtConfig);
  if (!capCheck.allowed) {
    return new Response(JSON.stringify({ error: capCheck.error, code: 403 }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const eventType = typeof body.event_type === 'string' ? body.event_type : '';
  if (!ALLOWED_STAGE1_EVENTS.has(eventType)) {
    return new Response(
      JSON.stringify({
        error: 'NOTIFICATION_EVENT_OUT_OF_STAGE_1_SCOPE',
        message: 'Somente membership_decided e prayer_response_received são permitidos na Etapa 1.',
      }),
      { status: 403, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }

  const recipientAccountId =
    typeof body.recipient_account_id === 'string' ? body.recipient_account_id : '';
  const eventKey = typeof body.event_key === 'string' ? body.event_key : '';
  const churchId = typeof body.church_id === 'string' ? body.church_id : '';
  const referenceId = typeof body.reference_id === 'string' ? body.reference_id : '';

  if (!recipientAccountId || !eventKey || !churchId || !referenceId) {
    return new Response(JSON.stringify({ error: 'MISSING_REQUIRED_FIELDS' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const result = await deps.enqueueIdempotentNotification({
    recipientAccountId,
    eventKey,
    eventType: eventType as Stage1NotificationEvent,
    churchId,
    referenceId,
    payload:
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {},
  });

  return new Response(
    JSON.stringify({
      ok: true,
      id: result.id,
      opted_out: result.optedOut,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
}

const sharedLimiter = new SlidingWindowRateLimiter();

export function createNotificationDispatchDepsFromEnv(
  fetchImpl: typeof fetch = fetch,
): NotificationDispatchDeps | null {
  const supabaseUrl = getRuntimeEnv('SUPABASE_URL');
  const serviceRoleKey = getRuntimeEnv('SUPABASE_SERVICE_ROLE_KEY');
  const jwtSecret = getRuntimeEnv('SUPABASE_JWT_SECRET');

  if (!supabaseUrl || !serviceRoleKey || !jwtSecret) {
    return null;
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const jwtConfig = getJwtValidationConfig();

  return {
    jwtSecret,
    jwtConfig,
    rateLimiter: sharedLimiter,
    enqueueIdempotentNotification: async (input) => {
      const rpcRes = await fetchImpl(`${baseUrl}/rest/v1/rpc/enqueue_essential_notification`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_recipient_account_id: input.recipientAccountId,
          p_event_key: input.eventKey,
          p_event_type: input.eventType,
          p_church_id: input.churchId,
          p_reference_id: input.referenceId,
          p_payload: input.payload,
        }),
      });
      if (!rpcRes.ok) {
        throw new Error(`NOTIFICATION_ENQUEUE_FAILED_${rpcRes.status}`);
      }
      const id = (await rpcRes.json()) as string;
      const statusRes = await fetchImpl(
        `${baseUrl}/rest/v1/essential_notifications?select=opted_out&id=eq.${encodeURIComponent(id)}&limit=1`,
        {
          method: 'GET',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        },
      );
      const rows = statusRes.ok
        ? ((await statusRes.json()) as Array<{ opted_out: boolean }>)
        : [];
      return { id, optedOut: Boolean(rows[0]?.opted_out) };
    },
  };
}

export function createEssentialNotificationsEntrypoint(
  depsOverride?: NotificationDispatchDeps | (() => NotificationDispatchDeps | null),
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const resolvedDeps =
      typeof depsOverride === 'function'
        ? depsOverride()
        : (depsOverride ?? createNotificationDispatchDepsFromEnv());
    if (!resolvedDeps) {
      return new Response(
        JSON.stringify({ error: 'EDGE_RUNTIME_ENV_NOT_CONFIGURED' }),
        { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return handleEssentialNotificationsDispatch(req, resolvedDeps);
  };
}

registerDenoServe(createEssentialNotificationsEntrypoint());
