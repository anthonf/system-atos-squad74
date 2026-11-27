// Execucao unica do JSON versionado. Somente API HML via ponte fixa e SMTP Mailpit.
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
if (process.env.RF09_ISOLATED !== '1') throw Error('Exige container HML isolado.');
const { key } = JSON.parse(await readFile('/hml/automation.json', 'utf8'));
const root = await mkdtemp(join(tmpdir(), 'rf09-manual-'));
const env = { ...process.env, N8N_USER_FOLDER: root, N8N_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_TEMPLATES_ENABLED: 'false',
  N8N_LOG_LEVEL: 'error', N8N_BLOCK_ENV_ACCESS_IN_NODE: 'true' };
const evidence = { evaluations: 0, reservations: 0, confirmations: [], injected503: false };
let inject = process.env.RF09_CONFIRM_503 === '1';
const proxy = createServer(async (incoming, outgoing) => {
  let body = ''; for await (const chunk of incoming) body += chunk;
  if (incoming.url.endsWith('/avaliacoes')) evidence.evaluations++;
  if (incoming.url.endsWith('/reservas')) evidence.reservations++;
  if (incoming.url.endsWith('/resultados')) {
    const result = JSON.parse(body).resultados[0];
    evidence.confirmations.push({ entregaId: result.entregaId, resultado: result.resultado });
    if (inject) { inject = false; evidence.injected503 = true; outgoing.writeHead(503, { 'content-type': 'application/json' }); outgoing.end('{}'); return; }
  }
  const remote = request({ hostname: 'supportatos-rf09-hml-api-bridge', port: 8080, path: incoming.url, method: incoming.method,
    headers: { 'content-type': 'application/json', 'x-api-key': incoming.headers['x-api-key'] ?? '' }, timeout: 10000 }, response => {
    outgoing.writeHead(response.statusCode, { 'content-type': 'application/json' }); response.pipe(outgoing);
  });
  remote.on('timeout', () => remote.destroy()); remote.on('error', () => { if (!outgoing.headersSent) outgoing.writeHead(502); outgoing.end(); });
  remote.end(body);
});
await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
async function cli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('n8n', args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); let output = '';
    child.stdout.on('data', b => output += b); child.stderr.on('data', b => output += b);
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error('Timeout n8n')); }, 180000);
    child.on('error', reject); child.on('close', code => { clearTimeout(timer); resolve({ code, output }); });
  });
}
try {
  const flow = JSON.parse(await readFile('/work/workflows/sla/supportatos-sla-email.workflow.json', 'utf8'));
  assert.equal(flow.active, false); flow.id = 'rf09ManualHml01';
  for (const node of flow.nodes) {
    if (node.type.endsWith('.httpRequest')) node.credentials = { httpHeaderAuth: { id: 'rf09HmlAuth', name: 'HML descartavel' } };
    if (node.type.endsWith('.emailSend')) node.credentials = { smtp: { id: 'rf09HmlSmtp', name: 'Mailpit isolado' } };
    if (node.name === 'Configurar') for (const field of node.parameters.assignments.assignments) {
      if (field.name === 'apiBaseUrl') field.value = `http://127.0.0.1:${proxy.address().port}`;
      if (field.name === 'portalBaseUrl') field.value = 'https://localhost:15173';
      if (field.name === 'remetente') field.value = 'suporte@rf09.invalid';
    }
  }
  await writeFile(join(root, 'workflow.json'), JSON.stringify(flow));
  await writeFile(join(root, 'credentials.json'), JSON.stringify([
    { id: 'rf09HmlAuth', name: 'HML descartavel', type: 'httpHeaderAuth', data: { name: 'X-Api-Key', value: key } },
    { id: 'rf09HmlSmtp', name: 'Mailpit isolado', type: 'smtp', data: { host: 'mailpit', port: 1025, secure: false, disableStartTls: true, user: '', password: '' } }
  ]), { mode: 0o600 });
  for (const args of [['import:credentials', '--input=' + join(root, 'credentials.json')], ['import:workflow', '--input=' + join(root, 'workflow.json')], ['execute', '--id=rf09ManualHml01', '--rawOutput']]) {
    const result = await cli(args);
    if (result.code !== 0) throw Error('n8n falhou: ' + result.output.replaceAll(key, '[SEGREDO]').slice(-1200));
  }
  console.log('RF09_EVIDENCE:' + JSON.stringify(evidence));
} finally { proxy.closeAllConnections(); await new Promise(resolve => proxy.close(resolve)); }
