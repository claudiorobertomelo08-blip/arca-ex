import type { MetadataRoute } from 'next';
import { getPublicSiteOrigin } from '../lib/seo.ts';

/**
 * robots.txt rules:
 * - Explicitly allows public editorial routes '/' and '/igrejas/' (NEVER emits Disallow: /igrejas)
 * - Blocks private, auth, invite, API, and sovereign/admin routes from crawlers.
 */
export default function robots(): MetadataRoute.Robots {
  const origin = getPublicSiteOrigin();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/igrejas/'],
        disallow: [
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
          '/sovereign/',
          '/admin/',
          '/financial/',
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
