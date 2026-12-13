import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';

import { HelpTip } from '@/app/components/help-tip';

afterEach(cleanup);

function renderTip() {
  render(
    <>
      <HelpTip label="What is this?">It does a thing.</HelpTip>
      <p>elsewhere</p>
    </>,
  );
  return { user: userEvent.setup(), button: screen.getByRole('button', { name: 'What is this?' }) };
}

test('a tap opens it, and a tap elsewhere closes it', async () => {
  const { user, button } = renderTip();
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  await user.pointer({ keys: '[TouchA]', target: button });
  expect(screen.getByRole('tooltip')).toHaveTextContent('It does a thing.');
  await user.pointer({ keys: '[TouchA]', target: screen.getByText('elsewhere') });
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});

test('hovering shows it until the mouse leaves', async () => {
  const { user, button } = renderTip();
  await user.hover(button);
  expect(screen.getByRole('tooltip')).toBeInTheDocument();
  await user.unhover(button);
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});

test('works from the keyboard and closes on Escape', async () => {
  const { user } = renderTip();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('tooltip')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});
