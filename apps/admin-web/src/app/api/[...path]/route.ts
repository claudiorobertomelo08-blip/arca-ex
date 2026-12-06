import type { NextRequest } from 'next/server';
import { SlidingWindowRateLimiter } from '../../../../../../supabase/functions/_shared/security.ts';
import { getSharedStage2Db } from '../../../../../../src/server/stage2/db.ts';
import { handleStage2AdminRequest } from '../../../../../../src/server/stage2/router.ts';

const sharedRateLimiter = new SlidingWindowRateLimiter();

async function dispatch(req: NextRequest): Promise<Response> {
  const db = await getSharedStage2Db();
  return handleStage2AdminRequest(req, { db, rateLimiter: sharedRateLimiter });
}

export async function GET(req: NextRequest) {
  return dispatch(req);
}

export async function POST(req: NextRequest) {
  return dispatch(req);
}

export async function PATCH(req: NextRequest) {
  return dispatch(req);
}

export async function PUT(req: NextRequest) {
  return dispatch(req);
}

export async function DELETE(req: NextRequest) {
  return dispatch(req);
}
