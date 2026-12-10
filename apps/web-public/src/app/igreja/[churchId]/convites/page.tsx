import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChurchQrInviteManager } from '../../../../components/church/ChurchQrInviteManager.tsx';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = {
  title: 'QR Code e Convite Institucional | ARKA EX',
  robots: { index: false, follow: false },
};

interface ChurchInvitesPageProps {
  params: Promise<{ churchId: string }>;
}

export default async function WebConsumerChurchInvitesPage({ params }: ChurchInvitesPageProps) {
  const { churchId } = await params;
  if (!UUID_REGEX.test(churchId)) {
    notFound();
  }

  return <ChurchQrInviteManager churchId={churchId} />;
}
