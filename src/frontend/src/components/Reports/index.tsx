// Relatórios: totais, chamados por produto, categorias recorrentes e chamados próximos do SLA.
// Só renderização; estado e cálculos em useApp.ts.
import React from 'react';
import { Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableRow, TextField, Typography } from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { AccessTime, CheckCircleOutline, ConfirmationNumberOutlined, FilterAltOff, SearchOff } from '@mui/icons-material';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CATEGORIES, EMPRESAS, PRODUCTS } from '../../data';
import { DATE_FORMAT } from '../../dates';
import type { Dayjs } from '../../dates';
import { FONT, MONO } from '../../theme';
import type { Role, Session, Ticket } from '../../types';
import FilterChips from '../FilterChips';
import ResumeBar from '../ResumeBar';
import { Eyebrow, visuallyHidden } from '../ui';
import { ALL } from './filters';
import { useReports } from './useApp';

interface ReportsProps {
  tickets: Ticket[];
  role: Role;
  user: Session;
}

export default function Reports({ tickets, role, user }: ReportsProps) {
  const { atos } = useTheme();
  const { t: tr } = useTranslation();
  const r = useReports({ tickets, role, user });
  const { scoped, porProduto, porCategoria, resolvidos, emRisco, compact, chartSummary } = r;
  const tick = { fontSize: 12, fontFamily: FONT, fill: atos.textSecondary };

  return (
    <Box sx={{ maxWidth: 1152 }}>
      <Eyebrow>{tr('reports.eyebrow')}</Eyebrow>
      <Typography variant="h1">{tr('reports.title')}</Typography>
      <Typography color="text.secondary" mt={1} mb={3}>{tr('reports.subtitle')}</Typography>

      {/* Filtros (RF08): grupo empresarial, produto, categoria e período; combináveis e com "Limpar filtros". */}
      <Paper component="section" variant="outlined" aria-label={tr('reports.filters.region')} sx={{ p: 2, mb: 2 }}>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: `repeat(${r.isClient ? 4 : 5}, minmax(0, 1fr))` } }}>
          {!r.isClient && (
            <TextField select size="small" fullWidth label={tr('reports.group')} value={r.filters.empresa} onChange={(e) => r.set('empresa', e.target.value)}>
              <MenuItem value={ALL}>{tr('reports.allGroups')}</MenuItem>
              {EMPRESAS.map((e) => <MenuItem key={e} value={e}>{e}</MenuItem>)}
            </TextField>
          )}
          <TextField select size="small" fullWidth label={tr('reports.filters.product')} value={r.filters.produto} onChange={(e) => r.set('produto', e.target.value)}>
            <MenuItem value={ALL}>{tr('reports.filters.allProducts')}</MenuItem>
            {PRODUCTS.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
          </TextField>
          <TextField select size="small" fullWidth label={tr('reports.filters.category')} value={r.filters.categoria} onChange={(e) => r.set('categoria', e.target.value)}>
            <MenuItem value={ALL}>{tr('reports.filters.allCategories')}</MenuItem>
            {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
          </TextField>
          <DatePicker label={tr('reports.filters.dateFrom')} value={r.filters.dateFrom} onChange={(v: Dayjs | null) => r.setDate('dateFrom', v)} format={DATE_FORMAT}
            maxDate={r.filters.dateTo ?? undefined} slotProps={{ textField: { size: 'small', fullWidth: true }, field: { clearable: true, onClear: () => r.set('dateFrom', null) } }} />
          <DatePicker label={tr('reports.filters.dateTo')} value={r.filters.dateTo} onChange={(v: Dayjs | null) => r.setDate('dateTo', v)} format={DATE_FORMAT}
            minDate={r.filters.dateFrom ?? undefined} slotProps={{ textField: { size: 'small', fullWidth: true }, field: { clearable: true, onClear: () => r.set('dateTo', null) } }} />
        </Box>
        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5 }}>
          <Button variant="outlined" size="small" startIcon={<FilterAltOff />} onClick={r.clear} disabled={!r.hasFilters}>{tr('reports.filters.clear')}</Button>
        </Stack>
      </Paper>

      <FilterChips filters={r.chips} />
      <Box role="status" sx={visuallyHidden}>{tr('tickets.resultsCount', { n: scoped.length })}</Box>

      <ResumeBar ariaLabel={tr('reports.title')} items={[
        { id: 'total', label: tr('reports.totalPeriod'), value: scoped.length, detail: tr('reports.currentFilter'), tone: 'neutral', icon: ConfirmationNumberOutlined },
        { id: 'resolved', label: tr('reports.resolved'), value: resolvidos, detail: tr('reports.done'), tone: 'success', icon: CheckCircleOutline },
        { id: 'risk', label: tr('reports.nearSla'), value: emRisco.length, detail: tr('reports.needAttention'), tone: emRisco.length ? 'error' : 'neutral', icon: AccessTime },
      ]} />

      {r.isEmpty ? (
        <Paper variant="outlined" sx={{ py: 8, px: 2, textAlign: 'center' }}>
          <SearchOff sx={{ fontSize: 32, color: 'text.disabled' }} aria-hidden />
          <Typography sx={{ fontWeight: 500, mt: 1 }}>{tr('reports.noResultsTitle')}</Typography>
          <Typography color="text.secondary" mt={0.5}>{tr(r.hasFilters ? 'reports.noResultsText' : 'reports.noData')}</Typography>
          {r.hasFilters && <Button variant="outlined" startIcon={<FilterAltOff />} onClick={r.clear} sx={{ mt: 2 }}>{tr('reports.filters.clear')}</Button>}
        </Paper>
      ) : (
        <>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4, mb: 4 }}>
          <Box>
            <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.5 }}>{tr('reports.byProduct')}</Typography>
            {/* Gráfico: texto alternativo + tabela só para leitores de tela (o SVG sozinho não é acessível). */}
            <Box role="img" aria-label={tr('reports.chartAlt', { data: chartSummary })} sx={{ height: compact ? porProduto.length * 44 + 30 : 230 }}>
              <ResponsiveContainer>
                <BarChart data={porProduto} layout={compact ? 'vertical' : 'horizontal'} margin={compact ? { left: 0, right: 12 } : { left: -20 }}>
                  <CartesianGrid stroke={atos.borderSubtle} vertical={compact} horizontal={!compact} />
                  {compact ? <XAxis type="number" tick={tick} allowDecimals={false} /> : <XAxis dataKey="nome" tick={{ ...tick, fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />}
                  {compact ? <YAxis type="category" dataKey="nome" tick={tick} width={118} /> : <YAxis tick={tick} allowDecimals={false} />}
                  <Tooltip cursor={{ fill: atos.brandSoft }} contentStyle={{ fontFamily: FONT, fontSize: 12, border: `1px solid ${atos.borderDefault}`, background: atos.surfaceBase, color: atos.textPrimary }} />
                  <Bar dataKey="total" fill={atos.brandText} radius={compact ? [0, 3, 3, 0] : [3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
            <Box component="table" sx={visuallyHidden}>
              <caption>{tr('reports.byProduct')}</caption>
              <tbody>{porProduto.map((p) => <tr key={p.nome}><th scope="row">{p.nome}</th><td>{p.total}</td></tr>)}</tbody>
            </Box>
          </Box>
          <Box>
            <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.5 }}>{tr('reports.byCategory')}</Typography>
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

        <Typography variant="h3" component="h2" sx={{ color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.5 }}>{tr('reports.atRiskTitle')}</Typography>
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
                  <TableCell align="right" sx={{ fontFamily: MONO, fontSize: 12, color: 'error.main' }}>{tr('sla.remaining', { hours: t.slaRestante })}</TableCell>
                </TableRow>
              ))}
            </TableBody></Table>
          </Paper>
        )}
        </>
      )}
    </Box>
  );
}
