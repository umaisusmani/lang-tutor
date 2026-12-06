'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { requestPasswordReset, updatePassword, type AuthState } from '@/app/auth/actions';
import { Button } from '@/app/components/button';
import { Field, inputClassName } from '@/app/components/field';
import { PasswordInput } from '@/app/components/password-input';

export function PasswordResetForm({ updating, invalidLink }: { updating: boolean; invalidLink: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(updating ? updatePassword : requestPasswordReset, null);
  return (
    <div className="border-hair bg-panel flex flex-col gap-4 rounded-lg border p-6">
      <h1 className="font-display text-3xl leading-none">
        {state?.success ? 'Password updated' : updating ? 'Choose a new password' : 'Reset your password'}
      </h1>
      {invalidLink && (
        <p role="alert" className="text-accent-ink text-sm">
          That reset link is invalid or has expired. Request a new one below.
        </p>
      )}
      {state?.success ? (
        <Button
          variant="primary"
          size="lg"
          href="/"
          className="w-fit no-underline"
        >
          Continue to chat
        </Button>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          {updating ? (
            <>
              <Field label="New password" htmlFor="new-password">
                <PasswordInput id="new-password" name="password" minLength={6} maxLength={128} autoComplete="new-password" required className={inputClassName} />
              </Field>
              <Field label="Confirm password" htmlFor="confirm-password">
                <PasswordInput id="confirm-password" name="confirmation" minLength={6} maxLength={128} autoComplete="new-password" required className={inputClassName} />
              </Field>
            </>
          ) : (
            <>
              <p className="text-ink-2 text-base">
                Enter your account’s email address. We’ll send you a link to choose a new password.
              </p>
              <Field label="Email" htmlFor="reset-email">
                <input id="reset-email" name="email" type="email" autoComplete="email" defaultValue={state?.email} required className={inputClassName} />
              </Field>
            </>
          )}
          {state?.error && (
            <p role="alert" className="text-accent-ink text-sm">{state.error}</p>
          )}
          {state?.notice && (
            <p role="status" className="text-ink-2 text-sm">{state.notice}</p>
          )}
          <Button
            variant="primary"
            size="lg"
            disabled={pending}
            type="submit"
            className="mt-1"
          >
            {pending ? 'Please wait…' : updating ? 'Save new password' : 'Send reset link'}
          </Button>
        </form>
      )}
      <div className="text-ink-2 flex flex-col gap-2 text-sm">
        <Link href="/login" className="hover:text-ink flex min-h-11 items-center underline underline-offset-[3px]">Back to sign in</Link>
        {updating && !state?.success && (
          <Link href="/login/reset" className="hover:text-ink flex min-h-11 items-center underline underline-offset-[3px]">Request another reset link</Link>
        )}
      </div>
    </div>
  );
}
