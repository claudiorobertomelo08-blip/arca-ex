import type { Metadata } from 'next';
import { ConsumerAuthClient } from '../../components/auth/ConsumerAuthClient.tsx';
import {
  getConsumerAuthUiRuntime,
  resolveSanitizedOriginForPage,
} from '../../lib/authOriginServer.ts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Entrar — ARKA EX',
  description: 'Autenticação de conta pessoal no portal público ARKA EX.',
  robots: { index: false, follow: false },
};

interface EntrarPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function EntrarPage({ searchParams }: EntrarPageProps) {
  const params = searchParams ? await searchParams : {};
  const originSummary = await resolveSanitizedOriginForPage(params.origin);
  const { sandboxModeEnabled } = getConsumerAuthUiRuntime();

  return (
    <ConsumerAuthClient
      mode="login"
      originSummary={originSummary}
      sandboxModeEnabled={sandboxModeEnabled}
    />
  );
}
