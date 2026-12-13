# Starvogel — Technical Documentation

> State of the codebase as of 2026-12-13: `ec362b7`, plus the hand-drawn
> avatar and logo, committed together with this revision. This describes what is **built**.
> Feature status is in [ROADMAP.md](../ROADMAP.md); design notes live in local
> `plans/*.md` files that aren't committed. For the user-facing overview, see
> [README.md](../README.md). Where a plan and the code disagree, the code is
> right. Section 11 lists where the build departed from the original design.
> The original UX findings are recorded in [UI_AUDIT.md](UI_AUDIT.md) and a
> review of the Groq prompts in [AI_PROMPT_AUDIT.md](AI_PROMPT_AUDIT.md); both
> predate the redesign.
>
> **Changes since the 2026-12-07 revision (`dfa11f8` plus assertive mode):**
> long chats are no longer rejected, because the browser sends only recent
> history (§4). Corners are rounder, the tutor's replies sit in **speech
> bubbles** beside a larger avatar, and a **?** beside the assertive switch
> explains it (§8.2). Text fields no longer draw the global focus ring on top
> of their own (§13). Ramanath has **hand-drawn art** and the header has a
> **bird logo** (§8.2).

## Contents

1. [System overview](#1-system-overview)
2. [Stack and runtime](#2-stack-and-runtime)
3. [Repository layout](#3-repository-layout)
4. [Request lifecycle: one chat turn](#4-request-lifecycle-one-chat-turn)
5. [LLM layer](#5-llm-layer)
6. [Data model](#6-data-model)
7. [Auth, sessions and security](#7-auth-sessions-and-security)
8. [Frontend](#8-frontend)
9. [Evals](#9-evals)
10. [Configuration and deployment](#10-configuration-and-deployment)
11. [Design vs. implementation](#11-design-vs-implementation)
12. [Known limitations and tradeoffs](#12-known-limitations-and-tradeoffs)
13. [Gotchas](#13-gotchas)

---

## 1. System overview

Starvogel is a German conversation tutor: a specific persona (currently
"Ramanath", 24, Düsseldorf — see §6's `personas` table) the learner chats
with in German at a chosen CEFR level (A1–C1). For every message the app
makes **three LLM calls**:

| Call | Input | Output | When |
|---|---|---|---|
| **Reply** | full conversation, persona, level, per-turn notes (§5.2) | streamed target-language reply | immediately |
| **Correction** | the learner's last message only | `{hasMistake, usedEnglish, mistakeType, correction, correctionTranslation, explanation, correctionGloss}` | immediately, in parallel with the reply |
| **Gloss** | the finished reply text | `{translation, words: {word, lemma, lemmaTranslation, translation}[]}` | after the reply finishes |

The correction "call" can be more than one: a verdict with nothing to show is
checked a second time, and a corrected sentence is then glossed (§5.1).

A **fourth call is on demand**: `/api/explain` streams a plain-language
grammar explanation of a reply or a correction, only when the learner clicks
"explain grammar" (§5.1, §8.2). It is not part of the per-message `Promise.all`
below.

The **Ask side panel** has its own `POST /api/ask` route. Signed-in learners
can ask a question or paste a sentence; one `openai/gpt-oss-120b` call returns
a short answer, or a translation with one or two grammar notes. Ask receives
only six recent chat messages and four recent panel turns, each clipped to
420 characters. The panel thread stays in client memory for the current page
visit and does not become roleplay history. The header's Tools button opens a
sign-up modal for anonymous visitors; the route independently returns 401
before quota or Groq use.

Every result from the three per-message calls is streamed to the browser as a
typed part of the message and, for signed-in users, stored with the message so
a reopened chat looks exactly as it did live without calling the model again.

```
Browser (useChat)                      Next.js server (Vercel)                  External
─────────────────                      ────────────────────────                 ────────
POST /api/chat ───────────────────────► route.ts
                                         ├─ auth? ── no ─► session cap check ──► Supabase (service role)
                                         ├─ resolve CEFR level (body > profile/cookie, see §4.1)
                                         ├─ resolve persona (conversation's own, or the default)
                                         ├─ startChatTurn: create conv + save user msg ─► Supabase (RLS)
                                         └─ runChatTurn ─┬─ streamText (reply) ──────────► Groq
   ◄── text deltas ──────────────────────────────────────┤
   ◄── data-correction ──────────────────────────────────┼─ detectCorrection ───────────► Groq
   ◄── data-gloss ───────────────────────────────────────┴─ glossText (after reply) ────► Groq
   ◄── data-savedLemmas / data-conversation / data-messageIds / data-notice

POST /api/explain ─────────────────────► route.ts (on demand, user click)
   ◄── plain-text stream ─────────────────── streamGrammarExplanation ───────► Groq
                                         (saved onto the message row if signed in)

POST /api/ask ─────────────────────────► route.ts (signed-in Ask submission)
   ◄── plain-text stream ─────────────────── streamAskAnswer ─────────────────► Groq
```

## 2. Stack and runtime

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js **16.3.4**, App Router, React 19.2 | `middleware.ts` is renamed `proxy.ts` in Next 16 |
| Language | TypeScript 5 | `@/` path alias to repo root |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss`) | Theme tokens in `app/globals.css`; light/dark via `data-theme` |
| AI | Vercel AI SDK v6 (`ai`, `@ai-sdk/react`, `@ai-sdk/groq`) | Groq called directly with the project's own key, not through AI Gateway |
| Model | `openai/gpt-oss-120b` for every call | Groq direct, low reasoning effort |
| Validation | Zod v4 | Structured-output schemas for correction and gloss |
| DB + Auth | Supabase (Postgres + Auth) via `@supabase/ssr` | Provisioned through the Vercel Marketplace |
| Notes editor | TipTap (`@tiptap/*`), `parse5` for server-side sanitizing | §8.3 |
| Fonts | Bricolage Grotesque (variable); Baloo 2 as the Turkish display face | `next/font/google`, `app/layout.tsx` |
| Toasts | `sonner` | Wrapped in `app/components/toaster.tsx` |
| Hosting | Vercel (Fluid Compute, Node runtime) | GitHub-connected auto deploys |
| Evals | `tsx` script against real Groq | `npm run eval` |
| Spaced repetition | `ts-fsrs` (FSRS-6) | Wrapped by `lib/srs.ts`, the only importer |
| Unit tests | Node's built-in runner via `tsx --test` | `npm test`; pure functions only |
| Component tests | Vitest + React Testing Library | `npm run test:ui`; `jsdom`, `@/` alias, `@testing-library/jest-dom` in `vitest.config.mts`/`vitest.setup.ts`; separate from `npm test` |

**Why Groq direct, not AI Gateway:** the project aims for zero billing
exposure. A free-tier Groq key has no spend surface at all.

### 2.1 Language packs and the two deployments

`lib/languages/` holds one `LanguagePack` object per language (`de.ts`,
`tr.ts`): app name and colours, UI copy, persona fallback, level guidance,
correction rules, mistake taxonomy, lemma rules, translator directions and,
for German only, conversation ideas (`de-topics.ts`) and weak-point focus
(`de-focus.ts`). `NEXT_PUBLIC_APP_LANGUAGE` picks the pack at build time and
defaults to `de`. Code outside `lib/languages/` reads `activeLanguage`.

The two apps share a Supabase project and sign-in but not data: German uses
the `public` schema, Turkish the `tr` schema (`NEXT_PUBLIC_SUPABASE_SCHEMA` /
`SUPABASE_SCHEMA`). Turkish migrations live in `supabase/migrations/tr/`, so a
schema change has to be written twice.

## 3. Repository layout

```
app/
  page.tsx                 Server Component: user, level, assertive cookie, persona, conversation, saved lemmas
  chat.tsx                 Client orchestrator: useChat, saving words, explain-grammar, assertive gate
  layout.tsx               Root layout, fonts, pre-paint theme script, <ConfirmProvider>, <AppToaster>
  globals.css              Tailwind v4, light/dark tokens (incl. the Turkish palette), panel animations
  api/chat/                POST /api/chat, a thin controller
  api/ask/, api/explain/   signed-in Ask stream; on-demand grammar explanation
  api/translate/           Azure translate, plus /words for saveable units
  api/quota/               read-only allowance check
  api/export/              JSON download of the learner's words, notes and categories
  auth/                    Server Actions (sign in/up, codes, Google, level, timezone, change password,
                           delete account), OAuth callback, email-link confirm
  vocab/                   /vocab: word list, add/edit word, discover, flashcard session, Server Actions
                           (also used by notes)
  notes/                   /notes: notes list, categories, TipTap editor
  settings/                /settings: account, sign-in methods, password, export, delete account
  review/                  redirects to /vocab
  login/                   sign-in, code entry, password reset
  components/              site-header (header + phone tab bar), chat-bar, chats-menu, tools-launcher,
                           chat/ (thread, composer, side panel), glossed-text, word-popover,
                           translation-panel, quota-banner, install-banner, persona-avatar,
                           help-tip, glyph (icons), and the shared
                           button/pill/field/select/modal primitives
  hooks/                   use-theme, use-quota, use-stick-to-bottom, use-install-prompt
  manifest.ts, icon*.tsx, pwa-maskable/   installable-app metadata and icons
lib/
  languages/               the language packs (§2.1)
  prompts.ts               every chat, correction, gloss and explanation system prompt
  reply.ts                 replySettings(): model, system prompt and provider options for the reply
  tutor.ts                 detectCorrection(): verdict, second look, corrected-sentence gloss
  gloss.ts, ask.ts, explain.ts, word-lookup.ts, translator.ts   the other model and translate calls
  topics.ts                pickTopics(): conversation ideas for this turn
  weak-points.ts           which mistakes recur, and how they steer ideas
  assertive.ts             the held-reply gate and retype comparison
  chat-request.ts, chat-history.ts, chat-types.ts, correction-card.ts, quota.ts, auth-redirect.ts
  srs.ts, review-session.ts, mask-target.ts, cloze.ts (unused), text.ts, word-units.ts
  sanitize-note-html*.ts   one allow-list, with a browser and a server parser
  starter-vocab/           starter word lists (German; the Turkish files are empty)
  services/                one module per table, plus chat.service (orchestration)
  supabase/                browser, server, proxy and service-role clients
  types/db.ts              hand-written row types
evals/                     correction, gloss, reply and ask cases
scripts/                   run-evals.ts, import-wordlist.ts, docs-status.sh
supabase/migrations/       0001-0014 for German; tr/ for Turkish
supabase/email-templates/  confirm-signup.html, pasted by hand into Supabase
proxy.ts                   Next 16 proxy: Supabase session refresh
```

### Layering

```
app/ (controllers, UI)  →  lib/services/*  →  lib/supabase/*  →  Postgres
                        →  lib/tutor.ts, lib/gloss.ts  →  Groq
```

- **Route handlers and Server Actions** parse input, work out who is asking
  from the session (never from the client), and delegate.
- **Services** own all SQL. Table and column names appear only here.
- **`tutor.ts` and `gloss.ts` are pure functions** with no request objects,
  so the chat route and the eval runner call the exact same code.

## 4. Request lifecycle: one chat turn

### 4.1 `app/api/chat/route.ts` (controller)

1. Read a body of at most 128,000 characters, then validate
   `{ messages, conversationId, level, replyCount }` with
   `lib/chat-request.ts`. The client sends recent text only
   (`lib/chat-history.ts`), the tutor's true reply count for pacing
   conversation ideas, and the level shown in its own UI. Validation caps the
   transcript at 40
   messages / 48,000 text characters, requires a final non-empty user message,
   validates the optional conversation UUID and CEFR level, and discards all
   UI-only data parts before the history reaches the model. Invalid requests
   return 400/413 before authentication, quota use, persistence, or Groq.
2. `getCurrentUserId()` uses `supabase.auth.getUser()`, which checks the token
   with Supabase instead of trusting the cookie.
3. **Daily limit, for everyone:** `consumeMessage(userId)` takes one message
   from the caller's allowance (`user:<uuid>`, or `anon:<session cookie>`,
   where `getSessionId()` reads or creates the httpOnly `session_id` cookie)
   and from the app-wide `global` one, in a single `consume_message()` call
   (§7.4). If either is spent, the route returns a stream holding one
   `data-rateLimited` part (`{cap, reason: 'user' | 'global', signedIn}`) and
   **makes no Groq call**.
4. **Level resolution, and the race it fixes:** the body's `level` wins when
   present and valid; otherwise the profile level if signed in, else the
   `cefr_level` cookie (validated either way, because it ends up inside a
   system prompt), else `A2`. If the resolved level differs from the stored
   profile, the profile is updated to match. This exists because the level
   dropdown used to save via an un-awaited Server Action
   (`void saveLevel(next)`) — a message sent immediately after changing level
   could reach the server before that save landed, and be answered at the old
   level. Sending the level with the request removes the race outright; the
   profile write is now just keeping the stored value in step.
5. `startChatTurn()`, then `createUIMessageStream({ execute: runChatTurn })`.

### 4.2 `startChatTurn()` (before the stream opens)

- Signed in: load the conversation named by `conversationId`, or create a new
  one with its title taken from the first ~60 characters of the message.
- **Persona resolution:** an existing conversation keeps the persona it was
  started with (`conversations.persona_id`); a new conversation, and every
  anonymous turn, gets the default persona (`personas.is_default`). If the
  `personas` table or row is unreachable, `resolvePersona()` falls back to a
  persona hardcoded in `lib/personas.ts` (`FALLBACK_PERSONA`) rather than
  failing the turn — a missing persona should cost the chat its character, not
  the reply.
- Save the user message **before any LLM call**, so what the learner wrote is
  kept even if everything after it fails. Its row id is returned so the
  correction can be attached to it later.

### 4.3 `runChatTurn()` (inside the stream)

```
write data-conversation {id}                           (signed in)
write data-notice 'history' if the save failed         (signed in)

recentTopics, weakPoints = reads, only for a signed-in turn that offers ideas

correctionDone = detectCorrection(userText)            ─┐ starts now
   → if hasMistake/usedEnglish but no `correction`:     │
     throw (treated as a failed check, not "no mistake")│
   → write data-correction                              │
   → getSavedLemmas(correctionGloss) → data-savedLemmas │ (id 'saved-correction')
   → recordMistake → mistake_history                    │
   → annotateMessage(userMessageId, {correction})       │
                                                        │ run
topics = pickTopics(...) ; recordTopicOffers(...)      │
result = streamText(reply, persona, level); writer.merge(...) ┤ concurrently
                                                        │
assistantSave = result.text → saveMessage(assistant)   ─┤
   → write data-messageIds {user, assistant}            │
                                                        │
glossDone = result.text → glossText(reply)             ─┘
   → write data-gloss {translation, words}
   → annotateMessage(assistantId, {gloss})
   → getSavedLemmas(gloss.words) → data-savedLemmas      (id 'saved-reply')

await Promise.all([correctionDone, result.text, glossDone, assistantSave, topicsRecorded])
```

**Correction verdicts without a corrected sentence are failures, not
"nothing to flag."** QA once saw a reply render with no correction card where
one was expected; the fix is that `hasMistake: true` (or `usedEnglish: true`)
with a null `correction` is never rendered as one. `detectCorrection()` retries
it (§5.1) and, if that fails too, throws `UnusableCorrectionError`, which is
only logged. Any other failure writes a `data-correctionCheck` part
(`status: 'failed'`) and a `data-notice`. Every verdict —
success, "no mistake", or failure — is logged server-side
(`console.info('[correction]', …)`) so a future report like that one can be
matched against what the model actually returned.

**`data-messageIds`** carries the database ids of the turn's two rows (the
user message, which holds the correction, and the assistant reply). The
client's own message ids are generated in the browser and match nothing in
the database; this is what lets "explain grammar" (§5.1) save its answer onto
the right row for a live (not-yet-reloaded) turn.

**The rule that matters most in this file:** `writer.merge()` does not wait
for anything, and the HTTP response closes when `execute`'s promise settles.
Any branch not included in the final `Promise.all` loses its `writer.write()`
without any error, because the write lands on a closed stream. This bug was
hit once already, which is why the comments in the file are so insistent.

**Failure isolation:** each background branch has its own `.catch`, which logs
the error and writes a **transient** `data-notice` part. A failed correction
or gloss never breaks a reply the learner already has. Notices are sent with
`transient: true`, so they reach `useChat`'s `onData` once, never enter
`message.parts`, and can't fire again on re-render or reload.

### 4.4 Stream part contract (`lib/chat-types.ts`)

| Part | Payload | Written by | Persisted? |
|---|---|---|---|
| `text` | reply deltas | `streamText` | yes (`messages.content`) |
| `data-correction` | `Correction` (now incl. `usedEnglish`, `correctionTranslation`) | correction branch | yes, on the **user** row |
| `data-correctionCheck` | `{status: 'failed'}` | correction branch, on failure | no |
| `data-gloss` | `{translation, words: WordGloss}` | gloss branch | yes, on the **assistant** row (`messages.gloss`) |
| `data-messageIds` | `{user, assistant}` (database row ids) | assistant-save branch | no (derivable from the conversation on reload) |
| `data-explanations` | `{reply, correction}` (stored grammar explanations) | only on reload, by `app/page.tsx`'s `toUIMessages()` — a live turn has none yet | n/a — this part *is* the persisted value |
| `data-savedLemmas` | `string[]` (lowercased) | both branches, distinct ids | no (recomputed on load) |
| `data-conversation` | `{id}` | start of turn | no |
| `data-rateLimited` | `{cap, reason: 'user' \| 'global', signedIn}` | route, instead of everything | no |
| `data-notice` | `{source, message}` | any failing branch | no (transient) |

## 5. LLM layer

### 5.1 Calls

| Function | File | AI SDK call | Temperature | Schema |
|---|---|---|---|---|
| reply | `lib/reply.ts` (settings) + `lib/services/chat.service.ts` (call site) | `streamText` | default | — |
| `detectCorrection()` | `lib/tutor.ts` | `generateObject` | 0 | `ModelCorrectionSchema` |
| `glossText()` | `lib/gloss.ts` | `generateObject` | 0 | `{ translation: z.string(), words: WordGlossSchema }` |
| `streamGrammarExplanation()` | `lib/explain.ts` | `streamText` | default | — (plain text, not structured) |
| `streamAskAnswer()` | `lib/ask.ts` | `streamText` | 0.2 | — (plain text, 480 output tokens max, reasoning included) |

**Correction pipeline.** `checkWithSecondLook()` accepts a first verdict that
has something to show. Otherwise it asks again with
`buildCorrectionSecondLookPrompt()`, a different checklist that hunts for
English stand-ins and then reads each clause. So a clean message costs two
calls. `suppressOrthographicOnlyCorrection()` drops a verdict whose only
changes are case, diacritics, ß or punctuation. The word gloss is no longer
part of the schema: a corrected sentence is glossed by a separate
`glossText()` call, and if that fails the card shows without it.

The first three use `providerOptions.groq.reasoningEffort = 'low'`.
`streamGrammarExplanation` uses the same setting — explaining a rule needs a
little more than chatting, but not deep multi-step reasoning. gpt-oss-120b is
a reasoning model, and its hidden reasoning tokens count against Groq's
per-minute token limit.

Groq's structured-output mode rejects a bare array as the top-level schema.
That's why `glossText`'s schema wraps the array in `{ translation, words }`
and the function returns that object directly (callers read `.words` and
`.translation`). Nested inside `CorrectionSchema` the array is still accepted
as-is.

**`/api/ask` (on demand, signed-in only):** accepts a question or sentence up
to 500 characters, the current CEFR level, up to six recent roleplay messages,
and up to four recent panel turns. The route enforces a 9,000-character body
limit and clips each context message to 420 characters. It returns 401 for an
anonymous caller before `consumeMessage`; a successful request spends one
daily message and streams plain text. The prompt asks for short English
answers, a translation with a brief note when asked, and only bold, italics
and bullets, which `chat/inline-markdown.tsx` renders. An answer cut off by the
token cap is trimmed to its last whole sentence (`lib/ask-text.ts`). Reasoning
is hidden. The Ask transcript
is client-only, not persisted or sent to the roleplay model. Ask usage is
currently recorded under the existing `explain` token-usage category because
the database endpoint constraint has no `ask` value.

**`/api/explain` (on demand, not part of the per-message calls):** takes
`{ kind: 'reply' | 'correction', text, original?, level, messageId? }`. With a
signed-in user and a `messageId`, it reads the text to explain from that
database row (not from the request body) and, if that row already has a
`grammar_explanation`, returns it without calling the model at all — so
reopening an explanation is free. Otherwise it streams a new one and saves it
onto the row via `annotateMessage`. Without a usable `messageId` (anonymous,
or a turn whose rows failed to save), it explains the text sent in the
request and saves nothing. Fresh explanations do not consume the chat/Ask
message allowance. Cached explanations still avoid a new model call.

### 5.2 Prompts (`lib/prompts.ts`)

- **`buildConversationSystemPrompt(level, persona)`**: a persona section built
  from the persona's fields (name, age, city, bio — see §6), instructions to
  act as a real person having a conversation rather than a helper (react to
  what the learner said, share things about herself, ask a question in only
  roughly half of replies, understand English words the learner substitutes
  for ones they don't know and use the German word naturally in the reply),
  **never** correct the learner directly (that happens separately), then
  `LEVEL_GUIDANCE[level]` last, since its hard limits are what the persona's
  chattiness most wants to break and the last instruction in a prompt tends to
  win that tug-of-war. A1/A2 guidance is now hard numeric limits (sentence
  count, words per sentence, which tenses/conjunctions are allowed), not
  prose description — a vaguer version of this under-constrained gpt-oss at
  low reasoning effort (see `evals/reply-level-cases.ts`, §9).
- **Per-turn notes.** `replySettings()` puts up to three notes between the
  conversation style and the level limits: the question-streak guidance below,
  conversation ideas and weak-point background.
- **Conversation ideas (`lib/topics.ts`).** `pickTopics()` offers two of the
  pack's ideas (153 German hooks about the persona's own week) when the learner
  wrote three words or fewer, or on every third reply. The order is a shuffle
  seeded by the conversation id, so a chat doesn't repeat itself. A1 gets only
  the `basic` ones, and after two question-ending replies the `ask` ones are
  dropped. For signed-in learners, ideas offered in other chats go to the back:
  `topic_offers` stores a hash of each (60 most recent are read).
- **Weak points (`lib/weak-points.ts`).** On the same turns, mistake types seen
  3+ times in the 30 days before the chat began (at most two, never `other`)
  and up to three words with flashcard lapses. Idea kinds that practise those
  types take every other slot, and a private note tells the tutor to give one
  chance to practise only if the learner's topic already touches it, never to
  quiz or mention it. Both reads fail soft. German only.
- **`buildTurnGuidance(previousReply, replyBeforePrevious)`**: appended to the
  system prompt only when the persona's **last two** replies both ended in a
  question — "respond with a statement instead of asking another question."
  `runChatTurn` passes the two most recent assistant replies (newest first).
  An earlier version fired after any single question-ending reply, which also
  blocked an ordinary one-question follow-up; a two-reply streak still gets a
  break so the chat doesn't turn into a string of questions. The prompt alone
  couldn't reliably keep the question rate down (the model can't count across
  turns within one call), so this stays a per-call decision in code. The
  persona section also now treats bio details (e.g. Rhine walks) as
  occasional, not a default topic to revisit every turn — see
  [AI_PROMPT_AUDIT.md](AI_PROMPT_AUDIT.md).
- **`buildCorrectionSystemPrompt(level)`**: level-based leniency/category logic
  (`STRICTNESS_BY_LEVEL[level]`, the "decide hasMistake as if the category
  list didn't exist" instruction, category tie-break rules), plus a new
  English-stand-in block: when the learner substitutes English words for ones
  they don't know, `usedEnglish` is set and judged entirely separately from
  `hasMistake` — an English stand-in is never itself a mistake — but
  `correction`/`correctionTranslation`/`correctionGloss`/`explanation` are
  still filled in (the all-German version of the sentence), so the UI has
  something to show even when there's no grammar mistake to flag. Capitalization
  and missing keyboard characters (umlauts and ß) alone do not trigger a
  correction; a final check in `lib/tutor.ts` suppresses orthographic-only
  verdicts that the model still returns. Plus `LEMMA_RULES`.
- **`buildGlossSystemPrompt()`**: now asks for the whole-text translation
  first, then one entry per word as before (punctuation stripped, meaning in
  this sentence), plus `LEMMA_RULES`.
- **`buildGrammarExplanationPrompt(level, kind)`**: short `• ` bullet lines with
  bold German phrases explaining either a reply's notable grammar points or
  the rule behind a correction, capped around 120 words. The panel renders
  bullets and bold text without accepting arbitrary Markdown or HTML.

**Why the "as if the category list didn't exist" instruction exists:** putting
`z.enum(MISTAKE_TYPES)` in the schema changed what the model decided, not just
the shape of its output. With the enum, it consistently flagged a borderline A1
sentence that it left alone when the field was a plain string. Showing the
model a list of categories seems to push it to find something to put in one.

### 5.3 Lemmas, the vocab key

The lemma comes from the gloss model. There is no rule-based lemmatizer (no
mature German one exists for Node, and the model already has to know a word's
base form to translate it). `LEMMA_RULES` is shared by both glossing prompts,
so a word gets the same lemma in a reply and in a correction:

- Nouns keep their article (`Kinder` → `das Kind`). Verbs use the infinitive.
  Adjectives use the positive form. Pronouns keep the form as written.
  Contractions reduce to the preposition.
- **Multi-word units share one lemma:** separable verbs (`rufe … an` →
  `anrufen`), reflexive verbs with their preposition (`freue mich auf` →
  `sich freuen auf`), fixed phrases (`ein bisschen`, `es gibt`).
- `translation` is the word's meaning **in this sentence**, used for reading.
  `lemmaTranslation` is the lemma's **dictionary** meaning, and it's what gets
  saved.

### 5.4 Mistake taxonomy (`lib/mistake-types.ts`)

Each language pack declares its own list. German: `word_order,
case_declension, gender_article, verb_conjugation, auxiliary_verb,
preposition, adjective_ending, plural_form, word_choice, other`. The list appears in three places: the Zod enum, the
`mistake_history.mistake_type` CHECK constraint, and (planned) the Pinecone
corpus tags. The CHECK constraint is **kept in sync by hand**.

### 5.5 Token usage (`lib/services/usage.service.ts`)

`logUsage(endpoint, model, usage, ctx)` prints a console line (including
reasoning tokens) and inserts a row into `token_usage` using the service-role
client. It does nothing when the service-role env vars are missing, as in the
eval runner, and errors are logged and ignored.

## 6. Data model

Migrations are in `supabase/migrations/` and are applied by hand, in order.
The Supabase CLI isn't installed, so the row types in `lib/types/db.ts` are
written by hand and **must be updated whenever a migration changes a table**.

| Table | Key columns | Written by | RLS |
|---|---|---|---|
| `note_categories` (0010) | `name`, unique per user ignoring case; `grammar_notes.category_id` points here, **ON DELETE SET NULL** | `note-category.service.ts` | full CRUD on own rows |
| `topic_offers` (0014) | `conversation_id` (deliberately no FK), `topic_id` (hash of the idea), `offered_at` | `recordTopicOffers` | select/insert own; append-only |
| `profiles` | `user_id` PK → auth.users, `cefr_level` (CHECK A1–C1, default A2), `timezone` (0005, IANA name, default UTC) | signup trigger; `updateCefrLevel` | select/update own; no insert/delete policy |
| `vocab_entries` | `term`, `lemma`, `translation`, `example_sentence`, `source` (`new_word`/`mistake`), `note` (0009, nullable free-text personal note — separate from `translation`), `example_translation` (0011), **UNIQUE(user_id, lemma)** | `saveVocabEntry` (upsert, `ignoreDuplicates`); `updateVocabNote` (0009) | full CRUD on own rows |
| `grammar_notes` (0009) | `note` (not null), `example_sentence` (nullable), `created_at`. No link to `vocab_entries`, `cards`, or `mistake_history` — a standalone saved explanation, not a scheduled card (see §11) | `saveGrammarNote`/`updateGrammarNote`/`deleteGrammarNote`/`listGrammarNotes` (`lib/services/grammar-note.service.ts`) | full CRUD on own rows |
| `mistake_history` | `mistake_type` (CHECK), `user_input`, `correction`, `explanation`; index `(user_id, mistake_type)` | `recordMistake` | select/insert/delete own; **no update**, since history can't be edited |
| `personas` (0004) | `slug` UNIQUE, `name`, `age`, `city`, `bio`, `avatar_url`, `is_default` (partial unique index: at most one default) | migration seed only — content, not user data | select for `anon, authenticated`; no insert/update/delete policy at all (managed only via migrations / service role) |
| `conversations` | `title` (0003), `persona_id` (0004, FK → `personas`, **ON DELETE SET NULL**) | `createConversation` | select/insert/delete own |
| `messages` | `role`, `content`, `correction jsonb`, `gloss jsonb` (0003), `grammar_explanation text` (0004); index `(conversation_id, created_at)`; FK **ON DELETE CASCADE** | `saveMessage`, `annotateMessage` | ownership proven via `EXISTS` on parent conversation; update policy added in 0003 |
| `daily_usage` (0007) | `(key, day)` PK, `message_count`. Keys: `user:<uuid>`, `anon:<session>`, `global`; days roll over at 00:00 UTC | `consume_message()` RPC (service role) | **RLS on, zero policies**: invisible to every client |
| `session_usage` | `session_id` PK, `message_count` | nothing since 0007; left in place | **RLS on, zero policies** |
| `cards` (0005) | `kind` (vocab_cloze/grammar_cloze), `vocab_entry_id` **or** `mistake_id` (each UNIQUE, ON DELETE CASCADE; CHECK exactly one), FSRS state (`state`, `due`, `stability`, `difficulty`, `scheduled_days`, `learning_steps`, `reps`, `lapses`, `last_review`), `suspended`; partial index `(user_id, due) where not suspended` | `create_vocab_card` trigger; `record_review` | full CRUD on own rows |
| `review_logs` (0005) | `card_id`, `rating` 1–4, `state` **before** the review, FSRS snapshot, `reviewed_at`, `duration_ms`, `surface` (panel/review_page), `answer_given` | `record_review` | select own; insert own **and only against a card you own**; no update/delete |
| `token_usage` | `endpoint` (CHECK chat/correction/gloss/explain/**drill**, extended in 0004 and 0005), token counts, `user_id` **ON DELETE SET NULL** | `logUsage` (service role) | **RLS on, zero policies** |

**`undo_review` RPC (0012):** reverts the latest rating and deletes its log in
one transaction. `review_logs` has no client delete policy, so this one is
`SECURITY DEFINER` and checks ownership itself. The log doesn't keep the old
due date, so the caller passes it back.

**Migration state in production (checked 2026-12-07).** 0010-0014 and the
Turkish schema are applied. The Turkish schema has no `topic_offers` table and
no migration for it yet; the topic service logs the failed calls there and
carries on.

**Trigger:** `on_auth_user_created`, then `handle_new_user()` (`SECURITY
DEFINER`, `search_path = ''`), inserts a `profiles` row for each new user.
0004 adds a second trigger-free mechanism: `personas` is seeded directly by
the migration (one row, `slug = 'ramanath'`, `is_default = true`), not by any
app-level insert path, since the table has no insert policy for any role.

**Flashcard trigger (0005):** `on_vocab_entry_created` → `create_vocab_card()`
(`SECURITY INVOKER`) inserts a New card for each new `vocab_entries` row. The
vocab upsert's `ignoreDuplicates` path inserts no row, so a re-save creates no
second card. Words saved before 0005 were backfilled in the migration.

**`record_review` RPC (0005):** writes a graded card and its log line in one
transaction. The scheduling maths runs in TypeScript (`lib/srs.ts`); the
function only stores the result. It takes the card's `reps` as an expected
version and updates `where reps = expected`, so a second tab grading the same
card gets `false` (reported as `stale`) instead of overwriting the first.
`SECURITY INVOKER`, so RLS applies, and `EXECUTE` is revoked from `anon`.

**Annotation placement:** the correction describes what the learner wrote, so
it's stored on the **user** message even though the UI draws it under the
following reply. `app/page.tsx` → `toUIMessages()` reattaches it when
rebuilding the thread. The gloss describes the assistant's own text, so it's
stored on the **assistant** row. `grammar_explanation` follows the same rule:
explaining a reply lands on the assistant row, explaining a correction lands
on the user row next to the correction it explains.

**JSONB, not typed columns:** the Zod schemas define these shapes, so typed
columns would need a migration every time a field is added. Nothing queries
inside them. The cost is that old rows can be missing newer fields
(`lemma`, `lemmaTranslation`, and now `gloss.translation` — a gloss saved
before the sentence-translation field existed is a bare array rather than
`{translation, words}`). Readers handle this with fallbacks, for example
`entry.lemmaTranslation || entry.translation` and `gloss.ts`'s
`normalizeReplyGloss()`, and rows with no lemma can't be saved.

**RLS conventions used throughout:** `TO authenticated` (not an
`auth.role()` check), `(select auth.uid())` so it's evaluated once per query,
and every UPDATE policy pairs `USING` with `WITH CHECK`.

## 7. Auth, sessions and security

### 7.1 Supabase clients

| Client | File | Use |
|---|---|---|
| Browser | `lib/supabase/client.ts` | Client Components (currently unused for data) |
| Server | `lib/supabase/server.ts` | Created per request from `cookies()`. RLS applies as the user. |
| Proxy | `lib/supabase/proxy.ts` | Called on every matched request from `proxy.ts`. `getUser()` refreshes the session and writes the new cookies to both the request and the response. |
| Service role | `lib/supabase/service-role.ts` | A bare `PostgrestClient` that **bypasses RLS**. Server-only, and only for `daily_usage` and `token_usage`. The same key is used directly (not through this client) to delete an account (§7.2). |

The service-role client uses `PostgrestClient` directly instead of
supabase-js because supabase-js always builds a Realtime client, which throws
on Node < 22 without a native WebSocket. That broke logging in the eval
runner.

### 7.2 Auth flows

- **Email/password:** `signIn` / `signUp` Server Actions set the cookies on the
  same response that redirects, so there's no flash of signed-out UI.
- **Email confirmation (code):** the Supabase project has "Confirm email" on, so
  `signUp` returns no session and the page switches to `ConfirmCodeScreen`.
  The confirmation email carries a numeric code (`{{ .Token }}` in the
  "Confirm signup" template; the project issues 8 digits, the input accepts
  6–10). `verifySignupCode` calls `verifyOtp({ email, token, type: 'email' })`,
  which sets the session on the response that redirects. A code is used
  instead of a link because a link can be spent by an email scanner before the
  person opens it, and a code works from any device. "Send a new code" is
  `resendConfirmation`. Signing in with the right password but an unconfirmed
  address re-sends a code and opens the same screen.
- **Email confirmation (link, fallback):** `app/auth/confirm/route.ts` takes
  `token_hash` and `type`, calls `verifyOtp`, and redirects to `/`, or to
  `/login?error=confirm_failed`. It's only reached if the template still
  carries a link. It verifies `token_hash` directly, so unlike the PKCE
  `/auth/callback` it works in a different browser from the one that signed up.
- **No account enumeration:** signing up with an address that already exists
  returns no error and no session, the same as a new one, so it lands on the
  code screen too. No new code is sent for an existing account; the screen
  says so and points to "Already have an account? Sign in".
- **Password recovery:** `/login/reset` requests a recovery email through
  Supabase Auth. The recovery link returns through `/auth/callback` to the
  reset form, where `updateUser` sets the new password. Redirect destinations
  are restricted to local app paths.
- **Change password (Settings):** `changePassword` signs in with the current
  password before `updateUser`, so an open session alone can't change it.
  Google-only accounts are refused.
- **Delete account (Settings):** needs `DELETE` typed, then calls the Auth
  admin API with the service-role key. Rows cascade from `auth.users`, in both
  the German and Turkish schemas, since the login is shared.
- **Google OAuth:** `signInWithGoogle` builds its origin from the `Host` and
  `x-forwarded-proto` headers (the `Origin` header isn't reliable behind
  Vercel's proxy), redirects to Google, and `/auth/callback` exchanges the
  code for a session. Failures are logged and redirect to
  `/login?error=auth_callback_failed`.
- **Server Action CSRF:** `next.config.ts` lists every Vercel alias in
  `serverActions.allowedOrigins`. If an alias is missing, sign-in fails on
  that URL without any error.

### 7.3 Authorization model

- The user id **always** comes from the session, never from the request.
- Services use the session-scoped client, so **Postgres RLS is the actual
  access control**. A forged `conversationId` is harmless because the
  `messages` insert policy rejects it.
- Services also add `.eq('user_id', userId)` on deletes as a second check.
- `deleteConversation` reads back the deleted ids with `.select('id')` so it
  can tell "deleted" apart from "RLS matched 0 rows".

### 7.4 Daily message limits

Everyone has a daily allowance, counted in `daily_usage` (migration 0007),
keyed by who is asking, with days rolling over at 00:00 UTC:

| Key | Who | Cap |
|---|---|---|
| `anon:<session cookie>` | an anonymous browser | `ANON_DAILY_CAP` = 5 |
| `user:<uuid>` | a signed-in account | `USER_DAILY_CAP` = 35 |
| `global` | the whole app | `GLOBAL_DAILY_MESSAGE_CAP` env var, default 300 |

The caps are in `lib/services/session.service.ts`. Chat and Ask each consume
one message; grammar explanations do not consume this allowance.

- **Atomic:** `consume_message(p_key, p_cap, p_global_cap)` is one Postgres
  function. It takes the global slot first, then the caller's, each with a
  single `INSERT … ON CONFLICT DO UPDATE … WHERE count < cap`, which Postgres
  serialises per row, so two concurrent requests can't both take the last
  slot. If the caller is over their own cap, the global slot is handed back,
  so a capped-out user doesn't eat the shared budget.
- **Checked before any model call**, so a refused request costs no tokens.
- **Fails closed:** if the counter can't be reached, the request is refused
  rather than let through, because this is the guard on the budget.
- **Unreachable from clients:** the table has RLS on with zero policies, and
  `consume_message` has `EXECUTE` revoked from `public`, `anon` and
  `authenticated`. Only the service role calls it.
- **Anonymous identity** is the httpOnly `session_id` cookie. Clearing
  cookies or using incognito gives a fresh bucket; the global cap is the
  backstop for that.
- **Showing the allowance:** `getRemainingMessages()` reads the counter
  without writing anything (a Server Component can't set the cookie), and
  doesn't look at the global one. The global limit only shows up as the
  "tutor is resting" notice when someone actually sends.

## 8. Frontend

### 8.1 `app/page.tsx` (Server Component)

- Loads the user, level, persona (the conversation's own, or the default —
  `resolvePersona()`), the remaining daily messages, conversation list, the
  requested conversation (`?c=<id>`, `?c=new`, or the latest by default), and
  its messages.
- `toUIMessages()` rebuilds stored rows into `LangTutorUIMessage` without any
  extra queries. It now also: normalizes a stored gloss through
  `normalizeReplyGloss()` (old bare-array rows get `translation: null`),
  attaches a `data-messageIds` part per assistant row (so "explain grammar"
  works immediately after a reload, same as a live turn), and attaches a
  `data-explanations` part carrying any already-saved `grammar_explanation`
  text for the reply and its paired correction.
- **One** `getSavedLemmas` call for the whole thread (batched in groups of 100
  lemmas to keep request URLs under proxy limits), reading lemmas out of
  `gloss.words` rather than a bare array.
- Reads the `assertive_mode` cookie and passes it to `<Chat>`.
- `pickStarters()` runs on the server (partial Fisher-Yates) so the starters
  match between server render and hydration.
- `<Chat key={conversation?.id ?? 'new'}>` remounts the client component when
  switching chats. `useChat` only reads `messages` as an initial value.

### 8.2 Chat client (`app/chat.tsx` and `app/components/chat/`)

`app/chat.tsx` owns state and side effects. The presentation layer lives in
`app/components/chat/chat-content.tsx`: `ChatWelcome`, `ChatThread`, and
`ChatComposer`. Keeping API streaming, optimistic persistence, and quota state
in the orchestrator prevents leaf UI components from becoming alternate
sources of truth while allowing them to change independently.

- `useChat<LangTutorUIMessage>` with `onError` (toast) and `onData` (turns
  `data-notice` parts into toasts, using the notice source as the toast id so
  repeats replace each other instead of stacking). A transient `data-quota`
  part updates the allowance after a chat request; `useQuota` also refreshes
  it after errors, on focus, and at UTC rollover.
- `QuotaBanner` sits directly above the composer for personal limits, the
  shared app cap, or a counter outage. `/api/quota` and the initial page load
  read both counters without spending a message. Ask reports quota changes
  to the same client state.
- The chat column fills the viewport and scrolls its welcome or message area
  inside it, keeping the composer visible on a phone-sized screen.
- **Stick-to-bottom scrolling** (`app/hooks/use-stick-to-bottom.ts`): follows
  new content while the learner is within ~80px of the bottom, including on
  content growth and scroller resize (the phone keyboard), and otherwise leaves
  them alone and shows a "New message" button. `.chat-scroll-area` sets
  `overflow-anchor: none` so the browser's own anchoring can't fight it.
- `conversationId` is kept in a ref, updated from `data-conversation`, and
  sent in the `body` of each `sendMessage`, **alongside `level`** (§4.1's race
  fix). That's how a new chat's second message goes to the same conversation,
  and how a level change takes effect on the very next message instead of
  racing an un-awaited profile save.
- **Saved-lemma Set** is computed on each render from three sources: lemmas
  known at page load, lemmas from streamed `data-savedLemmas` parts, and
  lemmas saved locally this session. It isn't state updated in an effect, so
  a stale part can't un-tick a word the learner just saved.
- **Saving a word** is optimistic: the ✓ appears immediately, `saveVocabAction`
  runs, and on `ok: false` or an exception the ✓ is removed and a toast shows.
  The saved example sentence is the one sentence containing the word
  (`sentenceContaining`, `lib/text.ts`).
- **Correction card:** sits under the learner's own message, though its data
  arrives on the reply. Meanwhile the thread says "Checking your German…",
  then shows either the card, "No corrections" or a failure line. The card is
  **collapsed** to a summary ("2 words fixed") and a mistake-type chip. Changed
  words are highlighted by a local diff (`changedWordIndices`), not by the
  model. A sentence with English words but no mistake gets an "in German" chip.
  Signed-in learners can **Save as note** in one tap: the explanation is filed
  under a category named after the mistake type, with the corrected sentence as
  its example. The saved state isn't persisted (§12).
- **Assertive mode** (`lib/assertive.ts`): a switch under the composer, stored
  in the `assertive_mode` cookie (per browser, works signed out). While on,
  `Chat` remembers the index of each message it sends, and `assertiveGate()`
  hides that turn's reply while the verdict is pending and, if there is a
  mistake, until the learner types one attempt. The card opens, the composer
  asks for the corrected sentence, and the next send is **not** sent to the
  server: it is shown under the card with "That matches" or "Not quite the
  same", and the reply appears. Right or wrong, one attempt is enough. The
  comparison ignores case and punctuation and forgives missing umlauts and ß
  (`retypeFolds`), except where that would accept the original mistake. English
  stand-ins, clean messages and failed checks are never held, and a spent
  daily allowance doesn't block the retype. The reply is generated and saved as
  usual, so the mode costs no tokens, and a reload shows it unheld. A **?**
  beside the switch (`HelpTip`, `app/components/help-tip.tsx`) explains the
  mode: it opens on mouse hover, tap or Enter, and closes on Escape, blur or a
  press elsewhere.
- **Per-word reading is now `GlossedText`** (`app/components/glossed-text.tsx`,
  moved out of this file): hovering a word still shows a quick translation;
  clicking/tapping it pins a small menu with the dictionary form and a
  **+ save** button. This replaced the old always-visible word-list panel
  (`groupGlossByLemma`/`GlossPanel`), which QA felt was noise once per-word
  meanings lived in the words themselves.
- **`TranslationPanel`** (`app/components/translation-panel.tsx`) is the
  "translate" button's panel: the whole-sentence translation plus an
  **explain grammar** button. Clicking it calls `/api/explain`, streams the
  answer into the panel (client-held state keyed by message id — reading the
  stream directly from `fetch`, not through `useChat`), and — for a signed-in
  user with a known `messageId` (from `data-messageIds` or a reload's
  `data-explanations`) — the server saves it, so it survives a reload without
  a second model call. While a reply is still streaming and no translation
  exists yet, the translate button renders disabled and pulsing in its final
  position rather than a separate "gloss…" line, so there's no layout jump
  when it becomes clickable.
- **Learning tools panel:** the header's **Tools** button (Chat, Words, Notes
  and Settings) opens a native modal `<dialog>`: a side panel on wide screens,
  a bottom sheet on phones. Anonymous visitors get a sign-up confirm instead,
  and both routes enforce that server-side. `chat/side-panel.tsx` still has a
  docked, non-modal layout (`dock` prop), but nothing passes it since
  `c7f3944`. Views are **Ask** and **Translate**. Ask reads the `/api/ask` text
  stream with `fetch` and keeps its turns in React state. Translate sends up to
  200 characters to `/api/translate` (Azure Dictionary Lookup for single words,
  Text Translate otherwise), has From/To labels with a swap button, and in the
  chat offers **Put in chat**, which fills the composer. It consumes separate
  atomic counters through `consume_translation` (0008): 50 per user and 300
  app-wide per UTC day. The Azure key and region stay server-only.
  - **Single-word fast path.** When Azure's dictionary lookup succeeds and
    the word isn't a noun (`translateWithAzure` now also returns
    `{ source, target, posTag }`), `/api/translate` builds a ready-to-save
    `WordGloss` entry straight from that result (prefixing "to " for a
    verb) and returns it as `entry`, so `TranslatableResult`/
    `TranslationWords` can show a save button immediately with no follow-up
    `/api/translate/words` call. Nouns still take the LLM path, because
    Azure's dictionary doesn't return der/die/das and saved nouns always
    carry their article.
  - **Saving words from a translation result** differs by direction. German→
    English keeps `TranslationWords` (`app/components/chat/translation-words.tsx`):
    a "save words ↓" button calls the new `POST /api/translate/words`, which
    glosses the German source text (`glossText`, spending the same translation
    counters) and returns `groupGlossIntoUnits(gloss.words)` (`lib/word-units.ts`)
    for per-unit **+ save** buttons. English→German instead renders
    `TranslatableResult` (`app/components/chat/translatable-result.tsx`), which
    fetches the same `/api/translate/words` route for the **German** result text
    and maps its units back onto the rendered translation's own word spans
    (token-matched, punctuation-stripped), so each German word/phrase in the
    translated sentence itself is tappable to save — rather than a separate list
    below it.
  - **Word popovers are portalled.** Both the click-to-pin menu
    (`GlossedText`) and the hover/click preview in `TranslatableResult` use a
    shared `WordPopover` (`app/components/word-popover.tsx`), which renders
    via `createPortal` instead of being absolutely positioned inside the
    reply/result's own container. This fixes two things: clipping by an
    ancestor's `overflow` (the side panel's scroll area, the chat scroller,
    a collapsed `.gloss-panel`), and the popover being unreachable by clicks
    while the side panel's `<dialog>` is open as a modal (`showModal()` makes
    everything outside the dialog's own subtree inert, even a `body`-level
    portal) — `WordPopover` detects an open ancestor `<dialog>` and portals
    into it instead of `document.body`, promoting itself to the browser's
    top layer with `popover = 'manual'` / `showPopover()` so it still clears
    the dialog's own clipping and transforms.
- **Persona avatar:** the tutor's replies, the typing cursor and a held
  reply all sit in speech bubbles beside a 44px face (`TutorRow`,
  `chat/chat-content.tsx`). `PersonaAvatar` (`app/components/persona-avatar.tsx`)
  renders that face, and the ones in the chat bar, on the empty-chat screen,
  in the quota banner and on the sign-in page. It shows an image from
  `avatar_url` when set, or an initial badge when not. An image is square and
  transparent; the component puts the yellow behind it. Ramanath's is
  `public/avatars/ramanath.webp`. The seeded row has no URL, so
  `toPersonaProfile` (`lib/personas.ts`) lends it the fallback persona's when
  the name matches. The Turkish persona still gets the initial.
- **Logo:** `Brand` (`app/components/brand.tsx`) shows the bird
  (`public/logo-bird.webp`) on an accent tile that clips it, in both language
  builds. The favicon and PWA icons are still the "S" (`app/pwa-icon.tsx`).
- Level changes write the cookie and, if signed in, call `saveLevel` — now a
  best-effort sync of the stored profile rather than something the next
  message depends on, since the message itself carries the level. The
  theme is stored in localStorage (`starfinch_theme`, falling back to the
  pre-rename `starprache_theme` on read), and every access is
  wrapped in try/catch.

### 8.3 Other surfaces

- **Header** (`app/components/site-header.tsx`): the same on every page, with
  logo, Chat / Words / Notes tabs (due badge on Words), level select, Tools and
  the account menu (Settings, Change password, Light/Dark/Auto theme, Install
  app, Sign out). Signed out it shows **Sign in** instead. Phones get the three
  tabs in a bottom bar (`BottomNav`). `PageHeader` wraps it with level, theme
  and tools state for the non-chat pages.
- **Chat sub-bar** (`chat-bar.tsx`, `chats-menu.tsx`): the persona, and for
  signed-in learners the chat history (reopen, delete) and New chat.
- **Empty chat:** persona, level and messages left, a heading, and three
  starters.
- **Theme** (`app/hooks/use-theme.ts`): light, dark or follow the system. A
  script in `<head>` applies a stored choice before first paint, `theme-color`
  tags follow it, and the switch is a circular reveal where View Transitions
  exist and motion isn't reduced.
- **`/vocab`:** `VocabGrid` shows saved words as cards with search, a filter
  (all / ready to review / from corrections / missing meaning) and sort; on
  phones these sit behind a **Filters** button. Meanings show by default and
  **Hide all meanings** turns the list into a self-test. A word can be edited
  (including its example translation) or removed.
- **`/notes`:** grammar notes and word notes in one list, with user-managed
  categories. Grammar notes are rich text (TipTap, five-tool toolbar, Markdown
  paste) stored as HTML, sanitized by one allow-list that runs in the browser
  and, with `parse5`, on the server before saving. Limits are 5,000 visible and
  30,000 stored characters. Word notes stay plain text.
- **`/settings`:** account details, sign-in methods, change password, **Export
  my data** (`/api/export`: words, grammar notes, categories) and delete
  account (§7.2).
- **Flashcard session** (`app/vocab/vocab-browser.tsx`, `flashcard-session.tsx`):
  one mode-aware **Practice** button replaced the separate **Review due
  words** / **Extra practice** buttons the 2026-10-21 UI audit flagged (a
  single button silently falling back to extra practice looked broken).
  It reads "Review N due words" when `dueCount > 0`, else "Practice"; a due
  round that finishes shows an in-session "All due words done." panel with
  **Keep practising** (starts a practice-ahead round in place, labelled
  "Practising ahead: nothing here is due yet.") or **Back to my words**.
  `startSessionAction()` loads the chosen queue on click (now also taking the
  skipped-words list, since practice rounds mix in new words — below) and
  returns plain card data; the session opens as a full-screen overlay with a
  progress bar and trapped focus, and returns to the list with a summary.
  - **Undo** (button or Z) reverts the last rating through `undo_review`.
  - **New words mixed into practice (~25%).** `startSessionAction` also
    returns up to 10 unseen starter words
    (`Math.min(10, Math.round(reviewCount / 3))`, same selection as
    Discover), interleaved one per three review cards
    (`interleave()` in `flashcard-session.tsx`). Each appears as an
    introduction card — meaning and example shown immediately, **Add to my
    words** / **Skip**, no grading — sharing `DiscoverCard`/
    `useDiscoverMeanings` (`app/vocab/discover-card.tsx`) with the standalone
    Discover flow below. `ReviewSummary.added` counts how many were added.
  - Anki-style flip card: the lemma (or, reversed, its meaning) shows, **Show answer** (Space /
    Enter) reveals the meaning and the saved example sentence, then four
    buttons (Again / Hard / Good / Easy, keys 1-4), each labelled with when
    the card returns (`previewIntervals` + `formatInterval`).
  - Grading awaits `gradeCardAction`. A card still in a learning step returns
    a few cards later in the same round until it graduates. A failed save
    keeps the card on screen for retry. A stale card asks the learner to
    reload the queue.
  - Every grade is logged with `surface = 'review_page'` (the only surface
    value besides `panel`, kept as is) and the time taken. `answer_given` is
    null, since nothing is typed.
  - Words missing a meaning are marked on the grid and excluded from review.
- **Extra practice** (`getPracticeQueue()`, reached via **Practice**/**Keep
  practising**): an on-demand round of review cards due tomorrow or later,
  followed by new cards past today's allowance. Waiting cards and words
  already reviewed today are excluded. These are graded with the same FSRS
  scheduler.
- **Two directions per word (migration 0006):** `cards.direction` is
  `forward` (German → meaning) or `reverse` (meaning → German, production).
  The trigger creates both when a word is saved, and 0006 backfills reverse
  cards for existing words. `UNIQUE (vocab_entry_id)` became `UNIQUE
  (vocab_entry_id, direction)`. A session holds at most one card per word
  (siblings are buried until the next session, so one answer doesn't give
  away the other); the other direction is buried for that day. A reverse card is skipped when the word has no saved
  translation. Code treats a missing `direction` as `forward`, so it runs
  before 0006 is applied, just without reverse cards.
- **Sentence hint:** a checkbox shows the saved example on a forward card's
  front with the target word masked (`lib/mask-target.ts`, best effort),
  remembered in `localStorage`.
- **Timezone:** `SiteHeader` calls `saveTimezone` once per browser session,
  writing the browser's IANA zone to `profiles.timezone`, so the 4am day start
  is the learner's, not UTC's.
- **New-word discovery (starter vocab):** `discoverWordsAction` separately
  offers up to **10** (was 3) words from `lib/starter-vocab/{a1,a2,b1}.json`
  the learner hasn't saved, each shown with its meaning and example
  **immediately** (was: hidden behind a "show meaning" tap) — meanings for
  the whole batch come from **one** `translateStarterWords` call
  (`lib/starter-vocab/translate.ts`) fired when the session opens, not one
  call per word. **Add to my vocabulary** saves a normal `new_word` entry
  and the trigger makes its cards. Skips are kept in browser `localStorage`.
  The source-list licence remains unresolved (§12), so this entry point must
  not be published until permission or replacement is secured.
- **`AddWord`** (`app/vocab/add-word.tsx`): a combobox on `/vocab` for adding
  a word by typing, independent of chat or the Translate tab. Typing debounces
  into `searchStarterWordsAction` (`lib/starter-vocab/index.ts`), which now
  ranks exact/prefix/token-prefix/contains matches as before, then falls back
  to a **typo-tolerant tier** (bounded Damerau-Levenshtein distance — 0 for
  queries ≤3 chars, 1 for 4–6, 2 for 7+ — against both the full key and a
  length-matched prefix) so a misspelling still surfaces the word, capped at
  5 results. A "See more results" row (or, with zero starter matches and 3+
  typed characters, automatically after 700ms idle) runs `lookupWordsAction`
  → `lookupWords` (`lib/word-lookup.ts`): a `generateObject` call (same model/
  prompt pattern as `glossText`, reusing `LEMMA_RULES`) that accepts German
  *or* English input and returns up to 5 dictionary entries with their
  meanings already attached, so picking one needs no further call. This
  lookup spends one unit of the shared Translate daily allowance
  (`consumeTranslation`) — it is **not** a separate budget (§12). Results are
  cached per normalized query for the session. Picking a starter word still
  previews its meaning via `previewStarterWordAction` (editable before
  saving, through `addStarterWordAction`); picking an AI result saves its
  already-known meaning through `addLookedUpWordAction`. The selected state
  is one row (word + inline-editable meaning) with a small floating ✓/✕
  icon group — ✓ only appears once a meaning is loaded — replacing the
  earlier separate "Meaning" field and permanent Add button. Full keyboard
  support (arrow keys, Enter, Escape) and an `aria-live` results count/loader.
  No longer limited to the starter list (§12's licence caveat still applies
  to Discover above, not to this lookup path).
- **Quota takeover card:** once the learner's own daily cap is hit (not the
  global cap or a counter outage), `QuotaBanner` renders a full card
  (`OutOfMessagesCard` signed in, `OutOfMessagesGuestCard` anonymous) that
  replaces the composer entirely (`ChatComposer`'s `hideInput`) rather than
  sitting disabled above it, showing the persona, the due-review count, the
  reset time, and a CTA straight into the Translate tab. The side panel keeps
  passing `compact`, which always renders the older one-line banner instead,
  since the panel has no room for the full card.
- **Auth pages are now English throughout** (`app/login/page.tsx` and
  `app/login/reset/`), matching the rest of the UI — the original German copy
  ("Willkommen zurück.", "Anmelden", etc.) was swapped for English during the
  redesign. A shared `PasswordInput` (`app/components/password-input.tsx`)
  backs both the login and reset-password forms.
- **Starter data:** `scripts/import-wordlist.ts` parses the Goethe-Institut
  TSV lists (github.com/ilkermeliksitki/goethe-institute-wordlist) into the
  JSON files: cleaned lemma ("die Adresse,-en" → "die Adresse"), one entry
  per lemma at its lowest level. About 640 A1, 540 A2 and 1,700 B1 words.
- `/review` is a one-line redirect to `/vocab`.
- **Due badge:** `app/page.tsx` and the other pages compute it on each load;
  `gradeCardAction` revalidates the layout.
- `ConfirmProvider` / `useConfirm()`: a confirm dialog returned as a promise.
- **PWA.** `app/manifest.ts` (name, icons, `display: 'standalone'`,
  `theme_color`/`background_color` matching `--paper`) plus icons generated
  at build/request time with `next/og`'s `ImageResponse` (`app/icon.tsx`
  192px, `app/icon1.tsx` 512px, a full-bleed maskable one at `/pwa-maskable`,
  `app/apple-icon.tsx` 180px), manifest shortcuts for New chat, Words and
  Notes, `appleWebApp` metadata in `app/layout.tsx`, and a one-time install
  banner once a chat has started. **No service worker**: the
  Next.js PWA guide for this version says a manifest over HTTPS is enough
  for installability, and this app's auth/per-user pages make caching HTML
  or API responses actively unsafe, so one was deliberately not added.
  Installability on a real device hasn't been verified yet (§12).

## 9. Evals

`npm run eval [correction|gloss|reply|ask]` runs `scripts/run-evals.ts` through
`tsx` with `.env.local`, calling `detectCorrection`, `glossText`, the reply
model (via `lib/reply.ts`'s `replySettings()`) and Ask (via `lib/ask.ts`'s
`askSettings()`) directly. The shared Ask settings let evals use the same
prompt and generation parameters without logging eval usage to `token_usage`.
Separately, `npm run test:ui` runs the Vitest + React Testing Library
component tests: ordinary assertions against rendered output, not model evals,
with no Groq key needed. Evals have not been extended since 2026-10-31; prompt
changes since then (ideas, weak points) rest on unit tests and spot checks.

| Suite | Cases | Pass rule | Expected |
|---|---|---|---|
| correction (`evals/cases.ts`) | 27 | `hasMistake` matches, `mistakeType` matches when specified, and `usedEnglish` matches when specified. Includes clean sentences, A1-vs-C1 pairs, English stand-ins, and capitalization/keyboard-spelling controls. | Earlier 24-case baseline: 19–20/20 of the original 20 (`auxiliary-verb-1` flips between runs); the 4 English cases passed steadily. The 3 new spelling cases await a live run. |
| gloss (`evals/gloss-cases.ts`) | 19 | Each listed word gets an accepted lemma (case- and whitespace-insensitive) in **all 3 runs**; every run's sentence `translation` must be non-empty | all pass |
| reply (`evals/reply-level-cases.ts`) | 12 reply cases + 1 scripted 8-turn conversation | Per case: A1/A2 replies stay within their sentence-count/length/tense limits (`REPLY_LIMITS`), no helper phrasing (`HELPER_PHRASES`), and an English stand-in comes back used in German (`expectContains`). Across the scripted conversation: at most half the replies end in a question (`MAX_QUESTION_SHARE`), checked turn-by-turn against the real `buildTurnGuidance()` behavior, not just a static sample. | all pass as of the prompt in `lib/prompts.ts` as of 2026-09-30 |
| ask (`evals/ask-cases.ts`) | 8 sentence/question cases | Required facts and rejection of known wrong case/tense claims; format and length aren't checked. Prints every answer for manual German review; one run is not a reliability estimate. | 20B repeatedly failed the `auf das Wochenende` case; 120B scored 7–8/8 across two runs but once called mixed adjective inflection "weak" |

- `withRateLimitRetry` waits as long as Groq's 429 message asks, so hitting
  the free tier's 8k tokens/min limit doesn't count as a failed case. It also
  doesn't protect against Groq's **daily** token cap (200k tokens/day on the
  free/on-demand tier) — that one isn't retryable within a run, and a day of
  repeated full-suite runs can exhaust it and start 429ing live chat too, so
  run only the suite a change actually touches.
- Gloss cases run one at a time and take a few minutes. The reply suite's
  question-share check runs its 8 turns sequentially (each depends on the
  previous reply, for `buildTurnGuidance`), so it's not parallelizable either.
- Ask evals use the app's model (`openai/gpt-oss-120b`) unless
  `ASK_EVAL_MODEL` names another. The runner reports token totals, not current dollar cost.
- **Nothing runs model evals automatically.** They make real Groq calls. CI
  runs deterministic unit tests, lint, and a production build in
  `quality.yml`, while `docs-sync.yml` checks whether this doc is behind the
  code. Run the relevant eval suite after any change to `lib/prompts.ts`,
  `lib/tutor.ts`, `lib/gloss.ts` or `lib/ask.ts`.

## 10. Configuration and deployment

### Environment

| Variable | Scope | Used by |
|---|---|---|
| `GROQ_API_KEY` | server | all LLM calls, evals |
| `NEXT_PUBLIC_SUPABASE_URL` | public | all Supabase clients |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | browser, server and proxy clients |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | `daily_usage`, `token_usage` |
| `GLOBAL_DAILY_MESSAGE_CAP` | server, optional | messages the whole app serves per UTC day (`session.service.ts`); defaults to 300. Set it in Vercel as well as `.env.local` |
| `NEXT_PUBLIC_APP_LANGUAGE` | public, build time | `de` (default) or `tr` (§2.1) |
| `NEXT_PUBLIC_SUPABASE_SCHEMA`, `SUPABASE_SCHEMA` | public / server | `public` (default) or `tr`; set both alike |
| `AZURE_TRANSLATOR_KEY`, `AZURE_TRANSLATOR_REGION` | server | Translate |
| `GOOGLE_GENERATIVE_AI_API_KEY` | server | planned (grammar RAG embeddings), unused |

The Groq project used by `GROQ_API_KEY` must allow `openai/gpt-oss-120b`.

### Deployment

- Vercel project connected to GitHub. Pushes to `main` deploy to production,
  and branches get preview deployments.
- **Deployment Protection (SSO) must stay disabled**, otherwise every
  `*.vercel.app` URL, including production, sits behind a Vercel login
  (`vercel project protection disable <name> --sso`).
- Supabase is a Marketplace resource owned by a Vercel-managed org. Open its
  dashboard with `vercel integration open supabase <resource>`.
- **Free-tier Supabase pauses after 7 days of inactivity.** When that happens
  the app fails to reach the database until the project is resumed in the
  dashboard.
- **Email confirmation is configured in the Supabase dashboard, not in code:**
  Authentication → "Confirm email" on, the "Confirm signup" template pasted
  from `supabase/email-templates/confirm-signup.html` (it must contain
  `{{ .Token }}`), and custom SMTP. The built-in Supabase mailer is for
  testing only, with a very low hourly cap and restricted recipients, so
  signups beyond the team won't get their code without custom SMTP and a
  verified sending domain.

## 11. Design vs. implementation

Where the build departed from the original v1 design. Whether a feature is
done is in [ROADMAP.md](../ROADMAP.md), not here.

| Originally designed | The code does |
|---|---|
| Rate limit for anonymous visitors only: a 5-message lifetime cap, signed-in users uncapped | **Daily limits for everyone** (5 anonymous, 35 signed in, plus a global cap), counted per UTC day in `daily_usage` (§7.4). Added before launch, so a public domain doesn't expose the Groq budget |
| Vocab extraction is deterministic (tokenize → lemmatize → stopwords) | **LLM-derived lemmas** from the gloss call. The deterministic stopword path and the chips were built and are now deprecated |
| Vocab candidates shown as chips under each reply | Replaced by **+ buttons in a per-word hover/tap menu** (`GlossedText`); the candidate-chip path (`vocab-chips.tsx`, `getVocabCandidates`) stays deprecated |
| `/app/api/vocab/*` REST routes | **Server Actions** (`app/vocab/actions.ts`) |
| `lib/usage.ts` | `lib/services/usage.service.ts`, persisting to `token_usage` |
| `token_usage.endpoint` ∈ chat, correction | Also `gloss` (0002) and `explain` (0004) |
| Two LLM calls per turn | **Three per turn, plus a fourth on demand** (reply, correction, gloss; `explain` only when the learner asks) |
| A single generic conversation partner | **A named persona** (`personas` table, §6), currently one row ("Ramanath"), designed to extend to several later. `conversations.persona_id` pins each chat to the persona it started with |
| Gloss = word-by-word only | **Gloss = whole-sentence translation + word-by-word**, surfaced as a translation panel with per-word hover/tap menus, not an always-visible word list |
| Corrections only flag mistakes | **Corrections also surface English-stand-in sentences** (`usedEnglish`) under an "in German" label, distinct from a mistake card, reflecting that the UI now explicitly invites English for unknown words |
| Flashcards F4: grammar cards generated from repeated mistakes, scheduled with the same FSRS engine as vocab (`cards.kind = 'grammar_cloze'`, `lib/cloze.ts`) | **Not built yet** (F4 is still ⬜ in ROADMAP). What shipped instead is a smaller, separate feature — **grammar notes** (`grammar_notes` table, 0009): the learner manually saves/edits/deletes a correction's explanation as plain text, no FSRS, no scheduling, no automatic selection by the model. It deliberately does not touch `cards` or its `mistake_id`/`grammar_cloze` columns, which stay reserved for F4 if it's built later |
| Assertive mode as a profile setting | **A cookie.** The mode only changes what the browser shows, so it needs no migration and works signed out |
| — | Not in the original design at all: the persona system, on-demand saved grammar explanations (`/api/explain`), the level/profile race fix (§4.1), the correction-without-a-sentence failure fix (§4.3), the wider header layout, the vocab flip-card grid, the reply-level eval suite, conversation history with reopen/delete, persisted annotations (0003), error toasts, confirm modal, theme toggle, conversation starters, grammar notes, PWA installability |

## 12. Known limitations and tradeoffs

- **An anonymous bucket resets when cookies are cleared.** The limit is keyed
  on the `session_id` cookie, so incognito or clearing cookies gives a fresh 5
  messages. The global cap bounds the damage; per-IP buckets are the next step
  if it gets abused.
- **Some model spend isn't counted against the daily limit:** grammar
  explanations and starter-vocab translations (`lib/starter-vocab/translate.ts`)
  call the model but don't call `consumeMessage`.
- **Verification doesn't stop throwaway inboxes.** A code proves the person
  controls an address, not that it's a real one. A CAPTCHA on signup is the
  usual next step.
- **A message-limit counter outage locks everyone out.** `consumeMessage`
  fails closed on purpose, so a Supabase hiccup reads as "tutor is resting".
- **The Turkish persona has no art,** so she shows as an initial badge. The
  project doesn't want AI-generated art, so she needs a drawing.
- **The reply only sees recent history.** The browser sends at most the last
  40 messages, text only (`lib/chat-history.ts`), so the tutor forgets the
  start of a very long chat.
- **Assertive mode lives in the browser.** A reload reveals a held reply, the
  retype isn't saved, and the switch doesn't follow the learner to another
  device. The Ask panel's chat context can include a reply still hidden on
  screen.
- **Weak-point steering is unmeasured.** Word steering was spot-checked;
  grammar-area steering showed no clear effect in single replies, and the
  mapping from idea kind to mistake type is judgement.
- **The Turkish app has no conversation ideas, weak-point steering or starter
  words.**
- **The model name is repeated across call sites** (`lib/reply.ts`'s
  `CHAT_MODEL`, plus a `CORRECTION_MODEL`/`GLOSS_MODEL`/`EXPLAIN_MODEL`/`ASK_MODEL`
  constant in `tutor.ts`/`gloss.ts`/`explain.ts`/`ask.ts`) and the Groq
  provider is imported in each file. There's no single place to switch model
  or provider — the bring-your-own-model design (`plans/byom.md`, `lib/llm.ts`)
  would be the place this gets fixed, if that's ever built.
- **The mistake taxonomy is in sync by hand** between TypeScript and the SQL
  CHECK constraint.
- **Row types are hand-written.** They drift if a migration changes and
  `lib/types/db.ts` isn't updated.
- **Lemmas depend on the model.** The gloss eval guards the known-hard cases,
  but a new construction can still get an inconsistent lemma and end up saved
  twice.
- **Old JSONB rows** can lack newer gloss fields (`lemma`, `lemmaTranslation`,
  and now the whole-sentence `translation` on `messages.gloss`). Readers must
  keep their fallbacks (`normalizeReplyGloss`, `lemmaTranslation || translation`).
- **Tests cover pure functions and components.** Services and routes have no
  automated integration tests; evals are run by hand.
- **Reviewing only works from `/vocab`** until F3 puts cards in the chat
  panel. `profiles.timezone` is set from the browser on the first page load of a
  session, and stays `UTC` until then.
- **Review selection has pure-function tests,** but saving a grade and
  returning to the grid have not had a live browser/database test.
- **`lib/cloze.ts` is dead weight for now.** The flip-card session doesn't
  use it. It has tests and is the intended basis for grammar cards (F4); delete
  it if F4 goes another way.
- **Starter words have no per-word translation in the source,** only a
  sentence and its translation; the word's meaning is generated (now batched
  per session, one call for up to 10 words) when the learner meets it in
  discovery or extra practice. The source lists are Goethe-Institut material,
  reached through a third-party GitHub repo
  (`ilkermeliksitki/goethe-institute-wordlist`) that declares no licence. The
  Goethe PDFs assert copyright, so the right to ship these ~2,900 words and
  example sentences hasn't been established. The parser also leaves some noise
  (a few conjugated headwords such as "packt ein"). The new AI word lookup in
  `AddWord` (§8.3) gives a licence-clean path for words typed directly, but
  **Discover and the new-word mixing inside practice still draw only from this
  list**, so the blocker still applies to those entry points.
- **A saved grammar note's "✓ saved" state is client-only.** `CorrectionCard`
  tracks it in component state, not from any server read, so a page reload
  (or a different tab) loses it and the same explanation can be saved as a
  note more than once. No dedup on the `grammar_notes` table either.
- **The AI word lookup in `AddWord` spends from the Translate daily
  allowance** (`consumeTranslation`), not a separate budget — a learner who
  types several misses before finding a word, or an active discover session,
  can use up translations they'd otherwise have for the Translate tab.
- **PWA installability is unverified on a real device.** The manifest and
  icons are confirmed to serve correctly (`/manifest.webmanifest`, `/icon`,
  `/icon1`, `/apple-icon` all return the right content-type and size), and
  `use-install-prompt.ts` is unit-tested, but whether Chrome on an actual
  Android phone actually offers `beforeinstallprompt` over the deployed HTTPS
  origin hasn't been checked.
- **Skipped starter words are remembered per browser only**, so another
  device can offer them again.
- **No suspend or leech handling** (F5). `cards.suspended` exists, but no UI
  sets it.
- **A session is the whole queue** (up to `NEW_PER_DAY` new + due reviews,
  capped at `REVIEWS_PER_DAY`), not a fixed-size batch.
- **`lib/explain.ts` doesn't set `reasoningFormat: 'hidden'`** (the reply and
  Ask do), so an explanation could leak raw reasoning. No regression case
  catches this. See [AI_PROMPT_AUDIT.md](AI_PROMPT_AUDIT.md), priority 1.
- **`/api/explain` has no request-rate or cost guard.** It deliberately
  doesn't spend chat-message allowance, but accepts anonymous requests and
  makes an uncapped 120B call per nonempty request.
- **Evals check structure, not accuracy.** The correction eval only checks
  `hasMistake`/`mistakeType`/`usedEnglish`, not whether the corrected text,
  explanation, translation, or gloss are actually right; the gloss eval
  doesn't check the full sentence translation or every word. Mistake types
  recorded this way will drive tutor personalization, so an unreviewed
  mislabel can get amplified. See [AI_PROMPT_AUDIT.md](AI_PROMPT_AUDIT.md).
- **`docs/TECHNICAL.md` and `ROADMAP.md` can lag the code.** `npm run
  docs:status` (also run in CI on every push) lists the code commits made
  since each was last updated, but it only warns. Someone still has to write the update. The check
  goes by when each file was last committed, so a typo fix also counts as
  "synced". See the "Keeping docs in sync" section of `CLAUDE.md`.

## 13. Gotchas

Things that cost real debugging time. Most are explained where they apply;
this is the index.

- **A CSS rule outside `@layer` beats every Tailwind utility,** whatever its
  specificity. The global `:focus-visible` ring was unlayered, so
  `outline-none` did nothing and focused inputs got a second box inside their
  own border. It and the `a` colour rule now live in `@layer base`
  (`app/globals.css`). A field that uses `outline-none` has to style its own
  focus.
- **A file named `icon.tsx` anywhere under `app/` is a metadata route** to
  Next, which broke the build once. The icon component is `glyph.tsx`.
- **`writer.merge()` doesn't wait.** A branch left out of the final
  `Promise.all` writes to a closed stream and is silently lost. §4.3.
- **An enum in the schema changes the verdict.** `z.enum(MISTAKE_TYPES)` made
  the correction model flag sentences it left alone with `z.string()`. §5.2.
- **gpt-oss-120b's hidden reasoning tokens count against Groq's per-minute
  limit.** Keep `reasoningEffort: 'low'`. §5.1.
- **`temperature: 0` isn't deterministic on Groq.** The same input can take a
  different reasoning path (visible as a different token count) and flip a
  verdict, a side effect of batching on high-throughput inference. That's
  why `auxiliary-verb-1` flips between runs and 19–20/20 is the expected
  correction score. Investigate only a real drop, not one flaky boundary case. §9.
- **Check Groq's live `/v1/models`, not bundled docs.** The AI SDK's bundled
  Groq docs listed `llama-3.3-70b-versatile` after Groq had deprecated it.
- **Vercel SSO protection covers every `*.vercel.app` URL, production
  included,** and silently breaks anonymous chat. Re-check if the project
  ever moves to another team. §10.
- **Free-tier Supabase pauses after 7 days idle** and looks like a production
  outage. §10.
- **The Marketplace Supabase project belongs to a Vercel-managed org.** Open it
  with `vercel integration open supabase <resource>`. Claiming it moves it out
  of Vercel billing. §10.
- **Next 16 renamed `middleware.ts` to `proxy.ts`** (the exported function is
  `proxy` too). The old name still works but warns on every build. §2.
- **supabase-js builds a Realtime client that throws on Node < 22.** That's why
  the service-role client is a bare `PostgrestClient`. §7.1.
- **A confirmation link can be spent by an email scanner.** Corporate and
  provider scanners open links before the person does, and `/auth/confirm`
  verifies on a plain GET. That's why the email carries a code and the link is
  only a fallback, and why a template carrying *both* is a trap: opening the
  link uses up the code. §7.2.
- **`signUp` for an existing address succeeds silently** with no session and no
  new email, by design (no account enumeration). A user who "never got the
  code" may simply already have an account. §7.2.
- **`grammar_notes` (0009) is deliberately unrelated to `cards`.** It's a
  flat save/list/edit/delete table, not a scheduled card — don't wire it
  into `lib/srs.ts` or the `cards.kind = 'grammar_cloze'` columns reserved
  for F4 without first deciding F4 supersedes it. §6, §11.
- **`consume_message` is security definer with its execute grant revoked.**
  The default `PUBLIC` grant would otherwise let any browser call it through
  the REST API and burn another caller's allowance. §7.4.
