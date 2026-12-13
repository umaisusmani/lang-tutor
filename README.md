# Starvogel

German conversation practice with an AI tutor — currently a specific persona, Ramanath, 24, Düsseldorf. You chat in German at your CEFR level. Every reply comes with a whole-sentence and word-by-word translation, every mistake you make gets a correction with a plain-English explanation, and any word you tap can be saved to your own vocabulary list.

**Live:** https://starvogel.online

## Features

- **Conversation at your level, with a persona.** Pick a CEFR level (A1–C1). The tutor keeps its German at that level — strictly, at A1/A2 — and the correction check gets stricter as the level goes up. At A1 it ignores a dropped article, but at C1 it doesn't. You're chatting with a specific character, not a generic assistant; she talks about herself and doesn't ask a question in every reply.
- **English is fine when you don't know a word.** Write the English word if you're stuck — the tutor understands it and uses the German word naturally in her reply. If what you wrote otherwise has no grammar mistake, you still get an "in German" card showing how to say it.
- **Corrections.** When your message has a mistake, you get the corrected sentence with the changed words highlighted, a short explanation, and the mistake type (word order, case, gender/article, verb conjugation, and so on).
- **Assertive mode.** Turn it on under the message box and, when you make a mistake, the reply waits until you've typed the corrected sentence once.
- **It keeps things fresh.** The tutor brings up new things from her week, and for signed-in learners gives natural chances to practise what they often get wrong.
- **Translation and word lookup.** Hover a word for a quick translation, or tap it for its dictionary form and a **+** to save it. The **translate** button opens the whole-sentence translation, plus an **explain grammar** button for a short plain-English breakdown — saved to history once generated, so reopening it is free.
- **Words** (`/vocab`). Search, sort, filter and edit saved words, or hide the meanings to test yourself.
- **Flashcards** (`/vocab`). Reviews due words first, then offers extra practice, with an undo for a mis-tapped rating. Discover offers new words from a starter list.
- **Notes** (`/notes`). Save a correction's explanation in one tap, or write your own notes with formatting and categories.
- **Add a word** (`/vocab`). Type a German or English word; it searches a starter word list (typos are fine) and, if nothing matches, looks it up with the model instead.
- **Chat history.** Conversations are saved, with their corrections, translations and grammar explanations, and you can reopen or delete them from the chat menu. The logo always opens a new chat.
- **Ask side panel.** Signed-in learners can ask short German questions or paste a sentence for a translation and brief grammar note. Ask keeps its short thread in browser memory for the current page visit.
- **Translate side-panel tab.** Signed-in learners can translate a word or short sentence between German and English, switching direction with the swap button. It uses Azure Translator and has a separate daily allowance.
- **Try before signing in.** You can send 5 messages a day without an account. Sign in with email/password (you confirm the address with a code sent by email) or Google for 35 a day, and to save your progress.
- **Settings.** Change your password, export your data or delete your account.
- **Install it.** Starvogel is an installable web app — look for "Install app" in the account menu.

Daily limits reset at 00:00 UTC. Ask submissions use the same allowance as chat messages; grammar explanations do not use that allowance. Translate has its own caps: 50 lookups per signed-in user and 300 app-wide per day, with a 200-character input limit. A banner above the chat box shows when your message limit or the shared app-wide cap is reached and when it resets. See the [roadmap](ROADMAP.md) for remaining work.

## How a message is handled

Each message you send makes a reply, a correction check and a translation call, all to `openai/gpt-oss-120b` on Groq (the check takes a second look at a clean message). "Explain grammar" adds a call only when requested. Ask is a separate, signed-in-only call:

```
your message ──┬──► reply           streamed to you as it's written   lib/reply.ts, lib/services/chat.service.ts
               ├──► correction check runs at the same time as the reply lib/tutor.ts
               └──► (reply finishes) ──► translation of the reply      lib/gloss.ts

"explain grammar" (only if clicked) ──► plain-English grammar explanation  lib/explain.ts
Ask panel (only if submitted) ────────► short answer or sentence breakdown lib/ask.ts
```

- **Correction and reply run in parallel.** The correction check only needs your message, so you don't wait for it.
- **The translation runs last** because it needs the finished reply.
- **All three per-message results are saved with the message,** so a reopened chat looks exactly as it did live, without calling the model again. A grammar explanation is saved too, the first time you ask for it.

### How saved words work

The gloss model returns one entry per word: `{ word, lemma, lemmaTranslation, translation }`.

- `translation` is what the word means **in this sentence**. It's used for reading.
- `lemma` is the dictionary form, and it's what a saved word is **keyed on**. One lemma is one vocab entry, however many forms of it you meet. `Kinder`, `Kind` and `Kindes` all save as `das Kind`.
- `lemmaTranslation` is the lemma's own meaning, which is what gets saved. For "Es **gibt** hier…", `translation` is "is", but the saved entry is `es gibt` = "there is / there are".

**Words that belong together share one lemma.** Each word still gets its own row in the gloss panel, but saving any of them saves the whole unit:

| In the sentence | Saved as |
|---|---|
| Ich **rufe** dich morgen **an** | `anrufen` (separable verb) |
| Ich **freue mich auf** das Wochenende | `sich freuen auf` (reflexive verb + its preposition) |
| Ich spreche **ein bisschen** Deutsch | `ein bisschen` (fixed phrase) |
| Ich habe **ein** Auto | `ein` (ordinary word, nothing merged) |
| Wie ist das Wetter bei **euch**? | `euch` (pronouns keep the form you saw) |

The rules live in one place, `LEMMA_RULES` in [lib/prompts.ts](lib/prompts.ts), shared by the reply gloss and the correction gloss so a word gets the same lemma wherever you meet it. The lemma comes from the model, not from a dictionary, so the [gloss eval](#evals) checks these cases.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK · Groq · Azure Translator · Supabase (Postgres, Auth, row-level security) · Vercel

## Run locally

You need Node 22+, a [Groq](https://console.groq.com) API key (the free tier works), and a [Supabase](https://supabase.com) project.

```bash
npm install
cp .env.example .env.local   # then fill in the values, see below
npm run dev                  # http://localhost:3000
```

| Variable | Where to find it | Used for |
|---|---|---|
| `GROQ_API_KEY` | Groq console → API Keys | All LLM calls |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Database and auth |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page | Database and auth, as the signed-in user |
| `SUPABASE_SERVICE_ROLE_KEY` | same page | Server-only: token-usage logs and the daily message counters. Never expose it to the browser. |
| `AZURE_TRANSLATOR_KEY` | Azure Translator resource → Keys and Endpoint → Key 1 | Server-only: Translate tab requests. Use an F0 resource. |
| `AZURE_TRANSLATOR_REGION` | same Azure page → Location/Region (for example `eastus`) | Server-only: Translator region header. |
| `GLOBAL_DAILY_MESSAGE_CAP` | optional | Messages the whole app serves per UTC day. Defaults to 300. |

**Groq model access:** the project behind `GROQ_API_KEY` must allow `openai/gpt-oss-120b`.

**Turkish build:** set `NEXT_PUBLIC_APP_LANGUAGE=tr` and both Supabase schema variables to `tr` (see `.env.example`), and apply `supabase/migrations/tr/`.

**Database:** run the migrations in [supabase/migrations/](supabase/migrations/) in order, either with `supabase db push` or by pasting each file into the Supabase SQL editor. They create every table with row-level security turned on.

**Translate setup:** apply `0008_translation_usage.sql`, set both Azure variables in `.env.local` and in your hosting environment, then restart or redeploy. Keep the Translator resource on F0. The server checks both daily counters before contacting Azure; a missing migration fails closed and displays an allowance error.

**Google sign-in** (optional): enable the Google provider under Supabase → Authentication → Providers, and add `http://localhost:3000/auth/callback` to the allowed redirect URLs. Email/password sign-in works without this.

**Password recovery:** add your production `/auth/callback` URL and `http://localhost:3000/auth/callback` to Supabase Auth's allowed redirect URLs, then test a recovery email end to end. The reset form is at `/login/reset`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run eval` | Run every eval suite (see below) |
| `npm test` | Unit tests for the pure helpers |
| `npm run test:ui` | Component tests |
| `npm run docs:status` | List code commits the docs haven't caught up with |

## Evals

The model's output isn't fixed, so the prompts are checked with evals rather than ordinary unit tests. An eval sends hand-picked sentences with known right answers to the real model and scores how many it gets right. The runner calls the same functions the app does. It makes real Groq calls, so it needs `GROQ_API_KEY` in `.env.local`.

```bash
npm run eval                 # every suite
npm run eval -- correction   # just the correction check
npm run eval -- gloss        # just the lemma rules
npm run eval -- reply        # just the reply prompt (level limits, question rate)
npm run eval -- ask          # Ask panel: format and known German grammar traps
ASK_EVAL_MODEL=openai/gpt-oss-20b npm run eval -- ask   # compare another model
```

- **Correction** ([evals/cases.ts](evals/cases.ts)): 27 cases. Each one says whether a sentence has a mistake and what type. The set includes correct sentences, so over-correction is caught too, pairs where the same sentence should pass at A1 but be flagged at C1, English words that should be recognized as stand-ins rather than mistakes, and missing umlauts or capitalization that should be accepted.
- **Reply** ([evals/reply-level-cases.ts](evals/reply-level-cases.ts)): checks the tutor's own replies, not just the correction check — that A1/A2 stay within hard sentence-length and tense limits, that it never talks like a helper, that an English word the learner used comes back in German, and that it doesn't ask a question in every single reply.
- **Gloss** ([evals/gloss-cases.ts](evals/gloss-cases.ts)): each case lists the words that matter in a sentence and the lemma each one should get. Each case runs 3 times and passes only if all 3 runs are right, because a lemma that changes between runs is a word that ends up in your vocab twice. Some of the cases are controls, which check that ordinary words are *not* merged into a phrase.
- **Ask** ([evals/ask-cases.ts](evals/ask-cases.ts)): eight short sentence and question cases check output format, translations, and specific grammar regressions. It prints every answer for manual review and totals input/output tokens. Use `ASK_EVAL_MODEL` to compare another model using the same prompt; passing the automated checks does not prove every grammar claim is correct.

Each case prints ✓ or ✗ with the wrong lemmas listed, and the runner exits with an error if any case fails. The gloss suite takes a few minutes on Groq's free tier because it waits out the per-minute token limit instead of failing.

**The model evals do not run automatically** because they make real Groq calls. CI does run the deterministic unit tests, lint, and production build, plus the documentation-status check. Run the relevant eval suite yourself after any change to `lib/prompts.ts`, `lib/gloss.ts`, `lib/tutor.ts` or `lib/ask.ts`.

When you find a word the app gets wrong, add it as a case so it stays fixed.

## Project layout

```
app/
  page.tsx               chat page: loads the conversation, persona, saved words, level
  chat.tsx               chat state and side effects: streaming, saving, explanations
  api/chat/route.ts      the chat endpoint
  api/ask/route.ts       signed-in Ask panel endpoint
  api/translate/route.ts signed-in Azure Translate endpoint
  api/explain/route.ts   on-demand grammar explanations
  hooks/use-theme.ts     shared local theme store for client pages
  vocab/                 the saved-words page, flashcards and their server actions
  notes/, settings/      notes page; account settings
  conversations/         delete-chat action
  login/, auth/          sign-in pages, server actions, OAuth callback
  components/            header, logo, toasts, confirm dialog, per-word hover/tap menu,
                         translation panel, persona avatar; chat/ contains the thread,
                         welcome state and composer presentation
lib/
  chat-request.ts        validates and bounds public chat requests before quota/model use
  prompts.ts             every system prompt, including LEMMA_RULES
  reply.ts               the reply call's shared model/prompt settings
  ask.ts                 short Ask answers
  languages/             German and Turkish language packs
  topics.ts              conversation ideas per turn
  assertive.ts           assertive mode's held-reply rules
  translator.ts          Azure Dictionary Lookup and Text Translate adapter
  explain.ts             the on-demand grammar-explanation call
  tutor.ts               correction check
  gloss.ts               sentence + word-by-word translation
  personas.ts            persona type and the built-in fallback persona
  services/              database access, one file per table (chat, vocab, mistakes, personas, …)
  supabase/              Supabase clients: browser, server, service-role
evals/                   eval cases (correction, gloss, reply)
scripts/run-evals.ts     eval runner
supabase/migrations/     database schema
```

## Glossary

**Lemma.** The dictionary form of a word, the form you'd look up. `gegangen` → `gehen`, `Kinder` → `das Kind`, `besser` → `gut`. In this app the lemma is what a saved word is keyed on, so every form of a word lands on the same vocab entry. Nouns keep their article, because gender is the part learners most need to learn with the noun.

**Gloss.** A word-by-word translation shown alongside the original text. Here, each word's translation appears on hover and in the gloss panel.

**CEFR level.** The Common European Framework of Reference scale for language ability: A1 and A2 (beginner), B1 and B2 (intermediate), C1 and C2 (advanced). The app offers A1–C1.

**Separable verb.** A German verb whose prefix splits off and moves to the end of the clause: *anrufen* → "Ich **rufe** dich **an**." The two halves share one lemma here, because "rufen" alone is a different verb.

**Reflexive verb.** A verb that takes a reflexive pronoun (*mich, dich, sich*…), often with a set preposition: *sich freuen auf* ("to look forward to"). The verb, pronoun and preposition share one lemma, because that's how the verb is learned.

**Fixed phrase (chunk).** A group of words that means something only as a whole, such as *ein bisschen* ("a little"), *es gibt* ("there is"), *nach Hause* ("home, as a destination") or *auf jeden Fall* ("definitely"). Saved as the whole phrase.

**Mistake type.** The category a correction is filed under: word order, case, gender/article, verb conjugation, auxiliary verb, preposition, adjective ending, plural form, word choice, or other. Each mistake is recorded by type. There's no screen for this history yet.

**Eval.** A test for LLM output. A fixed set of inputs with known right answers is run against the real model and scored, which catches a prompt change that makes things worse. See [Evals](#evals).

**Stopword.** A very common word (*und, der, ist*…) with little learning value on its own. The list is in [lib/stopwords.ts](lib/stopwords.ts). It was used by the old save chips and isn't applied to the gloss panel.

**RLS (row-level security).** A Postgres feature that makes the database itself check who may read or change each row. It's on for every table. User tables have policies that allow only the owner's own rows, so a bug in the app code still can't expose someone else's data. The two logging tables have no policies at all, so only the server's service-role key can write to them.

## License

MIT
