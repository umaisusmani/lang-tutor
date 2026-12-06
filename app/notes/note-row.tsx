'use client';

import { useId, useState, useSyncExternalStore } from 'react';

import { useConfirm } from '@/app/components/confirm-modal';
import { Button } from '@/app/components/button';
import { inputClassName } from '@/app/components/field';
import { Icon } from '@/app/components/glyph';
import { Chip } from '@/app/components/pill';
import { Select } from '@/app/components/select';
import { notifyError } from '@/app/components/toaster';
import { RichEditor } from '@/app/notes/rich-editor';
import { deleteGrammarNoteAction, updateGrammarNoteAction, updateVocabNoteAction } from '@/app/vocab/actions';
import { isNoteWithinLimits, noteHtmlToPlainText, renderNoteHtml } from '@/lib/sanitize-note-html';
import type { GrammarNote, NoteCategory, VocabEntry } from '@/lib/types/db';

export type NoteItem = { kind: 'grammar'; note: GrammarNote } | { kind: 'word'; note: VocabEntry };

function SafeNoteDisplay({ html }: { html: string }) {
  const inBrowser = useSyncExternalStore(() => () => {}, () => true, () => false);
  return <>{inBrowser ? renderNoteHtml(html) : noteHtmlToPlainText(html)}</>;
}

export function NoteRow({ item, categories, onRemoved, onChanged }: {
  item: NoteItem;
  categories: NoteCategory[];
  onRemoved: () => void;
  onChanged: () => void;
}) {
  const { note } = item;
  const initialText = note.note ?? '';
  const [text, setText] = useState(initialText);
  const [draft, setDraft] = useState(initialText);
  const [category, setCategory] = useState<string | null>(item.kind === 'grammar' ? item.note.category_id : null);
  const [categoryDraft, setCategoryDraft] = useState(category);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const categoryLabelId = useId();
  const confirm = useConfirm();
  const canSave = item.kind === 'grammar' ? Boolean(noteHtmlToPlainText(draft).trim()) && isNoteWithinLimits(draft) : Boolean(draft.trim());
  const categoryName = item.kind === 'grammar' ? categories.find((entry) => entry.id === category)?.name : undefined;

  async function save() {
    if (pending || !canSave) return;
    setPending(true);
    setError('');
    try {
      const result = item.kind === 'grammar'
        ? await updateGrammarNoteAction(note.id, draft, categoryDraft)
        : await updateVocabNoteAction(note.id, draft);
      if (!result.ok) throw new Error('Save failed');
      setText(draft);
      if (item.kind === 'grammar') setCategory(categoryDraft);
      setEditing(false);
      onChanged();
    } catch {
      setError("Couldn't update this note. Please try again.");
      notifyError("Couldn't update this note. Please try again.", `update-note-${note.id}`);
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (pending) return;
    const accepted = await confirm({
      title: 'Remove this note?',
      description: "It'll be removed. You can always add it again later.",
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!accepted) return;
    setPending(true);
    try {
      const result = item.kind === 'grammar'
        ? await deleteGrammarNoteAction(note.id)
        : await updateVocabNoteAction(note.id, '');
      if (!result.ok) throw new Error('Remove failed');
      onRemoved();
    } catch {
      notifyError("Couldn't remove this note. Please try again.", `remove-note-${note.id}`);
    } finally {
      setPending(false);
    }
  }

  const hasChips = item.kind === 'word' || Boolean(categoryName);
  return <article className="border-hair bg-panel relative flex w-full flex-col gap-2 rounded-lg border p-4">
    {(hasChips || !editing) && <div className={hasChips ? 'flex items-start justify-between gap-2' : 'absolute top-2 right-2'}>
      {hasChips && <div className="flex flex-wrap gap-1.5">
        {item.kind === 'word' && <Chip tone="mark">{item.note.lemma}</Chip>}
        {categoryName && <Chip>{categoryName}</Chip>}
      </div>}
      {!editing && <div className="flex shrink-0 items-center gap-1">
        <button type="button" disabled={pending} onClick={() => setEditing(true)} aria-label="Edit note" title="Edit note"
          className="text-ink-2 hover:bg-soft hover:text-ink flex h-11 w-11 cursor-pointer items-center justify-center rounded-md disabled:opacity-50">
          <Icon name="pencil" size={18} />
        </button>
        <button type="button" disabled={pending} onClick={() => void remove()} aria-label="Remove note" title="Remove note"
          className="text-ink-2 hover:bg-soft hover:text-accent-ink flex h-11 w-11 cursor-pointer items-center justify-center rounded-md disabled:opacity-50">
          <Icon name="trash" size={18} />
        </button>
      </div>}
    </div>}
    {editing ? <>
      {item.kind === 'grammar'
        ? <RichEditor label="Edit note" value={draft} onChange={setDraft} />
        : <textarea aria-label="Edit note" value={draft} maxLength={500} rows={4}
          onChange={(event) => setDraft(event.target.value)}
          className={`${inputClassName} resize-y`} />}
      {item.kind === 'grammar' && <div className="flex flex-col gap-1 text-sm">
        <span id={categoryLabelId} className="font-semibold">Category</span>
        <Select variant="panel" value={categoryDraft ?? ''} onValueChange={(value) => setCategoryDraft(value || null)}
          aria-labelledby={categoryLabelId}
          options={[{ value: '', label: 'No category' }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} />
      </div>}
      {error && <p role="alert" className="text-ink-2 text-sm">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="primary" size="sm" disabled={pending || !canSave} onClick={() => void save()}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => { setDraft(text); setCategoryDraft(category); setEditing(false); setError(''); }}>Cancel</Button>
      </div>
    </> : item.kind === 'grammar'
      ? <div className={`note-content text-ink text-base break-words ${hasChips ? '' : 'pr-24 sm:pr-24'}`}><SafeNoteDisplay html={text} /></div>
      : <p className="text-ink text-base whitespace-pre-wrap break-words">{text}</p>}
    {item.kind === 'grammar' && item.note.example_sentence &&
      <p className="text-ink-2 text-sm break-words">{item.note.example_sentence}</p>}
  </article>;
}
