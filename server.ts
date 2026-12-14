// ============================================================================
// ARKA EX — Stage 2 Full-Stack Entry Server (Port 3000)
// Serves /api/* via shared Stage 2 Web Admin & 2FA Router backed by Stage 1 SQL,
// and serves Vite middlewares (dev) or dist/ SPA (production).
// ============================================================================

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
} from './supabase/functions/_shared/security.ts';
import { getSharedStage2Db } from './src/server/stage2/db.ts';
import { handleStage2AdminRequest } from './src/server/stage2/router.ts';
import { resolveConsumerAuthRuntime } from './src/server/stage2b/authConsumerAdapter.ts';
import { handleStage3MobileRequest } from './src/server/stage3/router.ts';
import {
  assertTrustedProxyConfig,
  isTrustedProxyEnabled,
  resolveRequestAuthorityFromRaw,
  type RequestSecurityOptions,
} from './src/server/shared/requestSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface Stage2ExpressAppOptions extends RequestSecurityOptions {}

async function toWebRequest(
  req: express.Request,
  securityOpts: RequestSecurityOptions = {},
): Promise<
  | { ok: true; request: Request }
  | { ok: false; status: 400 | 403 | 503; error: string }
> {
  const authority = resolveRequestAuthorityFromRaw(
    req.headers as Record<string, string | string[] | undefined>,
    {
      host: 'localhost:3000',
      protocol: req.protocol === 'https' ? 'https' : 'http',
    },
    securityOpts,
  );
  if (!authority.ok) {
    return authority;
  }

  const url = `${authority.protocol}://${authority.host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    } else {
      headers.set(key, value);
    }
  }

  const method = req.method.toUpperCase();
  let body: BodyInit | undefined;
  if (!['GET', 'HEAD'].includes(method)) {
    const raw = (req as express.Request & { rawBody?: Buffer }).rawBody;
    if (raw && raw.length > 0) {
      body = new Uint8Array(raw);
    }
  }

  return {
    ok: true,
    request: new Request(url, {
      method,
      headers,
      body,
    }),
  };
}

async function sendWebResponse(webRes: Response, res: express.Response): Promise<void> {
  res.status(webRes.status);
  const setCookies =
    typeof (webRes.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie ===
    'function'
      ? (webRes.headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
      : [];

  webRes.headers.forEach((value: string, key: string) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  if (setCookies.length > 0) {
    res.setHeader('Set-Cookie', setCookies);
  } else {
    const singleCookie = webRes.headers.get('set-cookie');
    if (singleCookie) {
      res.setHeader('Set-Cookie', singleCookie);
    }
  }
  const arrayBuf = await webRes.arrayBuffer();
  res.send(Buffer.from(arrayBuf));
}

export async function createStage2App(
  options: Stage2ExpressAppOptions = {},
): Promise<express.Express> {
  const app = express();
  const db = await getSharedStage2Db();
  const rateLimiter = new SlidingWindowRateLimiter();
  const nonceStore = new InviteStateNonceStore();
  const trustProxy = isTrustedProxyEnabled(options.trustProxy);
  const securityOpts: RequestSecurityOptions = {
    trustProxy,
    trustedHosts: options.trustedHosts,
  };
  // Fail-fast if ARKA_TRUST_PROXY=true without a non-empty allowlist.
  // When enabled behind a single ingress reverse proxy, that ingress proxy MUST strip/overwrite
  // any client-supplied X-Forwarded-Host, X-Forwarded-Proto, and Forwarded headers at the edge.
  const proxyCfg = assertTrustedProxyConfig(securityOpts);
  if (!proxyCfg.ok) {
    throw new Error(
      `${proxyCfg.error}: ARKA_TRUST_PROXY=true exige uma allowlist de hosts não vazia em ARKA_TRUSTED_HOSTS.`,
    );
  }

  // Security headers & fail-closed proxy baseline (never trust arbitrary multi-hop proxies)
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy ? 1 : false);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Capture raw request body up to 1MB for /api/* Web Request forwarding
  app.use('/api', (req, res, next) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 1024 * 1024;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.concat(chunks);
      next();
    });

    req.on('error', next);
  });

  app.use('/api', async (req, res) => {
    try {
      const converted = await toWebRequest(req, securityOpts);
      if (!converted.ok) {
        res.status(converted.status).json({ error: converted.error });
        return;
      }
      const webReq = converted.request;
      const reqPathname = new URL(webReq.url).pathname;
      const isConsumerOrMobilePath =
        reqPathname === '/api/invites' ||
        reqPathname.startsWith('/api/invites/') ||
        reqPathname.startsWith('/api/churches/') ||
        reqPathname.startsWith('/api/consumer/') ||
        reqPathname.startsWith('/api/stage3/') ||
        reqPathname.startsWith('/api/auth/consumer/');

      let webRes: Response;
      if (isConsumerOrMobilePath) {
        const consumerRuntime = resolveConsumerAuthRuntime();
        if (consumerRuntime.sandboxForbiddenInProduction) {
          res.status(503).json({
            error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
            message: 'Modo sandbox isolado é estritamente proibido em ambiente de produção.',
          });
          return;
        }
        webRes = await handleStage3MobileRequest(webReq, {
          db,
          rateLimiter,
          nonceStore,
          consumerAuthMode: consumerRuntime.mode,
          preferRemoteGoTrue: consumerRuntime.mode === 'supabase_gotrue',
          trustProxy,
          trustedHosts: securityOpts.trustedHosts,
        });
      } else {
        webRes = await handleStage2AdminRequest(webReq, {
          db,
          rateLimiter,
          trustProxy,
          trustedHosts: securityOpts.trustedHosts,
        });
      }
      await sendWebResponse(webRes, res);
    } catch (err) {
      console.error('Stage 2 API handler error:', err);
      res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
    }
  });

  if (process.env.VITEST) {
    // API-only Express mode during Vitest HTTP integration tests
  } else if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) return next();
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isMainEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainEntry) {
  const PORT = Number(process.env.PORT || 3000);
  createStage2App()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`ARKA EX Stage 2 Admin Server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start ARKA EX Stage 2 Admin Server:', err);
      process.exit(1);
    });
}
