'use client';

import { useState } from 'react';

import { Button } from '@/app/components/button';
import { EmptyState } from '@/app/components/empty-state';
import { Field, inputClassName } from '@/app/components/field';
import { Icon } from '@/app/components/glyph';
import { Modal } from '@/app/components/modal';
import { Pill } from '@/app/components/pill';
import { Select } from '@/app/components/select';
import { EditWord } from '@/app/vocab/edit-word';
import { RemoveWordButton } from '@/app/vocab/remove-word-button';
import { activeLanguage } from '@/lib/languages';
import type { VocabEntry } from '@/lib/types/db';

/**
 * Saved words as cards: the word, its meaning and the sentence it came from. "Hide all meanings" turns the list into a self-test (tap a row to
 * check yourself); the focused Practice session is the real flashcard flow.
 *
 * State is "show all" plus the cards flipped away from it. A card is revealed
 * when exactly one of those says so -- so with show-all on, clicking a card
 * hides just that one. Flipping show-all clears the individual flips, so the
 * toggle always leaves every card in the state it names. Not remembered
 * between visits on purpose.
 */
export function VocabGrid({ entries, dueWordIds }: { entries: VocabEntry[]; dueWordIds: string[] }) {
  const [revealAll, setRevealAll] = useState(true);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState<VocabEntry | null>(null);
  const activeFilterCount = Number(Boolean(query.trim())) + Number(filter !== 'all') + Number(sort !== 'newest');
  const due = new Set(dueWordIds);
  const search = query.trim().toLocaleLowerCase();
  const visible = entries.filter((entry) => (
    `${entry.lemma} ${entry.translation ?? ''} ${entry.example_sentence ?? ''}`.toLocaleLowerCase().includes(search)
    && (filter === 'all' || (filter === 'due' && due.has(entry.id))
      || (filter === 'missing' && !entry.translation?.trim())
      || (filter === 'mistakes' && entry.source === 'mistake'))
  )).sort((a, b) => sort === 'az'
    ? a.lemma.localeCompare(b.lemma, activeLanguage.localeTag)
    : sort === 'oldest' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));

  function toggleCard(id: string) {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setRevealAll((v) => !v);
    setFlipped(new Set());
  }

  const filterOptions = [{ value: 'all', label: 'All words' }, { value: 'due', label: 'Ready to review' }, { value: 'mistakes', label: 'From corrections' }, { value: 'missing', label: 'Missing meaning' }];
  const sortOptions = [{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'az', label: 'A–Z' }];
  const searchBox = (
    <div className="relative">
      <Icon name="search" size={18} className="text-ink-2 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search your words"
        placeholder={`Search ${activeLanguage.name}, English, or an example…`} className={`${inputClassName} !pl-10`} />
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <Pill hitArea className="self-start sm:hidden" onClick={() => setFiltersOpen(true)}>
        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
      </Pill>
      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" size="lg">
        {filtersOpen && <div className="flex flex-col gap-4">
          <Field label="Search your words" htmlFor="vocab-mobile-search">
            <input id="vocab-mobile-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder={`${activeLanguage.name}, English, or an example…`} className={inputClassName} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span id="vocab-mobile-filter-label" className="text-sm font-semibold">Show</span>
            <Select variant="panel" value={filter} onValueChange={setFilter} aria-labelledby="vocab-mobile-filter-label" options={filterOptions} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span id="vocab-mobile-sort-label" className="text-sm font-semibold">Sort</span>
            <Select variant="panel" value={sort} onValueChange={setSort} aria-labelledby="vocab-mobile-sort-label" options={sortOptions} />
          </div>
          <Button type="button" variant="primary" onClick={() => setFiltersOpen(false)}>Apply</Button>
        </div>}
      </Modal>
      <div className="hidden items-end gap-3 sm:grid sm:grid-cols-[1fr_auto_auto]">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Search your words</span>
          {searchBox}
        </div>
        <div className="flex flex-col gap-1.5">
          <span id="vocab-filter-label" className="text-sm font-semibold">Show</span>
          <Select variant="panel" value={filter} onValueChange={setFilter} aria-labelledby="vocab-filter-label" options={filterOptions} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span id="vocab-sort-label" className="text-sm font-semibold">Sort</span>
          <Select variant="panel" value={sort} onValueChange={setSort} aria-labelledby="vocab-sort-label" options={sortOptions} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink-2 text-sm" role="status">{visible.length} of {entries.length} words shown</p>
        <Button type="button" variant="ghost" size="sm" onClick={toggleAll} aria-pressed={!revealAll} className="gap-1.5">
          <Icon name="eye" size={16} />
          {revealAll ? 'Hide all meanings' : 'Show all meanings'}
        </Button>
      </div>

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
        {visible.map((entry, index) => {
          const revealed = revealAll !== flipped.has(entry.id);
          const missing = !entry.translation?.trim();
          const isDue = due.has(entry.id);
          return (
            // Keep the controls separate from the flip button: nested buttons
            // are invalid, and each action needs its own click target.
            <li
              key={entry.id}
              style={{ '--pop-tilt': index % 2 === 0 ? '-0.5deg' : '0.5deg' } as React.CSSProperties}
              className={`pop border-control relative flex min-h-[140px] flex-col rounded-lg border ${
                revealed ? 'bg-mark/40' : 'bg-panel'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleCard(entry.id)}
                aria-expanded={revealed}
                className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 rounded-lg px-4 pt-4 pb-2 text-left"
              >
                <span className="font-display text-ink min-h-9 pr-24 text-2xl leading-tight break-words">{entry.lemma}</span>
                {revealed ? (
                  <span className="flex min-w-0 animate-[fade-rise_160ms_ease-out] flex-col gap-1">
                    <span className="text-ink text-base break-words">
                      {entry.translation ?? 'No translation saved'}
                    </span>
                    {/* Where the learner met the word. Words saved before
                        examples were recorded have none. */}
                    {entry.example_sentence && (
                      <span className="text-ink-2 text-sm break-words italic">{entry.example_sentence}</span>
                    )}
                  </span>
                ) : (
                  <span className="text-ink-2 text-sm">Tap to reveal</span>
                )}
              </button>

              <div className="text-ink-2 flex flex-col px-4 pt-1 pb-3 text-sm">
                {missing ? (
                  <span className="text-accent-ink font-semibold">Missing meaning · not in review</span>
                ) : isDue ? (
                  <span className="text-ink flex items-center gap-1.5 font-semibold"><span aria-hidden="true" className="bg-accent h-2 w-2 rounded-full" /> Ready to review</span>
                ) : null}
                <span>{entry.source === 'mistake' ? 'From a correction' : 'Saved'} · {new Date(entry.created_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</span>
              </div>
              <div className="absolute top-2 right-2 flex items-center">
                <button type="button" aria-label={`Edit ${entry.lemma}`} title="Edit" onClick={() => setEditing(entry)}
                  className="text-ink-2 hover:text-ink hover:bg-soft flex h-11 w-11 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <Icon name="pencil" size={18} />
                </button>
                <RemoveWordButton entryId={entry.id} lemma={entry.lemma} />
              </div>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && (
        <EmptyState icon="search" title="No words match" action={<Button variant="secondary" type="button" onClick={() => { setQuery(''); setFilter('all'); setSort('newest'); }}>Clear search and filters</Button>}>
          Try a different spelling, or clear the filters.
        </EmptyState>
      )}
      {editing && <EditWord entry={editing} open onClose={() => setEditing(null)} />}
    </div>
  );
}
