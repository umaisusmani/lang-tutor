import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { Field, inputClassName } from '@/app/components/field';

afterEach(cleanup);

test('the label names the control, and an error is announced and styled through aria-invalid', () => {
  render(
    <Field label="Email" htmlFor="email" error="Enter a valid email address">
      <input id="email" type="email" aria-invalid="true" aria-describedby="email-msg" className={inputClassName} />
    </Field>,
  );
  const input = screen.getByLabelText('Email');
  expect(input).toHaveAccessibleDescription('Enter a valid email address');
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address');
  expect(input.className).toContain('aria-[invalid=true]:border-accent');
});

test('a hint is shown quietly and is not an alert; the error replaces it', () => {
  const { rerender } = render(
    <Field label="Password" htmlFor="pw" hint="At least 8 characters">
      <input id="pw" aria-describedby="pw-msg" />
    </Field>,
  );
  expect(screen.getByText('At least 8 characters')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();

  rerender(
    <Field label="Password" htmlFor="pw" hint="At least 8 characters" error="Too short">
      <input id="pw" aria-describedby="pw-msg" />
    </Field>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Too short');
  expect(screen.queryByText('At least 8 characters')).toBeNull();
});
