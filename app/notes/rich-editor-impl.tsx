'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import Highlight from '@tiptap/extension-highlight';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';

import { loadNoteHtml, NOTE_PLAIN_MAX, noteHtmlToPlainText, sanitizeNoteHtml, isNoteWithinLimits } from '@/lib/sanitize-note-html';

const ALLOWED_LINK = /^(https?:|mailto:)/i;
const STRUCTURAL_HTML = /<(table|ul|ol|h[1-6]|pre|blockquote)[\s>]/i;

/** Raw markdown on the clipboard (copied from source, not from rendered output). */
function looksLikeMarkdown(text: string): boolean {
  if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/m.test(text)) return true;
  const signals = [/^#{1,6}\s+\S/m, /^\s*([-*+]|\d+[.)])\s+\S/m, /\*\*[^*\n]+\*\*/, /^```/m];
  return signals.filter((signal) => signal.test(text)).length >= 2;
}

function plainLength(html: string): number {
  return noteHtmlToPlainText(html).trim().length;
}

function normalizeLink(input: string): string | null {
  const url = input.trim();
  if (!url) return null;
  if (ALLOWED_LINK.test(url)) return url;
  // "example.com/page" -> https://example.com/page, but never invent a scheme for "javascript:..." and the like.
  return /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(url) ? `https://${url}` : null;
}

function Icon({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

function ToolButton({ label, pressed, disabled, onClick, children }: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled}
    onMouseDown={(event) => event.preventDefault()} onClick={onClick}
    className="text-ink-2 hover:bg-soft hover:text-ink aria-pressed:bg-yellow aria-pressed:text-on-bright inline-flex min-w-8 items-center justify-center rounded-md p-1.5 disabled:opacity-40">
    {children}
  </button>;
}

function TableButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={onClick}
    className="text-ink-2 hover:bg-soft hover:text-ink rounded-md px-2 py-1 text-xs">
    {label}
  </button>;
}

function Toolbar({ editor, linkOpen, setLinkOpen }: {
  editor: Editor;
  linkOpen: boolean;
  setLinkOpen: (open: boolean) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'), italic: current.isActive('italic'), highlight: current.isActive('highlight'),
      bullet: current.isActive('bulletList'), link: current.isActive('link'),
    }),
  });
  const run = () => editor.chain().focus();

  return <>
    <div role="toolbar" aria-label="Note formatting" className="border-hair flex flex-wrap items-center gap-0.5 border-b p-1">
      <ToolButton label="Bold" pressed={state.bold} onClick={() => run().toggleBold().run()}>
        <Icon><path d="M6 4h5a3.5 3.5 0 0 1 0 7H6zM6 11h6a3.5 3.5 0 0 1 0 7H6z" fill="currentColor" stroke="none" /></Icon>
      </ToolButton>
      <ToolButton label="Italic" pressed={state.italic} onClick={() => run().toggleItalic().run()}>
        <Icon><path d="M11 4h8M5 20h8M15 4 9 20" /></Icon>
      </ToolButton>
      <ToolButton label="Highlight" pressed={state.highlight} onClick={() => run().toggleHighlight().run()}>
        <Icon><path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></Icon>
      </ToolButton>
      <ToolButton label="Bullet list" pressed={state.bullet} onClick={() => run().toggleBulletList().run()}>
        <Icon><path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" /></Icon>
      </ToolButton>
      <ToolButton label="Link" pressed={state.link || linkOpen} onClick={() => setLinkOpen(!linkOpen)}>
        <Icon><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></Icon>
      </ToolButton>
    </div>
  </>;
}

function LinkField({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState(() => (editor.getAttributes('link').href as string | undefined) ?? '');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  function apply() {
    const href = normalizeLink(url);
    if (!href) { setError('Enter an http(s) or mailto link.'); return; }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      editor.chain().focus().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    onClose();
  }

  return <div className="border-hair flex flex-wrap items-center gap-1.5 border-b p-1.5">
    <input ref={inputRef} type="url" aria-label="Link URL" value={url} placeholder="https://…"
      onChange={(event) => { setUrl(event.target.value); setError(''); }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); apply(); }
        if (event.key === 'Escape') { event.preventDefault(); onClose(); editor.commands.focus(); }
      }}
      className="border-hair bg-panel text-ink focus:border-control min-w-0 flex-1 rounded-lg border px-2 py-1 text-sm outline-none" />
    <TableButton label="Apply" onClick={apply} />
    <TableButton label="Remove link" onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); }} />
    {error && <span role="alert" className="text-ink-2 w-full text-xs">{error}</span>}
  </div>;
}

export function RichEditorImpl({ value, onChange, label, placeholder, minHeight = 'md' }: {
  value: string;
  onChange: (html: string) => void;
  label: string;
  placeholder?: string;
  minHeight?: 'md' | 'lg';
}) {
  const lastEmitted = useRef(value);
  const onChangeRef = useRef(onChange);
  const editorRef = useRef<Editor | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [length, setLength] = useState(() => plainLength(value));
  const [tooLong, setTooLong] = useState(() => !isNoteWithinLimits(value));

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const editor = useEditor({
    immediatelyRender: false,
    content: loadNoteHtml(value),
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false, autolink: true,
          isAllowedUri: (url) => ALLOWED_LINK.test(url),
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
        },
      }),
      Highlight, Table, TableRow, TableHeader, TableCell, Markdown,
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    editorProps: {
      attributes: {
        role: 'textbox', 'aria-label': label, 'aria-multiline': 'true',
        class: `note-content text-ink w-full px-3 py-2.5 text-sm break-words outline-none ${minHeight === 'lg' ? 'min-h-56 sm:min-h-72' : 'min-h-28'}`,
      },
      // Strip classes, styles and scripts from pasted HTML before ProseMirror reads it.
      transformPastedHTML: (html) => sanitizeNoteHtml(html),
      handlePaste: (view, event) => {
        const html = event.clipboardData?.getData('text/html') ?? '';
        const text = event.clipboardData?.getData('text/plain') ?? '';
        if (view.state.selection.$from.parent.type.name === 'codeBlock') return false;
        if (STRUCTURAL_HTML.test(html) || !looksLikeMarkdown(text)) return false;
        event.preventDefault();
        editorRef.current?.chain().focus().insertContent(text, { contentType: 'markdown' }).run();
        return true;
      },
      handleKeyDown: (_view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          setLinkOpen(true);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => {
      const html = current.isEmpty ? '' : sanitizeNoteHtml(current.getHTML());
      lastEmitted.current = html;
      setLength(plainLength(html));
      setTooLong(!isNoteWithinLimits(html));
      onChangeRef.current(html);
    },
  });

  useEffect(() => { editorRef.current = editor; }, [editor]);

  // Adopt external changes to `value` (a reset, or a different note) but ignore our own echo.
  useEffect(() => {
    if (!editor || value === lastEmitted.current) return;
    lastEmitted.current = value;
    editor.commands.setContent(loadNoteHtml(value), { emitUpdate: false });
    setLength(plainLength(value));
    setTooLong(!isNoteWithinLimits(value));
  }, [editor, value]);

  return <div className="border-hair bg-panel rounded-lg border">
    {editor && <Toolbar editor={editor} linkOpen={linkOpen} setLinkOpen={setLinkOpen} />}
    {editor && linkOpen && <LinkField editor={editor} onClose={() => setLinkOpen(false)} />}
    <EditorContent editor={editor} />
    <div className="border-hair flex items-center justify-between gap-2 border-t px-3 py-1">
      {tooLong ? <span role="alert" className="text-accent-ink text-xs">This note is too long.</span> : <span />}
      <span className={`text-xs ${tooLong ? 'text-accent-ink' : 'text-ink-3'}`}>{length} / {NOTE_PLAIN_MAX}</span>
    </div>
  </div>;
}
