import type { MetadataRoute } from 'next';
import { activeLanguage } from '@/lib/languages';

export default function manifest(): MetadataRoute.Manifest {
  return {
    // A stable id, so changing start_url later doesn't make browsers treat this
    // as a different app (and orphan existing installs).
    id: '/',
    name: activeLanguage.appName,
    short_name: activeLanguage.appName,
    description: activeLanguage.appDescription,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    lang: 'en',
    categories: ['education'],
    background_color: activeLanguage.backgroundColor,
    theme_color: activeLanguage.themeColor,
    icons: [
      { src: '/icon', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon1', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Long-press the home-screen icon for these. Each lands where the work is,
    // so "add a word" or "new chat" is one press from the home screen.
    shortcuts: [
      { name: 'New chat', url: '/?c=new', icons: [{ src: '/icon', sizes: '192x192', type: 'image/png' }] },
      { name: 'Words', url: '/vocab', icons: [{ src: '/icon', sizes: '192x192', type: 'image/png' }] },
      { name: 'Notes', url: '/notes', icons: [{ src: '/icon', sizes: '192x192', type: 'image/png' }] },
    ],
  };
}
