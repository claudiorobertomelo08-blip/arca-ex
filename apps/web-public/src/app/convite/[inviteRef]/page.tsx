import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InviteEntryClient } from '../../../components/invites/InviteEntryClient.tsx';
import { resolvePublicChurchSummaryById } from '../../../lib/publicChurchInviteServer.ts';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface InviteRefPageProps {
  params: Promise<{ inviteRef: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Convite Institucional — ARKA EX',
    description: 'Resolução neutra de endereço de convite institucional no ARKA EX.',
    referrer: 'no-referrer',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

export default async function InviteReferencePage({ params }: InviteRefPageProps) {
  const { inviteRef } = await params;
  const cleanRef = typeof inviteRef === 'string' ? inviteRef.trim() : '';

  if (UUID_REGEX.test(cleanRef)) {
    const resolved = await resolvePublicChurchSummaryById(cleanRef);
    if (!resolved.found || !resolved.church) {
      notFound();
    }
    if (resolved.church.verificationStatus !== 'verified') {
      return (
        <article className="mx-auto max-w-xl space-y-5 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-8">
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            {resolved.church.name}
          </h1>
          <p className="text-sm leading-relaxed text-[#57534E]">
            Esta instituição não está apta para ingresso via convite neste momento.
          </p>
          <Link href="/" className="inline-block text-xs font-medium text-[#1E3A8A] hover:underline">
            ← Voltar ao diretório público
          </Link>
        </article>
      );
    }
    return <InviteEntryClient initialChurch={resolved.church} />;
  }

  // Non-UUID or legacy reference: neutral display without reflecting sensitive parameter values
  return (
    <article className="mx-auto max-w-xl space-y-5 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-8">
      <div className="space-y-2 border-b border-[#E5E0D5] pb-4">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
          Referência de Convite Inválida
        </p>
        <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Não foi possível localizar um convite ativo
        </h1>
      </div>
      <p className="text-sm leading-relaxed text-[#57534E]">
        Os convites oficiais do ARKA EX utilizam o identificador imutável da igreja verificada. Solicite
        um novo QR Code atualizado à liderança da sua igreja ou busque a instituição no diretório público.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-[44px] items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
      >
        Ir para o diretório público →
      </Link>
    </article>
  );
}
