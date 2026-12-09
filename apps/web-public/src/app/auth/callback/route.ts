import { NextResponse, type NextRequest } from 'next/server';
import { resolveConsumerAuthRuntime } from '../../../../../../src/server/stage2b/authConsumerAdapter.ts';
import { getPublicStage2bDb } from '../../../../../../src/server/stage2b/publicQueries.ts';
import {
  getSharedStage2bNonceStore,
  handleConsumerAuthCallbackRequest,
} from '../../../../../../src/server/stage2b/router.ts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest): Promise<Response> {
  const runtime = resolveConsumerAuthRuntime();
  if (runtime.sandboxForbiddenInProduction) {
    return NextResponse.json(
      { error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const db = await getPublicStage2bDb();
  return handleConsumerAuthCallbackRequest(req, {
    db,
    nonceStore: getSharedStage2bNonceStore(),
    consumerAuthMode: runtime.mode,
    preferRemoteGoTrue: runtime.mode === 'supabase_gotrue',
  });
}
