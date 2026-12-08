import type { MetadataRoute } from 'next';
import { listVerifiedSitemapChurches } from '../../../../src/server/stage2b/publicQueries.ts';
import { getPublicSiteOrigin } from '../lib/seo.ts';

export const dynamic = 'force-dynamic';

/**
 * Dynamic sitemap.xml reading strictly from public.public_churches_sitemap_view
 * via ROLE anon (verified + deleted_at IS NULL only).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getPublicSiteOrigin();
  const verifiedChurches = await listVerifiedSitemapChurches();

  return [
    {
      url: `${origin}/`,
      changeFrequency: 'daily',
      priority: 1,
    },
    ...verifiedChurches.map((church) => ({
      url: `${origin}/igrejas/${church.slug}`,
      lastModified: new Date(church.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
