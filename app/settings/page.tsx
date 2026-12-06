import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getSignInMethods } from '@/app/auth/actions';
import { buttonClassName } from '@/app/components/button';
import { Icon } from '@/app/components/glyph';
import { PageHeader } from '@/app/components/page-header';
import { PageTitle } from '@/app/components/page-title';
import { DeleteAccountSection, PasswordSection, SettingsSection, SignInMethods } from '@/app/settings/settings-forms';
import { getReviewQueue } from '@/lib/services/card.service';
import { getCurrentUser, getProfile, resolveCefrLevel } from '@/lib/services/profile.service';
import { getQuotaStatus } from '@/lib/services/session.service';
import { listVocab } from '@/lib/services/vocab.service';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const [methods, savedWords, dueCards, profile, quota] = await Promise.all([
    getSignInMethods(),
    listVocab(user.id),
    getReviewQueue(user.id),
    getProfile(user.id),
    getQuotaStatus(user.id),
  ]);
  const levelCookie = (await cookies()).get('cefr_level')?.value;
  const level = await resolveCefrLevel(user.id, levelCookie);
  const name = user.user_metadata?.full_name ?? null;

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col items-center pb-20 sm:pb-8">
      <PageHeader
        initialLevel={level}
        userEmail={user.email ?? null}
        userName={name ?? user.email ?? null}
        activePage={null}
        dueCount={dueCards.length}
        initialQuota={quota}
        initialSavedLemmas={savedWords.map((entry) => entry.lemma)}
      />
      <div className="flex w-full max-w-[760px] flex-1 flex-col px-4 sm:px-6">
        <main className="flex flex-1 flex-col gap-6 pt-6 pb-6">
          <PageTitle title="Settings" description="Your account, your sign-in and your data." />

          <SettingsSection title="Account">
            <dl className="grid gap-x-6 gap-y-3 text-base sm:grid-cols-[10rem_1fr]">
              {name && (<><dt className="text-ink-2">Name</dt><dd className="text-ink font-medium">{name}</dd></>)}
              <dt className="text-ink-2">Email</dt>
              <dd className="text-ink font-medium break-all">{user.email}</dd>
              <dt className="text-ink-2">Time zone</dt>
              <dd className="text-ink font-medium">
                {profile?.timezone ?? 'Not set yet'}
                <span className="text-ink-2 block text-sm font-normal">Detected automatically. Your review day rolls over at 4 am here.</span>
              </dd>
            </dl>
          </SettingsSection>

          <SignInMethods methods={methods} />
          <PasswordSection hasPassword={methods.includes('email')} />

          <SettingsSection title="Your data" description="Download everything you've saved: words, their notes, grammar notes and categories, as one JSON file.">
            <a href="/api/export" download className={`${buttonClassName('secondary', 'md', 'gap-2 self-start no-underline')}`}>
              <Icon name="download" size={18} /> Export my data
            </a>
          </SettingsSection>

          <DeleteAccountSection />
        </main>
      </div>
    </div>
  );
}
