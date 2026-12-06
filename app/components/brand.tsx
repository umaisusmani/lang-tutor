import Link from 'next/link';
import { activeLanguage } from '@/lib/languages';

/**
 * Logo tile + wordmark lockup, shared by the chat, login and vocab headers.
 *
 * It links to a fresh chat (`/?c=new`, same target as "+ new chat") everywhere
 * it appears: it offers a fresh chat from /vocab and /login. Plain `/` would
 * reopen the learner's latest conversation, which is what the chats menu is for.
 *
 * The tile is the same "S" as the PWA icon, flat yellow with no border, so the
 * app and the home-screen icon read as one mark. The wordmark is the condensed
 * display voice.
 */
export function Brand({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  return (
    <Link href="/?c=new" className="flex min-h-11 items-center gap-2 no-underline">
      <div className="bg-yellow text-on-bright font-display hover:animate-[wiggle_400ms_ease-in-out] flex h-8 w-8 flex-none items-center justify-center rounded-md text-xl leading-none">
        S
      </div>
      <span className={`font-display text-ink text-2xl leading-none ${compactOnMobile ? 'max-[379px]:hidden' : ''}`}>
        {activeLanguage.appName}
      </span>
    </Link>
  );
}
