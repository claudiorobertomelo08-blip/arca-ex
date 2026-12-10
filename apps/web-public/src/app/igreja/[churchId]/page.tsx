import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChurchPwaManagementClient } from '../../../components/church/ChurchPwaManagementClient.tsx';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Gestão da Igreja — ARKA EX',
    description: 'Painel institucional da igreja no PWA (web_consumer).',
    referrer: 'no-referrer',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

interface ChurchPwaPageProps {
  params: Promise<{ churchId: string }>;
}

export default async function ChurchPwaManagementPage({ params }: ChurchPwaPageProps) {
  const { churchId } = await params;
  if (!UUID_REGEX.test(churchId)) {
    notFound();
  }

  return <ChurchPwaManagementClient churchId={churchId} />;
}
