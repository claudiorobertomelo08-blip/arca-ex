import type { Metadata } from 'next';
import { MinhaContaClient } from '../../components/consumer/MinhaContaClient.tsx';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Minha Conta — ARKA EX',
    description: 'Painel pessoal do membro e seguidor no ARKA EX.',
    referrer: 'no-referrer',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

export default async function MinhaContaPage() {
  return <MinhaContaClient />;
}
