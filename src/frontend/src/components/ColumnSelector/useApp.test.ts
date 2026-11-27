// Colunas visíveis: padrão, obrigatórias e persistência por tela no localStorage.
import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useColumnPreferences } from './useApp';

const KEY = 'atos:columns:teste';

describe('useColumnPreferences', () => {
  beforeEach(() => window.localStorage.clear());

  it('começa com o padrão informado', () => {
    const { result } = renderHook(() => useColumnPreferences('teste', ['a', 'b', 'c'], ['a'], ['a', 'b']));
    expect(result.current.visible).toEqual(['a', 'b']);
  });

  it('salva a escolha por tela e a lembra na próxima visita', () => {
    const first = renderHook(() => useColumnPreferences('teste', ['a', 'b', 'c'], ['a']));
    act(() => first.result.current.setVisible(['a', 'c']));
    expect(JSON.parse(window.localStorage.getItem(KEY)!)).toEqual(['a', 'c']);

    const second = renderHook(() => useColumnPreferences('teste', ['a', 'b', 'c'], ['a']));
    expect(second.result.current.visible).toEqual(['a', 'c']);
  });

  it('nunca esconde as colunas obrigatórias', () => {
    const { result } = renderHook(() => useColumnPreferences('teste', ['a', 'b'], ['a']));
    act(() => result.current.setVisible(['b']));
    expect(result.current.visible).toEqual(['a', 'b']);
  });

  it('restaurar padrão apaga a escolha salva', () => {
    const { result } = renderHook(() => useColumnPreferences('teste', ['a', 'b'], [], ['a']));
    act(() => result.current.setVisible(['a', 'b']));
    act(() => result.current.reset());
    expect(result.current.visible).toEqual(['a']);
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('ignora valor salvo inválido', () => {
    window.localStorage.setItem(KEY, '{lixo');
    const { result } = renderHook(() => useColumnPreferences('teste', ['a', 'b'], [], ['b']));
    expect(result.current.visible).toEqual(['b']);
  });
});
