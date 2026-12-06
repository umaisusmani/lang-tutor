'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

/** Viewport coordinates the colour change spreads out from (the toggle). */
export type RevealOrigin = { x: number; y: number };

const THEME_KEY = 'starfinch_theme';
const LEGACY_THEME_KEY = 'starprache_theme';
const THEME_CHANGE_EVENT = 'starfinch:theme-change';

function readStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

function readSystemDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function subscribeSystem(onStoreChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  query.addEventListener?.('change', onStoreChange);
  return () => query.removeEventListener?.('change', onStoreChange);
}

function subscribe(onStoreChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === LEGACY_THEME_KEY) onStoreChange();
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
  };
}

/**
 * Point the browser chrome (address bar / PWA title bar / status bar) at the
 * theme the user picked. layout.tsx emits two theme-color tags keyed on the OS
 * scheme, which is wrong as soon as the user overrides it with the toggle, so
 * once a theme is explicit every tag is pinned to the page's own --paper.
 */
function syncThemeColor(): void {
  const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  if (!paper) return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    // Remember what the server rendered (one colour per OS scheme) so Auto can put it back.
    meta.dataset.original ??= meta.content;
    meta.content = paper;
  }
}

/** Back to the server-rendered, OS-scheme-keyed colours. */
function restoreThemeColor(): void {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (meta.dataset.original) meta.content = meta.dataset.original;
  }
}

function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
  syncThemeColor();
}

function clearTheme(): void {
  document.documentElement.removeAttribute('data-theme');
  restoreThemeColor();
}

function writeTheme(theme: Theme | null): void {
  try {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    else {
      localStorage.removeItem(THEME_KEY);
      localStorage.removeItem(LEGACY_THEME_KEY);
    }
  } catch {
    // Storage can be unavailable; the document still keeps the theme this session.
  }
  if (theme) applyTheme(theme);
  else clearTheme();
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** The script layout.tsx inlines in <head>: sets data-theme before first paint so a stored choice never flashes the other palette. */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}')||localStorage.getItem('${LEGACY_THEME_KEY}');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}`;

/** One external store for theme state, shared by every client page header. */
export function useTheme(): {
  /** The stored choice; null means "follow the system". */
  theme: Theme | null;
  /** What is actually showing right now (choice, else the OS scheme). */
  resolved: Theme;
  /** Pick light, dark, or null for Auto. */
  setTheme: (next: Theme | null, origin?: RevealOrigin) => void;
  /** Flip whatever is showing. */
  toggleTheme: (origin?: RevealOrigin) => void;
} {
  const theme = useSyncExternalStore(subscribe, readStoredTheme, () => null);
  const systemDark = useSyncExternalStore(subscribeSystem, readSystemDark, () => false);

  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  /**
   * Switch the theme. Given an origin, and where the browser supports the View
   * Transitions API, the new theme is revealed as a circle growing out of that
   * point (the toggle) instead of cutting instantly. The browser snapshots the
   * old page, we flip the theme inside the transition callback, and the new
   * snapshot is clipped by a growing circle. With reduced motion, no origin, or
   * no API support, it is the plain instant switch, which is also what the
   * transition would have been without the animation.
   */
  function setTheme(next: Theme | null, origin?: RevealOrigin) {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!origin || reduceMotion || typeof document.startViewTransition !== 'function') {
      writeTheme(next);
      return;
    }

    const { x, y } = origin;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(() => writeTheme(next));
    transition.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      // ready rejects if the transition is skipped (tab hidden, another one started); the theme still flips.
      .catch(() => {});
  }

  const resolved: Theme = theme ?? (systemDark ? 'dark' : 'light');

  function toggleTheme(origin?: RevealOrigin) {
    setTheme(resolved === 'dark' ? 'light' : 'dark', origin);
  }

  return { theme, resolved, setTheme, toggleTheme };
}
