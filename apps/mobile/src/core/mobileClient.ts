// ============================================================================
// ARKA EX — Expo Mobile Typed Client SDK (Etapa 3)
// Reuses Stage 2B API contracts (/api/churches/*, /api/consumer/*, /api/invites/*,
// /api/auth/consumer/*) and consumes Stage 3 consumer extensions (/api/stage3/*).
// Enforces:
//   - Bearer token ONLY with capability 'mobile' (clientChannel: 'mobile')
//   - Always sends active 'x-church-context' for ADR-002 real-time validation
//   - Immediately clears active church context on 403 revocation responses
//   - Full ephemeral cache purge on logout
// ============================================================================

import type {
  AcceptInviteResult,
  ResolveInviteResponse,
} from '../../../../src/types/stage2b.ts';
import type {
  NonVideoModerationTargetType,
  NonVideoPortfolioType,
  Stage3AccountProfileDto,
  Stage3ArtistPortfolioItemDto,
  Stage3ArtistProfileDto,
  Stage3ChurchDetailDto,
  Stage3ModerationReportDto,
  Stage3NotificationDto,
  Stage3SearchFilter,
  Stage3SearchResponse,
  Stage3UserBlockDto,
} from '../../../../src/types/stage3.ts';
import { EphemeralMobileCache } from './ephemeralCache.ts';

export type FetchLike = (input: Request) => Promise<Response>;

export interface MobileClientOptions {
  baseOrigin?: string;
  fetchImpl?: FetchLike;
  cache?: EphemeralMobileCache;
}

export interface MobileApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  message?: string | null;
  retryAfterSeconds?: number;
}

export interface MobileConsumerAuthResponse {
  ok: boolean;
  mode?: 'isolated_pglite' | 'supabase_gotrue';
  outcome:
    | 'authenticated'
    | 'verification_required'
    | 'redirect_required'
    | 'accepted'
    | 'error';
  message: string;
  error?: string;
  capability?: 'mobile';
  accessToken?: string;
  expiresInSeconds?: number;
  sandboxVerificationCode?: string;
  authorizeUrl?: string;
  sandboxSimulation?: boolean;
  account?: {
    id: string;
    personRef: string;
    email: string;
    status: string;
    authProviders: Array<'email' | 'google'>;
    emailVerified: boolean;
    displayName: string;
  };
}

export interface MobileConsumerSessionResponse {
  authenticated: boolean;
  capability?: string;
  aud?: string;
  aal?: string;
  error?: string;
  account?: {
    id: string;
    personRef: string;
    status: string;
    authProviders: Array<'email' | 'google'>;
  };
}

export interface MobileChurchMembershipItem {
  id: string;
  church_id: string;
  church_slug: string;
  church_name: string;
  church_denomination: string | null;
  church_city: string | null;
  church_state_uf: string | null;
  verification_status: string;
  accepting_memberships: boolean;
  status: string;
  membership_source: string;
  requested_at: string;
  decided_at: string | null;
  ended_at: string | null;
  can_manage_church: boolean;
}

export interface MobileAccountHubPayload {
  account: {
    id: string;
    displayName: string;
    capability: string;
  };
  activeContextChurchId: string | null;
  memberships: MobileChurchMembershipItem[];
  followedChurches: Array<{
    follow_id: string;
    church_id: string;
    slug: string;
    name: string;
    denomination: string | null;
    city: string | null;
    state_uf: string | null;
    verification_status: string;
    accepting_memberships: boolean;
    followed_at: string;
  }>;
  verifiedDirectory: Array<{
    id: string;
    slug: string;
    name: string;
    denomination: string | null;
    city: string | null;
    state_uf: string | null;
    accepting_memberships: boolean;
  }>;
  contextContents: Array<{
    id: string;
    content_type: string;
    title: string;
    body: string | null;
    published_at: string | null;
  }>;
  contextPrayers: Array<{
    id: string;
    church_id: string;
    requester_account_id: string;
    visibility_level: string;
    status: string;
    title: string;
    body: string;
    created_at: string;
    is_own: boolean;
    responses: Array<{
      id: string;
      response_text: string;
      created_at: string;
      responder_name: string;
    }>;
  }>;
}

export class ArkaMobileClient {
  private readonly baseOrigin: string;
  private readonly fetchImpl: FetchLike;
  private readonly cache: EphemeralMobileCache;
  private accessToken: string | null = null;
  private activeChurchId: string | null = null;

  constructor(options: MobileClientOptions = {}) {
    this.baseOrigin = (options.baseOrigin ?? 'https://arkaex.com.br').replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? ((req) => fetch(req));
    this.cache = options.cache ?? new EphemeralMobileCache();
  }

  setSession(accessToken: string | null, activeChurchId: string | null = null): void {
    this.accessToken = accessToken;
    this.activeChurchId = activeChurchId;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setActiveChurchContext(churchId: string | null): void {
    this.activeChurchId = churchId;
  }

  getActiveChurchContext(): string | null {
    return this.activeChurchId;
  }

  getCache(): EphemeralMobileCache {
    return this.cache;
  }

  logout(): void {
    this.accessToken = null;
    this.activeChurchId = null;
    this.cache.purgeAllOnLogout();
  }

  private async requestJson<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      churchContextId?: string | null;
      requireAuth?: boolean;
    } = {},
  ): Promise<MobileApiResult<T>> {
    const headers = new Headers();
    if (this.accessToken) {
      headers.set('authorization', `Bearer ${this.accessToken}`);
    }
    const ctxChurch = init.churchContextId !== undefined ? init.churchContextId : this.activeChurchId;
    if (ctxChurch) {
      headers.set('x-church-context', ctxChurch);
    }
    let bodyText: string | undefined;
    if (init.body !== undefined) {
      headers.set('content-type', 'application/json');
      bodyText = JSON.stringify(init.body);
    }

    const req = new Request(`${this.baseOrigin}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: bodyText,
      credentials: 'omit',
    });
    const res = await this.fetchImpl(req);
    const parsed = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | { error?: string; message?: string }
      | null;

    if (res.status === 403 && parsed && typeof parsed === 'object' && 'error' in parsed) {
      if (
        parsed.error === 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED' ||
        parsed.error === 'FORBIDDEN_CHURCH_CONTEXT_MISMATCH'
      ) {
        this.activeChurchId = null;
      }
    }

    const retryHeader = res.headers.get('retry-after');
    return {
      ok: res.ok,
      status: res.status,
      data: res.ok ? (parsed as T) : null,
      error: !res.ok && parsed && typeof parsed === 'object' ? (parsed.error ?? `HTTP_${res.status}`) : null,
      message: parsed && typeof parsed === 'object' && typeof parsed.message === 'string' ? parsed.message : null,
      retryAfterSeconds: retryHeader ? Number.parseInt(retryHeader, 10) : undefined,
    };
  }

  // --- Consumer Auth (capability: 'mobile' via clientChannel: 'mobile') ---
  async getConsumerSession(): Promise<MobileApiResult<MobileConsumerSessionResponse>> {
    return this.requestJson<MobileConsumerSessionResponse>('/api/auth/consumer/session');
  }

  async signupConsumer(payload: {
    email: string;
    password: string;
    displayName?: string;
    requireEmailVerification?: boolean;
    churchId?: string;
    churchSlug?: string;
  }): Promise<MobileApiResult<MobileConsumerAuthResponse>> {
    const res = await this.requestJson<MobileConsumerAuthResponse>('/api/auth/consumer/signup', {
      method: 'POST',
      body: { ...payload, clientChannel: 'mobile' },
    });
    if (res.ok && res.data?.accessToken) {
      this.accessToken = res.data.accessToken;
    }
    return res;
  }

  async verifyConsumerEmailSandbox(
    verificationCode: string,
  ): Promise<MobileApiResult<MobileConsumerAuthResponse>> {
    const res = await this.requestJson<MobileConsumerAuthResponse>('/api/auth/consumer/verify-email', {
      method: 'POST',
      body: { verificationCode, clientChannel: 'mobile' },
    });
    if (res.ok && res.data?.accessToken) {
      this.accessToken = res.data.accessToken;
    }
    return res;
  }

  async loginConsumer(payload: {
    email: string;
    password: string;
    churchId?: string;
    churchSlug?: string;
  }): Promise<MobileApiResult<MobileConsumerAuthResponse>> {
    const res = await this.requestJson<MobileConsumerAuthResponse>('/api/auth/consumer/login', {
      method: 'POST',
      body: { ...payload, clientChannel: 'mobile' },
    });
    if (res.ok && res.data?.accessToken) {
      this.accessToken = res.data.accessToken;
    }
    return res;
  }

  async authenticateGoogleOAuth(payload: {
    action: 'start' | 'sandbox_google';
    email?: string;
    emailVerified?: boolean;
    providerSubject?: string;
    displayName?: string;
    churchId?: string;
  }): Promise<MobileApiResult<MobileConsumerAuthResponse>> {
    const res = await this.requestJson<MobileConsumerAuthResponse>('/api/auth/consumer/oauth', {
      method: 'POST',
      body: { ...payload, clientChannel: 'mobile' },
    });
    if (res.ok && res.data?.accessToken) {
      this.accessToken = res.data.accessToken;
    }
    return res;
  }

  async requestPasswordRecovery(email: string): Promise<MobileApiResult<{ ok: boolean; message: string }>> {
    return this.requestJson('/api/auth/consumer/recover', {
      method: 'POST',
      body: { email },
    });
  }

  // --- Stage 3 Account Profile & LGPD Account Closure (OBS-24) ---
  async getAccountProfile(): Promise<MobileApiResult<{ profile: Stage3AccountProfileDto }>> {
    return this.requestJson('/api/stage3/account/profile');
  }

  async updateAccountProfile(payload: {
    displayName: string;
    bio?: string | null;
    publicContactEmail?: string | null;
    publicWhatsapp?: string | null;
  }): Promise<MobileApiResult<{ profile: Stage3AccountProfileDto }>> {
    return this.requestJson('/api/stage3/account/profile', {
      method: 'PUT',
      body: payload,
    });
  }

  async closeMyAccount(reason?: string): Promise<MobileApiResult<{ ok: boolean; status: string; message: string }>> {
    const res = await this.requestJson<{ ok: boolean; status: string; message: string }>(
      '/api/stage3/account/close',
      {
        method: 'POST',
        body: { confirm: true, reason: reason ?? 'user_requested_lgpd_closure' },
      },
    );
    if (res.ok) {
      this.logout();
    }
    return res;
  }

  // --- Stage 3 Discovery Search & Public Details (Visitor + Authenticated, zero 'Orações') ---
  async search(query: string, filter: Stage3SearchFilter = 'all'): Promise<MobileApiResult<Stage3SearchResponse>> {
    const sp = new URLSearchParams();
    if (query.trim()) sp.set('q', query.trim());
    sp.set('filter', filter);
    return this.requestJson<Stage3SearchResponse>(`/api/stage3/search?${sp.toString()}`);
  }

  async getPublicChurchDetail(slugOrId: string): Promise<MobileApiResult<Stage3ChurchDetailDto>> {
    return this.requestJson<Stage3ChurchDetailDto>(
      `/api/stage3/churches/${encodeURIComponent(slugOrId)}`,
    );
  }

  async getPublicArtistDetail(artistId: string): Promise<
    MobileApiResult<{
      artist: Stage3ArtistProfileDto;
      portfolioItems: Stage3ArtistPortfolioItemDto[];
    }>
  > {
    return this.requestJson(`/api/stage3/artists/${encodeURIComponent(artistId)}`);
  }

  // --- Stage 2B Reuse: Account Hub, Context ADR-002, Follows, Prayers, Leave ---
  async getAccountHub(contextChurchId?: string): Promise<MobileApiResult<MobileAccountHubPayload>> {
    if (contextChurchId) this.activeChurchId = contextChurchId;
    const qs = contextChurchId ? `?contextChurchId=${encodeURIComponent(contextChurchId)}` : '';
    return this.requestJson<MobileAccountHubPayload>(`/api/consumer/account-hub${qs}`, {
      churchContextId: contextChurchId ?? this.activeChurchId,
    });
  }

  async followChurch(churchId: string): Promise<MobileApiResult<{ ok: boolean; following: boolean }>> {
    return this.requestJson('/api/consumer/follows', { method: 'POST', body: { churchId } });
  }

  async unfollowChurch(churchId: string): Promise<MobileApiResult<{ ok: boolean; following: boolean }>> {
    return this.requestJson(`/api/consumer/follows/${encodeURIComponent(churchId)}`, {
      method: 'DELETE',
    });
  }

  async leaveChurch(churchId: string): Promise<MobileApiResult<{ ok: boolean; churchId: string; status: string }>> {
    const res = await this.requestJson<{ ok: boolean; churchId: string; status: string }>(
      `/api/consumer/churches/${encodeURIComponent(churchId)}/leave`,
      { method: 'POST', body: {} },
    );
    if (res.ok && this.activeChurchId === churchId) {
      this.activeChurchId = null;
    }
    return res;
  }

  async submitPrayerRequest(
    churchId: string,
    payload: { title: string; body: string; visibility_level?: string },
  ): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/consumer/churches/${encodeURIComponent(churchId)}/prayers`, {
      method: 'POST',
      body: payload,
      churchContextId: churchId,
    });
  }

  // --- Stage 2B Reuse: Church Management (14 Links Parity) ---
  async getChurchManagementOverview(churchId: string): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/overview`, {
      churchContextId: churchId,
    });
  }

  async updateChurchProfile(
    churchId: string,
    patch: {
      name?: string;
      denomination?: string | null;
      bio?: string | null;
      city?: string | null;
      state_uf?: string | null;
      accepting_memberships?: boolean;
    },
  ): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/profile`, {
      method: 'PATCH',
      body: patch,
      churchContextId: churchId,
    });
  }

  async listChurchMemberships(churchId: string): Promise<
    MobileApiResult<{
      memberships: Array<{
        id: string;
        account_id: string;
        status: string;
        requested_at: string;
        decided_at: string | null;
        ended_at: string | null;
        display_name: string;
      }>;
    }>
  > {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/memberships`, {
      churchContextId: churchId,
    });
  }

  async decideChurchMembership(
    churchId: string,
    membershipId: string,
    decision: 'active' | 'rejected' | 'removed_by_church' | 'blocked',
  ): Promise<MobileApiResult<{ ok: boolean }>> {
    return this.requestJson(
      `/api/churches/${encodeURIComponent(churchId)}/memberships/${encodeURIComponent(membershipId)}/decide`,
      { method: 'POST', body: { decision }, churchContextId: churchId },
    );
  }

  async revokeChurchMembership(
    churchId: string,
    membershipId: string,
    reason?: string,
  ): Promise<MobileApiResult<{ ok: boolean }>> {
    return this.requestJson(
      `/api/churches/${encodeURIComponent(churchId)}/memberships/${encodeURIComponent(membershipId)}/revoke`,
      { method: 'POST', body: { reason }, churchContextId: churchId },
    );
  }

  async listChurchContents(churchId: string): Promise<
    MobileApiResult<{
      contents: Array<{
        id: string;
        content_type: string;
        title: string;
        body: string | null;
        is_published: boolean;
        published_at: string | null;
        author_name: string;
      }>;
    }>
  > {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/contents`, {
      churchContextId: churchId,
    });
  }

  async createChurchContent(
    churchId: string,
    payload: { content_type: 'notice' | 'text'; title: string; body: string },
  ): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/contents`, {
      method: 'POST',
      body: { ...payload, is_published: true },
      churchContextId: churchId,
    });
  }

  async listChurchPrayers(churchId: string): Promise<
    MobileApiResult<{
      requests: Array<{
        id: string;
        visibility_level: string;
        status: string;
        title: string;
        body: string;
        created_at: string;
        requester_name: string;
      }>;
      responses: Array<{
        id: string;
        prayer_request_id: string;
        response_text: string;
        created_at: string;
        responder_name: string;
      }>;
    }>
  > {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/prayers`, {
      churchContextId: churchId,
    });
  }

  async respondChurchPrayer(
    churchId: string,
    prayerId: string,
    responseText: string,
  ): Promise<MobileApiResult<{ ok: boolean; responseId: string }>> {
    return this.requestJson(
      `/api/churches/${encodeURIComponent(churchId)}/prayers/${encodeURIComponent(prayerId)}/respond`,
      { method: 'POST', body: { response_text: responseText }, churchContextId: churchId },
    );
  }

  async listChurchInvites(churchId: string): Promise<
    MobileApiResult<{
      invites: Array<{
        id: string;
        tokenPrefix: string;
        status: string;
        confirmedByManagerAt: string;
        pausedAt: string | null;
        revokedAt: string | null;
      }>;
    }>
  > {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/invites`, {
      churchContextId: churchId,
    });
  }

  async manageChurchInvite(
    churchId: string,
    action: 'activate' | 'pause' | 'resume' | 'rotate' | 'revoke',
  ): Promise<
    MobileApiResult<{
      invite: Record<string, unknown>;
      joinPath?: string;
      qrAssets?: { joinUrl: string; svg: string; pngDataUrl: string };
    }>
  > {
    return this.requestJson(
      `/api/churches/${encodeURIComponent(churchId)}/invites/${action}`,
      {
        method: 'POST',
        body: { confirmManager: true },
        churchContextId: churchId,
      },
    );
  }

  async downloadChurchInviteQrSvg(
    churchId: string,
    joinPath: string,
  ): Promise<MobileApiResult<{ svg: string }>> {
    const headers = new Headers();
    if (this.accessToken) {
      headers.set('authorization', `Bearer ${this.accessToken}`);
    }
    headers.set('x-church-context', churchId);
    headers.set('content-type', 'application/json');

    const req = new Request(`${this.baseOrigin}/api/churches/${encodeURIComponent(churchId)}/invites/qr`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ joinPath, format: 'svg' }),
      credentials: 'omit',
    });
    const res = await this.fetchImpl(req);
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok) {
      const parsed = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      return {
        ok: false,
        status: res.status,
        data: null,
        error: parsed?.error ?? `HTTP_${res.status}`,
        message: parsed?.message ?? null,
      };
    }
    const svgText = contentType.includes('application/json')
      ? JSON.stringify(await res.json().catch(() => ({})))
      : await res.text();
    return {
      ok: true,
      status: res.status,
      data: { svg: svgText },
      error: null,
      message: null,
    };
  }

  async getChurchGovernance(churchId: string): Promise<
    MobileApiResult<{
      units: Array<{ id: string; name: string; is_headquarters: boolean; is_active: boolean }>;
      ministries: Array<{ id: string; unit_id: string | null; name: string; is_active: boolean }>;
      roles: Array<{ id: string; code: string; name: string; is_active: boolean }>;
      assignments: Array<{
        id: string;
        membership_id: string;
        role_id: string;
        role_name: string;
        member_name: string;
        scope_type: string;
        context_type: string;
        revoked_at: string | null;
      }>;
    }>
  > {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/governance`, {
      churchContextId: churchId,
    });
  }

  async createChurchUnit(
    churchId: string,
    payload: { name: string; is_headquarters?: boolean },
  ): Promise<MobileApiResult<{ unit: { id: string; name: string; is_headquarters: boolean } }>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/units`, {
      method: 'POST',
      body: payload,
      churchContextId: churchId,
    });
  }

  async createChurchMinistry(
    churchId: string,
    payload: { name: string; unit_id?: string | null },
  ): Promise<MobileApiResult<{ ministry: { id: string; unit_id: string | null; name: string } }>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/ministries`, {
      method: 'POST',
      body: payload,
      churchContextId: churchId,
    });
  }

  async createChurchRole(
    churchId: string,
    payload: {
      code: string;
      name: string;
      resource_code?: string;
      permission_code?: string;
      action_code?: string;
      allowed_data_tier?: string;
    },
  ): Promise<MobileApiResult<{ role: { id: string; code: string; name: string } }>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/roles`, {
      method: 'POST',
      body: payload,
      churchContextId: churchId,
    });
  }

  async assignChurchRole(
    churchId: string,
    payload: {
      membership_id: string;
      role_id: string;
      unit_id?: string | null;
      ministry_id?: string | null;
      scope_type: string;
      context_type: string;
    },
  ): Promise<MobileApiResult<{ assignment: { id: string } }>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/assignments`, {
      method: 'POST',
      body: payload,
      churchContextId: churchId,
    });
  }

  // --- Stage 2B Reuse: QR Invites with Mandatory Express Confirmation ---
  async resolveInvite(churchId: string, inviteCode: string): Promise<MobileApiResult<ResolveInviteResponse>> {
    return this.requestJson<ResolveInviteResponse>('/api/invites/resolve', {
      method: 'POST',
      body: { churchId, inviteCode },
    });
  }

  async acceptInviteExpress(
    churchId: string,
    inviteCode: string,
    expressConfirmed: true,
  ): Promise<MobileApiResult<{ acceptance?: AcceptInviteResult; result?: AcceptInviteResult }>> {
    return this.requestJson<{ acceptance?: AcceptInviteResult; result?: AcceptInviteResult }>(
      '/api/invites/accept',
      {
        method: 'POST',
        body: { churchId, inviteCode, expressConfirmed },
      },
    );
  }

  // --- Stage 3 Manual Membership Request (non-QR -> pending) ---
  async requestManualMembership(churchId: string): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/stage3/churches/${encodeURIComponent(churchId)}/membership-requests`, {
      method: 'POST',
      body: {},
    });
  }

  // --- Stage 3 Artist Space (Meu Espaço Artístico, non-video, OBS-10) ---
  async getOwnArtistSpace(): Promise<
    MobileApiResult<{
      artist: Stage3ArtistProfileDto | null;
      portfolioItems: Stage3ArtistPortfolioItemDto[];
    }>
  > {
    return this.requestJson('/api/stage3/artist-space');
  }

  async followArtist(artistId: string): Promise<MobileApiResult<{ ok: boolean; following: boolean }>> {
    return this.requestJson(`/api/stage3/follows/artists/${encodeURIComponent(artistId)}`, {
      method: 'POST',
      body: {},
    });
  }

  async unfollowArtist(artistId: string): Promise<MobileApiResult<{ ok: boolean; following: boolean }>> {
    return this.requestJson(`/api/stage3/follows/artists/${encodeURIComponent(artistId)}`, {
      method: 'DELETE',
    });
  }

  async upsertOwnArtistProfile(payload: Record<string, unknown>): Promise<MobileApiResult<{ artist: Stage3ArtistProfileDto }>> {
    return this.requestJson('/api/stage3/artist-space', { method: 'PUT', body: payload });
  }

  async addArtistPortfolioItem(payload: {
    itemType: NonVideoPortfolioType | string;
    title: string;
    description?: string;
    mediaUrl?: string;
    externalUrl?: string;
  }): Promise<MobileApiResult<{ item: Stage3ArtistPortfolioItemDto }>> {
    return this.requestJson('/api/stage3/artist-space/portfolio', { method: 'POST', body: payload });
  }

  async deleteArtistPortfolioItem(itemId: string): Promise<MobileApiResult<{ ok: boolean; deletedId: string }>> {
    return this.requestJson(`/api/stage3/artist-space/portfolio/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
  }

  async submitArtistQualification(notes: string): Promise<MobileApiResult<{ artist: Stage3ArtistProfileDto }>> {
    return this.requestJson('/api/stage3/artist-space/qualification', {
      method: 'POST',
      body: { qualificationNotes: notes },
    });
  }

  // --- Stage 3 Personal Blocks, Moderation Reports (ADR-003) & Notifications ---
  async listUserBlocks(): Promise<MobileApiResult<{ blocks: Stage3UserBlockDto[] }>> {
    return this.requestJson('/api/stage3/blocks');
  }

  async blockUser(blockedAccountId: string): Promise<MobileApiResult<{ block: Stage3UserBlockDto }>> {
    return this.requestJson('/api/stage3/blocks', {
      method: 'POST',
      body: { blockedAccountId },
    });
  }

  async unblockUser(blockedAccountId: string): Promise<MobileApiResult<{ ok: boolean; blockedAccountId: string }>> {
    return this.requestJson(`/api/stage3/blocks/${encodeURIComponent(blockedAccountId)}`, {
      method: 'DELETE',
    });
  }

  async listOwnModerationReports(): Promise<MobileApiResult<{ reports: Stage3ModerationReportDto[] }>> {
    return this.requestJson('/api/stage3/reports');
  }

  async submitModerationReport(payload: {
    targetType: NonVideoModerationTargetType | string;
    targetId: string;
    reportedAuthorAccountId?: string;
    reasonCode: string;
    description?: string;
  }): Promise<MobileApiResult<{ report: Stage3ModerationReportDto }>> {
    return this.requestJson('/api/stage3/reports', { method: 'POST', body: payload });
  }

  async listEssentialNotifications(): Promise<MobileApiResult<{ notifications: Stage3NotificationDto[] }>> {
    return this.requestJson('/api/stage3/notifications');
  }

  async updateNotificationPreference(
    notificationId: string,
    patch: { read?: boolean; optedOut?: boolean },
  ): Promise<MobileApiResult<{ notification: Stage3NotificationDto }>> {
    return this.requestJson(`/api/stage3/notifications/${encodeURIComponent(notificationId)}`, {
      method: 'PATCH',
      body: patch,
    });
  }
}
