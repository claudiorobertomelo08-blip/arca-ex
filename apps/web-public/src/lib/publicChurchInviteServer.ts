// ============================================================================
// ARKA EX — Server Helper for Public Invite Entry Routes (/i/[churchId] & /convite/[inviteRef])
// Executes strictly via ROLE anon projection on public_churches_directory_view.
// Zero PII, zero service_role leakage, hides rejected/deleted churches cleanly.
// ============================================================================

import type { Stage2Db } from '../../../../src/server/stage2/db.ts';
import { getPublicStage2bDb } from '../../../../src/server/stage2b/publicQueries.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PublicInviteChurchSummary {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  logoUrl: string | null;
  city: string | null;
  stateUf: string | null;
  acceptingMemberships: boolean;
  verificationStatus: 'verified' | 'pending';
}

export async function resolvePublicChurchSummaryById(
  churchId: string,
  dbOverride?: Stage2Db,
): Promise<{ found: boolean; church: PublicInviteChurchSummary | null }> {
  const cleanId = typeof churchId === 'string' ? churchId.trim().toLowerCase() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { found: false, church: null };
  }

  const db = await getPublicStage2bDb(dbOverride);
  const rows = await db.asAnon((q) =>
    q<{
      id: string;
      slug: string;
      name: string;
      denomination: string | null;
      logo_url: string | null;
      city: string | null;
      state_uf: string | null;
      accepting_memberships: boolean;
      verification_status: string;
    }>(
      `SELECT id::text, slug, name, denomination, logo_url, city, state_uf,
              accepting_memberships, verification_status::text
       FROM public.public_churches_directory_view
       WHERE id = $1::uuid
       LIMIT 1`,
      [cleanId],
    ),
  );

  const row = rows[0];
  if (row) {
    const verificationStatus = row.verification_status === 'verified' ? 'verified' : 'pending';
    return {
      found: true,
      church: {
        id: row.id,
        slug: row.slug,
        name: row.name,
        denomination: row.denomination,
        logoUrl: row.logo_url,
        city: row.city,
        stateUf: row.state_uf,
        acceptingMemberships: Boolean(row.accepting_memberships),
        verificationStatus,
      },
    };
  }

  // Pending churches are intentionally excluded from public_churches_directory_view (D2B-02),
  // so direct /i/<uuid> lookup uses the SECURITY DEFINER RPC as ROLE anon to render the
  // neutral D2B-07 verification-pending state without exposing any profile/content/invite.
  const rpcRows = await db.asAnon((q) =>
    q<{ res: { church: Record<string, unknown> | null } }>(
      `SELECT public.resolve_public_church_invite($1::uuid, $2::text) AS res`,
      [cleanId, '0'.repeat(64)],
    ),
  );
  const rpcChurch = rpcRows[0]?.res?.church;
  if (!rpcChurch || typeof rpcChurch !== 'object') {
    return { found: false, church: null };
  }

  return {
    found: true,
    church: {
      id: String(rpcChurch.id ?? cleanId),
      slug: String(rpcChurch.slug ?? ''),
      name: String(rpcChurch.name ?? ''),
      denomination: typeof rpcChurch.denomination === 'string' ? rpcChurch.denomination : null,
      logoUrl: typeof rpcChurch.logoUrl === 'string' ? rpcChurch.logoUrl : null,
      city: typeof rpcChurch.city === 'string' ? rpcChurch.city : null,
      stateUf: typeof rpcChurch.stateUf === 'string' ? rpcChurch.stateUf : null,
      acceptingMemberships: Boolean(rpcChurch.acceptingMemberships),
      verificationStatus: rpcChurch.verificationStatus === 'verified' ? 'verified' : 'pending',
    },
  };
}
