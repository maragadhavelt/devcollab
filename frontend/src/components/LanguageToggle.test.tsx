import { describe, expect, it, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n, { setLang } from '../i18n';
import { LanguageToggle } from './LanguageToggle';

beforeEach(() => {
  act(() => setLang('en'));
});

describe('LanguageToggle', () => {
  it('renders the Tamil label in English mode', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <LanguageToggle />
      </I18nextProvider>,
    );
    const button = screen.getByRole('button', { name: /toggle language/i });
    expect(button).toBeTruthy();
    expect(button.textContent).toMatch(/தமிழ்/);
  });

  it('swaps the rendered text to English label after toggle (Phase 8 smoke test)', () => {
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <LanguageToggle />
      </I18nextProvider>,
    );
    const button = container.querySelector('button')!;
    act(() => {
      fireEvent.click(button);
    });
    expect(i18n.language).toBe('ta');
    expect(button.textContent).toBe('English');
    act(() => {
      fireEvent.click(button);
    });
    expect(i18n.language).toBe('en');
  });
});
