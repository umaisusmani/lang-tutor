'use client';

import { useActionState, useState } from 'react';

import { changePassword, deleteAccount, type AuthState } from '@/app/auth/actions';
import { Button } from '@/app/components/button';
import { Field, inputClassName } from '@/app/components/field';
import { Icon } from '@/app/components/glyph';
import { PasswordInput } from '@/app/components/password-input';
import { Chip } from '@/app/components/pill';

/** One titled block of the Settings page: a heading, a line saying what it
 * governs, and the controls. A flat bordered card, same as every other panel. */
export function SettingsSection({ id, title, description, children, tone = 'default' }: {
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <section id={id} className={`scroll-mt-20 bg-panel rounded-lg border p-5 sm:p-6 ${tone === 'danger' ? 'border-accent' : 'border-hair'}`}>
      <h2 className="text-ink text-xl font-bold">{title}</h2>
      {description && <p className="text-ink-2 mt-1 max-w-prose text-base">{description}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

export function PasswordSection({ hasPassword }: { hasPassword: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(changePassword, null);

  if (!hasPassword) {
    return (
      <SettingsSection id="password" title="Password" description="You sign in with Google, so there is no password to manage here.">
        <p className="text-ink-2 text-sm">Change or protect your sign-in from your Google account settings.</p>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection id="password" title="Password" description="Choose a new password. You'll need your current one to confirm it's you.">
      {/* Remount on success so the three fields clear and the message stays. */}
      <form key={state?.success ? 'done' : 'form'} action={action} className="flex max-w-md flex-col gap-4">
        <Field label="Current password" htmlFor="current-password">
          <PasswordInput id="current-password" name="current" autoComplete="current-password" required className={inputClassName} invalid={state?.field === 'current'} />
        </Field>
        <Field label="New password" htmlFor="settings-new-password" hint="6 to 128 characters.">
          <PasswordInput id="settings-new-password" name="password" autoComplete="new-password" minLength={6} maxLength={128} required className={inputClassName} invalid={state?.field === 'password'} />
        </Field>
        <Field label="Confirm new password" htmlFor="settings-confirm-password">
          <PasswordInput id="settings-confirm-password" name="confirmation" autoComplete="new-password" minLength={6} maxLength={128} required className={inputClassName} invalid={state?.field === 'confirmation'} />
        </Field>
        {state?.error && (
          <p role="alert" className="text-accent-ink flex items-start gap-2 text-sm">
            <Icon name="alert" size={18} className="mt-px flex-none" /> {state.error}
          </p>
        )}
        {state?.success && (
          <p role="status" className="text-ink flex items-start gap-2 text-sm">
            <Icon name="check" size={18} className="mt-px flex-none" /> {state.notice}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={pending} className="self-start">
          {pending ? 'Saving…' : 'Change password'}
        </Button>
      </form>
    </SettingsSection>
  );
}

export function SignInMethods({ methods }: { methods: string[] }) {
  const labels: Record<string, string> = { email: 'Email and password', google: 'Google' };
  return (
    <SettingsSection title="Sign-in methods" description="The ways you can get into this account.">
      <ul className="flex flex-wrap gap-2">
        {(methods.length ? methods : ['email']).map((method) => (
          <li key={method}><Chip tone="neutral">{labels[method] ?? method}</Chip></li>
        ))}
      </ul>
    </SettingsSection>
  );
}

export function DeleteAccountSection() {
  const [state, action, pending] = useActionState<AuthState, FormData>(deleteAccount, null);
  const [typed, setTyped] = useState('');
  return (
    <SettingsSection
      tone="danger"
      title="Delete account"
      description="Permanently removes your account, chats, saved words, notes and progress. Starvogel (German) and Starkuş (Turkish) share one sign-in, so this removes your data and login in both apps. This can't be undone. Export your data first if you want a copy."
    >
      <form action={action} className="flex max-w-md flex-col gap-4">
        <Field label="Type DELETE to confirm" htmlFor="delete-confirm">
          <input id="delete-confirm" name="confirm" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)}
            aria-invalid={Boolean(state?.error) || undefined} className={inputClassName} />
        </Field>
        {state?.error && <p role="alert" className="text-accent-ink text-sm">{state.error}</p>}
        <Button type="submit" variant="danger" disabled={pending || typed.trim() !== 'DELETE'} className="self-start">
          {pending ? 'Deleting…' : 'Delete my account'}
        </Button>
      </form>
    </SettingsSection>
  );
}
