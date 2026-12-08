import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Conditional Android App Links preparation (Etapa 3).
 * Returns 404 until ARKA_STAGE3_ANDROID_PACKAGE and ARKA_STAGE3_ANDROID_SHA256 are provisioned.
 */
export async function GET(): Promise<NextResponse> {
  const packageName = process.env.ARKA_STAGE3_ANDROID_PACKAGE?.trim();
  const rawFingerprints = process.env.ARKA_STAGE3_ANDROID_SHA256?.trim();
  const enabled = process.env.ARKA_STAGE3_ENABLE_APP_LINKS !== 'false';

  const fingerprints = (rawFingerprints ?? '')
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter((item) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(item));

  if (!packageName || fingerprints.length === 0 || !enabled) {
    return NextResponse.json(
      {
        error: 'ANDROID_ASSETLINKS_NOT_CONFIGURED',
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
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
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
