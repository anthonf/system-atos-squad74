import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { useAccessibility } from '../accessibility';
import { buildTheme } from '../theme';
import i18n from '../i18n';
import AccessibilityMenu from './AccessibilityMenu';

function Example() {
  const settings = useAccessibility();
  return <ThemeProvider theme={buildTheme('light', settings.contrast, settings.size)}><AccessibilityMenu {...settings} /></ThemeProvider>;
}
beforeEach(async () => { localStorage.clear(); await i18n.changeLanguage('pt'); });
afterEach(cleanup);

test('persiste, limita e restaura as preferências', () => {
  const view = render(<Example />);
  fireEvent.click(screen.getByRole('button', { name: 'Acessibilidade' }));
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Alto contraste' }));
  for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('menuitem', { name: 'Aumentar fonte' }));
  expect(screen.getByRole('menuitem', { name: 'Aumentar fonte' })).toHaveAttribute('aria-disabled', 'true');
  expect(document.body.style.getPropertyValue('zoom')).toBe('');
  expect(buildTheme('light', false, 150).typography.body1.fontSize).toBe(21);
  expect(JSON.parse(localStorage.getItem('atos.accessibility')!)).toEqual({ contrast: true, size: 150 });
  view.unmount();
  render(<Example />);
  expect(document.body.style.getPropertyValue('zoom')).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Acessibilidade' }));
  expect(screen.getByRole('menuitemcheckbox', { name: 'Alto contraste' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Restaurar padrões' }));
  expect(document.body.style.getPropertyValue('zoom')).toBe('');
  expect(screen.getByRole('menuitemcheckbox', { name: 'Alto contraste' })).toHaveAttribute('aria-checked', 'false');
});

