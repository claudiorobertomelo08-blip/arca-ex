import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Conditional Universal Links preparation (Etapa 3).
 * Returns 404 until ARKA_STAGE3_IOS_APP_ID is explicitly provisioned in Etapa 3.
 */
export async function GET(): Promise<NextResponse> {
  const appId = process.env.ARKA_STAGE3_IOS_APP_ID?.trim();
  const enabled = process.env.ARKA_STAGE3_ENABLE_APP_LINKS !== 'false';

  if (!appId || !enabled) {
    return NextResponse.json(
      {
        error: 'APPLE_APP_SITE_ASSOCIATION_NOT_CONFIGURED',
        stage: 'stage3_pending',
      },
      {
        status: 404,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  }

  return NextResponse.json(
    {
      applinks: {
        apps: [],
        details: [
          {
            appIDs: [appId],
            components: [
              { '/': '/admin/*', exclude: true },
              { '/': '/soberano/*', exclude: true },
              { '/': '/sovereign/*', exclude: true },
              { '/': '/api/*', exclude: true },
              { '/': '/igrejas/*' },
              { '/': '/i/*' },
              { '/': '/convite/*' },
            ],
          },
        ],
      },
    },
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}
