import type { MetadataRoute } from 'next';

/** Name, colours and icon when someone adds the site to a home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ARS Big Day', short_name: 'ARS Big Day', description: 'Spin & Win at participating ARS Green Steel dealers.',
    start_url: '/', display: 'browser', background_color: '#04173f', theme_color: '#04173f',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/brand/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
