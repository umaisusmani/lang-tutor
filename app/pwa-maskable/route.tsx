import { pwaIcon } from '@/app/pwa-icon';

// Not an `icon*.tsx` file on purpose: those are auto-linked as <link rel="icon">
// and would become the browser-tab favicon. This one is only for the manifest's
// `purpose: "maskable"` entry.
export const dynamic = 'force-static';

export async function GET() {
  return pwaIcon(512, 'maskable');
}
