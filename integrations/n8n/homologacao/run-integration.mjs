import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { request } from 'node:https';
import { spawn } from 'node:child_process';
const root = process.argv[2]; if (!root) throw Error('Pasta privada obrigatoria.');
const settings = JSON.parse(await readFile(join(root, 'client.json'), 'utf8'));
const ca = await readFile(join(root, 'shared/ca.pem'));
const proofs = [];
const resume = process.argv.includes('--resume-recovery');
if (resume) proofs.push(...JSON.parse(await readFile(join(root, 'integration-result.json'), 'utf8')).proofs);
const ok = (name, detail) => { proofs.push({ name, detail }); console.log('OK: ' + name); };
export async function api(path, body, headers = {}, method = body === undefined ? 'GET' : 'POST') {
  return new Promise((resolve, reject) => {
    const q = request({ hostname: 'localhost', port: 17177, path, method, ca, timeout: 30000,
      headers: { 'content-type': 'application/json', ...headers } }, response => {
      let raw = ''; response.on('data', b => raw += b); response.on('end', () => resolve({ status: response.statusCode, body: raw ? JSON.parse(raw) : null }));
    }); q.on('error', reject); q.on('timeout', () => q.destroy(Error('Timeout API'))); q.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const automation = async (path, body = {}) => {
  const r = await api('/api/automacao/sla/' + path, body, { 'X-Api-Key': settings.key }); assert.equal(r.status, 200); return r.body;
};
const control = async (path, method = 'POST') => {
  const r = await fetch('http://127.0.0.1:17179' + path, { method, headers: { 'X-Hml-Control': settings.controlKey } });
  assert.equal(r.status, 200, path); return method === 'GET' ? r.json() : null;
};
const state = () => control('/state', 'GET');
const messages = async () => (await (await fetch('http://127.0.0.1:18025/api/v1/messages')).json());
async function workflow(inject = false) {
  const result = await new Promise((resolve, reject) => {
    const child = spawn('docker', ['compose', '-f', 'integrations/n8n/homologacao/compose.manual.yaml', '--profile', 'manual', 'run', '--rm', '--no-deps', 'runner'], {
      env: { ...process.env, RF09_HML_SHARED: join(root, 'shared'), RF09_CONFIRM_503: inject ? '1' : '0' }, stdio: ['ignore', 'pipe', 'pipe']
    }); let raw = ''; child.stdout.on('data', b => raw += b); child.stderr.on('data', b => raw += b);
    child.on('error', reject); child.on('close', code => resolve({ code, raw }));
  });
  assert.equal(result.code, 0, result.raw.replaceAll(settings.key, '[SEGREDO]').slice(-1600));
  const match = result.raw.match(/RF09_EVIDENCE:(.+)/); assert.ok(match); return JSON.parse(match[1]);
}
try {
  let s;
  if (!resume) {
  // Primeiro run real ja executado com 503 injetado; a suite aceita somente esse estado conhecido.
  s = await state(); assert.equal(s.alerts.length, 3);
  assert.equal(s.deliveries.filter(e => e.canal === 'Email' && e.status === 'Enviada').length, 6);
  assert.equal(s.deliveries.filter(e => e.canal === 'Painel' && e.status === 'Pendente').length, 6);
  ok('Resposta proxima/estourada e resolucao proxima persistidas; seis Emails enviados somente ao Mailpit');
  for (const headers of [{}, { 'X-Api-Key': 'invalida' }]) assert.equal((await api('/api/automacao/sla/avaliacoes', {}, headers)).status, 401);
  const tokens = {};
  for (const role of ['Agente', 'Supervisor', 'Admin']) {
    const login = await api('/api/auth/login', { email: role.toLowerCase() + '@rf09.invalid', senha: settings.password }, { Origin: 'https://localhost:15173' });
    assert.equal(login.status, 200); tokens[role] = login.body.token;
  }
  const auth = role => ({ Authorization: 'Bearer ' + tokens[role] });
  assert.equal((await api('/api/automacao/sla/avaliacoes', {}, auth('Agente'))).status, 401);
  assert.equal((await api('/api/notificacoes/sla')).status, 401);
  assert.equal((await api('/api/notificacoes/sla', undefined, { 'X-Api-Key': settings.key })).status, 401);
  ok('Login JWT real; automacao exclusiva por API Key; painel exclusivo por JWT');
  const emailBeforeRead = JSON.stringify(s.deliveries.filter(e => e.canal === 'Email'));
  for (const role of ['Agente', 'Supervisor', 'Admin']) {
    const list = await api('/api/notificacoes/sla?pagina=1&tamanho=2', undefined, auth(role)); assert.equal(list.status, 200);
    assert.equal(list.body.total, role === 'Admin' ? 0 : 3); assert.equal(list.body.itens.length, role === 'Admin' ? 0 : 2);
  }
  const supItem = (await api('/api/notificacoes/sla', undefined, auth('Supervisor'))).body.itens[0];
  assert.equal((await api('/api/notificacoes/sla/' + supItem.id + '/leitura', undefined, auth('Agente'), 'PUT')).status, 404);
  assert.equal((await api('/api/notificacoes/sla/leituras', undefined, auth('Agente'), 'PUT')).status, 204);
  assert.equal((await api('/api/notificacoes/sla/nao-lidas/contagem', undefined, auth('Agente'))).body.naoLidas, 0);
  s = await state(); assert.equal(JSON.stringify(s.deliveries.filter(e => e.canal === 'Email')), emailBeforeRead);
  ok('Paginacao, isolamento, leitura persistida e independencia do Email');
  const countBeforeRepeat = (await messages()).total;
  assert.equal((await automation('avaliacoes')).alertasCriados, 0);
  const repeated = await workflow(); assert.equal(repeated.confirmations.length, 0);
  assert.equal((await messages()).total, countBeforeRepeat);
  ok('Reexecucao n8n/avaliacao idempotente: nenhum novo Email ou alerta');
  await control('/clock/990'); // 16m30s: relogio apenas do executavel de homologacao.
  const phase2 = await workflow(); s = await state(); assert.equal(s.alerts.length, 6);
  assert.equal(phase2.confirmations.length, 6);
  assert.equal(new Set(s.alerts.map(a => a.dimensao + ':' + a.nivel)).size, 4);
  assert.equal(s.deliveries.filter(e => e.canal === 'Email' && e.status === 'Enviada').length, 12);
  ok('Quatro combinacoes resposta/resolucao x preventivo/estouro; 12 Emails confirmados');
  await control('/fixture/retry'); await control('/clock/8640'); await control('/email/reject');
  const failure = await workflow(); s = await state();
  // O avanco tambem vence a resolucao do primeiro chamado: tres alertas novos, dois destinatarios.
  assert.equal(failure.confirmations.filter(e => e.resultado === 'Falha').length, 3);
  assert.equal(failure.confirmations.filter(e => e.resultado === 'Sucesso').length, 3);
  }
  s = await state();
  const failed = s.deliveries.filter(e => e.canal === 'Email' && e.status === 'Falha'); assert.equal(failed.length, 3);
  const immediate = await automation('entregas/reservas', { canal: 'Email', limite: 100 }); assert.equal(immediate.entregas.length, 0);
  await control('/email/capture'); await control('/clock/8701');
  const recovered = await workflow(); assert.equal(recovered.confirmations.length, 3);
  s = await state(); for (const f of failed) {
    const e = s.deliveries.find(e => e.id === f.id); assert.equal(e.status, 'Enviada'); assert.equal(e.tentativas, 2);
  }
  ok('Rejeicao SMTP real no Mailpit, falha parcial, espera do backend e recuperacao dos mesmos IDs');
  await control('/fixture/obsolete'); await automation('avaliacoes'); await control('/resolve-obsolete');
  const beforeObsolete = (await messages()).total;
  const cancelled = await workflow(); assert.equal(cancelled.confirmations.length, 0);
  assert.equal((await messages()).total, beforeObsolete);
  s = await state(); assert.equal(s.deliveries.filter(e => e.canal === 'Email' && e.status === 'Cancelada').length, 4);
  const agentLogin = await api('/api/auth/login', { email: 'agente@rf09.invalid', senha: settings.password }, { Origin: 'https://localhost:15173' });
  assert.equal(agentLogin.status, 200);
  const historical = (await api('/api/notificacoes/sla', undefined, { Authorization: 'Bearer ' + agentLogin.body.token })).body;
  assert.ok(historical.itens.some(i => i.codigoPublico === 'SA-HML-OBSOLETE'));
  ok('Chamado resolvido: quatro Emails cancelados antes de SMTP, historico do painel preservado');
  await writeFile(join(root, 'integration-result.json'), JSON.stringify({ passed: true, proofs, state: s }, null, 2));
  console.log('INTEGRACAO RF09 OK: ' + proofs.length + ' grupos de verificacoes.');
} catch (error) {
  await writeFile(join(root, 'integration-result.json'), JSON.stringify({ passed: false, proofs, error: String(error).replaceAll(settings.key, '[SEGREDO]') }, null, 2));
  throw error;
}
