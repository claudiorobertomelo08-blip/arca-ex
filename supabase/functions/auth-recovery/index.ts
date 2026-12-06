// ============================================================================
// ARKA EX — Stage 1 Edge Function: auth-recovery (OBS-38)
// Enforces:
//   - Rate limiting (auth_recovery -> 429 Too Many Requests)
//   - Anti-enumeration: identical generic response whether email exists or not
//   - Google-only accounts NEVER get a parallel local password (OBS-38)
//   - Zero privilege/cargo transfer on recovery
//   - Sanitized audit logs (never logs passwords, tokens, hashes, or raw PII)
// ============================================================================

import {
  SlidingWindowRateLimiter,
  getRuntimeEnv,
  rateLimit429Response,
  registerDenoServe,
  sanitizeAuditMetadata,
} from '../_shared/security.ts';

export interface AccountAuthLookupRecord {
  id: string;
  personRef: string;
  status: string;
  authProviders: Array<'email' | 'google'>;
}

export interface AuthRecoveryDeps {
  rateLimiter: SlidingWindowRateLimiter;
  findAccountByEmail: (normalizedEmail: string) => Promise<AccountAuthLookupRecord | null>;
  issueEmailRecoveryLink: (accountId: string, normalizedEmail: string) => Promise<void>;
  writeSecurityAudit: (entry: {
    actorAccountId: string | null;
    eventType: string;
    outcome: 'allowed' | 'denied' | 'error';
    safeMetadata: Record<string, unknown>;
  }) => Promise<void>;
}

const GENERIC_RECOVERY_RESPONSE = {
  ok: true,
  message:
    'Se o endereço informado estiver apto para recuperação por senha, as instruções foram encaminhadas.',
};

export async function handleAuthRecoveryRequest(
  req: Request,
  deps: AuthRecoveryDeps,
  nowMs: number = Date.now(),
): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  let body: { email?: unknown };
  try {
    body = (await req.json()) as { email?: unknown };
  } catch {
    return new Response(JSON.stringify({ error: 'INVALID_JSON_BODY' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!rawEmail || !rawEmail.includes('@') || rawEmail.length > 254) {
    return new Response(JSON.stringify({ error: 'INVALID_EMAIL_FORMAT' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // Enforce OBS-38 rate limiting by client IP + normalized email bucket (without logging raw email)
  const ipLimit = deps.rateLimiter.check('auth_recovery', `ip:${clientIp}`, nowMs);
  if (!ipLimit.allowed) {
    return rateLimit429Response(ipLimit);
  }
  const targetLimit = deps.rateLimiter.check('auth_recovery', `target:${rawEmail}`, nowMs);
  if (!targetLimit.allowed) {
    return rateLimit429Response(targetLimit);
  }

  const account = await deps.findAccountByEmail(rawEmail);

  if (!account || account.status === 'closed' || account.status === 'suspended_permanent') {
    await deps.writeSecurityAudit({
      actorAccountId: null,
      eventType: 'auth_recovery_requested',
      outcome: 'allowed',
      safeMetadata: sanitizeAuditMetadata({ outcome_bucket: 'generic_accepted' }),
    });
    return new Response(JSON.stringify(GENERIC_RECOVERY_RESPONSE), {
      status: 202,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const hasEmailProvider = account.authProviders.includes('email');
  const hasGoogleProvider = account.authProviders.includes('google');

  // OBS-38: Google-only account NEVER creates or resets a parallel local password
  if (hasGoogleProvider && !hasEmailProvider) {
    await deps.writeSecurityAudit({
      actorAccountId: account.id,
      eventType: 'auth_recovery_google_only_blocked_parallel_password',
      outcome: 'denied',
      safeMetadata: sanitizeAuditMetadata({
        obs: 'OBS-38',
        provider_policy: 'google_only_no_local_password',
      }),
    });

    // Return identical generic 202 response so caller cannot enumerate email/provider
    return new Response(JSON.stringify(GENERIC_RECOVERY_RESPONSE), {
      status: 202,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  await deps.issueEmailRecoveryLink(account.id, rawEmail);

  await deps.writeSecurityAudit({
    actorAccountId: account.id,
    eventType: 'auth_recovery_dispatched',
    outcome: 'allowed',
    safeMetadata: sanitizeAuditMetadata({
      obs: 'OBS-38',
      role_transfer: false,
    }),
  });

  return new Response(JSON.stringify(GENERIC_RECOVERY_RESPONSE), {
    status: 202,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

const sharedLimiter = new SlidingWindowRateLimiter();

export function createAuthRecoveryDepsFromEnv(
  fetchImpl: typeof fetch = fetch,
): AuthRecoveryDeps | null {
  const supabaseUrl = getRuntimeEnv('SUPABASE_URL');
  const serviceRoleKey = getRuntimeEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');

  return {
    rateLimiter: sharedLimiter,
    findAccountByEmail: async (normalizedEmail: string) => {
      const url = `${baseUrl}/rest/v1/accounts?select=id,person_ref,status,auth_providers&auth_email=eq.${encodeURIComponent(normalizedEmail)}&deleted_at=is.null&limit=1`;
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      });
      if (!res.ok) return null;
      const rows = (await res.json()) as Array<{
        id: string;
        person_ref: string;
        status: string;
        auth_providers: Array<'email' | 'google'>;
      }>;
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id,
        personRef: row.person_ref,
        status: row.status,
        authProviders: row.auth_providers,
      };
    },
    issueEmailRecoveryLink: async (_accountId: string, normalizedEmail: string) => {
      const res = await fetchImpl(`${baseUrl}/auth/v1/recover`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      if (!res.ok) {
        throw new Error(`GOTRUE_RECOVERY_FAILED_${res.status}`);
      }
    },
    writeSecurityAudit: async (entry) => {
      await fetchImpl(`${baseUrl}/rest/v1/rpc/log_security_event`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_actor_account_id: entry.actorAccountId,
          p_event_type: entry.eventType,
          p_resource_type: 'accounts',
          p_resource_id: entry.actorAccountId,
          p_church_id: null,
          p_outcome: entry.outcome,
          p_safe_metadata: entry.safeMetadata,
        }),
      });
    },
  };
}

export function createAuthRecoveryEntrypoint(
  depsOverride?: AuthRecoveryDeps | (() => AuthRecoveryDeps | null),
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const resolvedDeps =
      typeof depsOverride === 'function'
        ? depsOverride()
        : (depsOverride ?? createAuthRecoveryDepsFromEnv());
    if (!resolvedDeps) {
      return new Response(
        JSON.stringify({ error: 'EDGE_RUNTIME_ENV_NOT_CONFIGURED' }),
        { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return handleAuthRecoveryRequest(req, resolvedDeps);
  };
}

registerDenoServe(createAuthRecoveryEntrypoint());
