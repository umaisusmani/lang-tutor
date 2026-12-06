import { ChatsMenu } from '@/app/components/chats-menu';
import { PersonaAvatar } from '@/app/components/persona-avatar';
import type { PersonaProfile } from '@/lib/personas';
import type { Conversation } from '@/lib/types/db';

/**
 * The strip under the global header that belongs to this conversation: who you
 * are talking to, and the two thread-level actions (history, new chat).
 * Guests have no saved chats, so they get the persona only.
 */
export function ChatBar({ persona, signedIn, conversations, conversationId }: {
  persona: PersonaProfile;
  signedIn: boolean;
  conversations: Conversation[];
  conversationId: string | null;
}) {
  return (
    <div className="border-hair bg-paper w-full flex-none border-b">
      <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center gap-3 px-3 sm:px-6">
        <PersonaAvatar persona={persona} size={36} />
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-ink truncate text-lg font-bold">{persona.name}</span>
          {persona.city && <span className="text-ink-2 hidden truncate text-sm sm:inline">{persona.city}</span>}
        </div>
        {signedIn && (
          <div className="ml-auto">
            <ChatsMenu conversations={conversations} conversationId={conversationId} />
          </div>
        )}
      </div>
    </div>
  );
}
