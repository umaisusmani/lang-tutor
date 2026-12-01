import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { GlossedText } from '@/app/components/glossed-text';

afterEach(cleanup);

test('portalled word menu stays open when its save chip is pressed', async () => {
  const onSave = vi.fn();
  const word = { word: 'Haus', lemma: 'Haus', lemmaTranslation: 'house', translation: 'house' };
  render(<GlossedText text="Haus" words={[word]} canSave isSaved={() => false} onSave={onSave} />);
  await userEvent.click(screen.getByRole('button', { name: /Haus/ }));
  const menu = screen.getByRole('dialog');
  expect(menu.parentElement).toBe(document.body);
  const save = screen.getByRole('button', { name: '+ save "Haus"' });
  expect(save).toHaveClass('min-h-11');
  await userEvent.click(save);
  expect(onSave).toHaveBeenCalledWith(word);
  expect(menu).toBeInTheDocument();
});

test('word preview follows pointer and keyboard focus', () => {
  render(<GlossedText text="Haus" words={[{ word: 'Haus', lemma: 'Haus', lemmaTranslation: 'house', translation: 'house' }]} canSave isSaved={() => false} onSave={vi.fn()} />);
  const word = screen.getByRole('button', { name: 'Haus' });
  // One "house" is the always-present screen-reader description (see next
  // test); hover/focus adds the sighted popover as a second.
  fireEvent.pointerEnter(word);
  expect(screen.getAllByText('house')).toHaveLength(2);
  fireEvent.pointerLeave(word);
  expect(screen.getAllByText('house')).toHaveLength(1);
  fireEvent.focus(word);
  expect(screen.getAllByText('house')).toHaveLength(2);
  fireEvent.blur(word);
  expect(screen.getAllByText('house')).toHaveLength(1);
});

test('a word has a screen-reader-only translation even with no hover or focus', () => {
  render(<GlossedText text="Haus" words={[{ word: 'Haus', lemma: 'Haus', lemmaTranslation: 'house', translation: 'house' }]} canSave isSaved={() => false} onSave={vi.fn()} />);
  const word = screen.getByRole('button', { name: 'Haus' });
  const describedById = word.getAttribute('aria-describedby');
  expect(describedById).toBeTruthy();
  expect(document.getElementById(describedById!)).toHaveTextContent('house');
});
