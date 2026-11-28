import { createTheme } from '@mui/material/styles';
import type { ThemeMode } from './types';
import { RADIUS, TOKENS, TYPOGRAPHY, type AtosTheme } from './tokens';

declare module '@mui/material/styles' {
  interface Theme { atos: AtosTheme }
  interface ThemeOptions { atos?: AtosTheme }
}

export function buildTheme(mode: ThemeMode, highContrast = false, fontSize = 100) {
  const scale = fontSize / 100;
  const base = TOKENS[mode];
  const t = highContrast ? {
    ...base, brandPrimary: '#ffff00', brandPrimaryEnd: '#ffff00', brandPrimaryHover: '#ffff99',
    brandText: '#ffff00', brandSoft: '#333300', brandPrimaryStrong: '#ffff00',
    onBrand: '#000000', surfaceCanvas: '#000000', surfaceSoft: '#000000', surfaceBase: '#000000',
    surfaceAlt: '#000000', borderSubtle: '#ffffff', borderDefault: '#ffffff', borderStrong: '#ffffff',
    inputBorder: '#ffffff', textPrimary: '#ffffff', textSecondary: '#ffffff', textMuted: '#ffffff',
    iconMuted: '#ffffff', menuGradient: '#000000', menuText: '#ffffff', tableHeaderBg: '#222222',
    tableRowAlt: '#111111', scrollbarThumb: '#ffffff', successText: '#aaffaa', warningText: '#ffff00',
    errorText: '#ffaaaa', infoText: '#aaddff', purpleText: '#e3b8ff',
  } : base;
  return createTheme({
    palette: {
      mode: highContrast ? 'dark' : mode,
      // primary.main = cor da marca legível como texto/ícone/foco no tema atual (DS: brand.primary).
      // O preenchimento dos botões vem de brandPrimary (ver MuiButton.containedPrimary).
      primary: { main: t.brandText, dark: t.brandPrimaryHover, contrastText: highContrast ? '#000000' : mode === 'light' ? t.onBrand : '#1a1a1a' },
      secondary: { main: t.brandPrimaryStrong },
      error: { main: t.error },
      warning: { main: t.warningText },
      info: { main: t.info },
      success: { main: t.success },
      background: { default: t.surfaceCanvas, paper: t.surfaceBase },
      text: { primary: t.textPrimary, secondary: t.textSecondary, disabled: t.textMuted },
      divider: t.borderSubtle,
    },
    shape: { borderRadius: RADIUS },
    typography: {
      ...TYPOGRAPHY,
      h1: { ...TYPOGRAPHY.h1, fontSize: TYPOGRAPHY.h1.fontSize * scale },
      h2: { ...TYPOGRAPHY.h2, fontSize: TYPOGRAPHY.h2.fontSize * scale },
      h3: { ...TYPOGRAPHY.h3, fontSize: TYPOGRAPHY.h3.fontSize * scale },
      body1: { ...TYPOGRAPHY.body1, fontSize: TYPOGRAPHY.body1.fontSize * scale },
      body2: { ...TYPOGRAPHY.body2, fontSize: TYPOGRAPHY.body2.fontSize * scale },
      caption: { ...TYPOGRAPHY.caption, fontSize: TYPOGRAPHY.caption.fontSize * scale, color: t.textMuted },
      overline: { ...TYPOGRAPHY.overline, fontSize: TYPOGRAPHY.overline.fontSize * scale },
      button: { ...TYPOGRAPHY.button, fontSize: TYPOGRAPHY.button.fontSize * scale },
    },
    // Tokens extras do design system que não existem na paleta do MUI.
    atos: {
      ...t,
      tones: {
        // Badge = texto (variante AA) sobre fundo translúcido statusBg.*
        info: { fg: t.infoText, bg: t.infoBg },
        warning: { fg: t.warningText, bg: t.warningBg },
        error: { fg: t.errorText, bg: t.errorBg },
        success: { fg: t.successText, bg: t.successBg },
        purple: { fg: t.purpleText, bg: t.purpleBg },
        muted: { fg: t.textSecondary, bg: t.borderSubtle },
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          '*::-webkit-scrollbar': { width: 10, height: 10 },
          '*::-webkit-scrollbar-thumb': { background: t.scrollbarThumb, borderRadius: 8 },
          '*::-webkit-scrollbar-track': { background: 'transparent' },
          // Foco por teclado sempre visível, nos dois temas.
          '*:focus-visible': { outline: `2px solid ${t.brandText}`, outlineOffset: 2 },
          '.MuiOutlinedInput-input:focus-visible': { outline: 'none' },
          '::selection': { background: t.brandSoft },
          // Respeita "reduzir movimento" do sistema operacional (WCAG 2.3.3 / boas práticas).
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': { animationDuration: '0.01ms !important', animationIterationCount: '1 !important', transitionDuration: '0.01ms !important', scrollBehavior: 'auto !important' },
          },
        },
      },
      // Placeholder com contraste suficiente (o padrão do MUI usa opacidade 0.42).
      MuiInputBase: { styleOverrides: { input: { '&::placeholder': { color: t.textMuted, opacity: 1 } } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { minHeight: 40, paddingInline: 16 },
          // DS: ação principal = brand.primary (sólido), hover = brand.primaryHover.
          containedPrimary: {
            color: t.onBrand, background: t.brandPrimary,
            '&:hover': { background: t.brandPrimaryHover },
            '&.Mui-disabled': { opacity: 0.7, color: t.onBrand },
          },
          outlined: {
            borderColor: t.inputBorder, color: t.textPrimary,
            '&:hover': { borderColor: t.brandText, background: t.brandSoft },
          },
          text: { '&:hover': { background: t.brandSoft } },
        },
      },
      MuiIconButton: { styleOverrides: { root: { '&:hover': { color: t.brandText, background: t.brandSoft } } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' }, outlined: { borderColor: t.borderSubtle } } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            background: t.surfaceAlt, fontSize: 13 * scale,
            '& fieldset': { borderColor: t.inputBorder },
            '&:hover fieldset': { borderColor: `${t.textSecondary} !important` },
            '&.Mui-focused fieldset': { borderColor: `${t.brandText} !important`, borderWidth: 2 },
            '&.Mui-focused': { boxShadow: `0 0 0 3px ${t.brandSoft}` },
          },
        },
      },
      MuiInputLabel: { styleOverrides: { root: { fontSize: 13 * scale } } },
      MuiFormHelperText: { styleOverrides: { root: { fontSize: 11 * scale, fontWeight: 400 } } }, // texto auxiliar sob o input
      // Campos obrigatórios: asterisco vermelho no rótulo (padrão do projeto).
      MuiFormLabel: { styleOverrides: { asterisk: { color: t.error, '&.Mui-error': { color: t.error } } } },
      MuiChip: { styleOverrides: { root: { fontWeight: 600, fontSize: 12 * scale }, outlined: { borderColor: t.inputBorder } } },
      MuiTableCell: { styleOverrides: { root: { borderColor: t.borderSubtle, fontSize: 13 * scale }, head: { backgroundColor: t.tableHeaderBg, fontWeight: 600 } } },
      MuiTableRow: { styleOverrides: { root: { '&:nth-of-type(even)': { backgroundColor: t.tableRowAlt } } } },
      MuiTab: { styleOverrides: { root: { minHeight: 40, fontSize: 13 * scale } } },
      MuiTabs: { styleOverrides: { indicator: { height: 2 } } },
      MuiTooltip: { defaultProps: { arrow: true } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 14 } } },
      MuiBackdrop: { styleOverrides: { root: { backgroundColor: t.surfaceOverlay } } },
    },
  });
}
