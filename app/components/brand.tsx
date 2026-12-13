import Link from 'next/link';
import { activeLanguage } from '@/lib/languages';

/**
 * Logo tile + wordmark lockup, shared by the chat, login and vocab headers.
 *
 * It links to a fresh chat (`/?c=new`, same target as "+ new chat") everywhere
 * it appears: it offers a fresh chat from /vocab and /login. Plain `/` would
 * reopen the learner's latest conversation, which is what the chats menu is for.
 *
 * The mark is the bird on an accent tile. It is drawn to run off its left and
 * bottom edges, so it sits in that corner and the tile does the clipping. The
 * favicon and PWA icons are still the "S" (app/pwa-icon.tsx). The wordmark is
 * the condensed display voice.
 */
export function Brand({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  // Labelled on the link because the wordmark, its only text, is hidden on narrow phones.
  return (
    <Link href="/?c=new" aria-label={activeLanguage.appName} className="flex min-h-11 items-center gap-2 no-underline">
      <div className="bg-accent hover:animate-[wiggle_400ms_ease-in-out] relative h-9 w-9 flex-none overflow-hidden rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed file from /public */}
        <img src="/logo-bird.webp" alt="" width={144} height={121} className="absolute bottom-0 left-0 w-[90%]" />
      </div>
      <span className={`font-display text-ink text-2xl leading-none ${compactOnMobile ? 'max-[379px]:hidden' : ''}`}>
        {activeLanguage.appName}
      </span>
    </Link>
  );
}
