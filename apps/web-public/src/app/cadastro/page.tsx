import type { Metadata } from 'next';
import { ConsumerAuthClient } from '../../components/auth/ConsumerAuthClient.tsx';
import {
  getConsumerAuthUiRuntime,
  resolveSanitizedOriginForPage,
} from '../../lib/authOriginServer.ts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Criar conta — ARKA EX',
  description: 'Cadastro de conta pessoal no portal público ARKA EX.',
  robots: { index: false, follow: false },
};

interface CadastroPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CadastroPage({ searchParams }: CadastroPageProps) {
  const params = searchParams ? await searchParams : {};
  const originSummary = await resolveSanitizedOriginForPage(params.origin);
  const { sandboxModeEnabled } = getConsumerAuthUiRuntime();

  return (
    <ConsumerAuthClient
      mode="signup"
      originSummary={originSummary}
      sandboxModeEnabled={sandboxModeEnabled}
    />
  );
}
