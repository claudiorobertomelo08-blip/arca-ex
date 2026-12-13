// ============================================================================
// ARKA EX — Stage 3 Unified Mobile Request Router (Isolated Foundation)
// Delegates ALL existing Stage 2B contracts (/api/churches/*, /api/consumer/*,
// /api/invites/*, /api/auth/consumer/*, sovereign/admin 403 blocks) cleanly to
// handleStage2bRequest WITHOUT modifying B1..B7, while routing /api/stage3/* to
// Stage 3 consumer & mobile endpoints.
// ============================================================================

import { getStage2RuntimeConfig } from '../stage2/crypto.ts';
import { jsonNoStoreResponse } from '../shared/churchManagementHandlers.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  handleStage2bRequest,
  type Stage2bRouterContext,
} from '../stage2b/router.ts';
import { handleStage3ConsumerRoutes } from './mobileConsumerHandlers.ts';

function isBlockedStage3NegativeScope(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  if (lower.startsWith('/api/financial/')) {
    return false;
  }
  return (
    lower.includes('video') ||
    lower.includes('bunny') ||
    lower.includes('analytics') ||
    lower.includes('orbital') ||
    lower.includes('observador') ||
    lower.includes('pf-03') ||
    lower.includes('ia-ex') ||
    lower.includes('public-feed') ||
    lower.includes('radio') ||
    lower.includes('billing')
  );
}

export async function handleStage3MobileRequest(
  req: Request,
  ctx: Stage2bRouterContext,
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  // CSRF / Origin check for cookie-carrying mutating requests before Stage 3 dispatch
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || url.host;
  if (
    origin &&
    host &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
    req.headers.get('cookie')
  ) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return jsonNoStoreResponse({ error: 'FORBIDDEN_ORIGIN_MISMATCH' }, 403, {}, true);
      }
    } catch {
      return jsonNoStoreResponse({ error: 'FORBIDDEN_INVALID_ORIGIN' }, 403, {}, true);
    }
  }

  if (isBlockedStage3NegativeScope(pathname)) {
    return jsonNoStoreResponse(
      { error: 'OUT_OF_STAGE3_SCOPE_BEFORE_STAGE_4', message: 'Recurso fora do escopo da Etapa 3.' },
      404,
      {},
      true,
    );
  }

  if (pathname.startsWith('/api/stage3/')) {
    const config = ctx.config ?? getStage2RuntimeConfig();
    const nowMs = ctx.nowMs ?? Date.now();
    return handleStage3ConsumerRoutes(req, url, {
      db: ctx.db,
      rateLimiter: ctx.rateLimiter,
      config,
      nowMs,
      sessionCookieName: ARK_CONSUMER_SESSION_COOKIE_NAME,
    });
  }

  return handleStage2bRequest(req, ctx);
}
