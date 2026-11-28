import type { ToneKey } from './types';

export const TOKENS = {
  light: {
    // Marca
    brandPrimary: '#bf152c', brandPrimaryEnd: '#bf152c', brandPrimaryHover: '#a01024',
    brandText: '#bf152c', brandSoft: 'rgba(191,21,44,0.08)',
    brandPrimaryStrong: '#893939', brandPrimaryMuted: '#7A2828',
    brandPrimaryShadow: 'rgba(191,21,44,0.25)', onBrand: '#ffffff',
    // Superfícies e bordas
    surfaceCanvas: '#f9f9f9', surfaceSoft: '#fbf9f9', surfaceBase: '#ffffff', surfaceAlt: '#fafafa', surfaceOverlay: 'rgba(0,0,0,0.45)',
    borderSubtle: '#ececec', borderDefault: '#e0e0e0', borderStrong: '#bdbdbd',
    inputBorder: '#8f8f8f', // DESVIO AA: borda de campo precisa de 3:1 (o DS usa #e0e0e0 = 1,3:1)
    // Texto
    textPrimary: '#212121', textSecondary: '#555555', textInverse: '#ffffff',
    textMuted: '#727272', // DESVIO AA: DS #939393 dá 2,9:1; #727272 dá 4,6:1
    iconMuted: '#939393', // valor do DS, só para ícone neutro (não é texto)
    // Estados: state.* (ícone/ponto/gráfico) + statusBg.* (fundo do badge) + *Text (texto do badge, AA)
    success: '#2e7d32', successBg: 'rgba(21,163,9,0.20)', successText: '#2a722e',
    warning: '#ff9800', warningBg: 'rgba(255,152,0,0.20)', warningText: '#995b00', // DESVIO AA: #ff9800 dá 1,8:1 no badge
    error: '#d32f2f', errorBg: 'rgba(211,47,47,0.20)', errorText: '#b72727',
    info: '#1976d2', infoBg: 'rgba(33,150,243,0.20)', infoText: '#1667b7',
    purple: '#7b1fa2', purpleBg: 'rgba(123,31,162,0.16)', purpleText: '#7b1fa2',
    // Menu, tabela, scrollbar
    menuGradient: 'linear-gradient(0deg, #7A2828, #893939)', menuText: '#ffffff',
    tableHeaderBg: '#ECEFF1', tableRowAlt: '#fafafa', scrollbarThumb: '#e5e5e5',
  },
  dark: {
    // Marca
    brandPrimary: '#e12847', // DESVIO AA: o DS usa #e85a72 com texto branco = 3,4:1; #e12847 dá 4,6:1
    brandPrimaryEnd: '#e12847', brandPrimaryHover: '#c91f3c', // DESVIO AA: hover do DS (#f07686) com texto branco = 2,8:1
    brandText: '#e85a72', brandSoft: 'rgba(232,90,114,0.14)', // brandText = brand.primary do DS (links, foco, ícones)
    brandPrimaryStrong: '#bf3a4f', brandPrimaryMuted: '#8a2a3a',
    brandPrimaryShadow: 'rgba(225,40,71,0.35)', onBrand: '#ffffff',
    // Superfícies e bordas
    surfaceCanvas: '#0a0a0a', surfaceSoft: '#0f0f0f', surfaceBase: '#1a1a1a', surfaceAlt: '#212121', surfaceOverlay: 'rgba(0,0,0,0.65)',
    borderSubtle: '#252525', borderDefault: '#2e2e2e', borderStrong: '#3d3d3d',
    inputBorder: '#7a7a7a', // DESVIO AA: borda de campo precisa de 3:1 (o DS usa #2e2e2e = 1,3:1)
    // Texto
    textPrimary: '#f5f5f5', textSecondary: '#c4c4c4', textInverse: '#212121',
    textMuted: '#8a8a8a', iconMuted: '#8a8a8a',
    // Estados (o DS só define o fundo translúcido do claro; no escuro usamos a mesma cor com 20%)
    success: '#66bb6a', successBg: 'rgba(102,187,106,0.20)', successText: '#66bb6a',
    warning: '#ffa726', warningBg: 'rgba(255,167,38,0.20)', warningText: '#ffa726',
    error: '#ef5350', errorBg: 'rgba(239,83,80,0.20)', errorText: '#f27875', // DESVIO AA: #ef5350 dá 3,9:1 no badge
    info: '#42a5f5', infoBg: 'rgba(66,165,245,0.20)', infoText: '#42a5f5',
    purple: '#ba68c8', purpleBg: 'rgba(186,104,200,0.20)', purpleText: '#c988d4', // DESVIO AA: #ba68c8 dá 3,7:1 no badge
    // Menu, tabela, scrollbar
    menuGradient: 'linear-gradient(0deg, #2a0e0e, #3a1818)', menuText: '#f5f5f5',
    tableHeaderBg: '#212121', tableRowAlt: '#1f1f1f', scrollbarThumb: '#3a3a3a',
  },
};

// Tipografia do DS: Poppins 400/500/600/700 (Google Fonts, ver index.html). Os IDs também usam Poppins (números tabulares).
export const FONT = '"Poppins", system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = FONT;

export type Tokens = (typeof TOKENS)['light'];
export interface Tone { fg: string; bg: string }
export type AtosTheme = Tokens & { tones: Record<ToneKey, Tone> };

export const RADIUS = 8;

export const TYPOGRAPHY = {
  fontFamily: FONT, h1: { fontSize: 24, fontWeight: 600 }, h2: { fontSize: 16, fontWeight: 600 },
  h3: { fontSize: 14, fontWeight: 700 }, body1: { fontSize: 14 }, body2: { fontSize: 13 }, caption: { fontSize: 12, fontWeight: 500 },
  overline: { fontSize: 14, fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1.6 },
  button: { textTransform: 'capitalize', fontWeight: 600, fontSize: 14 },
} as const;
