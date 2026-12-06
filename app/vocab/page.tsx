import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/app/components/page-header';
import { PageTitle } from '@/app/components/page-title';
import { VocabBrowser } from '@/app/vocab/vocab-browser';
import { getReviewQueue } from '@/lib/services/card.service';
import { getCurrentUser, resolveCefrLevel } from '@/lib/services/profile.service';
import { getQuotaStatus } from '@/lib/services/session.service';
import { listVocab } from '@/lib/services/vocab.service';
import { hasStarterWords } from '@/lib/starter-vocab';

export default async function VocabPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const entries = await listVocab(user.id);
  const dueCards = await getReviewQueue(user.id);
  const dueCount = dueCards.length;
  const dueWordIds = dueCards.flatMap((card) => card.vocab_entry_id ? [card.vocab_entry_id] : []);
  const levelCookie = (await cookies()).get('cefr_level')?.value;
  const level = await resolveCefrLevel(user.id, levelCookie);
  const quota = await getQuotaStatus(user.id);

  const heading = (
    <PageTitle
      title="Words"
      description={`${entries.length} ${entries.length === 1 ? 'word' : 'words'} saved`}
    />
  );

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col items-center pb-20 sm:pb-8">
      <PageHeader
        initialLevel={level}
        userEmail={user.email ?? null}
        userName={user.user_metadata?.full_name ?? user.email ?? null}
        activePage="vocab"
        dueCount={dueCount}
        initialQuota={quota}
        initialSavedLemmas={entries.map((entry) => entry.lemma)}
      />
      <div className="flex w-full max-w-[1000px] flex-1 flex-col px-4 sm:px-6">
        <main className="flex flex-1 flex-col gap-6 pt-6 pb-6">
          <VocabBrowser entries={entries} dueCount={dueCount} dueWordIds={dueWordIds} userId={user.id} heading={heading} hasStarterWords={hasStarterWords} />
        </main>
      </div>
    </div>
  );
}
