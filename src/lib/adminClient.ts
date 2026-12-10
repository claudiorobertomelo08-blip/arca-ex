// ============================================================================
// ARKA EX — Stage 2 Typed HTTP Admin Client
// Keeps session bearer token strictly in JavaScript memory (no localStorage).
// ============================================================================

import type {
  AdminSession,
  AuthStatusResponse,
  ChurchContentItem,
  ChurchMembershipRow,
  ChurchMinistry,
  ChurchPermissions,
  ChurchProfile,
  ChurchRole,
  ChurchRolePermission,
  ChurchUnit,
  MembershipRoleAssignment,
  ModerationAuditItem,
  ModerationReportItem,
  PrayerRequestItem,
  PrayerResponseItem,
  SecurityAuditLogItem,
  SovereignArtistItem,
  SovereignChurchItem,
  SovereignOperationalCounters,
} from '../types/stage2';
import type { ChurchInviteSummary } from '../types/stage2b';

export interface InviteQrAssetsPayload {
  joinUrl: string;
  svg: string;
  pngDataUrl: string;
  svgFilename: string;
  pngFilename: string;
}

export interface ManageInviteResponse {
  invite: Record<string, unknown>;
  churchSlug?: string;
  joinPath?: string;
  qrAssets?: InviteQrAssetsPayload;
}

export class AdminApiError extends Error {
  status: number;
  code: string;
  retryAfter?: string | null;

  constructor(status: number, code: string, message: string, retryAfter?: string | null) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = typeof payload?.error === 'string' ? payload.error : `HTTP_${res.status}`;
    const message =
      typeof payload?.message === 'string'
        ? payload.message
        : `Falha na requisição (${code})`;
    throw new AdminApiError(res.status, code, message, res.headers.get('Retry-After'));
  }

  return payload as T;
}

export const adminClient = {
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),

  claimBootstrap: (passcode: string) =>
    apiRequest<{ ok: boolean; bootstrapClaimed: boolean }>('/api/auth/bootstrap-claim', {
      method: 'POST',
      body: { passcode },
    }),

  login: (email: string, password: string) =>
    apiRequest<{
      token: string;
      account: {
        id: string;
        email: string;
        isSovereignAdmin: boolean;
        totpEnrolled: boolean;
        aal: 'aal1' | 'aal2';
      };
    }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    }),

  getSession: (token: string) =>
    apiRequest<AdminSession>('/api/auth/session', { token }),

  enrollTotp: (token: string) =>
    apiRequest<{
      alreadyEnrolled: boolean;
      secretBase32: string | null;
      otpauthUri: string | null;
    }>('/api/auth/mfa/enroll', { method: 'POST', token }),

  verifyTotp: (token: string, code: string) =>
    apiRequest<{ token: string; aal: 'aal2'; totpEnrolled: boolean }>('/api/auth/mfa/verify', {
      method: 'POST',
      token,
      body: { code },
    }),

  // Church Admin Panel
  getChurchOverview: (token: string, churchId: string) =>
    apiRequest<{ church: ChurchProfile; permissions: ChurchPermissions }>(
      `/api/admin/churches/${churchId}/overview`,
      { token },
    ),

  updateChurchProfile: (
    token: string,
    churchId: string,
    data: Partial<
      Pick<
        ChurchProfile,
        'name' | 'denomination' | 'bio' | 'address_line' | 'city' | 'state_uf' | 'accepting_memberships'
      >
    >,
  ) =>
    apiRequest<{ church: ChurchProfile }>(`/api/admin/churches/${churchId}/profile`, {
      method: 'PATCH',
      token,
      body: data,
    }),

  getMemberships: (token: string, churchId: string) =>
    apiRequest<{ memberships: ChurchMembershipRow[] }>(
      `/api/admin/churches/${churchId}/memberships`,
      { token },
    ),

  decideMembership: (
    token: string,
    churchId: string,
    membershipId: string,
    decision: 'active' | 'rejected' | 'removed_by_church' | 'blocked',
  ) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/churches/${churchId}/memberships/${membershipId}/decide`,
      { method: 'POST', token, body: { decision } },
    ),

  revokeMembershipOrRole: (
    token: string,
    churchId: string,
    membershipId: string,
    payload: { role_id?: string | null; reason?: string },
  ) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/churches/${churchId}/memberships/${membershipId}/revoke`,
      { method: 'POST', token, body: payload },
    ),

  getGovernance: (token: string, churchId: string) =>
    apiRequest<{
      units: ChurchUnit[];
      ministries: ChurchMinistry[];
      roles: ChurchRole[];
      permissions: ChurchRolePermission[];
      assignments: MembershipRoleAssignment[];
    }>(`/api/admin/churches/${churchId}/governance`, { token }),

  createUnit: (token: string, churchId: string, payload: { name: string; is_headquarters?: boolean }) =>
    apiRequest<{ unit: ChurchUnit }>(`/api/admin/churches/${churchId}/units`, {
      method: 'POST',
      token,
      body: payload,
    }),

  createMinistry: (token: string, churchId: string, payload: { name: string; unit_id?: string | null }) =>
    apiRequest<{ ministry: ChurchMinistry }>(`/api/admin/churches/${churchId}/ministries`, {
      method: 'POST',
      token,
      body: payload,
    }),

  createRole: (
    token: string,
    churchId: string,
    payload: {
      code: string;
      name: string;
      resource_code?: string;
      permission_code?: string;
      action_code?: string;
      allowed_data_tier?: string;
    },
  ) =>
    apiRequest<{ role: ChurchRole }>(`/api/admin/churches/${churchId}/roles`, {
      method: 'POST',
      token,
      body: payload,
    }),

  createAssignment: (
    token: string,
    churchId: string,
    payload: {
      membership_id: string;
      role_id: string;
      unit_id?: string | null;
      ministry_id?: string | null;
      scope_type: string;
      context_type: string;
      valid_until?: string | null;
    },
  ) =>
    apiRequest<{ assignment: MembershipRoleAssignment }>(
      `/api/admin/churches/${churchId}/assignments`,
      { method: 'POST', token, body: payload },
    ),

  getContents: (token: string, churchId: string) =>
    apiRequest<{ contents: ChurchContentItem[] }>(`/api/admin/churches/${churchId}/contents`, {
      token,
    }),

  createContent: (
    token: string,
    churchId: string,
    payload: {
      content_type: 'text' | 'notice' | 'photo' | 'gallery';
      title: string;
      body: string;
      unit_id?: string | null;
      ministry_id?: string | null;
    },
  ) =>
    apiRequest<{ content: ChurchContentItem }>(`/api/admin/churches/${churchId}/contents`, {
      method: 'POST',
      token,
      body: payload,
    }),

  getPrayers: (token: string, churchId: string) =>
    apiRequest<{ requests: PrayerRequestItem[]; responses: PrayerResponseItem[] }>(
      `/api/admin/churches/${churchId}/prayers`,
      { token },
    ),

  respondPrayer: (token: string, churchId: string, prayerId: string, response_text: string) =>
    apiRequest<{ ok: boolean; responseId: string }>(
      `/api/admin/churches/${churchId}/prayers/${prayerId}/respond`,
      { method: 'POST', token, body: { response_text } },
    ),

  // Institutional QR & Invites (Bloco B5)
  getChurchInvites: (token: string, churchId: string) =>
    apiRequest<{ invites: ChurchInviteSummary[] }>(
      `/api/admin/churches/${churchId}/invites`,
      { token },
    ),

  manageChurchInvite: (
    token: string,
    churchId: string,
    action: 'activate' | 'pause' | 'resume' | 'rotate' | 'revoke',
    payload: { confirmManager?: boolean; publicOrigin?: string } = {},
  ) =>
    apiRequest<ManageInviteResponse>(`/api/admin/churches/${churchId}/invites/${action}`, {
      method: 'POST',
      token,
      body: payload,
    }),

  downloadChurchQrBlob: async (
    token: string,
    churchId: string,
    joinPath: string,
    format: 'svg' | 'png',
    publicOrigin?: string,
  ): Promise<{ blob: Blob; filename: string }> => {
    const res = await fetch(`/api/admin/churches/${churchId}/invites/qr`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify({ joinPath, format, publicOrigin }),
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      const code = typeof payload?.error === 'string' ? payload.error : `HTTP_${res.status}`;
      const message =
        typeof payload?.message === 'string'
          ? payload.message
          : `Falha ao baixar QR Code (${code})`;
      throw new AdminApiError(res.status, code, message, res.headers.get('Retry-After'));
    }

    const disposition = res.headers.get('Content-Disposition') || '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match?.[1] ?? `church-qr.${format}`;
    const blob = await res.blob();
    return { blob, filename };
  },

  // Sovereign Admin Panel (web_admin + aal2)
  getSovereignCounters: (token: string) =>
    apiRequest<{ counters: SovereignOperationalCounters; policyNotice: string }>(
      '/api/sovereign/counters',
      { token },
    ),

  getSovereignChurches: (token: string) =>
    apiRequest<{ churches: SovereignChurchItem[] }>('/api/sovereign/churches', { token }),

  verifyChurch: (
    token: string,
    churchId: string,
    verification_status: 'pending' | 'verified' | 'rejected',
    notes?: string,
  ) =>
    apiRequest<{ ok: boolean }>(`/api/sovereign/churches/${churchId}/verify`, {
      method: 'POST',
      token,
      body: { verification_status, notes },
    }),

  getSovereignArtists: (token: string) =>
    apiRequest<{ artists: SovereignArtistItem[] }>('/api/sovereign/artists', { token }),

  reviewArtist: (
    token: string,
    artistId: string,
    payload: {
      operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
      verification_status: 'pending' | 'verified' | 'rejected';
      notes?: string;
    },
  ) =>
    apiRequest<{ ok: boolean }>(`/api/sovereign/artists/${artistId}/review`, {
      method: 'POST',
      token,
      body: payload,
    }),

  getModerationReports: (token: string) =>
    apiRequest<{
      reports: ModerationReportItem[];
      audit: ModerationAuditItem[];
      operationalTargetsNotice: string;
    }>('/api/sovereign/moderation/reports', { token }),

  decideModerationReport: (
    token: string,
    reportId: string,
    payload: {
      action_type: string;
      next_status: string;
      notes?: string;
    },
  ) =>
    apiRequest<{ ok: boolean }>(`/api/sovereign/moderation/reports/${reportId}/decide`, {
      method: 'POST',
      token,
      body: payload,
    }),

  getAuditLogs: (token: string) =>
    apiRequest<{ logs: SecurityAuditLogItem[] }>('/api/sovereign/audit-logs', { token }),
};
