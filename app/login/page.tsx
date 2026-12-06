'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useActionState, useEffect, useRef, useState } from 'react';

import {
  resendConfirmation,
  signIn,
  signInWithGoogle,
  signUp,
  verifySignupCode,
  type AuthState,
} from '@/app/auth/actions';
import { Brand } from '@/app/components/brand';
import { Button, buttonClassName } from '@/app/components/button';
import { Field, inputClassName } from '@/app/components/field';
import { GoogleMark, Icon } from '@/app/components/glyph';
import { PasswordInput } from '@/app/components/password-input';
import { PersonaAvatar } from '@/app/components/persona-avatar';
import { FALLBACK_PERSONA } from '@/lib/personas';

/** Seconds the server enforces between confirmation emails; purely cosmetic
 * (the resend button still just hits the server action), so a wrong guess
 * only costs an early-enabled button rather than a broken request. */
const RESEND_COOLDOWN_SECONDS = 60;

// useSearchParams() (used below, for surfacing a failed Google redirect)
// requires a Suspense boundary in the App Router -- without one, this page
// can't be statically rendered at all. The default export just provides that
// boundary; LoginForm has the actual page.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function GuestChatLink() {
  return (
    <Link
      href="/"
      className={buttonClassName('secondary', 'md', 'ml-auto')}
    >
      Chat as guest
    </Link>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup'>(
    () => (searchParams.get('mode') === 'signup' ? 'signup' : 'signin'),
  );
  const action = mode === 'signin' ? signIn : signUp;
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, null);
  // The address whose code screen the learner backed out of ("use a different
  // email"), so the same pending state doesn't bring the screen straight back.
  const [dismissedEmail, setDismissedEmail] = useState<string | null>(null);

  // Set by app/auth/callback/route.ts when Google's code exchange fails, or
  // by signInWithGoogle() if Supabase never returned a redirect URL at all.
  const errorParam = searchParams.get('error');
  const oauthFailed = errorParam === 'auth_callback_failed' || errorParam === 'oauth_failed';
  const confirmFailed = errorParam === 'confirm_failed';

  const failed = Boolean(state?.error);

  if (state?.pendingEmail && state.pendingEmail !== dismissedEmail) {
    return (
      <ConfirmCodeScreen
        email={state.pendingEmail}
        notice={state.notice}
        error={state.error}
        onBack={() => setDismissedEmail(state.pendingEmail ?? null)}
      />
    );
  }

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col items-center px-[18px] pb-6">
      <header className="flex w-full max-w-[1080px] flex-wrap items-center gap-3 pt-5 pb-3">
        <Brand />
      </header>
      <div className="flex w-full max-w-[860px] flex-1 flex-col">

        <main className="mx-auto flex max-w-[420px] flex-1 flex-col justify-center gap-[22px] py-12">
          <div className="flex flex-col items-center gap-2 text-center">
            <PersonaAvatar persona={FALLBACK_PERSONA} size={48} />
            <h1 className="font-display text-5xl leading-none">
              {mode === 'signin' ? (
                <>Welcome <span className="text-accent">back</span>.</>
              ) : (
                <>Los <span className="text-accent">geht&apos;s</span>.</>
              )}
            </h1>
            <p className="text-ink-2 text-base">
              {mode === 'signin'
                ? `${FALLBACK_PERSONA.name} saved your seat — keep your saved words and conversation history.`
                : 'Free account: saved progress, saved words, and 35 messages a day.'}
            </p>
          </div>

          <form action={formAction} className="flex flex-col gap-4">
            <Field label="Email" htmlFor="email">
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                defaultValue={state?.email}
                aria-invalid={failed || undefined}
                placeholder="you@example.com"
                className={inputClassName}
              />
            </Field>

            <Field
              label="Password"
              htmlFor="password"
              trailing={mode === 'signin' ? (
                <Link href="/login/reset" className="text-accent-ink -my-3 py-3 text-sm font-semibold underline">Forgot password?</Link>
              ) : undefined}
            >
              <PasswordInput
                id="password"
                name="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                invalid={failed}
                className={inputClassName}
              />
            </Field>

            {state?.error && (
              <p role="alert" className="text-accent-ink flex items-start gap-2 text-sm">
                <Icon name="alert" size={18} className="mt-px flex-none" />
                {state.error}
              </p>
            )}
            {state?.notice && <p className="text-ink-2 text-sm">{state.notice}</p>}

            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={pending}
              className="mt-1"
            >
              {pending ? 'Signing in…' : mode === 'signin' ? 'Sign in' : 'Register'}
            </Button>
          </form>

          {confirmFailed && (
            <p role="alert" className="text-accent-ink text-sm">
              That confirmation link didn&apos;t work. Sign in and we&apos;ll send a code instead.
            </p>
          )}

          {oauthFailed && (
            <p role="alert" className="text-accent-ink text-sm">
              Google sign-in failed. Please try again.
            </p>
          )}

          <div className="text-ink-3 flex items-center gap-3 text-sm">
            <div className="bg-hair h-px flex-1" />
            or
            <div className="bg-hair h-px flex-1" />
          </div>

          <form action={signInWithGoogle}>
            <Button
              variant="secondary"
              type="submit"
              className="w-full"
            >
              <GoogleMark size={18} />
              Continue with Google
            </Button>
          </form>

          <div className="text-ink-2 flex flex-col text-sm">
            <button
              type="button"
              onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
              className="hover:text-ink min-h-11 cursor-pointer text-left underline underline-offset-[3px]"
            >
              {mode === 'signin' ? 'No account yet? Register' : 'Already have an account? Sign in'}
            </button>
            <Link href="/" className="text-ink-2 hover:text-ink flex min-h-11 items-center no-underline">
              <span className="underline underline-offset-[3px]">Try as a guest</span>
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}

/** The 8-digit code as a row of boxes, purely decorative: the real input sits
 * transparently on top of it (see ConfirmCodeScreen) and carries the value,
 * focus and typing -- this just mirrors what's been typed so far. */
function OtpBoxes({ value, length = 8 }: { value: string; length?: number }) {
  const half = length / 2;
  const box = (i: number) => (
    <span
      key={i}
      className={`bg-panel flex h-12 w-8 flex-none items-center justify-center rounded-md border text-xl font-semibold tabular-nums ${
        i === value.length ? 'border-ink ring-3 ring-mark' : 'border-control'
      }`}
    >
      {value[i] ?? ''}
    </span>
  );
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-1.5">
      {Array.from({ length: half }, (_, i) => box(i))}
      <span className="bg-hair mx-1 h-6 w-px flex-none" />
      {Array.from({ length: half }, (_, i) => box(half + i))}
    </div>
  );
}

/** A bordered callout for a single important line, matching the design's
 * "call" box -- used here for the code-screen context and its errors. */
function Callout({ tone = 'default', label, children }: {
  tone?: 'default' | 'error';
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={`flex animate-[fade-rise_160ms_ease-out] flex-col gap-1 rounded-lg border px-4 py-3 ${
        tone === 'error' ? 'border-accent bg-panel' : 'border-hair bg-panel'
      }`}
    >
      <span className={`text-sm font-semibold ${tone === 'error' ? 'text-accent-ink' : 'text-ink-2'}`}>{label}</span>
      <span className="text-ink text-base">{children}</span>
    </div>
  );
}

/**
 * Second step of registering: the confirmation email carries a numeric code,
 * entered here instead of following a link, so it works from any device and
 * isn't spent by an email scanner opening the link first.
 */
function ConfirmCodeScreen({
  email,
  notice,
  error,
  onBack,
}: {
  email: string;
  notice?: string;
  error?: string;
  onBack: () => void;
}) {
  const [verifyState, verifyAction, verifying] = useActionState<AuthState, FormData>(
    verifySignupCode,
    null,
  );
  const [resendState, resendAction, resending] = useActionState<AuthState, FormData>(
    resendConfirmation,
    null,
  );
  const [code, setCode] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  // A code was already sent before this screen ever shows (signIn/signUp send
  // one), so the cooldown starts right away (the lazy useState initializer),
  // then restarts on every resend click -- optimistically, the moment the
  // (enabled) button is clicked, rather than waiting on the action's result,
  // since the button is only clickable once the previous cooldown has
  // already cleared anyway.
  const [cooldownUntil, setCooldownUntil] = useState(() => Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  const shownError = verifyState?.error ?? resendState?.error ?? error;
  const shownNotice = resendState?.notice ?? verifyState?.notice ?? notice;

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col items-center px-[18px] pb-6">
      <header className="flex w-full max-w-[1080px] flex-wrap items-center gap-3 pt-5 pb-3">
        <Brand />
        <GuestChatLink />
      </header>
      <div className="flex w-full max-w-[860px] flex-1 flex-col">
        <main className="mx-auto flex max-w-[420px] flex-1 flex-col justify-center gap-[22px] py-12">
          <div className="flex flex-col items-center gap-2 text-center">
            <PersonaAvatar persona={FALLBACK_PERSONA} size={48} />
            <h1 className="font-display text-5xl leading-none">
              Check your <span className="text-accent">inbox</span>.
            </h1>
          </div>

          <Callout label="Confirm your account">
            We sent a code to <span className="text-ink font-semibold">{email}</span>. Enter it
            below to finish creating your account.
          </Callout>

          <form ref={formRef} action={verifyAction} className="flex flex-col gap-2.5">
            <input type="hidden" name="email" value={email} />
            <label className="text-ink text-sm font-semibold" htmlFor="code">
              Confirmation code
            </label>
            <div className="relative">
              <OtpBoxes value={code} />
              <input
                id="code"
                name="code"
                value={code}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 8);
                  setCode(digits);
                  if (digits.length === 8) formRef.current?.requestSubmit();
                }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                required
                autoFocus
                aria-label="Confirmation code"
                className="absolute inset-0 h-full w-full cursor-text text-transparent caret-transparent opacity-0"
              />
            </div>
            <p className="text-ink-2 text-center text-sm">
              Enter or paste your 8-digit code.
            </p>

            {shownError && <Callout tone="error" label="That didn’t work">{shownError}</Callout>}
            {shownNotice && !shownError && (
              <p className="text-ink-2 text-sm">{shownNotice}</p>
            )}

            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={verifying}
              className="mt-1.5"
            >
              {verifying ? '…' : 'Confirm'}
            </Button>
          </form>

          <div className="text-ink-2 flex flex-col text-sm">
            <form action={resendAction}>
              <input type="hidden" name="email" value={email} />
              <button
                type="submit"
                onClick={() => setCooldownUntil(Date.now() + RESEND_COOLDOWN_SECONDS * 1000)}
                disabled={resending || secondsLeft > 0}
                className="hover:text-ink min-h-11 cursor-pointer text-left underline underline-offset-[3px] disabled:cursor-default disabled:opacity-50 disabled:no-underline"
              >
                {resending
                  ? 'Sending…'
                  : secondsLeft > 0
                    ? `Send a new code in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`
                    : 'Send a new code'}
              </button>
            </form>
            <button
              type="button"
              onClick={onBack}
              className="hover:text-ink min-h-11 cursor-pointer text-left underline underline-offset-[3px]"
            >
              Use a different email
            </button>
            <p className="text-ink-2 mt-2">
              Nothing in your inbox? If you already registered with this address, no new code is
              sent. Use a different email, then choose &ldquo;Already have an account? Sign in&rdquo;.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
