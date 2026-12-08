import Link from 'next/link';
import { listVerifiedDirectoryChurches } from '../../../../src/server/stage2b/publicQueries.ts';

export const dynamic = 'force-dynamic';

export default async function PublicDirectoryHomePage() {
  const churches = await listVerifiedDirectoryChurches();

  return (
    <div className="space-y-12">
      <section className="border-b border-[#E5E0D5] pb-10">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
          Diretório Institucional Verificado
        </p>
        <h1 className="mt-3 max-w-3xl font-editorial text-4xl font-semibold leading-tight text-[#1C1917] sm:text-5xl">
          Igrejas verificadas no registro público do ARKA EX
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#57534E]">
          Consulte páginas institucionais oficiais, horários de celebração, comunicados e
          endereços verificados. Este portal exibe apenas registros aprovados para exibição
          pública, sem rankings nem métricas de audiência.
        </p>
      </section>

      <section aria-labelledby="verified-churches-heading" className="space-y-6">
        <div className="flex items-baseline justify-between border-b border-[#E5E0D5] pb-3">
          <h2 id="verified-churches-heading" className="font-editorial text-2xl font-medium">
            Acervo de Instituições Verificadas
          </h2>
          <span className="text-xs uppercase tracking-[0.12em] text-[#57534E]">
            Consulta Pública
          </span>
        </div>

        {churches.length === 0 ? (
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/60 p-8 text-sm text-[#57534E]">
            Nenhuma igreja verificada disponível para listagem pública neste momento.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {churches.map((church) => {
              const location = [church.city, church.stateUf, church.country]
                .filter((part): part is string => Boolean(part && part.trim().length > 0))
                .join(' · ');

              return (
                <article
                  key={church.id}
                  className="flex flex-col justify-between border border-[#E5E0D5] bg-white/70 p-6 transition-colors hover:border-[#1E3A8A]/50"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-xs font-medium uppercase tracking-[0.12em] text-[#1E3A8A]">
                        Verificada
                      </span>
                      {church.denomination && (
                        <span className="text-xs text-[#57534E]">{church.denomination}</span>
                      )}
                    </div>

                    <h3 className="mt-3 font-editorial text-2xl font-semibold text-[#1C1917]">
                      <Link
                        href={`/igrejas/${church.slug}`}
                        className="hover:text-[#1E3A8A] transition-colors"
                      >
                        {church.name}
                      </Link>
                    </h3>

                    {location && <p className="mt-1 text-sm text-[#57534E]">{location}</p>}

                    {church.bio && (
                      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#57534E]">
                        {church.bio}
                      </p>
                    )}
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-[#E5E0D5] pt-4 text-xs">
                    <span className="text-[#57534E]">
                      {church.acceptingMemberships
                        ? 'Recebendo membros'
                        : 'Ingresso fechado no momento'}
                    </span>
                    <Link
                      href={`/igrejas/${church.slug}`}
                      className="font-medium text-[#1E3A8A] hover:underline"
                    >
                      Acessar página oficial →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
