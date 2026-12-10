// ============================================================================
// ARKA EX — Expo Mobile Typed Client SDK (Etapa 3)
// Reuses Stage 2B API contracts (/api/churches/*, /api/consumer/*, /api/invites/*)
// and consumes Stage 3 consumer extensions (/api/stage3/*).
// Enforces:
//   - Bearer token ONLY with capability 'mobile'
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
  Stage3ArtistPortfolioItemDto,
  Stage3ArtistProfileDto,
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
  retryAfterSeconds?: number;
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
    });
    const res = await this.fetchImpl(req);
    const parsed = (await res.json().catch(() => null)) as
      | (T & { error?: string })
      | { error?: string }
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
      retryAfterSeconds: retryHeader ? Number.parseInt(retryHeader, 10) : undefined,
    };
  }

  // --- Stage 3 Discovery Search (Visitor + Authenticated, zero 'Orações') ---
  async search(query: string, filter: Stage3SearchFilter = 'all'): Promise<MobileApiResult<Stage3SearchResponse>> {
    const sp = new URLSearchParams();
    if (query.trim()) sp.set('q', query.trim());
    sp.set('filter', filter);
    return this.requestJson<Stage3SearchResponse>(`/api/stage3/search?${sp.toString()}`);
  }

  // --- Stage 2B Reuse: Account Hub, Context ADR-002, Follows, Prayers, Church Management ---
  async getAccountHub(contextChurchId?: string): Promise<MobileApiResult<Record<string, unknown>>> {
    if (contextChurchId) this.activeChurchId = contextChurchId;
    const qs = contextChurchId ? `?contextChurchId=${encodeURIComponent(contextChurchId)}` : '';
    return this.requestJson<Record<string, unknown>>(`/api/consumer/account-hub${qs}`, {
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

  async getChurchManagementOverview(churchId: string): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/churches/${encodeURIComponent(churchId)}/overview`, {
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
  ): Promise<MobileApiResult<{ result: AcceptInviteResult }>> {
    return this.requestJson<{ result: AcceptInviteResult }>('/api/invites/accept', {
      method: 'POST',
      body: { churchId, inviteCode, expressConfirmed },
    });
  }

  // --- Stage 3 Manual Membership Request (non-QR -> pending) ---
  async requestManualMembership(churchId: string): Promise<MobileApiResult<Record<string, unknown>>> {
    return this.requestJson(`/api/stage3/churches/${encodeURIComponent(churchId)}/membership-requests`, {
      method: 'POST',
      body: {},
    });
  }

  // --- Stage 3 Artist Space (Meu Espaço Artístico, non-video, OBS-10) ---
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

  async submitArtistQualification(notes: string): Promise<MobileApiResult<{ artist: Stage3ArtistProfileDto }>> {
    return this.requestJson('/api/stage3/artist-space/qualification', {
      method: 'POST',
      body: { qualificationNotes: notes },
    });
  }

  // --- Stage 3 Personal Blocks, Moderation Reports (ADR-003) & Notifications ---
  async blockUser(blockedAccountId: string): Promise<MobileApiResult<{ block: Stage3UserBlockDto }>> {
    return this.requestJson('/api/stage3/blocks', {
      method: 'POST',
      body: { blockedAccountId },
    });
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
