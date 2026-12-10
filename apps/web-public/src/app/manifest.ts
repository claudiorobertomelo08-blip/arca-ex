import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'ARKA EX — Igrejas e Comunidade',
    short_name: 'ARKA EX',
    description:
      'Portal público institucional, acesso seguro por QR Code e acompanhamento da sua igreja no ARKA EX.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FBF9F5',
    theme_color: '#1E3A8A',
    lang: 'pt-BR',
    icons: [
      {
        src: '/icons/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
