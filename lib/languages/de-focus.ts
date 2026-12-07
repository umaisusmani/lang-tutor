import type { PracticeFocus } from '@/lib/languages/types';

/**
 * What a recurring German mistake type means to the tutor, and which kinds of
 * conversation idea (lib/languages/de-topics.ts) naturally give practice in it.
 * The mapping is judgement, not measurement: a story told about last week
 * needs the Perfekt, an opinion needs weil/dass clauses, a person needs cases.
 * Adjust it here if a pairing feels off in real chats.
 *
 * Keys mirror MISTAKE_TYPES in lib/languages/de.ts.
 */
export const DE_PRACTICE_FOCUS: PracticeFocus = {
  labels: {
    word_order: 'word order (verb position, subordinate clauses)',
    case_declension: 'case endings (Akkusativ, Dativ)',
    gender_article: 'noun genders and articles (der/die/das)',
    verb_conjugation: 'verb endings',
    auxiliary_verb: 'haben or sein in the perfect tense',
    preposition: 'prepositions',
    adjective_ending: 'adjective endings',
    plural_form: 'plural forms',
    word_choice: 'choosing the right word',
  },
  topicKinds: {
    story: ['auxiliary_verb', 'verb_conjugation', 'word_order'],
    opinion: ['word_order', 'word_choice'],
    person: ['case_declension', 'gender_article', 'adjective_ending', 'plural_form'],
    plan: ['preposition', 'verb_conjugation', 'word_order'],
  },
};
