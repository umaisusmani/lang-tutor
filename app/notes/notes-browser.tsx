'use client';

import { activeLanguage } from '@/lib/languages';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/app/components/button';
import { EmptyState } from '@/app/components/empty-state';
import { Field, inputClassName } from '@/app/components/field';
import { Icon } from '@/app/components/glyph';
import { Modal } from '@/app/components/modal';
import { PageTitle } from '@/app/components/page-title';
import { Pill, pillClassName } from '@/app/components/pill';
import { Select } from '@/app/components/select';
import { NoteRow, type NoteItem } from '@/app/notes/note-row';
import { RichEditor } from '@/app/notes/rich-editor';
import { createNoteCategoryAction, listNoteCategoriesAction, saveGrammarNoteAction, searchSavedWordsAction, updateVocabNoteAction } from '@/app/vocab/actions';
import { isNoteWithinLimits, noteHtmlToPlainText, noteTextToHtml } from '@/lib/sanitize-note-html';
import type { GrammarNote, NoteCategory, VocabEntry } from '@/lib/types/db';

type SavedWord = { id: string; lemma: string };

export function NotesBrowser({ grammarNotes, wordNotes, count }: {
  grammarNotes: GrammarNote[];
  wordNotes: VocabEntry[];
  count: number;
}) {
  const router = useRouter();
  const [addNoteModalOpen, setAddNoteModalOpen] = useState(false);
  const [addCategoryModalOpen, setAddCategoryModalOpen] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [categoryPending, setCategoryPending] = useState(false);
  const [text, setText] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categories, setCategories] = useState<NoteCategory[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SavedWord[]>([]);
  const [selectedWord, setSelectedWord] = useState<SavedWord | null>(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const searchRef = useRef(0);

  useEffect(() => {
    let active = true;
    void listNoteCategoriesAction().then((values) => {
      if (active) setCategories((current) => {
        const byId = new Map([...values, ...current].map((category) => [category.id, category]));
        return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      });
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  function includeCategory(category: NoteCategory) {
    setCategories((current) => [...current.filter((item) => item.id !== category.id), category]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name || categoryPending) return;
    setCategoryPending(true);
    setCategoryError('');
    try {
      const result = await createNoteCategoryAction(name);
      if (!result.ok || !result.category) throw new Error('Create failed');
      includeCategory(result.category);
      setCategoryName('');
      setAddCategoryModalOpen(false);
    } catch {
      setCategoryError("Couldn't add this category. Please try again.");
    } finally {
      setCategoryPending(false);
    }
  }

  useEffect(() => {
    if (!attachOpen || selectedWord || !query.trim()) return;
    const request = ++searchRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const words = await searchSavedWordsAction(query.trim());
        if (request === searchRef.current) setMatches(words);
      } catch {
        if (request === searchRef.current) setMatches([]);
      } finally {
        if (request === searchRef.current) setSearching(false);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [attachOpen, query, selectedWord]);

  const items: NoteItem[] = [
    ...grammarNotes.map((note): NoteItem => ({ kind: 'grammar', note })),
    ...wordNotes.filter((note) => note.note?.trim()).map((note): NoteItem => ({ kind: 'word', note })),
  ].filter((item) => !removed.has(`${item.kind}-${item.note.id}`)
    && (!categoryFilter || (item.kind === 'grammar' && item.note.category_id === categoryFilter)))
    .sort((a, b) => b.note.created_at.localeCompare(a.note.created_at));

  function resetAttachment() {
    searchRef.current++;
    setQuery('');
    setMatches([]);
    setSelectedWord(null);
    setSearching(false);
  }

  function closeNoteModal() {
    setAddNoteModalOpen(false);
    setError('');
  }

  function closeCategoryModal() {
    setAddCategoryModalOpen(false);
    setCategoryError('');
  }

  const canAdd = selectedWord ? Boolean(text.trim()) : Boolean(noteHtmlToPlainText(text).trim()) && isNoteWithinLimits(text);

  async function add() {
    if (!canAdd || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = selectedWord
        ? await updateVocabNoteAction(selectedWord.id, text.trim())
        : await saveGrammarNoteAction(text, undefined, categoryId);
      if (!result.ok) throw new Error('Save failed');
      if (selectedWord) setRemoved((previous) => {
        const next = new Set(previous);
        next.delete(`word-${selectedWord.id}`);
        return next;
      });
      setText('');
      setCategoryId(null);
      resetAttachment();
      setAttachOpen(false);
      closeNoteModal();
      router.refresh();
    } catch {
      setError("Couldn't add this note. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageTitle
      title="Notes"
      description={`${count} ${count === 1 ? 'note' : 'notes'} saved`}
      actions={
      <Button type="button" variant="primary" onClick={() => setAddNoteModalOpen(true)} className="gap-1.5">
        <Icon name="plus" size={18} />
        <span className="max-sm:sr-only">New note</span>
      </Button>
      }
    />
    <Modal open={addNoteModalOpen} onClose={closeNoteModal} title="Add a note" size="lg">
      {addNoteModalOpen && <>
        {selectedWord ? <textarea aria-label="Add a note" value={text} maxLength={500} rows={4}
          onChange={(event) => setText(event.target.value)}
          placeholder="A grammar rule, a reminder, anything you want to keep…"
          className={`${inputClassName} resize-y`} />
          : <RichEditor label="Add a note" value={text} onChange={setText} minHeight="lg"
            placeholder="A grammar rule, a reminder, anything you want to keep…" />}
        {selectedWord ? <div className="flex items-center gap-2">
          <span className="text-ink-2 text-sm">Attached to:</span>
          <Pill onClick={() => { setText(noteTextToHtml(text)); resetAttachment(); }} aria-label={`Remove attachment: ${selectedWord.lemma}`}>
            {selectedWord.lemma} ×
          </Pill>
        </div> : <>
          <Pill onClick={() => {
            if (attachOpen) resetAttachment();
            setAttachOpen(!attachOpen);
          }} aria-expanded={attachOpen} className="self-start">attach to a saved word (optional)</Pill>
          <div className="flex flex-col gap-1.5 text-sm">
            <span id="add-note-category-label" className="font-semibold">Category</span>
            <Select variant="panel" value={categoryId ?? ''} onValueChange={(value) => setCategoryId(value || null)}
              aria-labelledby="add-note-category-label"
              options={[{ value: '', label: 'No category' }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} />
          </div>
          {attachOpen && <div className="flex flex-col gap-2">
            <label htmlFor="saved-word-search" className="text-sm font-semibold">Search saved words</label>
            <input id="saved-word-search" type="search" value={query} maxLength={50}
              onChange={(event) => {
                searchRef.current++;
                setQuery(event.target.value);
                setMatches([]);
                setSearching(Boolean(event.target.value.trim()));
              }}
              placeholder={`Type a ${activeLanguage.name} word…`}
              className={inputClassName} />
            {searching && <span className="text-ink-2 text-sm" role="status">Searching…</span>}
            {matches.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Saved word matches">
              {matches.map((word) => <Pill key={word.id} onClick={() => {
                searchRef.current++;
                // Word notes are plain text with their own 500-character limit.
                setText(noteHtmlToPlainText(text).trim().slice(0, 500));
                setSelectedWord(word);
                setMatches([]);
                setSearching(false);
              }}>{word.lemma}</Pill>)}
            </div>}
          </div>}
        </>}
        {error && <p role="alert" className="text-ink-2 text-sm">{error}</p>}
        <Button variant="primary" size="sm" type="button" disabled={saving || !canAdd} onClick={() => void add()}
          className="self-start">{saving ? 'Adding…' : 'Add note'}</Button>
      </>}
    </Modal>
    <Modal open={addCategoryModalOpen} onClose={closeCategoryModal} title="Add a category">
      {addCategoryModalOpen && <form onSubmit={(event) => void addCategory(event)} className="flex flex-col gap-3">
        <Field label="Category name" htmlFor="category-name">
          <input id="category-name" value={categoryName} maxLength={40} placeholder="Category name"
            onChange={(event) => setCategoryName(event.target.value)}
            className={inputClassName} />
        </Field>
        {categoryError && <p role="alert" className="text-ink-2 text-sm">{categoryError}</p>}
        <div className="mt-2 flex justify-end gap-2.5">
          <Button variant="secondary" size="sm" type="button" onClick={closeCategoryModal}>Cancel</Button>
          <Button variant="primary" size="sm" type="submit" disabled={categoryPending || !categoryName.trim()}>{categoryPending ? 'Adding…' : 'Add'}</Button>
        </div>
      </form>}
    </Modal>
    <div className="flex flex-col gap-3">
      <div role="group" className="flex flex-wrap items-center gap-2" aria-label="Filter notes by category">
        <button type="button" className={pillClassName({ active: categoryFilter === null, size: 'md', className: 'min-h-11' })} aria-pressed={categoryFilter === null}
          onClick={() => setCategoryFilter(null)}>All</button>
        {categories.map((category) => <button key={category.id} type="button"
          className={pillClassName({ active: categoryFilter === category.id, size: 'md', className: 'min-h-11' })} aria-pressed={categoryFilter === category.id}
          onClick={() => setCategoryFilter(category.id)}>{category.name}</button>)}
        <button type="button" onClick={() => setAddCategoryModalOpen(true)}
          className="text-ink-2 hover:text-ink hover:bg-soft inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2.5 text-sm font-semibold">
          <Icon name="plus" size={16} /> New category
        </button>
      </div>
      <p className="text-ink-2 text-sm" role="status">
        {categoryFilter ? `${items.length} ${items.length === 1 ? 'note' : 'notes'} in ${categories.find((category) => category.id === categoryFilter)?.name ?? 'category'}`
          : `${items.length} ${items.length === 1 ? 'note' : 'notes'}`}
      </p>
      {items.map((item) => <NoteRow key={`${item.kind}-${item.note.id}-${item.note.note}`} item={item}
        categories={categories}
        onChanged={() => router.refresh()}
        onRemoved={() => {
          setRemoved((previous) => new Set(previous).add(`${item.kind}-${item.note.id}`));
          router.refresh();
        }} />)}
      {items.length === 0 && (
        <EmptyState icon="notes" title={categoryFilter ? 'Nothing in this category' : 'No notes yet'}>
          {categoryFilter ? 'Try another category, or choose All.' : 'Save one from a chat correction, or use the New button above.'}
        </EmptyState>
      )}
    </div>
  </>;
}
