import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { resolvePublicChurchBySlug } from '../../../../../../src/server/stage2b/publicQueries.ts';
import {
  buildChurchJsonLd,
  buildChurchMetadata,
  serializeJsonLdSafe,
} from '../../../lib/seo.ts';
import { ChurchManualMembershipButton } from '../../../components/church/ChurchManualMembershipButton.tsx';

export const dynamic = 'force-dynamic';

interface ChurchPageProps {
  params: Promise<{ slug: string }>;
}

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateMetadata({ params }: ChurchPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await resolvePublicChurchBySlug(slug);
  return buildChurchMetadata(resolved, slug);
}

export default async function ChurchPublicPage({ params }: ChurchPageProps) {
  const { slug } = await params;
  const resolved = await resolvePublicChurchBySlug(slug);

  if (!resolved.found || !resolved.church) {
    notFound();
  }

  // D2B-02 strict rule for pending churches:
  // Minimal identification + transparent verification notice + noindex, nofollow
  // + ZERO profile fields, ZERO church_contents, ZERO QR code UI/buttons.
  if (resolved.church.verificationStatus === 'pending') {
    const noticeMessage =
      resolved.seo.verificationNoticeMessage ??
      'Cadastro em verificação institucional. Os conteúdos públicos e o ingresso por QR Code permanecem indisponíveis até a conclusão da verificação.';

    return (
      <article className="mx-auto max-w-2xl space-y-6 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-8">
        <div className="space-y-2 border-b border-[#E5E0D5] pb-5">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
            Verificação Institucional Pendente
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#1C1917]">
            {resolved.church.name}
          </h1>
          <p className="font-mono text-xs text-[#57534E]">@{resolved.church.slug}</p>
        </div>

        <section
          aria-label="Aviso de verificação institucional"
          className="space-y-3 text-sm leading-relaxed text-[#1C1917]"
        >
          <p>{noticeMessage}</p>
          <p className="text-xs text-[#57534E]">
            Esta página não é indexada em mecanismos de busca enquanto a análise institucional não
            é concluída.
          </p>
        </section>

        <div className="border-t border-[#E5E0D5] pt-4 text-xs">
          <Link href="/" className="font-medium text-[#1E3A8A] hover:underline">
            ← Voltar ao diretório público verificado
          </Link>
        </div>
      </article>
    );
  }

  const church = resolved.church;
  const jsonLd = buildChurchJsonLd(resolved);
  const locationParts = [church.addressLine, church.city, church.stateUf, church.country].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  const coverUrl = safeExternalUrl(church.coverUrl);
  const logoUrl = safeExternalUrl(church.logoUrl);

  const normalizedLinks = church.officialLinks
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const href = safeExternalUrl(entry);
        return href ? { label: `Link oficial ${idx + 1}`, href } : null;
      }
      if (entry && typeof entry === 'object') {
        const href = safeExternalUrl(entry.url);
        return href ? { label: entry.label || href, href } : null;
      }
      return null;
    })
    .filter((item): item is { label: string; href: string } => item !== null);

  const contactEntries = Object.entries(church.publicContacts ?? {}).filter(
    ([, val]) => typeof val === 'string' && val.trim().length > 0,
  ) as Array<[string, string]>;

  return (
    <article className="space-y-12">
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLdSafe(jsonLd) }}
        />
      )}

      <header className="space-y-6 border-b border-[#E5E0D5] pb-10">
        {coverUrl && (
          <div className="overflow-hidden border border-[#E5E0D5] bg-[#F3EFE6]">
            <img
              src={coverUrl}
              alt={`Imagem institucional de ${church.name}`}
              referrerPolicy="no-referrer"
              className="h-56 w-full object-cover sm:h-72"
            />
          </div>
        )}

        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-5">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={`Emblema de ${church.name}`}
                referrerPolicy="no-referrer"
                className="h-16 w-16 shrink-0 border border-[#E5E0D5] bg-white object-cover"
              />
            )}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-medium uppercase tracking-[0.14em] text-[#1E3A8A]">
                  Instituição Verificada
                </span>
                {church.denomination && (
                  <span className="text-[#78350F]">· {church.denomination}</span>
                )}
              </div>
              <h1 className="font-editorial text-3xl font-semibold text-[#1C1917] sm:text-4xl">
                {church.name}
              </h1>
              {locationParts.length > 0 && (
                <p className="text-sm text-[#57534E]">{locationParts.join(' · ')}</p>
              )}
            </div>
          </div>

          <div className="space-y-2 border border-[#E5E0D5] bg-[#F3EFE6]/60 px-4 py-3 text-xs text-[#57534E]">
            <p className="font-medium text-[#1C1917]">Status de Ingresso</p>
            <p>
              {church.acceptingMemberships
                ? 'Recebendo solicitações de membresia'
                : 'Solicitações temporariamente fechadas'}
            </p>
            {church.acceptingMemberships ? (
              <ChurchManualMembershipButton
                churchId={church.id}
                churchSlug={church.slug}
                acceptingMemberships={church.acceptingMemberships}
              />
            ) : (
              <Link
                href={`/entrar?origin=${encodeURIComponent(`/igrejas/${church.slug}`)}`}
                className="inline-block pt-1 font-medium text-[#1E3A8A] hover:underline"
              >
                Entrar na sua conta →
              </Link>
            )}
          </div>
        </div>

        {church.bio && (
          <p className="max-w-3xl text-base leading-relaxed text-[#1C1917]">{church.bio}</p>
        )}
      </header>

      <div className="grid gap-10 lg:grid-cols-3">
        <section aria-labelledby="public-contents-heading" className="space-y-6 lg:col-span-2">
          <div className="border-b border-[#E5E0D5] pb-3">
            <h2 id="public-contents-heading" className="font-editorial text-2xl font-medium">
              Comunicados e Publicações Oficiais
            </h2>
          </div>

          {resolved.contents.length === 0 ? (
            <div className="border border-[#E5E0D5] bg-[#F3EFE6]/40 p-6 text-sm text-[#57534E]">
              Nenhum comunicado público publicado até o momento.
            </div>
          ) : (
            <div className="space-y-6">
              {resolved.contents.map((item) => (
                <section
                  key={item.id}
                  className="space-y-2 border-b border-[#E5E0D5] pb-6 last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-4 text-xs text-[#57534E]">
                    <span className="uppercase tracking-[0.12em] text-[#78350F]">
                      {item.contentType}
                    </span>
                    {item.publishedAt && (
                      <time dateTime={item.publishedAt}>
                        {new Date(item.publishedAt).toLocaleDateString('pt-BR')}
                      </time>
                    )}
                  </div>
                  <h3 className="font-editorial text-xl font-medium text-[#1C1917]">
                    {item.title}
                  </h3>
                  {item.body && (
                    <p className="text-sm leading-relaxed text-[#57534E]">{item.body}</p>
                  )}
                </section>
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-8">
          <section aria-labelledby="schedules-heading" className="border border-[#E5E0D5] bg-white/60 p-6">
            <h2 id="schedules-heading" className="font-editorial text-lg font-medium text-[#1C1917]">
              Horários e Cultos
            </h2>
            {church.serviceSchedules.length === 0 ? (
              <p className="mt-3 text-xs text-[#57534E]">Horários não informados.</p>
            ) : (
              <ul className="mt-4 space-y-3 text-sm">
                {church.serviceSchedules.map((slot, idx) => (
                  <li key={idx} className="border-b border-[#E5E0D5] pb-2 last:border-b-0 last:pb-0">
                    <p className="font-medium text-[#1C1917]">
                      {slot.label || slot.day || `Encontro ${idx + 1}`}
                    </p>
                    {(slot.day || slot.time) && (
                      <p className="text-xs text-[#57534E]">
                        {[slot.day, slot.time].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(contactEntries.length > 0 || normalizedLinks.length > 0) && (
            <section aria-labelledby="contacts-heading" className="border border-[#E5E0D5] bg-white/60 p-6">
              <h2 id="contacts-heading" className="font-editorial text-lg font-medium text-[#1C1917]">
                Canais Públicos
              </h2>

              {contactEntries.length > 0 && (
                <dl className="mt-4 space-y-2 text-xs">
                  {contactEntries.map(([key, value]) => (
                    <div key={key} className="flex flex-col">
                      <dt className="uppercase tracking-[0.1em] text-[#78350F]">{key}</dt>
                      <dd className="text-[#1C1917] break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {normalizedLinks.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-[#E5E0D5] pt-4 text-xs">
                  {normalizedLinks.map((linkItem) => (
                    <li key={linkItem.href}>
                      <a
                        href={linkItem.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1E3A8A] hover:underline break-all"
                      >
                        {linkItem.label} ↗
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}
