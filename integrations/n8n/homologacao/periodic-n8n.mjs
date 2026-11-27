// Etapa 7B: prova de disparo PERIODICO real. Importa os workflows REAIS como ativos e
// executa o agendador do n8n (n8n start). Fala com a API isolada via host.docker.internal
// (CA propria confiavel) e com o Mailpit pela rede de captura. Nao toca a instancia principal.
// Remove os arquivos temporarios de credenciais/workflow apos a importacao e na saida.
import { readFile, writeFile, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const { key } = JSON.parse(await readFile('/hml/automation.json', 'utf8'));
const root = process.env.RF09_PERIODIC_ROOT || await mkdtemp(join(tmpdir(), 'rf09-periodic-'));
await mkdir(root, { recursive: true });
const credPath = join(root, 'credentials.json');
const slaPath = join(root, 'sla.json');
const inaPath = join(root, 'ina.json');
// Limpeza sincrona (best-effort) para handlers de saida/sinal; nunca expoe o segredo.
function cleanupSync() { for (const f of [credPath, slaPath, inaPath]) { try { rmSync(f, { force: true }); } catch {} } }
process.on('exit', cleanupSync);
process.on('SIGTERM', () => { cleanupSync(); process.exit(143); });
process.on('SIGINT', () => { cleanupSync(); process.exit(130); });
const env = { ...process.env, N8N_USER_FOLDER: root, N8N_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_TEMPLATES_ENABLED: 'false',
  N8N_LOG_LEVEL: 'info', N8N_SECURE_COOKIE: 'false', N8N_BLOCK_ENV_ACCESS_IN_NODE: 'true' };

function cli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('n8n', args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '';
    child.stdout.on('data', b => out += b); child.stderr.on('data', b => out += b);
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error('timeout ' + args[0])); }, 120000);
    child.on('error', reject);
    child.on('close', code => { clearTimeout(timer); resolve({ code, out: out.replaceAll(key, '[SEGREDO]') }); });
  });
}

await writeFile(credPath, JSON.stringify([
  { id: 'rf09HmlAuth', name: 'HML', type: 'httpHeaderAuth', data: { name: 'X-Api-Key', value: key } },
  { id: 'rf09HmlSmtp', name: 'Mailpit', type: 'smtp', data: { host: 'mailpit', port: 1025, secure: false, disableStartTls: true, user: '', password: '' } }
]), { mode: 0o600 });
let r = await cli(['import:credentials', '--input=' + credPath]);
await rm(credPath, { force: true }); // segredo ja importado (criptografado no DB do n8n); remove o plaintext.
if (r.code !== 0) throw Error('import cred: ' + r.out.slice(-800));

const base = 'https://host.docker.internal:17177';
function wire(flow, id, isSla) {
  flow.active = true; flow.id = id;
  for (const n of flow.nodes) {
    if (n.type.endsWith('.httpRequest')) n.credentials = { httpHeaderAuth: { id: 'rf09HmlAuth', name: 'HML' } };
    if (n.type.endsWith('.emailSend')) n.credentials = { smtp: { id: 'rf09HmlSmtp', name: 'Mailpit' } };
    if (n.name === 'Configurar') for (const f of n.parameters.assignments.assignments) {
      if (f.name === 'apiBaseUrl') f.value = base;
      if (isSla && f.name === 'portalBaseUrl') f.value = 'https://localhost:15173';
      if (isSla && f.name === 'remetente') f.value = 'suporte@rf09.invalid';
    }
  }
  return flow;
}
const sla = wire(JSON.parse(await readFile('/n8n/workflows/sla/supportatos-sla-email.workflow.json', 'utf8')), 'rf09PeriodicSla', true);
const ina = wire(JSON.parse(await readFile('/n8n/workflows/inatividade/supportatos-inatividade-cliente.workflow.json', 'utf8')), 'rf09PeriodicIna', false);
await writeFile(slaPath, JSON.stringify(sla));
await writeFile(inaPath, JSON.stringify(ina));
for (const [name, file, id] of [['sla', slaPath, 'rf09PeriodicSla'], ['ina', inaPath, 'rf09PeriodicIna']]) {
  r = await cli(['import:workflow', '--input=' + file]);
  if (r.code !== 0) throw Error('import ' + name + ': ' + r.out.slice(-800));
  r = await cli(['update:workflow', '--id=' + id, '--active=true']);
  if (r.code !== 0) throw Error('activate ' + name + ': ' + r.out.slice(-800));
}
await rm(slaPath, { force: true });
await rm(inaPath, { force: true });
console.log('PERIODIC_IMPORT_OK: workflows ativos; iniciando agendador (n8n start).');
const start = spawn('n8n', ['start'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
start.stdout.on('data', b => process.stdout.write(b));
start.stderr.on('data', b => process.stderr.write(b));
start.on('close', code => { cleanupSync(); process.exit(code ?? 0); });