// Relatórios: totais, chamados por produto, categorias recorrentes e chamados próximos do SLA.
import React, { useMemo, useState } from 'react';
import { Box, Button, IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableRow, TextField, Tooltip as MuiTooltip, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTranslation } from 'react-i18next';
import { AccessTime, BarChart as BarChartIcon, CheckCircleOutline, ConfirmationNumberOutlined, DonutLarge } from '@mui/icons-material';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Eyebrow, hasSlaViolation, isAtRisk, SlaStateBadge, visuallyHidden } from './ui';
import { FONT, MONO } from '../tokens';
import { dayjs, parseApiDate } from '../dates';
import { toast } from 'sonner';
import ResumeBar from './ResumeBar';
import type { Role, Session, Ticket } from '../types';

interface ReportsProps {
  tickets: Ticket[];
  role: Role;
  user: Session;
}

export default function Reports({ tickets, role, user }: ReportsProps) {
  const { atos } = useTheme();
  const { t: tr, i18n } = useTranslation();
  const [visualizacao, setVisualizacao] = useState<'vertical' | 'horizontal' | 'donut'>('vertical');
  const [empresa, setEmpresa] = useState(role === 'cliente' ? user.empresa : 'todas');
  const [produto, setProduto] = useState('');
  const [categoria, setCategoria] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [exportando, setExportando] = useState(false);
  const periodoInvalido = Boolean(inicio && fim && inicio > fim);
  const autorizados = useMemo(() => tickets.filter((t) => role !== 'cliente'
    || (user.grupoEmpresaId != null && t.grupoEmpresaId === user.grupoEmpresaId)), [tickets, role, user.grupoEmpresaId]);
  const produtos = useMemo(() => [...new Set(autorizados.map((t) => t.produto))].sort(), [autorizados]);
  const categorias = useMemo(() => [...new Set(autorizados.map((t) => t.categoria))].sort(), [autorizados]);
  const grupos = useMemo(() => [...new Set(autorizados.map((t) => t.empresa))].sort(), [autorizados]);
  const scoped = useMemo(() => {
    const inicioMs = inicio ? new Date(`${inicio}T00:00:00`).getTime() : -Infinity;
    const fimExclusivo = fim ? new Date(`${fim}T00:00:00`) : null;
    if (fimExclusivo) fimExclusivo.setDate(fimExclusivo.getDate() + 1);
    return autorizados.filter((t) => {
      const abertura = new Date(t.abertura).getTime();
      return !periodoInvalido && (role === 'cliente' || empresa === 'todas' || t.empresa === empresa)
        && (!produto || t.produto === produto) && (!categoria || t.categoria === categoria)
        && (!inicio && !fim || (abertura >= inicioMs && abertura < (fimExclusivo?.getTime() ?? Infinity)));
    });
  }, [autorizados, role, empresa, produto, categoria, inicio, fim, periodoInvalido]);
  const limparFiltros = () => { setEmpresa(role === 'cliente' ? user.empresa : 'todas'); setProduto(''); setCategoria(''); setInicio(''); setFim(''); };
  const exportarRelatorio = async () => {
    setExportando(true);
    try {
      const { Workbook } = await import('exceljs-community');
      const workbook = new Workbook();
      const sheet = workbook.addWorksheet(tr('reports.title'), { views: [{ state: 'frozen', ySplit: 1 }] });
      const headers = ['id', 'subject', 'group', 'product', 'category', 'priority', 'status', 'agent', 'opened',
        'responseState', 'responseDeadline', 'responseTime', 'resolutionState', 'resolutionDeadline', 'resolutionTime'];
      sheet.addRow(headers.map((key) => tr(`reports.csv.${key}`)));
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
      const header = sheet.getRow(1);
      header.height = 24;
      header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      header.alignment = { vertical: 'middle' };
      header.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBF152C' } }; });

      // Excel armazena datas sem fuso: preserva a data e hora exibidas no navegador.
      const data = (value: string | null | undefined) => {
        if (!value) return null;
        const local = parseApiDate(value);
        return local.isValid() ? new Date(Date.UTC(local.year(), local.month(), local.date(), local.hour(), local.minute(), local.second())) : null;
      };
      const stateColors: Record<string, string> = { Cumprido: 'FFE3F2E7', Violado: 'FFFCE8E8', Indeterminado: 'FFFFF3D9' };
      scoped.forEach((ticket) => {
        const sla = ticket.apuracaoSla;
        const state = (value: typeof sla) => value
          ? [tr(`sla.states.${value.resposta.estado.toLowerCase()}`), data(value.resposta.prazo), data(value.resposta.momentoEfetivo),
             tr(`sla.states.${value.resolucao.estado.toLowerCase()}`), data(value.resolucao.prazo), data(value.resolucao.momentoEfetivo)]
          : [tr('sla.unavailableShort'), null, null, tr('sla.unavailableShort'), null, null];
        const row = sheet.addRow([ticket.id, ticket.assunto ?? '', ticket.empresa, ticket.produto, ticket.categoria,
          tr(`priority.${ticket.prioridade}`), tr(`status.${ticket.status}`), ticket.agente ?? '', data(ticket.abertura), ...state(sla)]);
        [9, 11, 12, 14, 15].forEach((column) => { row.getCell(column).numFmt = 'dd/mm/yyyy hh:mm'; });
        [[10, sla?.resposta.estado], [13, sla?.resolucao.estado]].forEach(([column, state]) => {
          const color = state && stateColors[String(state)];
          if (color) row.getCell(Number(column)).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
        });
      });
      sheet.columns.forEach((column) => {
        let width = 0;
        column.eachCell?.({ includeEmpty: false }, (cell) => {
          const value = cell.value instanceof Date ? '00/00/0000 00:00' : String(cell.value ?? '');
          width = Math.max(width, ...value.split(/\r?\n/).map((line) => line.length));
        });
        column.width = Math.min(60, Math.max(12, width + 2));
      });
      const buffer = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `relatorio-${dayjs().format('YYYY-MM-DD')}.xlsx`;
        link.click();
      } finally { URL.revokeObjectURL(url); }
    } catch {
      toast.error(tr('reports.exportError'));
    } finally { setExportando(false); }
  };
  const porProduto = produtos.map((p) => ({ nome: p, total: scoped.filter((t) => t.produto === p).length })).filter((p) => p.total > 0);
  const porCategoria = categorias.map((c) => ({ nome: c, total: scoped.filter((t) => t.categoria === c).length })).filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const resolvidos = scoped.filter((t) => ['resolvido', 'fechado'].includes(t.status)).length;
  const emRisco = scoped.filter(isAtRisk);
  const violados = scoped.filter(hasSlaViolation);
  const tick = { fontSize: 12, fontFamily: FONT, fill: atos.textSecondary };
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm'));
  const horizontal = visualizacao === 'horizontal';
  const chartColors = [atos.brandText, atos.info, atos.success, atos.warning, atos.purple, atos.textSecondary];
  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent', maximumFractionDigits: 1 });
  const chartSummary = porProduto.map((p) => `${p.nome}: ${p.total}`).join('; ');

  return (
    <Box sx={{ maxWidth: 1152 }}>
      <Eyebrow>{tr('reports.eyebrow')}</Eyebrow>
      <Typography variant="h1">{tr('reports.title')}</Typography>
      <Typography color="text.secondary" mt={1} mb={3}>{tr('reports.subtitle')}</Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} useFlexGap flexWrap="wrap" gap={2} sx={{ mb: 2.5 }}>
        {role !== 'cliente' && (
          <TextField select size="small" label={tr('reports.group')} value={empresa} onChange={(e) => setEmpresa(e.target.value)} sx={{ minWidth: { sm: 200 }, flex: 1 }}>
            <MenuItem value="todas">{tr('reports.allGroups')}</MenuItem>
            {grupos.map((e) => <MenuItem key={e} value={e}>{e}</MenuItem>)}
          </TextField>
        )}
        <TextField select size="small" label={tr('reports.product')} value={produto} onChange={(e) => setProduto(e.target.value)} sx={{ minWidth: { sm: 160 }, flex: 1 }}>
          <MenuItem value="">{tr('reports.allProducts')}</MenuItem>
          {produtos.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
        </TextField>
        <TextField select size="small" label={tr('reports.category')} value={categoria} onChange={(e) => setCategoria(e.target.value)} sx={{ minWidth: { sm: 160 }, flex: 1 }}>
          <MenuItem value="">{tr('reports.allCategories')}</MenuItem>
          {categorias.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        <TextField type="date" size="small" label={tr('reports.startDate')} value={inicio} onChange={(e) => setInicio(e.target.value)} InputLabelProps={{ shrink: true }} error={periodoInvalido} sx={{ flex: 1 }} />
        <TextField type="date" size="small" label={tr('reports.endDate')} value={fim} onChange={(e) => setFim(e.target.value)} InputLabelProps={{ shrink: true }} error={periodoInvalido} helperText={periodoInvalido ? tr('reports.invalidPeriod') : undefined} sx={{ flex: 1 }} />
        <Button onClick={limparFiltros}>{tr('reports.clearFilters')}</Button>
        <Button variant="outlined" onClick={exportarRelatorio} disabled={scoped.length === 0 || exportando}>{tr('reports.export')}</Button>
      </Stack>

      <ResumeBar ariaLabel={tr('reports.title')} items={[
        { id: 'total', label: tr('reports.totalPeriod'), value: scoped.length, detail: tr('reports.currentFilter'), tone: 'neutral', icon: ConfirmationNumberOutlined },
        { id: 'resolved', label: tr('reports.resolved'), value: resolvidos, detail: tr('reports.done'), tone: 'success', icon: CheckCircleOutline },
        { id: 'risk', label: tr('reports.nearSla'), value: emRisco.length, detail: tr('reports.needAttention'), tone: emRisco.length ? 'error' : 'neutral', icon: AccessTime },
      ]} />

      {scoped.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, color: 'text.secondary' }} role="status">{tr('reports.empty')}</Paper>
      ) : (<>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4, mb: 4 }}>
        <Box>
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1.5 }}>
            <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12 }}>{tr('reports.byProduct')}</Typography>
            <Stack direction="row" role="group" aria-label={tr('reports.chartView')}>
              {([
                ['vertical', 'verticalBars', BarChartIcon],
                ['horizontal', 'horizontalBars', BarChartIcon],
                ['donut', 'donutChart', DonutLarge],
              ] as const).map(([view, label, Icon]) => (
                <MuiTooltip key={view} title={tr(`reports.${label}`)}>
                  <IconButton size="small" aria-label={tr(`reports.${label}`)} aria-pressed={visualizacao === view}
                    onClick={() => setVisualizacao(view)}
                    sx={{ color: visualizacao === view ? 'primary.main' : 'text.secondary', bgcolor: visualizacao === view ? atos.brandSoft : 'transparent' }}>
                    <Icon fontSize="small" sx={view === 'horizontal' ? { transform: 'rotate(90deg)' } : undefined} />
                  </IconButton>
                </MuiTooltip>
              ))}
            </Stack>
          </Stack>
          {/* O resumo e a tabela acessível usam os mesmos dados filtrados de todas as visualizações. */}
          {visualizacao === 'donut' ? (
            <>
              <Box role="img" aria-label={tr('reports.chartAlt', { data: chartSummary })} sx={{ height: 230 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={porProduto} dataKey="total" nameKey="nome" innerRadius="55%" outerRadius="85%" stroke={atos.surfaceBase}>
                      {porProduto.map((p, i) => <Cell key={p.nome} fill={chartColors[i % chartColors.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={{ fontFamily: FONT, fontSize: 12, border: `1px solid ${atos.borderDefault}`, background: atos.surfaceBase, color: atos.textPrimary }} />
                  </PieChart>
                </ResponsiveContainer>
              </Box>
              <Stack component="ul" spacing={0.5} sx={{ listStyle: 'none', p: 0, m: 0 }}>
                {porProduto.map((p, i) => (
                  <Stack component="li" key={p.nome} direction="row" spacing={1} alignItems="center">
                    <Box aria-hidden="true" sx={{ width: 10, height: 10, flexShrink: 0, bgcolor: chartColors[i % chartColors.length], borderRadius: '50%' }} />
                    <Typography variant="body2">{p.nome}: {percent.format(p.total / scoped.length)}</Typography>
                  </Stack>
                ))}
              </Stack>
            </>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Box role="img" aria-label={tr('reports.chartAlt', { data: chartSummary })}
                sx={{ height: horizontal ? Math.max(230, porProduto.length * 44 + 30) : 230, minWidth: !horizontal && compact ? Math.max(280, porProduto.length * 70) : 0 }}>
                <ResponsiveContainer>
                  <BarChart data={porProduto} layout={horizontal ? 'vertical' : 'horizontal'} margin={horizontal ? { left: 0, right: 12 } : { left: -20 }}>
                    <CartesianGrid stroke={atos.borderSubtle} vertical={horizontal} horizontal={!horizontal} />
                    {horizontal ? <XAxis type="number" tick={tick} allowDecimals={false} /> : <XAxis dataKey="nome" tick={{ ...tick, fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />}
                    {horizontal ? <YAxis type="category" dataKey="nome" tick={tick} width={118} /> : <YAxis tick={tick} allowDecimals={false} />}
                    <Tooltip cursor={{ fill: atos.brandSoft }} contentStyle={{ fontFamily: FONT, fontSize: 12, border: `1px solid ${atos.borderDefault}`, background: atos.surfaceBase, color: atos.textPrimary }} />
                    <Bar dataKey="total" fill={atos.brandText} radius={horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Box>
          )}
          <Box component="table" sx={visuallyHidden}>
            <caption>{tr('reports.byProduct')}</caption>
            <tbody>{porProduto.map((p) => <tr key={p.nome}><th scope="row">{p.nome}</th><td>{p.total}</td></tr>)}</tbody>
          </Box>
        </Box>
        <Box>
          <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12, mb: 1.5 }}>{tr('reports.byCategory')}</Typography>
          <Paper variant="outlined">
            <Table size="small" aria-label={tr('reports.byCategory')}><TableBody>
              {porCategoria.map((c, i) => (
                <TableRow key={c.nome} sx={{ bgcolor: i % 2 === 1 ? atos.tableRowAlt : 'background.paper' }}>
                  <TableCell>{c.nome}</TableCell>
                  <TableCell align="right" sx={{ fontFamily: MONO, color: 'text.secondary' }}>{c.total}</TableCell>
                </TableRow>
              ))}
            </TableBody></Table>
          </Paper>
        </Box>
      </Box>

      <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12, mb: 1.5 }}>{tr('reports.atRiskTitle')}</Typography>
      {emRisco.length === 0 ? (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 1.5, color: 'text.secondary' }}>
          <CheckCircleOutline sx={{ color: 'success.main', fontSize: 18 }} /><Typography>{tr('reports.noRisk')}</Typography>
        </Stack>
      ) : (
        <Paper variant="outlined">
          <Table size="small" aria-label={tr('reports.atRiskTitle')}><TableBody>
            {emRisco.map((t, i) => (
              <TableRow key={t.id} sx={{ bgcolor: i % 2 === 1 ? atos.tableRowAlt : 'background.paper' }}>
                <TableCell sx={{ fontFamily: MONO, fontSize: 12, color: 'text.secondary' }}>{t.id}</TableCell>
                <TableCell>{t.categoria} — {t.empresa}</TableCell>
                <TableCell align="right">
                  {t.apuracaoSla ? (
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <MuiTooltip title={tr('sla.response')}><span><SlaStateBadge estado={t.apuracaoSla.resposta.estado} /></span></MuiTooltip>
                      <MuiTooltip title={tr('sla.resolution')}><span><SlaStateBadge estado={t.apuracaoSla.resolucao.estado} /></span></MuiTooltip>
                    </Stack>
                  ) : (
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>{tr('sla.unavailableShort')}</Typography>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody></Table>
        </Paper>
      )}

      <Typography variant="h3" component="h2" sx={{ color: 'error.main', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12, mt: 4, mb: 1.5 }}>{tr('reports.violatedTitle')}</Typography>
      {violados.length === 0 ? (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 1.5, color: 'text.secondary' }}>
          <CheckCircleOutline sx={{ color: 'success.main', fontSize: 18 }} /><Typography>{tr('reports.noViolated')}</Typography>
        </Stack>
      ) : (
        <Paper variant="outlined">
          <Table size="small" aria-label={tr('reports.violatedTitle')}><TableBody>
            {violados.map((t, i) => (
              <TableRow key={t.id} sx={{ bgcolor: i % 2 === 1 ? atos.tableRowAlt : 'background.paper' }}>
                <TableCell sx={{ fontFamily: MONO, fontSize: 12, color: 'text.secondary' }}>{t.id}</TableCell>
                <TableCell>{t.categoria} — {t.empresa}</TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>{tr(`status.${t.status}`)}</Typography>
                    {t.apuracaoSla && (
                      <>
                        <MuiTooltip title={tr('sla.response')}><span><SlaStateBadge estado={t.apuracaoSla.resposta.estado} /></span></MuiTooltip>
                        <MuiTooltip title={tr('sla.resolution')}><span><SlaStateBadge estado={t.apuracaoSla.resolucao.estado} /></span></MuiTooltip>
                      </>
                    )}
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody></Table>
        </Paper>
      )}
      </>)}
    </Box>
  );
}
