import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const changePassword = vi.hoisted(() => vi.fn());
const deleteAccount = vi.hoisted(() => vi.fn());
vi.mock('@/app/auth/actions', () => ({ changePassword, deleteAccount }));

import { DeleteAccountSection, PasswordSection, SignInMethods } from '@/app/settings/settings-forms';

beforeEach(() => { changePassword.mockReset(); deleteAccount.mockReset(); });
afterEach(cleanup);

async function fillPasswordForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Current password'), 'old-password');
  await user.type(screen.getByLabelText('New password'), 'new-password');
  await user.type(screen.getByLabelText('Confirm new password'), 'new-password');
  await user.click(screen.getByRole('button', { name: 'Change password' }));
}

test('a wrong current password is announced and the fields are flagged', async () => {
  changePassword.mockResolvedValue({ error: 'Your current password is wrong.', field: 'current' });
  const user = userEvent.setup();
  render(<PasswordSection hasPassword />);
  await fillPasswordForm(user);

  expect(await screen.findByRole('alert')).toHaveTextContent('Your current password is wrong.');
  expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('New password')).not.toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Confirm new password')).not.toHaveAttribute('aria-invalid', 'true');
  expect(changePassword).toHaveBeenCalledOnce();
  const sent = changePassword.mock.calls[0][1] as FormData;
  expect(sent.get('current')).toBe('old-password');
  expect(sent.get('password')).toBe('new-password');
});

test('a successful change confirms it and clears the three fields', async () => {
  changePassword.mockResolvedValue({ success: true, notice: 'Your password has been changed.' });
  const user = userEvent.setup();
  render(<PasswordSection hasPassword />);
  await fillPasswordForm(user);

  expect(await screen.findByRole('status')).toHaveTextContent('Your password has been changed.');
  await waitFor(() => expect(screen.getByLabelText('Current password')).toHaveValue(''));
  expect(screen.getByLabelText('New password')).toHaveValue('');
});

test('a Google-only account is told there is no password to change, with no form', () => {
  render(<PasswordSection hasPassword={false} />);
  expect(screen.getByText(/sign in with Google/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument();
});

test('delete stays disabled until DELETE is typed exactly, then submits the confirmation', async () => {
  deleteAccount.mockResolvedValue({ error: 'Could not delete the account. Please try again.' });
  const user = userEvent.setup();
  render(<DeleteAccountSection />);
  const button = screen.getByRole('button', { name: 'Delete my account' });
  expect(button).toBeDisabled();

  await user.type(screen.getByLabelText('Type DELETE to confirm'), 'delete');
  expect(button).toBeDisabled();
  await user.clear(screen.getByLabelText('Type DELETE to confirm'));
  await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
  expect(button).toBeEnabled();

  await user.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the account');
  expect((deleteAccount.mock.calls[0][1] as FormData).get('confirm')).toBe('DELETE');
});

test('sign-in methods are listed by their plain names', () => {
  render(<SignInMethods methods={['email', 'google']} />);
  expect(screen.getByText('Email and password')).toBeInTheDocument();
  expect(screen.getByText('Google')).toBeInTheDocument();
});

test('a mismatch flags the confirmation field, not the current password', async () => {
  changePassword.mockResolvedValue({ error: 'The new passwords do not match.', field: 'confirmation' });
  const user = userEvent.setup();
  render(<PasswordSection hasPassword />);
  await fillPasswordForm(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
  expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Current password')).not.toHaveAttribute('aria-invalid', 'true');
});
