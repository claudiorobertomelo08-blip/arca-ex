// ============================================================================
// ARKA EX — Stage 1 Edge Function: essential-notifications-dispatch
// Scope: Stage 1 events ONLY (membership_decided, prayer_response_received)
// Enforces idempotency (event_key) and opt-out preference; rejects Stage 4 video events.
// ============================================================================

import {
  SlidingWindowRateLimiter,
  extractBearerToken,
  rateLimit429Response,
  verifyHs256Jwt,
} from '../_shared/security.ts';

export type Stage1NotificationEvent = 'membership_decided' | 'prayer_response_received';

export interface NotificationDispatchDeps {
  jwtSecret: string;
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

  try {
    await verifyHs256Jwt(token, deps.jwtSecret, Math.floor(nowMs / 1000));
  } catch {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED_INVALID_TOKEN' }), {
      status: 401,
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
