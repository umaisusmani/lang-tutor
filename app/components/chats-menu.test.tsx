import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ChatsMenu } from '@/app/components/chats-menu';
import type { Conversation } from '@/lib/types/db';

const push = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
const deleteConversation = vi.hoisted(() => vi.fn());
const notifyError = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/app/conversations/actions', () => ({ deleteConversationAction: deleteConversation }));
vi.mock('@/app/components/toaster', () => ({ notifyError }));
vi.mock('@/app/components/confirm-modal', () => ({ useConfirm: () => confirm }));

const chat = (id: string, title: string): Conversation => ({
  id, user_id: 'u', title, persona_id: null, created_at: '2026-01-01T00:00:00.000Z',
});
const conversations = [chat('a', 'First conversation'), chat('b', 'Second conversation')];

beforeEach(() => {
  push.mockReset(); confirm.mockReset(); deleteConversation.mockReset(); notifyError.mockReset();
});
afterEach(cleanup);

function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: /Chats/ }));
  return screen.getByRole('region', { name: 'Conversations' });
}

test('lists the conversations, marks the open one, and focuses into the list', () => {
  render(<ChatsMenu conversations={conversations} conversationId="a" />);
  const list = openMenu();
  expect(within(list).getByRole('link', { name: 'First conversation' })).toHaveAttribute('aria-current', 'page');
  expect(within(list).getByRole('link', { name: 'Second conversation' })).toHaveAttribute('href', '/?c=b');
  expect(within(list).getByRole('link', { name: 'New chat' })).toHaveFocus();
});

test('Escape closes the list and returns focus to the trigger', () => {
  render(<ChatsMenu conversations={conversations} conversationId="a" />);
  openMenu();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: 'Conversations' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Chats/ })).toHaveFocus();
});

test('deleting the open chat asks first, then leaves for a new chat', async () => {
  confirm.mockResolvedValue(true);
  deleteConversation.mockResolvedValue({ ok: true });
  render(<ChatsMenu conversations={conversations} conversationId="a" />);
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat: First conversation' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/?c=new'));
  expect(deleteConversation).toHaveBeenCalledWith('a');
});

test('deleting a different chat does not move you out of the one you are reading', async () => {
  confirm.mockResolvedValue(true);
  deleteConversation.mockResolvedValue({ ok: true });
  render(<ChatsMenu conversations={conversations} conversationId="a" />);
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat: Second conversation' }));
  await waitFor(() => expect(deleteConversation).toHaveBeenCalledWith('b'));
  expect(push).not.toHaveBeenCalled();
});

test('declining the confirmation deletes nothing, and a failed delete is reported', async () => {
  confirm.mockResolvedValueOnce(false);
  render(<ChatsMenu conversations={conversations} conversationId="a" />);
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat: Second conversation' }));
  await waitFor(() => expect(confirm).toHaveBeenCalled());
  expect(deleteConversation).not.toHaveBeenCalled();

  confirm.mockResolvedValueOnce(true);
  deleteConversation.mockResolvedValue({ ok: false });
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat: Second conversation' }));
  await waitFor(() => expect(notifyError).toHaveBeenCalled());
  expect(push).not.toHaveBeenCalled();
});
