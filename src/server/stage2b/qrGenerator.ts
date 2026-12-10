// ============================================================================
// ARKA EX — Stage 2B Bloco B5 Local Deterministic QR Generator (SVG & PNG)
// Enforces:
//   - Local generation ONLY via 'qrcode' library (ZERO external network calls)
//   - Immutable D2B-04 target URL: https://<public-domain>/i/<church_uuid>#c=<rawCode>
//   - NEVER encodes admin.<domain> hosts, JWT tokens, ?role=*, ?skipConfirm=*, or ?c=
//   - Vector SVG + 1024x1024 PNG raster with 4-module quiet zone & solid white bg
//   - Strict filename sanitization: church-qr-<slug>.{svg,png}
// ============================================================================

import { deflateSync } from 'node:zlib';
import QRCode from 'qrcode';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW_INVITE_CODE_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

export type QrExportFormat = 'svg' | 'png';

export interface ChurchQrArtifacts {
  joinPath: string;
  joinUrl: string;
  svg: string;
  pngBuffer: Buffer;
  pngDataUrl: string;
  svgFilename: string;
  pngFilename: string;
}

/**
 * Sanitizes a church slug into a safe attachment filename (`church-qr-<slug>.{svg,png}`).
 * Eliminates path traversal, quotes, CR/LF, and non-alphanumeric characters.
 */
export function sanitizeQrFilename(slug: string | null | undefined, format: QrExportFormat): string {
  const cleanSlug =
    typeof slug === 'string'
      ? slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 64)
      : '';
  const safeSlug = cleanSlug || 'igreja';
  const ext = format === 'png' ? 'png' : 'svg';
  return `church-qr-${safeSlug}.${ext}`;
}

export const TEMPORARY_CANONICAL_QR_ORIGIN = 'https://arkaex.com.br';
const APPROVED_CANONICAL_QR_HOSTS = new Set(['arkaex.com.br']);

interface ParsedApprovedQrOrigin {
  origin: string;
  host: string;
  hostname: string;
}

function parseStrictApprovedQrOrigin(
  rawOrigin: string,
): { ok: true; value: ParsedApprovedQrOrigin } | { ok: false; reason: string } {
  if (typeof rawOrigin !== 'string') {
    return { ok: false, reason: 'INVALID_ORIGIN_TYPE' };
  }
  const trimmed = rawOrigin.trim();
  if (!trimmed || /[\s\\<>"'`\u0000-\u001f]/.test(trimmed)) {
    return { ok: false, reason: 'HOST_OR_CONTROL_CHAR_MANIPULATION' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'MALFORMED_ORIGIN_URL' };
  }

  if (parsed.protocol === 'http:') {
    return { ok: false, reason: 'HTTP_DOWNGRADE_FORBIDDEN' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'HTTPS_REQUIRED' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'USERINFO_HOST_SPOOFING_FORBIDDEN' };
  }
  if (parsed.port !== '') {
    return { ok: false, reason: 'EXPLICIT_PORT_MANIPULATION_FORBIDDEN' };
  }

  let hostname = parsed.hostname.toLowerCase();
  if (hostname.endsWith('.')) {
    return { ok: false, reason: 'TRAILING_DOT_HOST_MANIPULATION' };
  }
  if (hostname.startsWith('admin.')) {
    hostname = hostname.slice('admin.'.length);
  }

  if (!APPROVED_CANONICAL_QR_HOSTS.has(hostname)) {
    return { ok: false, reason: 'UNAPPROVED_EXTERNAL_ORIGIN' };
  }

  return {
    ok: true,
    value: {
      origin: `https://${hostname}`,
      host: hostname,
      hostname,
    },
  };
}

/**
 * Returns the canonical public QR origin.
 * Unvalidated environment variables (HTTP, external domains, ports, malformed values)
 * NEVER silently replace the founder-approved canonical origin (`https://arkaex.com.br`).
 */
export function getConfiguredCanonicalQrOrigin(): string {
  const envCandidates = [
    process.env.ARKA_PUBLIC_ORIGIN,
    process.env.NEXT_PUBLIC_SITE_ORIGIN,
  ];
  for (const rawCandidate of envCandidates) {
    if (!rawCandidate) continue;
    const trimmed = rawCandidate.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    const checked = parseStrictApprovedQrOrigin(trimmed);
    if (checked.ok) {
      return checked.value.origin;
    }
  }
  return TEMPORARY_CANONICAL_QR_ORIGIN;
}

/**
 * Validates an explicit client/header-supplied QR origin or host against strict HTTPS
 * and the approved canonical origin (`https://arkaex.com.br`).
 * Rejects HTTP downgrades, external origins, port/userinfo injection, and host spoofing.
 */
export function assertTrustedPublicOriginCandidateForQr(rawOrigin: unknown): string {
  if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) {
    throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: EMPTY_ORIGIN');
  }
  const checked = parseStrictApprovedQrOrigin(rawOrigin);
  if (!checked.ok) {
    throw new Error(`FORBIDDEN_QR_ORIGIN_MANIPULATION: ${checked.reason}`);
  }
  return checked.value.origin;
}

/**
 * Validates a raw HTTP Host / X-Forwarded-Host header against host manipulation on QR routes.
 * Local loopback (`localhost` / `127.0.0.1`) is only tolerated when `allowLocalLoopback`
 * is enabled (non-production local harness without `X-Forwarded-Host` spoofing).
 */
export function assertTrustedQrRequestHeaders(headers: Headers): void {
  const xfh = headers.get('x-forwarded-host');
  const host = headers.get('host');
  const xfp = headers.get('x-forwarded-proto');

  if (xfh !== null) {
    const trimmedXfh = xfh.trim().toLowerCase();
    if (!trimmedXfh || trimmedXfh.includes(',') || /[\s\\@:/]/.test(trimmedXfh)) {
      throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: X_FORWARDED_HOST_INVALID');
    }
    const normalizedXfh = trimmedXfh.startsWith('admin.')
      ? trimmedXfh.slice('admin.'.length)
      : trimmedXfh;
    if (!APPROVED_CANONICAL_QR_HOSTS.has(normalizedXfh)) {
      throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: X_FORWARDED_HOST_UNAPPROVED');
    }
  }

  if (host !== null) {
    const trimmedHost = host.trim().toLowerCase();
    const isLocalTestHost =
      process.env.NODE_ENV !== 'production' &&
      xfh === null &&
      /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(trimmedHost);

    if (!isLocalTestHost) {
      if (!trimmedHost || trimmedHost.includes(',') || /[\s\\@:/]/.test(trimmedHost)) {
        throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: HOST_HEADER_INVALID');
      }
      const normalizedHost = trimmedHost.startsWith('admin.')
        ? trimmedHost.slice('admin.'.length)
        : trimmedHost;
      if (!APPROVED_CANONICAL_QR_HOSTS.has(normalizedHost)) {
        throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: HOST_HEADER_UNAPPROVED');
      }
    }
  }

  if (xfp !== null) {
    const proto = xfp.split(',')[0]?.trim().toLowerCase();
    if (proto === 'http') {
      throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: HTTP_DOWNGRADE_PROTO');
    }
    if (proto && proto !== 'https') {
      throw new Error('FORBIDDEN_QR_ORIGIN_MANIPULATION: INVALID_FORWARDED_PROTO');
    }
  }
}

/**
 * Normalizes a public canonical origin and ensures admin hosts, HTTP downgrades,
 * host manipulations, and untrusted origins are NEVER encoded in institutional QR links.
 */
export function resolveCanonicalPublicOriginForQr(rawOrigin?: string | null): string {
  const canonicalOrigin = getConfiguredCanonicalQrOrigin();
  if (!rawOrigin || !rawOrigin.trim()) {
    return canonicalOrigin;
  }

  const checked = parseStrictApprovedQrOrigin(rawOrigin);
  if (!checked.ok) {
    return canonicalOrigin;
  }
  return checked.value.origin;
}

export function buildChurchInviteJoinPath(churchId: string, rawCode: string): string {
  if (!UUID_REGEX.test(churchId)) {
    throw new Error('INVALID_CHURCH_ID_FOR_QR');
  }
  if (!RAW_INVITE_CODE_REGEX.test(rawCode)) {
    throw new Error('INVALID_RAW_CODE_FOR_QR');
  }
  return `/i/${churchId.toLowerCase()}#c=${rawCode}`;
}

export function buildChurchInviteJoinUrl(
  publicOrigin: string | null | undefined,
  churchId: string,
  rawCode: string,
): string {
  const origin = resolveCanonicalPublicOriginForQr(publicOrigin);
  const joinPath = buildChurchInviteJoinPath(churchId, rawCode);
  return `${origin}${joinPath}`;
}

/**
 * Validates and parses a client-supplied or server-generated joinPath strictly matching
 * `/i/<expectedChurchId>#c=<rawCode>` (or full public URL for the same churchId).
 */
export function parseAndValidateJoinPathForChurch(
  joinPathOrUrl: string,
  expectedChurchId: string,
): { churchId: string; rawCode: string; joinPath: string } {
  if (!joinPathOrUrl || typeof joinPathOrUrl !== 'string') {
    throw new Error('INVALID_QR_JOIN_PATH');
  }
  if (!UUID_REGEX.test(expectedChurchId)) {
    throw new Error('INVALID_CHURCH_ID_FOR_QR');
  }

  let parsed: URL;
  try {
    parsed = new URL(joinPathOrUrl.trim(), 'https://arkaex.invalid');
  } catch {
    throw new Error('INVALID_QR_JOIN_PATH');
  }

  if (parsed.search && parsed.search !== '') {
    throw new Error('FORBIDDEN_QUERY_PARAMS_IN_QR_JOIN_PATH');
  }

  const pathMatch = /^\/i\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(
    parsed.pathname,
  );
  if (!pathMatch) {
    throw new Error('INVALID_QR_JOIN_PATH');
  }

  const pathChurchId = pathMatch[1].toLowerCase();
  if (pathChurchId !== expectedChurchId.toLowerCase()) {
    throw new Error('FORBIDDEN_CROSS_CHURCH_QR_JOIN_PATH');
  }

  if (!parsed.hash.startsWith('#')) {
    throw new Error('MISSING_FRAGMENT_CODE_IN_QR_JOIN_PATH');
  }

  const hashParams = new URLSearchParams(parsed.hash.slice(1));
  const rawCode = (hashParams.get('c') ?? '').trim();
  if (!RAW_INVITE_CODE_REGEX.test(rawCode)) {
    throw new Error('INVALID_RAW_CODE_FOR_QR');
  }

  return {
    churchId: pathChurchId,
    rawCode,
    joinPath: buildChurchInviteJoinPath(pathChurchId, rawCode),
  };
}

const PNG_CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = PNG_CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates deterministic vector SVG with a 4-module quiet zone (`margin: 4`),
 * solid opaque `#FFFFFF` background, and `#000000` high-contrast modules.
 */
export async function generateChurchQrSvg(joinUrl: string): Promise<string> {
  if (!joinUrl || !joinUrl.includes('/i/') || !joinUrl.includes('#c=')) {
    throw new Error('INVALID_QR_TARGET_URL');
  }
  return QRCode.toString(joinUrl, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 4,
    color: {
      dark: '#000000ff',
      light: '#ffffffff',
    },
  });
}

/**
 * Generates deterministic exact 1024x1024 lossless monochrome PNG with >=4-module
 * quiet zone, solid `#FFFFFF` background, and sharp `#000000` module blocks.
 */
export async function generateChurchQrPngBuffer(joinUrl: string): Promise<Buffer> {
  if (!joinUrl || !joinUrl.includes('/i/') || !joinUrl.includes('#c=')) {
    throw new Error('INVALID_QR_TARGET_URL');
  }
  const sizePx = 1024;
  const qr = QRCode.create(joinUrl, { errorCorrectionLevel: 'M' });
  const modulesCount = qr.modules.size;
  const moduleData = qr.modules.data;

  // Guarantees at least 4 modules of quiet zone on every edge and sharp integer scaling
  const modulePx = Math.max(1, Math.floor(sizePx / (modulesCount + 8)));
  const symbolPx = modulesCount * modulePx;
  const pad = Math.floor((sizePx - symbolPx) / 2);

  // 8-bit grayscale PNG: 1 filter byte (0) + 1024 pixel bytes per scanline
  const stride = 1 + sizePx;
  const raw = Buffer.alloc(stride * sizePx, 255);

  for (let y = 0; y < sizePx; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // filter type None

    const qrRow = Math.floor((y - pad) / modulePx);
    if (qrRow >= 0 && qrRow < modulesCount) {
      for (let col = 0; col < modulesCount; col++) {
        if (moduleData[qrRow * modulesCount + col]) {
          const xStart = pad + col * modulePx;
          raw.fill(0, rowOffset + 1 + xStart, rowOffset + 1 + xStart + modulePx);
        }
      }
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(sizePx, 0);
  ihdrData.writeUInt32BE(sizePx, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 0; // grayscale
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // no interlace

  const idatData = deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdrData),
    makePngChunk('IDAT', idatData),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function generateChurchQrArtifacts(params: {
  publicOrigin?: string | null;
  churchId: string;
  churchSlug?: string | null;
  rawCode: string;
}): Promise<ChurchQrArtifacts> {
  const joinPath = buildChurchInviteJoinPath(params.churchId, params.rawCode);
  const joinUrl = buildChurchInviteJoinUrl(params.publicOrigin, params.churchId, params.rawCode);
  const [svg, pngBuffer] = await Promise.all([
    generateChurchQrSvg(joinUrl),
    generateChurchQrPngBuffer(joinUrl),
  ]);

  return {
    joinPath,
    joinUrl,
    svg,
    pngBuffer,
    pngDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    svgFilename: sanitizeQrFilename(params.churchSlug, 'svg'),
    pngFilename: sanitizeQrFilename(params.churchSlug, 'png'),
  };
}
