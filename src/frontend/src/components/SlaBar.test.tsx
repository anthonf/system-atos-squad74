import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { ticketFixture } from '../test/fixtures';
import { buildTheme } from '../theme';
import type { ApuracaoSla, ResultadoSla } from '../types';
import { hasSlaViolation, isAtRisk, SlaBar } from './ui';

const resultado = (estado: ResultadoSla['estado'], overrides: Partial<ResultadoSla> = {}): ResultadoSla => ({
  prazo: '2026-11-12T10:00:00.000Z',
  momentoEfetivo: null,
  estado,
  atrasoSegundos: null,
  antecedenciaSegundos: null,
  motivo: null,
  ...overrides,
});

const apuracao = (resposta: ResultadoSla, resolucao: ResultadoSla): ApuracaoSla => ({
  avaliadoEm: '2026-11-12T11:00:00.000Z',
  resposta,
  resolucao,
  historicoCompleto: true,
  ciclos: [{ numero: 1, inicioEm: '2026-11-11T10:00:00.000Z', resolvidoEm: null, fechadoEm: null, reabertoEm: null }],
});

const renderSla = (ticket: ReturnType<typeof ticketFixture>) => render(
  <ThemeProvider theme={buildTheme('light')}>
    <SlaBar ticket={ticket} />
  </ThemeProvider>,
);

beforeEach(async () => {
  await i18n.changeLanguage('pt');
});

describe('SlaBar usa a apuração oficial do backend', () => {
  it('exibe resposta e resolução cumpridas com prazos e instantes efetivos', () => {
    const moment = '2026-11-12T09:00:00.000Z';
    renderSla(ticketFixture({
      status: 'resolvido',
      apuracaoSla: apuracao(
        resultado('Cumprido', { momentoEfetivo: moment, antecedenciaSegundos: 3600 }),
        resultado('Cumprido', { momentoEfetivo: moment, antecedenciaSegundos: 3600 }),
      ),
    }));

    expect(screen.getByText('SLA de resposta')).toBeInTheDocument();
    expect(screen.getByText('SLA de resolução')).toBeInTheDocument();
    expect(screen.getAllByText('Cumprido')).toHaveLength(2);
    expect(screen.getAllByText(/Respondido em:/)).toHaveLength(1);
    expect(screen.getAllByText(/Resolvido em:/)).toHaveLength(1);
  });

  it('mostra resolução atrasada como violada sem inferir cumprimento pelo status Resolvido', () => {
    renderSla(ticketFixture({
      status: 'resolvido',
      apuracaoSla: apuracao(
        resultado('Cumprido', { momentoEfetivo: '2026-11-12T09:00:00.000Z', antecedenciaSegundos: 3600 }),
        resultado('Violado', { momentoEfetivo: '2026-11-12T10:01:01.000Z', atrasoSegundos: 61 }),
      ),
    }));

    expect(screen.getAllByText('Cumprido')).toHaveLength(1);
    expect(screen.getByText('Violado')).toBeInTheDocument();
    expect(screen.queryAllByText('Cumprido')).toHaveLength(1);
    expect(screen.getByText(/Atraso de/)).toBeInTheDocument();
    expect(screen.getByText(/1min 1s/)).toBeInTheDocument();
  });

  it.each([
    [59, '59s'],
    [61, '1min 1s'],
    [3661, '1h 1min 1s'],
  ])('formata %s segundos sem arredondar e perder segundos', (seconds, esperado) => {
    renderSla(ticketFixture({
      status: 'resolvido',
      apuracaoSla: apuracao(resultado('Cumprido'), resultado('Violado', { atrasoSegundos: seconds })),
    }));

    expect(screen.getByText(new RegExp(esperado))).toBeInTheDocument();
  });

  it('exibe prazos pendentes sem inventar instantes efetivos', () => {
    renderSla(ticketFixture({ status: 'em_andamento', apuracaoSla: apuracao(resultado('Pendente'), resultado('Pendente')) }));

    expect(screen.getAllByText('Pendente')).toHaveLength(2);
    expect(screen.queryByText(/Respondido em:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Resolvido em:/)).not.toBeInTheDocument();
  });

  it('diferencia estado indeterminado e apresenta o motivo informado', () => {
    renderSla(ticketFixture({
      status: 'fechado',
      apuracaoSla: apuracao(
        resultado('Indeterminado', { motivo: 'HistoricoInsuficiente' }),
        resultado('Indeterminado', { motivo: 'FechamentoSemResolucao' }),
      ),
    }));

    expect(screen.getAllByText('Indeterminado')).toHaveLength(2);
    expect(screen.getByText('Histórico insuficiente para apurar o SLA.')).toBeInTheDocument();
    expect(screen.getByText('Chamado fechado sem evento de resolução.')).toBeInTheDocument();
  });

  it('mantém compatibilidade quando a resposta legada não envia apuracaoSla', () => {
    renderSla(ticketFixture({ status: 'resolvido', apuracaoSla: undefined }));

    expect(screen.getByText('Apuração de SLA não disponível para este chamado.')).toBeInTheDocument();
    expect(screen.queryByText('Cumprido')).not.toBeInTheDocument();
    expect(screen.queryByText('Violado')).not.toBeInTheDocument();
  });
});

describe('indicador de risco da fila e dos relatórios', () => {
  it('separa violação histórica de risco futuro em chamado concluído', () => {
    const concluidoComViolacao = ticketFixture({
      status: 'fechado',
      apuracaoSla: apuracao(resultado('Cumprido'), resultado('Violado', { atrasoSegundos: 60 })),
    });

    expect(isAtRisk(concluidoComViolacao)).toBe(false);
    expect(hasSlaViolation(concluidoComViolacao)).toBe(true);
  });

  it('não trata cumprido ou indeterminado como risco', () => {
    expect(isAtRisk(ticketFixture({
      status: 'resolvido',
      apuracaoSla: apuracao(resultado('Cumprido'), resultado('Cumprido')),
    }))).toBe(false);
    expect(isAtRisk(ticketFixture({
      status: 'aberto',
      apuracaoSla: apuracao(resultado('Indeterminado'), resultado('Indeterminado')),
    }))).toBe(false);
  });

  it('atualiza o indicador quando a apuração oficial muda', () => {
    const risco = apuracao(
      resultado('Pendente', { prazo: '2026-11-12T10:00:00.000Z' }),
      resultado('Pendente', { prazo: '2026-11-12T10:00:00.000Z' }),
    );
    risco.avaliadoEm = '2026-11-12T09:50:00.000Z';
    risco.ciclos[0].inicioEm = '2026-11-12T09:00:00.000Z';
    const emRisco = ticketFixture({ status: 'em_andamento', apuracaoSla: risco });

    expect(isAtRisk(emRisco)).toBe(true);
    expect(isAtRisk({
      ...emRisco,
      apuracaoSla: apuracao(resultado('Cumprido'), resultado('Cumprido')),
    })).toBe(false);
  });
});
