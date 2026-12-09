import {
  isIsolatedSandboxUiAllowed,
  parseOriginInput,
  validateOriginAgainstDb,
} from '../../../../src/server/stage2b/authConsumerAdapter.ts';
import { getPublicStage2bDb } from '../../../../src/server/stage2b/publicQueries.ts';

export function getConsumerAuthUiRuntime(): { sandboxModeEnabled: boolean } {
  return {
    sandboxModeEnabled: isIsolatedSandboxUiAllowed(),
  };
}

export interface SanitizedOriginSummary {
  validChurchOrigin: boolean;
  churchId: string | null;
  churchName: string | null;
  churchSlug: string | null;
  originPath: string | null;
  verificationStatus: 'verified' | 'pending' | null;
  rejectedNotice: string | null;
}

export async function resolveSanitizedOriginForPage(
  rawOriginParam: string | string[] | undefined,
): Promise<SanitizedOriginSummary> {
  const rawOrigin = Array.isArray(rawOriginParam) ? rawOriginParam[0] : rawOriginParam;

  if (!rawOrigin || rawOrigin.trim() === '') {
    return {
      validChurchOrigin: false,
      churchId: null,
      churchName: null,
      churchSlug: null,
      originPath: null,
      verificationStatus: null,
      rejectedNotice: null,
    };
  }

  const quickCheck = parseOriginInput(rawOrigin);
  if (quickCheck.kind === 'blocked') {
    return {
      validChurchOrigin: false,
      churchId: null,
      churchName: null,
      churchSlug: null,
      originPath: null,
      verificationStatus: null,
      rejectedNotice:
        quickCheck.rejectionReason === 'FORBIDDEN_RAW_INVITE_CODE'
          ? 'Parâmetros sensíveis não são permitidos na URL. O retorno será direcionado ao início público.'
          : 'Destino de origem inválido ou externo bloqueado por segurança. O retorno será direcionado ao diretório público.',
    };
  }

  if (quickCheck.kind === 'empty' || quickCheck.kind === 'root') {
    return {
      validChurchOrigin: false,
      churchId: null,
      churchName: null,
      churchSlug: null,
      originPath: null,
      verificationStatus: null,
      rejectedNotice: null,
    };
  }

  const db = await getPublicStage2bDb();
  const validation = await validateOriginAgainstDb(db, {
    originPath: rawOrigin,
    flow: quickCheck.kind === 'invite_church_id' ? 'institutional_invite_qr' : 'seo_public',
    hasValidInviteServerProof: false,
  });

  if (!validation.valid || !validation.churchSlug || !validation.churchName) {
    return {
      validChurchOrigin: false,
      churchId: null,
      churchName: null,
      churchSlug: null,
      originPath: null,
      verificationStatus: null,
      rejectedNotice:
        'A igreja informada na origem não está disponível ou teve o destino neutralizado.',
    };
  }

  return {
    validChurchOrigin: true,
    churchId: validation.churchId,
    churchName: validation.churchName,
    churchSlug: validation.churchSlug,
    originPath: `/igrejas/${validation.churchSlug}`,
    verificationStatus: validation.verificationStatus,
    rejectedNotice: null,
  };
}
