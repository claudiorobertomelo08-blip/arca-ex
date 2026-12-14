import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { setPublicQueriesDbResolver, resolvePublicChurchBySlug } from '../../src/server/stage2b/publicQueries.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  ARK_INVITE_COOKIE_NAME,
  ARK_ORIGIN_COOKIE_NAME,
  handleConsumerAuthCallbackRequest,
  handleStage2bRequest,
} from '../../src/server/stage2b/router.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';
import {
  assertTrustedPublicOriginCandidateForQr,
  assertTrustedQrRequestHeaders,
  buildChurchInviteJoinUrl,
  generateChurchQrArtifacts,
  getConfiguredCanonicalQrOrigin,
  parseAndValidateJoinPathForChurch,
  resolveCanonicalPublicOriginForQr,
  sanitizeQrFilename,
  TEMPORARY_CANONICAL_QR_ORIGIN,
} from '../../src/server/stage2b/qrGenerator.ts';
import InviteChurchPage, {
  generateMetadata as generateInviteChurchMetadata,
} from '../../apps/web-public/src/app/i/[churchId]/page.tsx';
import ConviteRefPage, {
  generateMetadata as generateConviteRefMetadata,
} from '../../apps/web-public/src/app/convite/[inviteRef]/page.tsx';
import ChurchPublicPage from '../../apps/web-public/src/app/igrejas/[slug]/page.tsx';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';

const TEST_INVITE_SECRETS = {
  inviteHmacPepper: 'b5_test_hmac_pepper_00112233445566778899aa',
  authStateSecret: 'b5_test_auth_state_secret_ffeeddccbbaa998877',
};

function getSetCookies(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === 'function') {
    return h.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookiePair(setCookies: string[], name: string): string | null {
  for (const raw of setCookies) {
    if (raw.startsWith(`${name}=`)) {
      return raw.split(';')[0];
    }
  }
  return null;
}

function extractRawCodeFromJoinPath(joinPath: string): string {
  const idx = joinPath.indexOf('#c=');
  if (idx === -1) {
    throw new Error(`joinPath missing #c= fragment: ${joinPath}`);
  }
  return joinPath.slice(idx + 3);
}

function readPngDimensions(pngBuf: Buffer): { width: number; height: number } {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(pngBuf.subarray(0, 8).equals(pngMagic)).toBe(true);
  expect(pngBuf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: pngBuf.readUInt32BE(16),
    height: pngBuf.readUInt32BE(20),
  };
}

function extractNotFoundDigest(error: unknown): string | null {
  if (error && typeof error === 'object' && 'digest' in error) {
    return String((error as { digest?: unknown }).digest ?? '');
  }
  return null;
}

describe('Etapa 2B — Bloco B5: Experiência QR Code, Gerador SVG/PNG 1024px, Confirmação Expressa e Matriz de 13 Cenários', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  const config = getStage2RuntimeConfig();

  const churchBId = 'b5000000-0000-4000-8000-000000000002';
  const churchBSlug = 'comunidade-b5-isolamento';
  const pendingChurchId = 'b5000000-0000-4000-8000-000000000003';
  const pendingChurchSlug = 'igreja-pendente-b5';
  const rejectedChurchId = 'b5000000-0000-4000-8000-000000000004';
  const rejectedChurchSlug = 'igreja-rejeitada-b5';

  const accountFreshId = 'b5100000-0000-4000-8000-000000000001';
  const accountNoConfirmId = 'b5100000-0000-4000-8000-000000000002';
  const accountBlockedId = 'b5100000-0000-4000-8000-000000000003';
  const accountRemovedId = 'b5100000-0000-4000-8000-000000000004';
  const accountRejectedId = 'b5100000-0000-4000-8000-000000000005';
  const accountPendingId = 'b5100000-0000-4000-8000-000000000006';
  const accountEndedId = 'b5100000-0000-4000-8000-000000000007';
  const accountManualId = 'b5100000-0000-4000-8000-000000000008';
  const accountChurchBManagerId = 'b5100000-0000-4000-8000-000000000009';
  const accountMobileId = 'b5100000-0000-4000-8000-000000000010';
  const accountD2b04Id = 'b5100000-0000-4000-8000-000000000011';
  const accountBasicMemberEsperancaId = 'b5100000-0000-4000-8000-000000000012';

  const issuedJoinPathsToCleanupSecrets: string[] = [];

  async function mintToken(
    sub: string,
    capability: 'mobile' | 'web_consumer' | 'web_admin',
    aal: 'aal1' | 'aal2' = 'aal1',
  ): Promise<string> {
    const aud =
      capability === 'mobile'
        ? config.jwtConfig.mobileAudience
        : capability === 'web_consumer'
          ? config.jwtConfig.webConsumerAudience!
          : config.jwtConfig.adminAudience;
    return signHs256Jwt(
      {
        sub,
        iss: config.jwtConfig.issuer,
        aud,
        exp: Math.floor(Date.now() / 1000) + 60 * 30,
        capability,
        aal,
        email_verified: true,
      },
      config.jwtSecret,
    );
  }

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();
    setPublicQueriesDbResolver(async () => db);

    await db.asService(async (q) => {
      // Seed consumer and manager accounts
      const seededAccounts = [
        [accountFreshId, 'fiel.b5.fresh@arka.test', 'Fiel Fresh B5'],
        [accountNoConfirmId, 'fiel.b5.noconfirm@arka.test', 'Fiel Sem Confirmacao'],
        [accountBlockedId, 'fiel.b5.blocked@arka.test', 'Fiel Bloqueado'],
        [accountRemovedId, 'fiel.b5.removed@arka.test', 'Fiel Removido'],
        [accountRejectedId, 'fiel.b5.rejected@arka.test', 'Fiel Rejeitado'],
        [accountPendingId, 'fiel.b5.pending@arka.test', 'Fiel Pendente'],
        [accountEndedId, 'fiel.b5.ended@arka.test', 'Fiel Saiu'],
        [accountManualId, 'fiel.b5.manual@arka.test', 'Fiel Manual 6B'],
        [accountChurchBManagerId, 'gestor.b5.churchb@arka.test', 'Gestor Igreja B'],
        [accountMobileId, 'fiel.b5.mobile@arka.test', 'Fiel Expo B5'],
        [accountD2b04Id, 'fiel.b5.d2b04@arka.test', 'Fiel D2B04'],
        [accountBasicMemberEsperancaId, 'fiel.b5.basico@arka.test', 'Fiel Membro Basico'],
      ];

      for (const [id, email, displayName] of seededAccounts) {
        await q(
          `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
           VALUES ($1, $2, now(), '{"provider":"email","providers":["email"]}'::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [id, email],
        );
        await q(
          `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
           VALUES ($1, 'email', $2, $3::jsonb)
           ON CONFLICT (user_id, provider) DO NOTHING`,
          [id, `email:${id}`, JSON.stringify({ email, email_verified: true })],
        );
        await q(
          `INSERT INTO public.public_profiles (account_id, display_name)
           VALUES ($1, $2)
           ON CONFLICT (account_id) DO NOTHING`,
          [id, displayName],
        );
      }

      // Active basic member (no 14-links admin roles) on Igreja Esperanca
      await q(
        `INSERT INTO public.church_memberships (church_id, account_id, status, decided_at)
         VALUES ($1, $2, 'active', now())
         ON CONFLICT DO NOTHING`,
        [STAGE2_SEED_IDS.churchEsperancaId, accountBasicMemberEsperancaId],
      );

      // Verified Church B (founder trigger automatically grants active membership + church_founder role)
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, city, state_uf,
           accepting_memberships, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Comunidade B5 Isolamento', $3, 'Presbiteriana', 'Belo Horizonte', 'MG',
           true, 'verified', $4, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchBId, accountChurchBManagerId, churchBSlug, STAGE2_SEED_IDS.sovereignId],
      );

      // Pending church (for D2B-07 lock tests — founder trigger creates membership/role automatically)
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status
         ) VALUES ($1, $2, 'Igreja Pendente B5', $3, true, 'pending')
         ON CONFLICT (id) DO NOTHING`,
        [pendingChurchId, accountChurchBManagerId, pendingChurchSlug],
      );

      // Rejected church (for 404/refusal checks)
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status, verified_by_account_id, verified_at
         ) VALUES ($1, $2, 'Igreja Rejeitada B5', $3, false, 'rejected', $4, now())
         ON CONFLICT (id) DO NOTHING`,
        [rejectedChurchId, STAGE2_SEED_IDS.pastorId, rejectedChurchSlug, STAGE2_SEED_IDS.sovereignId],
      );

      // Seed prior membership states on Igreja Esperança for Scenarios 6 & 7 (D2B-08)
      await q(
        `INSERT INTO public.church_memberships (church_id, account_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES
           ($1, $2, 'blocked', now(), $7, now()),
           ($1, $3, 'removed_by_church', now(), $7, now()),
           ($1, $4, 'rejected', now(), $7, NULL),
           ($1, $5, 'pending', NULL, NULL, NULL),
           ($1, $6, 'ended_by_user', now(), $6, now())
         ON CONFLICT DO NOTHING`,
        [
          STAGE2_SEED_IDS.churchEsperancaId,
          accountBlockedId,
          accountRemovedId,
          accountRejectedId,
          accountPendingId,
          accountEndedId,
          STAGE2_SEED_IDS.pastorId,
        ],
      );
    });
  });

  afterAll(async () => {
    setPublicQueriesDbResolver(null);
    await db.close();
  });

  it('1. generates deterministic local SVG & 1024x1024 PNG QR codes with 4-module quiet zone, white bg, sanitized filenames, and stripped admin host', async () => {
    expect(TEMPORARY_CANONICAL_QR_ORIGIN).toBe('https://arkaex.com.br');
    expect(resolveCanonicalPublicOriginForQr('https://admin.arkaex.com.br')).toBe(
      'https://arkaex.com.br',
    );
    expect(resolveCanonicalPublicOriginForQr('https://arkaex.com.br/caminho-extra')).toBe(
      'https://arkaex.com.br',
    );
    expect(resolveCanonicalPublicOriginForQr('https://evil-phishing.example.test')).toBe(
      'https://arkaex.com.br',
    );
    expect(resolveCanonicalPublicOriginForQr('http://arkaex.com.br')).toBe(
      'https://arkaex.com.br',
    );
    expect(() =>
      assertTrustedPublicOriginCandidateForQr('https://evil-phishing.example.test'),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(() => assertTrustedPublicOriginCandidateForQr('http://arkaex.com.br')).toThrow(
      'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    );
    expect(() => assertTrustedPublicOriginCandidateForQr('http://localhost:3000')).toThrow(
      'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    );
    expect(() => assertTrustedPublicOriginCandidateForQr('https://arkaex.com.br:8443')).toThrow(
      'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    );
    expect(() =>
      assertTrustedPublicOriginCandidateForQr('https://arkaex.com.br@evil.test'),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(() => assertTrustedPublicOriginCandidateForQr('https://arkaex.com.br.')).toThrow(
      'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    );

    // Unvalidated env overrides (HTTP, external domain, port injection) MUST NEVER replace https://arkaex.com.br
    const prevPubOrigin = process.env.ARKA_PUBLIC_ORIGIN;
    const prevNextOrigin = process.env.NEXT_PUBLIC_SITE_ORIGIN;
    try {
      for (const untrustedEnv of [
        'http://arkaex.com.br',
        'https://unvalidated-override.example.test',
        'https://arkaex.com.br:8443',
        'http://localhost:3000',
      ]) {
        process.env.ARKA_PUBLIC_ORIGIN = untrustedEnv;
        process.env.NEXT_PUBLIC_SITE_ORIGIN = untrustedEnv;
        expect(getConfiguredCanonicalQrOrigin()).toBe('https://arkaex.com.br');
      }
    } finally {
      if (prevPubOrigin === undefined) delete process.env.ARKA_PUBLIC_ORIGIN;
      else process.env.ARKA_PUBLIC_ORIGIN = prevPubOrigin;
      if (prevNextOrigin === undefined) delete process.env.NEXT_PUBLIC_SITE_ORIGIN;
      else process.env.NEXT_PUBLIC_SITE_ORIGIN = prevNextOrigin;
    }

    // Header-level Host / X-Forwarded-Host / X-Forwarded-Proto spoofing MUST throw
    expect(() =>
      assertTrustedQrRequestHeaders(new Headers({ 'x-forwarded-host': 'evil.attacker.test' })),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(() =>
      assertTrustedQrRequestHeaders(
        new Headers({ 'x-forwarded-host': 'arkaex.com.br, evil.attacker.test' }),
      ),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(() =>
      assertTrustedQrRequestHeaders(new Headers({ host: 'evil.attacker.test' })),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(() =>
      assertTrustedQrRequestHeaders(
        new Headers({ 'x-forwarded-host': 'arkaex.com.br', 'x-forwarded-proto': 'http' }),
      ),
    ).toThrow('FORBIDDEN_QR_ORIGIN_MANIPULATION');
    expect(sanitizeQrFilename('../../Igreja Esperança!\r\n', 'svg')).toBe(
      'church-qr-igreja-esperan-a.svg',
    );
    expect(sanitizeQrFilename('igreja-esperanca', 'png')).toBe('church-qr-igreja-esperanca.png');

    const sampleRaw = 'AbCdEfGhIjKlMnOpQrStUvWxYz123456';
    const url = buildChurchInviteJoinUrl(
      'https://admin.arkaex.com.br',
      STAGE2_SEED_IDS.churchEsperancaId,
      sampleRaw,
    );
    expect(url).toBe(`https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${sampleRaw}`);
    expect(url).not.toContain('admin.');
    expect(url).not.toContain('?c=');

    const a1 = await generateChurchQrArtifacts({
      publicOrigin: 'https://arkaex.com.br',
      churchId: STAGE2_SEED_IDS.churchEsperancaId,
      churchSlug: 'igreja-esperanca',
      rawCode: sampleRaw,
    });
    const a2 = await generateChurchQrArtifacts({
      publicOrigin: 'https://arkaex.com.br',
      churchId: STAGE2_SEED_IDS.churchEsperancaId,
      churchSlug: 'igreja-esperanca',
      rawCode: sampleRaw,
    });

    expect(a1.svg).toBe(a2.svg);
    expect(a1.pngBuffer.equals(a2.pngBuffer)).toBe(true);
    expect(a1.svg).toContain('<svg');
    expect(a1.svg).toContain('#ffffff');
    expect(a1.svg).toContain('#000000');

    const dims = readPngDimensions(a1.pngBuffer);
    expect(dims).toEqual({ width: 1024, height: 1024 });

    expect(() =>
      parseAndValidateJoinPathForChurch(
        `/i/${STAGE2_SEED_IDS.churchEsperancaId}?role=admin#c=${sampleRaw}`,
        STAGE2_SEED_IDS.churchEsperancaId,
      ),
    ).toThrow('FORBIDDEN_QUERY_PARAMS_IN_QR_JOIN_PATH');

    expect(() =>
      parseAndValidateJoinPathForChurch(
        `/i/${churchBId}#c=${sampleRaw}`,
        STAGE2_SEED_IDS.churchEsperancaId,
      ),
    ).toThrow('FORBIDDEN_CROSS_CHURCH_QR_JOIN_PATH');
  });

  it('2. enforces D2B-07 (pending=403, confirmManager required, 14 links) and exports SVG/PNG via mobile, web_consumer (cookie & bearer), and web_admin without leaking raw codes', async () => {
    const pastorMobileToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'mobile');
    const pastorConsumerToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const pastorAdminToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_admin', 'aal2');
    const memberToken = await mintToken(accountBasicMemberEsperancaId, 'web_consumer');
    const pendingManagerToken = await mintToken(accountChurchBManagerId, 'web_consumer');

    // Pending church MUST be blocked from activating QR (D2B-07)
    const pendingActivateRes = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${pendingChurchId}/invites/activate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pendingManagerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(pendingActivateRes.status).toBe(403);

    // Basic member without 14-links role MUST get 403
    const memberActivateRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${memberToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(memberActivateRes.status).toBe(403);

    // Missing confirmManager MUST fail with 400 MANAGER_CONFIRMATION_REQUIRED
    const noConfirmRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorConsumerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: false }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(noConfirmRes.status).toBe(400);

    // Manipulated external publicOrigin MUST fail with 403 FORBIDDEN_QR_ORIGIN_MANIPULATION
    const spoofedOriginRes = await handleStage2bRequest(
      new Request(
        `https://arkaex.com.br/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Origin: 'https://arkaex.com.br',
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${pastorConsumerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            confirmManager: true,
            publicOrigin: 'https://evil-phishing.example.test',
          }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(spoofedOriginRes.status).toBe(403);
    expect(((await spoofedOriginRes.json()) as { error: string }).error).toBe(
      'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    );

    // HTTP downgrade or spoofed X-Forwarded-Host on /invites/activate MUST fail 403 without mutating DB
    for (const [label, extraHeaders, bodyOrigin] of [
      ['HTTP downgrade', {}, 'http://arkaex.com.br'],
      [
        'X-Forwarded-Host spoofing',
        { 'x-forwarded-host': 'evil-host.example.test' },
        'https://arkaex.com.br',
      ],
      ['X-Forwarded-Proto http', { 'x-forwarded-proto': 'http' }, 'https://arkaex.com.br'],
    ] as const) {
      const rejectedRes = await handleStage2bRequest(
        new Request(
          `https://arkaex.com.br/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
          {
            method: 'POST',
            headers: {
              Origin: 'https://arkaex.com.br',
              Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${pastorConsumerToken}`,
              'Content-Type': 'application/json',
              ...extraHeaders,
            },
            body: JSON.stringify({
              confirmManager: true,
              publicOrigin: bodyOrigin,
            }),
          },
        ),
        { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      expect(rejectedRes.status, label).toBe(403);
      expect(((await rejectedRes.json()) as { error: string }).error, label).toBe(
        'FORBIDDEN_QR_ORIGIN_MANIPULATION',
      );
    }

    // Activate via web_consumer HttpOnly cookie parity
    const activateRes = await handleStage2bRequest(
      new Request(
        `https://arkaex.com.br/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Origin: 'https://arkaex.com.br',
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${pastorConsumerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            confirmManager: true,
            publicOrigin: 'https://admin.arkaex.com.br',
          }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(activateRes.status).toBe(201);
    expect(activateRes.headers.get('cache-control')).toBe('no-store');
    expect(activateRes.headers.get('referrer-policy')).toBe('no-referrer');

    const activateJson = (await activateRes.json()) as {
      joinPath: string;
      qrAssets: {
        joinUrl: string;
        svg: string;
        pngDataUrl: string;
        svgFilename: string;
        pngFilename: string;
      };
    };
    const rawCode1 = extractRawCodeFromJoinPath(activateJson.joinPath);
    issuedJoinPathsToCleanupSecrets.push(rawCode1);
    expect(activateJson.qrAssets.joinUrl).toBe(
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${rawCode1}`,
    );
    expect(activateJson.qrAssets.svgFilename).toBe('church-qr-igreja-esperanca.svg');
    expect(activateJson.qrAssets.pngFilename).toBe('church-qr-igreja-esperanca.png');

    // GET /invites/qr returns 405
    const getQrRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${pastorMobileToken}` },
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(getQrRes.status).toBe(405);

    // Download SVG via mobile token
    const svgRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorMobileToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ joinPath: activateJson.joinPath, format: 'svg' }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(svgRes.headers.get('content-disposition')).toBe(
      'attachment; filename="church-qr-igreja-esperanca.svg"',
    );
    expect(svgRes.headers.get('cache-control')).toBe('no-store');
    expect(svgRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(svgRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await svgRes.text()).toContain('<svg');

    // Download 1024x1024 PNG via web_admin (/api/admin/churches/:churchId/invites/qr)
    const adminPngRes = await handleStage2AdminRequest(
      new Request(
        `http://localhost:3000/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorAdminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ joinPath: activateJson.joinPath, format: 'png' }),
        },
      ),
      { db, rateLimiter, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(adminPngRes.status).toBe(200);
    expect(adminPngRes.headers.get('content-type')).toBe('image/png');
    expect(adminPngRes.headers.get('content-disposition')).toBe(
      'attachment; filename="church-qr-igreja-esperanca.png"',
    );
    const pngDims = readPngDimensions(Buffer.from(await adminPngRes.arrayBuffer()));
    expect(pngDims).toEqual({ width: 1024, height: 1024 });

    // GET /invites NEVER exposes rawCode1 or invite_code_hash
    const listInvitesRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites`,
        {
          method: 'GET',
          headers: { Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${pastorConsumerToken}` },
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(listInvitesRes.status).toBe(200);
    const listText = await listInvitesRes.text();
    expect(listText).not.toContain(rawCode1);
    expect(listText).not.toContain('invite_code_hash');

    // Member without 14-links cannot download QR
    const memberQrRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${memberToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ joinPath: activateJson.joinPath, format: 'png' }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(memberQrRes.status).toBe(403);
  });

  it('3. renders SSR /i/[churchId], /convite/[inviteRef], and /igrejas/[slug] with strict noindex/no-referrer and zero secret reflection', async () => {
    const meta = await generateInviteChurchMetadata();
    expect(meta.robots).toMatchObject({ index: false, follow: false });

    const html = renderToStaticMarkup(
      await InviteChurchPage({
        params: Promise.resolve({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
    );
    expect(html).toContain('Igreja Evangélica Esperança');
    expect(html).not.toContain(issuedJoinPathsToCleanupSecrets[0] || '__never__');

    // Pending church shows neutral verification notice on /i/[pendingChurchId]
    const pendingHtml = renderToStaticMarkup(
      await InviteChurchPage({ params: Promise.resolve({ churchId: pendingChurchId }) }),
    );
    expect(pendingHtml).toContain('Igreja Pendente B5');
    expect(pendingHtml).toContain('D2B-07');

    // Rejected or malformed churchId triggers Next.js notFound (404)
    for (const blocked of [rejectedChurchId, 'not-a-uuid']) {
      let caught: unknown = null;
      try {
        await InviteChurchPage({ params: Promise.resolve({ churchId: blocked }) });
      } catch (err) {
        caught = err;
      }
      expect(extractNotFoundDigest(caught)).toContain('NEXT_HTTP_ERROR_FALLBACK;404');
    }

    // /convite/[inviteRef] checks
    const conviteMeta = await generateConviteRefMetadata();
    expect(conviteMeta.robots).toMatchObject({ index: false, follow: false });
    const conviteUuidHtml = renderToStaticMarkup(
      await ConviteRefPage({
        params: Promise.resolve({ inviteRef: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
    );
    expect(conviteUuidHtml).toContain('Igreja Evangélica Esperança');
    const conviteFallbackHtml = renderToStaticMarkup(
      await ConviteRefPage({ params: Promise.resolve({ inviteRef: 'codigo-legado' }) }),
    );
    expect(conviteFallbackHtml).toContain('Não foi possível localizar um convite ativo');

    // Middleware enforces noindex + no-store + no-referrer on /i/, /convite/, /igreja/, /api/invites
    for (const pathCheck of [
      `/i/${STAGE2_SEED_IDS.churchEsperancaId}`,
      `/convite/${STAGE2_SEED_IDS.churchEsperancaId}`,
      `/igreja/${STAGE2_SEED_IDS.churchEsperancaId}/convites`,
      '/api/invites/session-state',
    ]) {
      const mwRes = await webPublicMiddleware(new NextRequest(`http://localhost:3000${pathCheck}`));
      expect(mwRes.status).toBe(200);
      expect(mwRes.headers.get('cache-control')).toBe('no-store');
      expect(mwRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(mwRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }

    // Public /igrejas/[slug] SSR exposes Fluxo 6B fallback control without QR activation controls
    const publicHtml = renderToStaticMarkup(
      await ChurchPublicPage({ params: Promise.resolve({ slug: 'igreja-esperanca' }) }),
    );
    expect(publicHtml).toContain('Status de Ingresso');
    expect(publicHtml).toContain('Solicitar vínculo (entrar na conta)');
  });

  it('4. executes Scenarios 1-5 & 13: visitor signup + callback + cookie session-state + express confirmation, close-without-confirm=0, active role preservation, multi-church isolation, and mobile parity', async () => {
    const pastorToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const invList = await db.asService((q) =>
      q<{ token_prefix: string }>(
        `SELECT token_prefix FROM public.church_invites WHERE church_id = $1 AND status = 'active'`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
    expect(invList.length).toBe(1);

    // Also activate invite for Church B
    const bManagerToken = await mintToken(accountChurchBManagerId, 'web_consumer');
    const bActivateRes = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/invites/activate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bManagerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(bActivateRes.status).toBe(201);
    const bActivateJson = (await bActivateRes.json()) as { joinPath: string };
    const rawCodeChurchB = extractRawCodeFromJoinPath(bActivateJson.joinPath);
    issuedJoinPathsToCleanupSecrets.push(rawCodeChurchB);

    // Rotate Church A once cleanly so we have a fresh known rawCodeA for Scenario 1..12
    const rotA = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/rotate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(rotA.status).toBe(200);
    const rawCodeChurchA = extractRawCodeFromJoinPath(((await rotA.json()) as { joinPath: string }).joinPath);
    issuedJoinPathsToCleanupSecrets.push(rawCodeChurchA);

    // Scenario 1: Unauthenticated visitor resolves invite -> signup + verify callback -> GET /api/invites/session-state -> POST /api/invites/accept
    const anonResolve = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.1.1' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCodeChurchA,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(anonResolve.status).toBe(200);
    const anonResolveJson = (await anonResolve.json()) as {
      state: string;
      stateEnvelopeSealed: boolean;
    };
    expect(anonResolveJson.state).toBe('ok_valid');
    expect(anonResolveJson.stateEnvelopeSealed).toBe(true);
    const inviteCookie = extractCookiePair(getSetCookies(anonResolve), ARK_INVITE_COOKIE_NAME);
    expect(inviteCookie).toBeTruthy();

    // Signup + email verification callback preserving ark_origin_ctx & ark_invite_ctx
    const visitorEmail = 'visitante.b5.sc1@arka.test';
    const signupRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Cookie: inviteCookie!,
          'x-forwarded-for': '10.5.1.2',
        },
        body: JSON.stringify({
          email: visitorEmail,
          password: 'SenhaVisitante#2026',
          displayName: 'Visitante Cenário 1',
          origin: `/i/${STAGE2_SEED_IDS.churchEsperancaId}`,
          requireEmailVerification: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(signupRes.status).toBe(202);
    const originCookie = extractCookiePair(getSetCookies(signupRes), ARK_ORIGIN_COOKIE_NAME);
    expect(originCookie).toBeTruthy();
    const signupData = (await signupRes.json()) as {
      account: { id: string };
      sandboxVerificationCode: string;
    };

    // Zero membership exists BEFORE callback or confirmation!
    const preConfirmRows = await db.asService((q) =>
      q(`SELECT id FROM public.church_memberships WHERE account_id = $1`, [signupData.account.id]),
    );
    expect(preConfirmRows.length).toBe(0);

    const cbRes = await handleConsumerAuthCallbackRequest(
      new Request(
        `http://localhost:3000/auth/callback?sandbox_verify=${encodeURIComponent(signupData.sandboxVerificationCode)}`,
        { headers: { Cookie: `${inviteCookie!}; ${originCookie!}` } },
      ),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(cbRes.status).toBe(303);
    expect(cbRes.headers.get('location')).toBe(`/i/${STAGE2_SEED_IDS.churchEsperancaId}`);
    const visitorSessionCookie = extractCookiePair(
      getSetCookies(cbRes),
      ARK_CONSUMER_SESSION_COOKIE_NAME,
    );
    expect(visitorSessionCookie).toBeTruthy();

    // Still ZERO membership after completing auth without Express Confirmation!
    const postAuthRows = await db.asService((q) =>
      q(`SELECT id FROM public.church_memberships WHERE account_id = $1`, [signupData.account.id]),
    );
    expect(postAuthRows.length).toBe(0);

    // Poll GET /api/invites/session-state (does NOT consume single-use nonce!)
    const sessionStateRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/invites/session-state?churchId=${STAGE2_SEED_IDS.churchEsperancaId}`,
        {
          method: 'GET',
          headers: { Cookie: `${visitorSessionCookie}; ${inviteCookie}` },
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(sessionStateRes.status).toBe(200);
    const stateJson = (await sessionStateRes.json()) as {
      authenticated: boolean;
      stateEnvelopeSealed: boolean;
      state: string;
      membershipStatus: string | null;
    };
    expect(stateJson.authenticated).toBe(true);
    expect(stateJson.stateEnvelopeSealed).toBe(true);
    expect(stateJson.state).toBe('ok_valid');
    expect(stateJson.membershipStatus).toBe('none');
    expect(JSON.stringify(stateJson)).not.toContain(rawCodeChurchA);

    // Visitor explicitly confirms via Express Confirmation using cookies
    const acceptVisitorRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept', {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: `${visitorSessionCookie}; ${inviteCookie}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.3',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(acceptVisitorRes.status).toBe(200);
    const acceptVisitorJson = (await acceptVisitorRes.json()) as {
      acceptance: { outcome: string; rolesCreated: number; membershipId: string };
    };
    expect(acceptVisitorJson.acceptance.outcome).toBe('created_active');
    expect(acceptVisitorJson.acceptance.rolesCreated).toBe(0);

    // Verify DB traceability without plaintext secret & zero roles created
    const roleCount = await db.asService((q) =>
      q<{ cnt: string }>(
        `SELECT count(*)::text AS cnt FROM public.membership_role_assignments WHERE membership_id = $1`,
        [acceptVisitorJson.acceptance.membershipId],
      ),
    );
    expect(Number(roleCount[0].cnt)).toBe(0);

    // Scenario 3: Authenticated user resolves invite then closes tab WITHOUT calling /api/invites/accept -> 0 rows
    const noConfirmToken = await mintToken(accountNoConfirmId, 'web_consumer');
    const resolveOnly = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${noConfirmToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.4',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCodeChurchA,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolveOnly.status).toBe(200);
    const noConfirmRows = await db.asService((q) =>
      q(`SELECT id FROM public.church_memberships WHERE account_id = $1`, [accountNoConfirmId]),
    );
    expect(noConfirmRows.length).toBe(0);

    // Scenario 4: Existing 'active' pastor in Church A confirms QR of Church A -> already_active, roles preserved!
    const resolvePastor = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.5',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCodeChurchA,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const pastorInviteCookie = extractCookiePair(getSetCookies(resolvePastor), ARK_INVITE_COOKIE_NAME)!;
    const acceptPastor = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          Origin: 'http://localhost:3000',
          Cookie: pastorInviteCookie,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.6',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(acceptPastor.status).toBe(200);
    const acceptPastorJson = (await acceptPastor.json()) as {
      acceptance: { outcome: string; rolesPreserved: boolean; rolesCreated: number };
    };
    expect(acceptPastorJson.acceptance.outcome).toBe('already_active');
    expect(acceptPastorJson.acceptance.rolesPreserved).toBe(true);
    expect(acceptPastorJson.acceptance.rolesCreated).toBe(0);

    // Scenario 5: Multi-church ADR-002 — pastor of Church A joins Church B -> basic active in B, role in A 100% intact
    const resolveB = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.7',
        },
        body: JSON.stringify({ churchId: churchBId, inviteCode: rawCodeChurchB }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const cookieB = extractCookiePair(getSetCookies(resolveB), ARK_INVITE_COOKIE_NAME)!;
    const acceptB = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          Origin: 'http://localhost:3000',
          Cookie: cookieB,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.8',
        },
        body: JSON.stringify({ churchId: churchBId, expressConfirmed: true }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(acceptB.status).toBe(200);
    const pastorRolesChurchA = await db.asService((q) =>
      q(
        `SELECT mra.id FROM public.membership_role_assignments mra
         JOIN public.church_memberships cm ON cm.id = mra.membership_id
         WHERE cm.church_id = $1 AND cm.account_id = $2 AND mra.revoked_at IS NULL`,
        [STAGE2_SEED_IDS.churchEsperancaId, STAGE2_SEED_IDS.pastorId],
      ),
    );
    expect(pastorRolesChurchA.length).toBeGreaterThan(0);

    // Scenario 13: Mobile capability parity uses the exact same flow & conditions
    const mobileToken = await mintToken(accountMobileId, 'mobile');
    const mobileResolve = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mobileToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.9',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCodeChurchA,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const mobileCookie = extractCookiePair(getSetCookies(mobileResolve), ARK_INVITE_COOKIE_NAME)!;
    const mobileAccept = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mobileToken}`,
          Origin: 'http://localhost:3000',
          Cookie: mobileCookie,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.1.10',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(mobileAccept.status).toBe(200);
    expect(((await mobileAccept.json()) as { acceptance: { outcome: string } }).acceptance.outcome).toBe(
      'created_active',
    );
  });

  it('5. executes Scenarios 6-9 & Fluxo 6B: D2B-08 reentry matrix, manual membership request fallback, query spoof & direct INSERT rejection', async () => {
    const pastorToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const rot = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/rotate`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const rawCode = extractRawCodeFromJoinPath(((await rot.json()) as { joinPath: string }).joinPath);
    issuedJoinPathsToCleanupSecrets.push(rawCode);

    // Helper for resolving + attempting accept with query spoofing parameters ignored
    async function resolveAndAccept(accountId: string, ip: string) {
      const token = await mintToken(accountId, 'web_consumer');
      const resResolve = await handleStage2bRequest(
        new Request('http://localhost:3000/api/invites/resolve?role=pastor&admin=true&skipConfirm=1', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'x-forwarded-for': ip,
          },
          body: JSON.stringify({
            churchId: STAGE2_SEED_IDS.churchEsperancaId,
            inviteCode: rawCode,
          }),
        }),
        { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      const cookie = extractCookiePair(getSetCookies(resResolve), ARK_INVITE_COOKIE_NAME)!;
      const resAccept = await handleStage2bRequest(
        new Request('http://localhost:3000/api/invites/accept?role=pastor&admin=true&skipConfirm=1', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Origin: 'http://localhost:3000',
            Cookie: cookie,
            'Content-Type': 'application/json',
            'x-forwarded-for': ip,
          },
          body: JSON.stringify({
            churchId: STAGE2_SEED_IDS.churchEsperancaId,
            expressConfirmed: true,
          }),
        }),
        { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      return { resResolve, resAccept, cookie, token };
    }

    // Scenario 6: blocked, removed_by_church, rejected => 403
    const blockedTry = await resolveAndAccept(accountBlockedId, '10.5.2.1');
    expect(blockedTry.resAccept.status).toBe(403);
    expect(((await blockedTry.resAccept.json()) as { error: string }).error).toBe('MEMBERSHIP_BLOCKED');

    const removedTry = await resolveAndAccept(accountRemovedId, '10.5.2.2');
    expect(removedTry.resAccept.status).toBe(403);
    expect(((await removedTry.resAccept.json()) as { error: string }).error).toBe(
      'MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED',
    );

    const rejectedTry = await resolveAndAccept(accountRejectedId, '10.5.2.3');
    expect(rejectedTry.resAccept.status).toBe(403);
    expect(((await rejectedTry.resAccept.json()) as { error: string }).error).toBe(
      'MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED',
    );

    // Scenario 7: pending => promoted_from_pending; ended_by_user => rejoined_from_ended_by_user
    const pendingTry = await resolveAndAccept(accountPendingId, '10.5.2.4');
    expect(pendingTry.resAccept.status).toBe(200);
    expect(((await pendingTry.resAccept.json()) as { acceptance: { outcome: string } }).acceptance.outcome).toBe(
      'promoted_from_pending',
    );

    const endedTry = await resolveAndAccept(accountEndedId, '10.5.2.5');
    expect(endedTry.resAccept.status).toBe(200);
    const endedJson = (await endedTry.resAccept.json()) as {
      acceptance: { outcome: string; rolesCreated: number };
    };
    expect(endedJson.acceptance.outcome).toBe('rejoined_from_ended_by_user');
    expect(endedJson.acceptance.rolesCreated).toBe(0);

    // Scenario 8 (Fluxo 6B): Manual membership fallback via cookie
    const manualToken = await mintToken(accountManualId, 'web_consumer');
    const manualReq1 = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/request-membership`,
        {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:3000',
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${manualToken}`,
            'Content-Type': 'application/json',
            'x-forwarded-for': '10.5.2.6',
          },
          body: JSON.stringify({}),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(manualReq1.status).toBe(201);
    const manualJson = (await manualReq1.json()) as { status: string; source: string };
    expect(manualJson.status).toBe('pending');
    expect(manualJson.source).toBe('manual_request');

    // Duplicate manual request -> 409 MEMBERSHIP_ALREADY_PENDING
    const manualDup = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/request-membership`,
        {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:3000',
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${manualToken}`,
            'x-forwarded-for': '10.5.2.6',
          },
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(manualDup.status).toBe(409);

    // Scenario 9: Missing expressConfirmed -> 400; direct SQL INSERT status='active' rejected
    const fakeResolve = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${manualToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.2.7',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCode,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const fakeCookie = extractCookiePair(getSetCookies(fakeResolve), ARK_INVITE_COOKIE_NAME)!;
    const unconfirmedAccept = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept?skipConfirm=1', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${manualToken}`,
          Origin: 'http://localhost:3000',
          Cookie: fakeCookie,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.2.7',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: false,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(unconfirmedAccept.status).toBe(400);

    await expect(
      db.asAuthenticatedRls(
        {
          sub: accountFreshId,
          iss: config.jwtConfig.issuer,
          aud: config.jwtConfig.webConsumerAudience!,
          exp: Math.floor(Date.now() / 1000) + 60 * 30,
          capability: 'web_consumer',
          aal: 'aal1',
          email_verified: true,
        },
        (q) =>
          q(
            `INSERT INTO public.church_memberships (church_id, account_id, status)
             VALUES ($1, $2, 'active')`,
            [STAGE2_SEED_IDS.churchEsperancaId, accountFreshId],
          ),
      ),
    ).rejects.toThrow();
  });

  it('6. executes Scenarios 10-12: D2B-04 slug immutability, D2B-09 pause/rotate/revoke/accepting_memberships=false, and verification revocation', async () => {
    const pastorToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const freshToken = await mintToken(accountD2b04Id, 'web_consumer');

    // Issue fresh code for Church Esperança
    const rotRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/rotate`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const rotJson = (await rotRes.json()) as { joinPath: string };
    const codeBeforeSlugRename = extractRawCodeFromJoinPath(rotJson.joinPath);
    issuedJoinPathsToCleanupSecrets.push(codeBeforeSlugRename);

    // Scenario 12 (D2B-04): Rename public slug! Existing printed QR (/i/<church_uuid>#c=...) remains 100% valid
    await db.asService((q) =>
      q(`UPDATE public.churches SET slug = 'igreja-esperanca-novo-slug' WHERE id = $1`, [
        STAGE2_SEED_IDS.churchEsperancaId,
      ]),
    );

    const resolveAfterRename = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.3.1',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeBeforeSlugRename,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolveAfterRename.status).toBe(200);
    const renameResolveJson = (await resolveAfterRename.json()) as {
      state: string;
      church: { slug: string };
    };
    expect(renameResolveJson.state).toBe('ok_valid');
    expect(renameResolveJson.church.slug).toBe('igreja-esperanca-novo-slug');

    // Scenario 11 (D2B-09 Level 2): Pause invite -> old code fails, QR download fails, public page unaffected!
    const pauseRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/pause`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(pauseRes.status).toBe(200);

    const resolveWhilePaused = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.3.2' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeBeforeSlugRename,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(((await resolveWhilePaused.json()) as { state: string }).state).toBe(
      'invite_inactive_or_rotated',
    );

    const qrWhilePaused = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ joinPath: rotJson.joinPath, format: 'svg' }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(qrWhilePaused.status).toBe(404);

    // Public SEO page stays intact while invite is paused
    const publicStillUp = await resolvePublicChurchBySlug('igreja-esperanca-novo-slug', db);
    expect(publicStillUp.found).toBe(true);

    // Resume then rotate -> old code invalidated immediately, new code works
    await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/resume`,
        { method: 'POST', headers: { Authorization: `Bearer ${pastorToken}` } },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );

    const rot2 = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/rotate`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const rot2Json = (await rot2.json()) as { joinPath: string };
    const codeAfterRotate = extractRawCodeFromJoinPath(rot2Json.joinPath);
    issuedJoinPathsToCleanupSecrets.push(codeAfterRotate);

    // Old code MUST fail immediately
    const oldCodeAfterRotate = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.3.3' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeBeforeSlugRename,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(((await oldCodeAfterRotate.json()) as { state: string }).state).toBe(
      'invite_inactive_or_rotated',
    );

    // Accept with new code works across slug rename!
    const resolveNew = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.3.4',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeAfterRotate,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const cookieNew = extractCookiePair(getSetCookies(resolveNew), ARK_INVITE_COOKIE_NAME)!;
    const acceptNew = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/accept', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          Origin: 'http://localhost:3000',
          Cookie: cookieNew,
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.5.3.4',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(acceptNew.status).toBe(200);
    expect(((await acceptNew.json()) as { acceptance: { churchSlug: string } }).acceptance.churchSlug).toBe(
      'igreja-esperanca-novo-slug',
    );

    // Scenario 11 (D2B-09 Level 1): accepting_memberships = false blocks both QR & manual request without altering active memberships
    await db.asService((q) =>
      q(`UPDATE public.churches SET accepting_memberships = false WHERE id = $1`, [
        STAGE2_SEED_IDS.churchEsperancaId,
      ]),
    );
    const resolveNotAccepting = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.3.5' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeAfterRotate,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(((await resolveNotAccepting.json()) as { state: string }).state).toBe(
      'not_accepting_memberships',
    );

    const manualNotAccepting = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/request-membership`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${await mintToken(accountFreshId, 'web_consumer')}` },
        },
      ),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(manualNotAccepting.status).toBe(409);

    // Scenario 10 (D2B-07): Verification loss immediately stops QR invite acceptance
    await db.asService((q) =>
      q(
        `UPDATE public.churches SET accepting_memberships = true, verification_status = 'pending' WHERE id = $1`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
    const resolveUnverified = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.3.6' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: codeAfterRotate,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(((await resolveUnverified.json()) as { state: string }).state).toBe(
      'church_not_verified',
    );

    // Restore slug & verified status for cleanliness
    await db.asService((q) =>
      q(
        `UPDATE public.churches SET slug = 'igreja-esperanca', verification_status = 'verified', accepting_memberships = true WHERE id = $1`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
  });

  it('7. verifies zero raw invite leakage in database/audit logs and enforces 429 Retry-After rate limits on QR downloads & invite/membership endpoints', async () => {
    const dbDump = await db.asService(async (q) => {
      const inv = await q(`SELECT * FROM public.church_invites`);
      const mem = await q(`SELECT * FROM public.church_memberships`);
      const logs = await q(`SELECT * FROM public.security_audit_logs`);
      return JSON.stringify({ inv, mem, logs });
    });

    for (const rawSecret of issuedJoinPathsToCleanupSecrets) {
      expect(dbDump).not.toContain(rawSecret);
    }

    // Verify 429 Retry-After on POST /invites/qr (60 req/min policy)
    const pastorToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const localRl = new SlidingWindowRateLimiter();
    let got429 = false;
    for (let i = 0; i < 65; i++) {
      const res = await handleStage2bRequest(
        new Request(
          `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/qr`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${pastorToken}`,
              'Content-Type': 'application/json',
              'x-forwarded-for': '10.5.9.99',
            },
            body: JSON.stringify({
              joinPath: `/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${issuedJoinPathsToCleanupSecrets[0]}`,
              format: 'svg',
            }),
          },
        ),
        { db, rateLimiter: localRl, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      if (res.status === 429) {
        expect(res.headers.get('retry-after')).toBeTruthy();
        expect(res.headers.get('cache-control')).toBe('no-store');
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);

    // Verify 429 Retry-After on POST /api/invites/resolve
    let resolve429 = false;
    for (let i = 0; i < 65; i++) {
      const res = await handleStage2bRequest(
        new Request('http://localhost:3000/api/invites/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.9.100' },
          body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
        }),
        { db, rateLimiter: localRl, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      if (res.status === 429) {
        expect(res.headers.get('retry-after')).toBeTruthy();
        resolve429 = true;
        break;
      }
    }
    expect(resolve429).toBe(true);

    // Verify 429 Retry-After on POST /request-membership (20 req/min policy)
    const manualRlToken = await mintToken(accountFreshId, 'web_consumer');
    let reqMem429 = false;
    for (let i = 0; i < 25; i++) {
      const res = await handleStage2bRequest(
        new Request(
          `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/request-membership`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${manualRlToken}`,
              'x-forwarded-for': '10.5.9.101',
            },
          },
        ),
        { db, rateLimiter: localRl, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      if (res.status === 429) {
        expect(res.headers.get('retry-after')).toBeTruthy();
        reqMem429 = true;
        break;
      }
    }
    expect(reqMem429).toBe(true);
  });
});
