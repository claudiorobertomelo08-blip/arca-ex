import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import {
  resolvePublicChurchBySlug,
  setPublicQueriesDbResolver,
} from '../../src/server/stage2b/publicQueries.ts';
import PublicDirectoryHomePage from '../../apps/web-public/src/app/page.tsx';
import ChurchPublicPage, {
  generateMetadata as generateChurchMetadata,
} from '../../apps/web-public/src/app/igrejas/[slug]/page.tsx';
import sitemap from '../../apps/web-public/src/app/sitemap.ts';
import robots from '../../apps/web-public/src/app/robots.ts';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';
import { GET as appleAssociationGet } from '../../apps/web-public/src/app/.well-known/apple-app-site-association/route.ts';
import { GET as androidAssetLinksGet } from '../../apps/web-public/src/app/.well-known/assetlinks.json/route.ts';
import {
  GET as publicApiGet,
  POST as publicApiPost,
} from '../../apps/web-public/src/app/api/[...path]/route.ts';
import { buildChurchJsonLd } from '../../apps/web-public/src/lib/seo.ts';

function extractNotFoundDigest(error: unknown): string | null {
  if (error && typeof error === 'object' && 'digest' in error) {
    return String((error as { digest?: unknown }).digest ?? '');
  }
  return null;
}

function collectFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.next' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe('Etapa 2B — Bloco B3: Fundação apps/web-public, SSR Público, SEO, Sitemap, Robots e Isolamento Soberano', () => {
  let db: Stage2Db;

  const verifiedSlug = 'igreja-esperanca';
  const pendingSlug = 'igreja-pendente-b3';
  const rejectedSlug = 'igreja-rejeitada-b3';
  const deletedSlug = 'igreja-deletada-b3';

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    setPublicQueriesDbResolver(async () => db);

    const pendingChurchId = 'b3000000-0000-4000-8000-000000000001';
    const rejectedChurchId = 'b3000000-0000-4000-8000-000000000002';
    const deletedChurchId = 'b3000000-0000-4000-8000-000000000003';

    await db.asService(async (q) => {
      // 1. Seed a 'pending' church WITH sensitive/public fields & published content
      // to prove B3 SSR/RPC NEVER exposes contents or profile fields while pending.
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, bio,
           address_line, city, state_uf, country,
           service_schedules, public_contacts, official_links,
           accepting_memberships, verification_status
         ) VALUES (
           $1, $2, 'Comunidade Pendente B3', $3, 'Batista',
           'BIO SECRETA PENDENTE NAO DEVE VAZAR NO SSR',
           'Rua Oculta Pending, 999', 'Curitiba', 'PR', 'BR',
           '[{"day":"Domingo","time":"19h00","label":"Culto Pendente Secreto"}]'::jsonb,
           '{"email":"segredo-pending@igreja.test","phone":"+55 41 99999-0000"}'::jsonb,
           '["https://pending-secreto.example.org"]'::jsonb,
           true, 'pending'
         )
         ON CONFLICT (id) DO NOTHING`,
        [pendingChurchId, STAGE2_SEED_IDS.pastorId, pendingSlug],
      );

      await q(
        `INSERT INTO public.church_contents (
           id, church_id, content_type, title, body, is_published, published_at, author_account_id
         ) VALUES (
           'b3100000-0000-4000-8000-000000000001',
           $1, 'notice', 'Aviso Publicado Secreto Pendente B3',
           'Corpo secreto que nao deve aparecer enquanto pendente',
           true, now(), $2
         )`,
        [pendingChurchId, STAGE2_SEED_IDS.pastorId],
      );

      // 2. Seed a 'rejected' church
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, bio,
           verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Igreja Rejeitada B3', $3, 'Bio Rejeitada B3',
           'rejected', $4, now()
         )
         ON CONFLICT (id) DO NOTHING`,
        [rejectedChurchId, STAGE2_SEED_IDS.pastorId, rejectedSlug, STAGE2_SEED_IDS.sovereignId],
      );

      // 3. Seed a verified but soft-deleted church (deleted_at IS NOT NULL)
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, bio,
           verification_status, verified_by_account_id, verified_at, deleted_at
         ) VALUES (
           $1, $2, 'Igreja Deletada B3', $3, 'Bio Deletada B3',
           'verified', $4, now(), now()
         )
         ON CONFLICT (id) DO NOTHING`,
        [deletedChurchId, STAGE2_SEED_IDS.pastorId, deletedSlug, STAGE2_SEED_IDS.sovereignId],
      );

      // 4. Ensure verified seeded church has at least one published non-video content
      await q(
        `INSERT INTO public.church_contents (
           id, church_id, content_type, title, body, is_published, published_at, author_account_id
         ) VALUES (
           'b3200000-0000-4000-8000-000000000001',
           $1, 'notice', 'Culto de Oração Semanal',
           'Toda quarta-feira às 20h na sede institucional.',
           true, now(), $2
         )
         ON CONFLICT (id) DO NOTHING`,
        [STAGE2_SEED_IDS.churchEsperancaId, STAGE2_SEED_IDS.pastorId],
      );
    });
  });

  afterAll(async () => {
    setPublicQueriesDbResolver(null);
    await db.close();
  });

  it('renders SSR HTML 200, indexable SEO metadata, canonical URL, and Schema.org/Church JSON-LD (zero metrics/PII) for VERIFIED church', async () => {
    const resolved = await resolvePublicChurchBySlug(verifiedSlug, db);
    expect(resolved.found).toBe(true);
    expect(resolved.church?.verificationStatus).toBe('verified');

    const meta = await generateChurchMetadata({ params: Promise.resolve({ slug: verifiedSlug }) });
    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.alternates?.canonical).toMatch(/\/igrejas\/igreja-esperanca$/);
    expect(String(meta.title)).toContain('Esperança');
    expect(meta.openGraph?.url).toMatch(/\/igrejas\/igreja-esperanca$/);
    expect(meta.twitter).toBeDefined();

    const jsonLd = buildChurchJsonLd(resolved);
    expect(jsonLd).not.toBeNull();
    expect(jsonLd?.['@type']).toBe('Church');
    expect(jsonLd?.name).toBe('Igreja Evangélica Esperança');
    const serializedJsonLd = JSON.stringify(jsonLd);
    expect(serializedJsonLd).not.toMatch(/memberCount|interactionStatistic|followerCount|founder_account_id|soberano@/i);

    const element = await ChurchPublicPage({ params: Promise.resolve({ slug: verifiedSlug }) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Igreja Evangélica Esperança');
    expect(html).toContain('Culto de Oração Semanal');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('"@type":"Church"');
    // B3 negative scope: zero QR generator/invite CTA buttons and zero member metrics
    expect(html).not.toMatch(/QR Code|Gerar QR|Aceitar Convite|\/i\/[0-9a-f-]{36}/i);
    expect(html).not.toMatch(/\b\d+\s+membros\b/i);
  });

  it('renders PENDING church with noindex, nofollow, verification notice, minimal identification, ZERO contents, ZERO profile details, and ZERO QR buttons', async () => {
    const meta = await generateChurchMetadata({ params: Promise.resolve({ slug: pendingSlug }) });
    expect(meta.robots).toMatchObject({ index: false, follow: false });
    expect(meta.alternates?.canonical).toBeUndefined();
    expect(String(meta.title)).toContain('Comunidade Pendente B3');

    const element = await ChurchPublicPage({ params: Promise.resolve({ slug: pendingSlug }) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Comunidade Pendente B3');
    expect(html).toContain(`@${pendingSlug}`);
    expect(html).toContain('Cadastro em verificação institucional');

    // Strict D2B-02 leakage assertions:
    expect(html).not.toContain('BIO SECRETA PENDENTE');
    expect(html).not.toContain('Rua Oculta Pending');
    expect(html).not.toContain('Culto Pendente Secreto');
    expect(html).not.toContain('segredo-pending@igreja.test');
    expect(html).not.toContain('Aviso Publicado Secreto Pendente B3');
    expect(html).not.toContain('application/ld+json');
    expect(html).not.toMatch(/Gerar QR|Aceitar Convite|\/i\/|Escaneie o QR/i);
  });

  it('triggers Next.js notFound() (404) and noindex metadata with zero leakage for REJECTED, SOFT-DELETED, and nonexistent slugs', async () => {
    for (const blockedSlug of [rejectedSlug, deletedSlug, 'nao-existe-em-lugar-algum', '../evil']) {
      const meta = await generateChurchMetadata({ params: Promise.resolve({ slug: blockedSlug }) });
      expect(meta.robots).toMatchObject({ index: false, follow: false });
      expect(String(meta.title)).not.toContain('Rejeitada');
      expect(String(meta.title)).not.toContain('Deletada');

      let caught: unknown = null;
      try {
        await ChurchPublicPage({ params: Promise.resolve({ slug: blockedSlug }) });
      } catch (err) {
        caught = err;
      }
      expect(extractNotFoundDigest(caught)).toContain('NEXT_HTTP_ERROR_FALLBACK;404');
    }
  });

  it('includes strictly VERIFIED non-deleted churches in sitemap.xml and public directory SSR', async () => {
    const entries = await sitemap();
    const urls = entries.map((item) => item.url);

    expect(urls.some((u) => u.endsWith(`/igrejas/${verifiedSlug}`))).toBe(true);
    expect(urls.some((u) => u.includes(pendingSlug))).toBe(false);
    expect(urls.some((u) => u.includes(rejectedSlug))).toBe(false);
    expect(urls.some((u) => u.includes(deletedSlug))).toBe(false);

    const homeHtml = renderToStaticMarkup(await PublicDirectoryHomePage());
    expect(homeHtml).toContain('Igreja Evangélica Esperança');
    expect(homeHtml).not.toContain('Comunidade Pendente B3');
    expect(homeHtml).not.toContain('Igreja Rejeitada B3');
    expect(homeHtml).not.toContain('Igreja Deletada B3');
    expect(homeHtml).not.toMatch(/QR Code|Gerar QR/i);
  });

  it('generates robots.txt allowing /igrejas/ (never Disallow: /igrejas) and protecting auth, invite, API, and sovereign paths', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const primary = rules[0];

    const allowed = Array.isArray(primary.allow) ? primary.allow : [primary.allow];
    const disallowed = Array.isArray(primary.disallow) ? primary.disallow : [primary.disallow];

    expect(allowed).toContain('/');
    expect(allowed).toContain('/igrejas/');
    expect(disallowed).not.toContain('/igrejas');
    expect(disallowed).not.toContain('/igrejas/');

    for (const protectedPath of [
      '/api/',
      '/entrar',
      '/cadastro',
      '/recuperar-acesso',
      '/auth/',
      '/i/',
      '/convite/',
      '/minha-conta/',
      '/igreja/',
      '/soberano/',
      '/admin/',
    ]) {
      expect(disallowed).toContain(protectedPath);
    }

    expect(String(config.sitemap)).toMatch(/\/sitemap\.xml$/);
  });

  it('blocks /soberano*, /api/sovereign/*, /admin*, /api/admin/*, /financial* (403) and negative scope (404) in apps/web-public middleware', async () => {
    for (const blockedSovereign of [
      '/soberano',
      '/soberano/igrejas',
      '/api/sovereign/churches',
      '/admin',
      '/api/admin/users',
      '/financial/ledger',
      '/api/financial/export',
    ]) {
      const res = await webPublicMiddleware(
        new NextRequest(`http://localhost:3000${blockedSovereign}`),
      );
      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }

    for (const outOfScope of ['/videos', '/bunny/upload', '/analytics', '/orbital', '/ia-ex', '/radio']) {
      const res = await webPublicMiddleware(
        new NextRequest(`http://localhost:3000${outOfScope}`),
      );
      expect(res.status).toBe(404);
    }

    const inviteRes = await webPublicMiddleware(
      new NextRequest('http://localhost:3000/i/22222222-2222-4222-8222-222222222201'),
    );
    expect(inviteRes.status).toBe(200);
    expect(inviteRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(inviteRes.headers.get('cache-control')).toBe('no-store');
    expect(inviteRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    const publicChurchRes = await webPublicMiddleware(
      new NextRequest('http://localhost:3000/igrejas/igreja-esperanca'),
    );
    expect(publicChurchRes.status).toBe(200);
    expect(publicChurchRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(publicChurchRes.headers.get('x-robots-tag')).toBeNull();

    // Even hitting apps/web-public/src/app/api/[...path]/route.ts directly must reject admin/sovereign paths
    const directAdminApi = await publicApiGet(
      new NextRequest('http://localhost:3000/api/admin/users'),
    );
    expect(directAdminApi.status).toBe(403);

    const directSovereignApi = await publicApiPost(
      new NextRequest('http://localhost:3000/api/sovereign/churches', { method: 'POST' }),
    );
    expect(directSovereignApi.status).toBe(403);
  });

  it('returns 404 on /.well-known/* until Stage 3 credentials are set, and valid scoped JSON when enabled', async () => {
    const prevIos = process.env.ARKA_STAGE3_IOS_APP_ID;
    const prevPkg = process.env.ARKA_STAGE3_ANDROID_PACKAGE;
    const prevSha = process.env.ARKA_STAGE3_ANDROID_SHA256;
    const prevEnable = process.env.ARKA_STAGE3_ENABLE_APP_LINKS;

    try {
      delete process.env.ARKA_STAGE3_IOS_APP_ID;
      delete process.env.ARKA_STAGE3_ANDROID_PACKAGE;
      delete process.env.ARKA_STAGE3_ANDROID_SHA256;
      process.env.ARKA_STAGE3_ENABLE_APP_LINKS = 'false';

      const apple404 = await appleAssociationGet();
      const android404 = await androidAssetLinksGet();
      expect(apple404.status).toBe(404);
      expect(android404.status).toBe(404);

      process.env.ARKA_STAGE3_ENABLE_APP_LINKS = 'true';
      process.env.ARKA_STAGE3_IOS_APP_ID = 'ABCDE12345.org.arkaex.app';
      process.env.ARKA_STAGE3_ANDROID_PACKAGE = 'org.arkaex.app';
      process.env.ARKA_STAGE3_ANDROID_SHA256 =
        'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';

      const apple200 = await appleAssociationGet();
      expect(apple200.status).toBe(200);
      const appleBody = await apple200.json();
      expect(appleBody.applinks.details[0].appIDs).toEqual(['ABCDE12345.org.arkaex.app']);
      expect(JSON.stringify(appleBody)).toContain('/igrejas/*');
      expect(JSON.stringify(appleBody)).toContain('/admin/*');

      const android200 = await androidAssetLinksGet();
      expect(android200.status).toBe(200);
      const androidBody = await android200.json();
      expect(androidBody[0].target.package_name).toBe('org.arkaex.app');
    } finally {
      if (prevIos === undefined) delete process.env.ARKA_STAGE3_IOS_APP_ID;
      else process.env.ARKA_STAGE3_IOS_APP_ID = prevIos;
      if (prevPkg === undefined) delete process.env.ARKA_STAGE3_ANDROID_PACKAGE;
      else process.env.ARKA_STAGE3_ANDROID_PACKAGE = prevPkg;
      if (prevSha === undefined) delete process.env.ARKA_STAGE3_ANDROID_SHA256;
      else process.env.ARKA_STAGE3_ANDROID_SHA256 = prevSha;
      if (prevEnable === undefined) delete process.env.ARKA_STAGE3_ENABLE_APP_LINKS;
      else process.env.ARKA_STAGE3_ENABLE_APP_LINKS = prevEnable;
    }
  });

  it('maintains strict physical separation (Estrutura 1A) with zero admin-web imports or unapproved B5/B6/B7 surfaces', () => {
    const webPublicRoot = path.resolve(process.cwd(), 'apps/web-public');
    const files = collectFilesRecursive(webPublicRoot);
    const relativeFiles = files.map((f) => path.relative(webPublicRoot, f).replace(/\\/g, '/'));

    // Strictly forbidden outside authorized B3/B4 scope (no B5 invites/QR, B6 dashboard, or B7 PWA files):
    expect(relativeFiles.some((f) => /(^|\/)(sw\.js|manifest\.ts|offline\.html)$/.test(f))).toBe(false);
    expect(relativeFiles.some((f) => /(minha-conta|\/i\/\[|\/convite\/\[|\/igreja\/\[)/.test(f))).toBe(false);

    for (const file of files) {
      if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
      const source = fs.readFileSync(file, 'utf8');
      expect(source).not.toContain('admin-web');
      expect(source).not.toContain('handleStage2AdminRequest');
      expect(source).not.toContain('asServiceRole');
    }
  });
});
