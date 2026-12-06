import { getCurrentUserId } from '@/lib/services/profile.service';
import { listGrammarNotes } from '@/lib/services/grammar-note.service';
import { listNoteCategories } from '@/lib/services/note-category.service';
import { listVocab } from '@/lib/services/vocab.service';

/**
 * Everything the learner has saved, as one JSON download: words (with their
 * notes and example sentences), grammar notes and note categories. The data is
 * theirs, so leaving with it should be one click.
 */
export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return Response.json({ error: 'Sign in to export your data.' }, { status: 401 });

  const [words, grammarNotes, noteCategories] = await Promise.all([
    listVocab(userId),
    listGrammarNotes(userId),
    listNoteCategories(userId),
  ]);

  const body = JSON.stringify({ exportedAt: new Date().toISOString(), words, grammarNotes, noteCategories }, null, 2);
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="starvogel-export-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
