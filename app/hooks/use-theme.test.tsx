import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { THEME_INIT_SCRIPT, useTheme } from '@/app/hooks/use-theme';

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? reduce : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function addThemeColorMeta() {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = '#f7efe4';
  document.head.append(meta);
  return meta;
}

type Doc = { startViewTransition?: unknown };

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.setProperty('--paper', '#f7efe4');
});

afterEach(() => {
  cleanup();
  delete (document as Doc).startViewTransition;
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  vi.unstubAllGlobals();
});

test('toggling flips data-theme, remembers it, and points the browser chrome at the new paper colour', () => {
  stubReducedMotion(false);
  const meta = addThemeColorMeta();
  const { result } = renderHook(() => useTheme());

  // The page's own --paper changes with the theme; the meta tag must follow it.
  document.documentElement.style.setProperty('--paper', '#151311');
  act(() => result.current.toggleTheme());

  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(localStorage.getItem('starfinch_theme')).toBe('dark');
  expect(meta.content).toBe('#151311');
  expect(result.current.theme).toBe('dark');
});

test('with an origin it runs the switch inside a view transition, revealing from that point', async () => {
  stubReducedMotion(false);
  const animate = vi.fn();
  document.documentElement.animate = animate;
  let committed = false;
  (document as Doc).startViewTransition = vi.fn((update: () => void) => {
    update();
    committed = true;
    return { ready: Promise.resolve() };
  });
  const { result } = renderHook(() => useTheme());

  await act(async () => result.current.toggleTheme({ x: 120, y: 40 }));

  expect(committed).toBe(true);
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(animate).toHaveBeenCalledOnce();
  const [keyframes, options] = animate.mock.calls[0];
  expect(keyframes.clipPath[0]).toBe('circle(0px at 120px 40px)');
  expect(options.pseudoElement).toBe('::view-transition-new(root)');
});

test('with reduced motion the theme switches instantly and no transition is started', () => {
  stubReducedMotion(true);
  const start = vi.fn();
  (document as Doc).startViewTransition = start;
  const { result } = renderHook(() => useTheme());

  act(() => result.current.toggleTheme({ x: 10, y: 10 }));

  expect(start).not.toHaveBeenCalled();
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
});

test('a browser without view transitions still switches', () => {
  stubReducedMotion(false);
  const { result } = renderHook(() => useTheme());
  act(() => result.current.toggleTheme({ x: 10, y: 10 }));
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
});

test('toggling twice returns to light', () => {
  stubReducedMotion(false);
  const { result } = renderHook(() => useTheme());
  act(() => result.current.toggleTheme());
  act(() => result.current.toggleTheme());
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
});

test('with the OS in dark mode and no stored choice, the resolved theme is dark and toggling goes to light', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-color-scheme: dark)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBeNull();
  expect(result.current.resolved).toBe('dark');
  act(() => result.current.toggleTheme());
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  expect(result.current.resolved).toBe('light');
});

test('choosing Auto forgets the stored theme and removes the data-theme override', () => {
  stubReducedMotion(false);
  const { result } = renderHook(() => useTheme());
  act(() => result.current.setTheme('dark'));
  expect(localStorage.getItem('starfinch_theme')).toBe('dark');
  act(() => result.current.setTheme(null));
  expect(localStorage.getItem('starfinch_theme')).toBeNull();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  expect(result.current.theme).toBeNull();
});

test('choosing Auto puts the server-rendered theme-color back, so the browser bar follows the OS again', () => {
  stubReducedMotion(false);
  const meta = addThemeColorMeta();
  meta.content = '#f7efe4';
  document.documentElement.style.setProperty('--paper', '#151311');
  const { result } = renderHook(() => useTheme());
  act(() => result.current.setTheme('dark'));
  expect(meta.content).toBe('#151311');
  act(() => result.current.setTheme(null));
  expect(meta.content).toBe('#f7efe4');
});

test('the head script applies a stored theme before paint, and ignores junk', () => {
  localStorage.setItem('starfinch_theme', 'dark');
  new Function(THEME_INIT_SCRIPT)();
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  document.documentElement.removeAttribute('data-theme');
  localStorage.setItem('starfinch_theme', 'purple');
  new Function(THEME_INIT_SCRIPT)();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
});
