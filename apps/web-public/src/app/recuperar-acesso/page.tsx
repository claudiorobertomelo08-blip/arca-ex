import type { Metadata } from 'next';
import { ConsumerAuthClient } from '../../components/auth/ConsumerAuthClient.tsx';
import {
  getConsumerAuthUiRuntime,
  resolveSanitizedOriginForPage,
} from '../../lib/authOriginServer.ts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Recuperar acesso — ARKA EX',
  description: 'Solicitação de recuperação de acesso no portal público ARKA EX.',
  robots: { index: false, follow: false },
};

export default async function RecuperarAcessoPage() {
  const originSummary = await resolveSanitizedOriginForPage(undefined);
  const { sandboxModeEnabled } = getConsumerAuthUiRuntime();
  return (
    <ConsumerAuthClient
      mode="recovery"
      originSummary={originSummary}
      sandboxModeEnabled={sandboxModeEnabled}
    />
  );
}
