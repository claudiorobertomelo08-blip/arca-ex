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
  rateLimit429Response,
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
