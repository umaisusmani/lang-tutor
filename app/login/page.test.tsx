import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('@/app/auth/actions', () => ({
  signIn,
  signUp: vi.fn(),
  signInWithGoogle: vi.fn(),
  verifySignupCode: vi.fn(),
  resendConfirmation: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

import LoginPage from '@/app/login/page';

beforeEach(() => signIn.mockReset());
afterEach(cleanup);

test('a failed sign-in keeps the email and shows the error, so only the password is retyped', async () => {
  signIn.mockResolvedValue({ error: 'Invalid login credentials', email: 'ada@example.com' });
  const user = userEvent.setup();
  render(<LoginPage />);

  await user.type(screen.getByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'wrong-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials');
  // React clears uncontrolled fields after a form action; the email must survive that.
  await waitFor(() => expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com'));
  expect(screen.getByLabelText('Email')).toBeInvalid();
});

test('the register toggle switches the form without losing the page', () => {
  render(<LoginPage />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome back');
  fireEvent.click(screen.getByRole('button', { name: 'No account yet? Register' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Los geht's");
  expect(screen.getByRole('button', { name: 'Register' })).toBeInTheDocument();
});
