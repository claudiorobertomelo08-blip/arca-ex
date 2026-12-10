import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InviteEntryClient } from '../../../components/invites/InviteEntryClient.tsx';
import { resolvePublicChurchSummaryById } from '../../../lib/publicChurchInviteServer.ts';

export const dynamic = 'force-dynamic';

interface InviteChurchPageProps {
  params: Promise<{ churchId: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Convite Institucional — ARKA EX',
    description: 'Confirmação segura de ingresso em instituição verificada no ARKA EX.',
    referrer: 'no-referrer',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

export default async function InviteChurchPage({ params }: InviteChurchPageProps) {
  const { churchId } = await params;
  const resolved = await resolvePublicChurchSummaryById(churchId);

  if (!resolved.found || !resolved.church) {
    notFound();
  }

  if (resolved.church.verificationStatus !== 'verified') {
    return (
      <article className="mx-auto max-w-xl space-y-5 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-8">
        <div className="space-y-2 border-b border-[#E5E0D5] pb-4">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
            Convite Indisponível
          </p>
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            {resolved.church.name}
          </h1>
        </div>
        <p className="text-sm leading-relaxed text-[#1C1917]">
          Esta instituição ainda está em verificação institucional. O ingresso por QR Code oficial é
          liberado exclusivamente após a verificação (D2B-07).
        </p>
        <div className="flex flex-wrap gap-4 pt-2 text-xs">
          <Link href={`/igrejas/${resolved.church.slug}`} className="font-medium text-[#1E3A8A] hover:underline">
            Ver situação pública →
          </Link>
          <Link href="/" className="text-[#57534E] hover:underline">
            Diretório público
          </Link>
        </div>
      </article>
    );
  }

  return <InviteEntryClient initialChurch={resolved.church} />;
}
