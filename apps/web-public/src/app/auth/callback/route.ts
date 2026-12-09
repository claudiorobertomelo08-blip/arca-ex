import type { NextRequest } from 'next/server';
import { getPublicStage2bDb } from '../../../../../../src/server/stage2b/publicQueries.ts';
import {
  getSharedStage2bNonceStore,
  handleConsumerAuthCallbackRequest,
} from '../../../../../../src/server/stage2b/router.ts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest): Promise<Response> {
  const db = await getPublicStage2bDb();
  return handleConsumerAuthCallbackRequest(req, {
    db,
    nonceStore: getSharedStage2bNonceStore(),
  });
}
