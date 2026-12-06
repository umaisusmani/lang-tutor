'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { buttonClassName } from '@/app/components/button';
import { useConfirm } from '@/app/components/confirm-modal';
import { Icon } from '@/app/components/glyph';
import { notifyError } from '@/app/components/toaster';
import { deleteConversationAction } from '@/app/conversations/actions';
import type { Conversation } from '@/lib/types/db';

/**
 * "Chats" (history) and "New chat", the two actions that belong to the thread
 * rather than to the app: they live on the chat's own sub-bar, not in the
 * global header, so the header can be the same on every page.
 */
export function ChatsMenu({ conversations, conversationId }: {
  conversations: Conversation[];
  conversationId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const confirm = useConfirm();
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        trigger.current?.focus();
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
  }, [open]);

  async function handleDelete(chat: Conversation) {
    const ok = await confirm({
      title: 'Delete this chat?',
      description: (
        <>
          &ldquo;{chat.title ?? 'Untitled'}&rdquo; and all of its messages will be permanently
          deleted. Words you saved from it stay in your Words list.
        </>
      ),
      confirmLabel: 'Delete chat',
      tone: 'danger',
    });
    if (!ok) return;

    setDeletingId(chat.id);
    // A rejected promise (network drop) is a failed delete just like
    // `ok: false`, so both fall through to the same notice below.
    let deleted = false;
    try {
      ({ ok: deleted } = await deleteConversationAction(chat.id));
    } catch {
      // deleted stays false
    } finally {
      setDeletingId(null);
    }

    if (!deleted) {
      notifyError("Couldn't delete that chat. Please try again.", `delete-${chat.id}`);
      return;
    }
    // Only leave once the delete has really happened, and only if the chat
    // being deleted is the one on screen: deleting a different one from the
    // menu shouldn't yank you out of what you're reading.
    if (chat.id === conversationId) router.push('/?c=new');
  }

  return (
    <div className="flex items-center gap-1">
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
        }}
      >
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls="conversation-panel"
          onClick={() => setOpen((value) => !value)}
          className={buttonClassName('ghost', 'md', 'min-w-11 gap-1.5 !px-2.5')}
        >
          <Icon name="history" size={18} />
          <span className="max-sm:sr-only">Chats</span>
          {conversations.length > 0 && <span className="text-ink-3 max-sm:sr-only">{conversations.length}</span>}
        </button>

        {open && (
          <>
            <button
              type="button"
              aria-label="Close menu"
              tabIndex={-1}
              onClick={() => { setOpen(false); trigger.current?.focus(); }}
              className="fixed inset-0 z-10 cursor-default"
            />
            <div
              id="conversation-panel"
              ref={panel}
              role="region"
              aria-label="Conversations"
              className="border-hair bg-panel fixed top-[112px] right-3 z-20 flex w-[280px] max-w-[calc(100vw-1.5rem)] animate-[fade-rise_160ms_ease-out] flex-col rounded-lg border p-1.5 shadow-float sm:absolute sm:top-full sm:right-0 sm:mt-1"
            >
              <Link
                href="/?c=new"
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center gap-2 rounded-md px-2.5 py-2 text-sm font-semibold no-underline ${
                  conversationId === null ? 'bg-soft text-ink' : 'text-ink hover:bg-soft'
                }`}
              >
                <Icon name="plus" size={16} />
                New chat
              </Link>
              {conversations.length > 0 && <div className="bg-hair my-1.5 h-px" />}
              <div className="flex max-h-[280px] flex-col overflow-y-auto">
                {conversations.map((chat) => {
                  const current = chat.id === conversationId;
                  return (
                    <div
                      key={chat.id}
                      className={`group flex items-center rounded-md ${current ? 'bg-soft' : 'hover:bg-soft'} ${
                        deletingId === chat.id ? 'pointer-events-none opacity-50' : ''
                      }`}
                    >
                      <Link
                        href={`/?c=${chat.id}`}
                        onClick={() => setOpen(false)}
                        className={`flex min-h-11 min-w-0 flex-1 items-center truncate px-2.5 py-2 text-sm no-underline ${
                          current ? 'text-ink font-semibold' : 'text-ink-2 group-hover:text-ink'
                        }`}
                        aria-current={current ? 'page' : undefined}
                      >
                        {chat.title ?? 'Untitled'}
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleDelete(chat)}
                        aria-label={`Delete chat: ${chat.title ?? 'Untitled'}`}
                        title="Delete chat"
                        className="text-ink-2 hover:text-accent-ink mr-1 flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-md"
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      <Link href="/?c=new" className={buttonClassName('ghost', 'md', 'min-w-11 gap-1.5 !px-2.5')}>
        <Icon name="plus" size={18} />
        <span className="max-sm:sr-only">New chat</span>
      </Link>
    </div>
  );
}
