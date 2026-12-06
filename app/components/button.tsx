import Link from 'next/link';
import type { ComponentProps } from 'react';

type ButtonStyle = {
  variant?: 'primary' | 'secondary' | 'dark' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
};

type ButtonProps = ButtonStyle & (
  | ({ href: string } & Omit<ComponentProps<typeof Link>, 'href'>)
  | ({ href?: never } & ComponentProps<'button'>)
);

// Flat and quiet: a 6px radius, a 1px border and a colour change on hover. No
// offset shadows, no translate-on-press; the only elevation in the app is the
// single soft --shadow-float on things that actually float (menus, dialogs).
// Every variant keeps a 1px border so a swap never changes the box size.
const base = 'inline-flex items-center justify-center gap-2 rounded-md border font-semibold no-underline cursor-pointer transition-colors duration-120 ease-out disabled:cursor-default disabled:opacity-50';
const styles = {
  primary: 'border-transparent bg-yellow text-on-bright hover:bg-yellow-hover',
  secondary: 'border-control bg-panel text-ink hover:bg-soft',
  // Quiet: no fill and no outline until hovered. For toolbars and icon buttons.
  ghost: 'border-transparent bg-transparent text-ink-2 hover:bg-soft hover:text-ink',
  dark: 'border-transparent bg-ink text-paper hover:bg-accent hover:text-on-accent disabled:opacity-40',
  // Outlined, not filled: a destructive action should be findable, not shouting.
  danger: 'border-accent bg-transparent text-accent-ink hover:bg-accent hover:text-on-accent',
};

export function buttonClassName(variant: NonNullable<ButtonStyle['variant']> = 'primary', size: NonNullable<ButtonStyle['size']> = 'md', extra?: string) {
  const sizeClass = variant === 'dark'
    ? [
        'min-h-11',
        /(?:^|\s)px-/.test(extra ?? '') ? '' : 'px-3',
        /(?:^|\s)py-/.test(extra ?? '') ? '' : 'py-[5px]',
        /(?:^|\s)text-(?:xs|sm|base|lg|xl|\d|\[)/.test(extra ?? '') ? '' : 'text-base',
      ].filter(Boolean).join(' ')
    : size === 'sm'
      ? 'min-h-11 px-3 py-1.5 text-sm sm:min-h-9'
      : size === 'lg'
        ? 'min-h-12 px-5 py-3 text-lg'
        : 'min-h-11 px-4 py-2.5 text-base';
  return [base, styles[variant], sizeClass, extra].filter(Boolean).join(' ');
}

export function Button(props: ButtonProps) {
  const { variant = 'primary', size = 'md', className, href, ...rest } = props;
  const classes = buttonClassName(variant, size, className);

  if (href !== undefined) {
    return <Link href={href} {...rest as Omit<ComponentProps<typeof Link>, 'href'>} className={classes} />;
  }

  return <button {...rest as ComponentProps<'button'>} className={classes} />;
}
