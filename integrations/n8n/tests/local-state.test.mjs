// Testes de regressao de local-state.mjs exercitando a logica REAL com bancos SQLite reais
// (node:sqlite), sem mocks. Cobre os criterios de aceitacao da Etapa 7E.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const localState = join(here, '..', 'local-state.mjs');
const API_ID = '11111111-1111-1111-1111-111111111111';
const SMTP_ID = 'supportatosMailpitSmtp';
const API_NAME = 'SupportAtos local - automacao n8n';
const SMTP_NAME = 'SupportAtos local - Mailpit SMTP';

function slaNodes(apiId = API_ID, smtpId = SMTP_ID) {
  const http = (name) => ({ name, type: 'n8n-nodes-base.httpRequest', credentials: { httpHeaderAuth: { id: apiId } } });
  return [
    http('Avaliar SLA'), http('Reservar Email'), http('Confirmar resultado'),
    { name: 'Enviar SMTP', type: 'n8n-nodes-base.emailSend', credentials: { smtp: { id: smtpId } } },
  ];
}
function inatividadeNodes(apiId = API_ID) {
  return [{ name: 'Executar inatividade', type: 'n8n-nodes-base.httpRequest', credentials: { httpHeaderAuth: { id: apiId } } }];
}

// Cria um banco real com o subconjunto do schema do n8n lido por local-state.mjs.
function makeDb({ owner = true, api = true, smtp = true, sla = 'valid', inatividade = 'valid', encryptionKey = 'deadbeef' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'local-state-test-'));
  const dbPath = join(dir, 'database.sqlite');
  const cfgPath = join(dir, 'config');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE user (roleSlug TEXT, email TEXT);
    CREATE TABLE credentials_entity (id TEXT, name TEXT, type TEXT);
    CREATE TABLE workflow_entity (id TEXT, name TEXT, active INTEGER, activeVersionId TEXT, nodes TEXT, isArchived INTEGER DEFAULT 0);
  `);
  if (owner) db.prepare('INSERT INTO user (roleSlug,email) VALUES (?,?)').run('global:owner', 'owner@example.com');
  if (api) db.prepare('INSERT INTO credentials_entity (id,name,type) VALUES (?,?,?)').run(API_ID, API_NAME, 'httpHeaderAuth');
  if (smtp) db.prepare('INSERT INTO credentials_entity (id,name,type) VALUES (?,?,?)').run(SMTP_ID, SMTP_NAME, 'smtp');
  const insertFlow = (id, name, active, activeVersionId, nodes) =>
    db.prepare('INSERT INTO workflow_entity (id,name,active,activeVersionId,nodes,isArchived) VALUES (?,?,?,?,?,0)')
      .run(id, name, active, activeVersionId, JSON.stringify(nodes));
  if (sla === 'valid') insertFlow('supportatosSlaEmailLocal', 'SLA', 0, null, slaNodes());
  else if (sla === 'published') insertFlow('supportatosSlaEmailLocal', 'SLA', 1, 'ver-1', slaNodes());
  else if (sla === 'publishedVersion') insertFlow('supportatosSlaEmailLocal', 'SLA', 0, 'ver-1', slaNodes());
  else if (sla === 'invalid') insertFlow('supportatosSlaEmailLocal', 'SLA', 0, null, [{ name: 'Avaliar SLA', type: 'x', credentials: { httpHeaderAuth: { id: 'outro' } } }]);
  else if (sla === 'badJson') insertFlow('supportatosSlaEmailLocal', 'SLA', 0, null, null);
  if (inatividade === 'valid') insertFlow('supportatosInatividadeLocal', 'Inatividade', 0, null, inatividadeNodes());
  else if (inatividade === 'published') insertFlow('supportatosInatividadeLocal', 'Inatividade', 1, 'ver-2', inatividadeNodes());
  else if (inatividade === 'invalid') insertFlow('supportatosInatividadeLocal', 'Inatividade', 0, null, [{ name: 'Executar inatividade', type: 'x', credentials: { httpHeaderAuth: { id: 'outro' } } }]);
  db.close();
  writeFileSync(cfgPath, JSON.stringify({ encryptionKey }));
  return { dir, dbPath, cfgPath };
}

function runState(dbPath, cfgPath) {
  const result = spawnSync('node', [localState], {
    env: { ...process.env, N8N_STATE_DB_PATH: dbPath, N8N_STATE_CONFIG_PATH: cfgPath },
    encoding: 'utf8', timeout: 20000,
  });
  assert.equal(result.status, 0, 'local-state.mjs falhou: ' + result.stderr);
  return JSON.parse(result.stdout.trim());
}

test('workflow valido e despublicado continua preparado', () => {
  const { dir, dbPath, cfgPath } = makeDb({ sla: 'valid', inatividade: 'valid' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.slaReady, true);
    assert.equal(s.inatividadeReady, true);
    assert.equal(s.activeWorkflows, 0);
    assert.equal(s.ownerReady, true);
    assert.equal(s.apiCredential, true);
    assert.equal(s.smtpCredential, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('workflow valido e publicado continua preparado (active=1)', () => {
  const { dir, dbPath, cfgPath } = makeDb({ sla: 'published', inatividade: 'published' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.slaReady, true, 'SLA publicado deve continuar preparado.');
    assert.equal(s.inatividadeReady, true, 'Inatividade publicada deve continuar preparada.');
    assert.equal(s.activeWorkflows, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('workflow valido com activeVersionId (publicado) continua preparado', () => {
  const { dir, dbPath, cfgPath } = makeDb({ sla: 'publishedVersion', inatividade: 'valid' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.slaReady, true);
    assert.equal(s.activeWorkflows, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('workflow ausente nao e considerado preparado', () => {
  const { dir, dbPath, cfgPath } = makeDb({ sla: 'none', inatividade: 'none' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.slaExists, false);
    assert.equal(s.slaReady, false);
    assert.equal(s.inatividadeExists, false);
    assert.equal(s.inatividadeReady, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('workflow estruturalmente invalido nao e considerado preparado', () => {
  const { dir, dbPath, cfgPath } = makeDb({ sla: 'invalid', inatividade: 'invalid' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.slaExists, true);
    assert.equal(s.slaReady, false);
    assert.equal(s.inatividadeReady, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('credenciais ausentes invalidadam a prontidao sem derrubar a estrutura', () => {
  const { dir, dbPath, cfgPath } = makeDb({ api: false, smtp: false, sla: 'valid', inatividade: 'valid' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.apiCredential, false);
    assert.equal(s.smtpCredential, false);
    assert.equal(s.slaReady, false);
    assert.equal(s.inatividadeReady, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('conta proprietaria ausente e detectada', () => {
  const { dir, dbPath, cfgPath } = makeDb({ owner: false });
  try {
    const s = runState(dbPath, cfgPath);
    assert.equal(s.ownerReady, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('chave de criptografia e exposta como hash para comparacao', () => {
  const { dir, dbPath, cfgPath } = makeDb({ encryptionKey: 'abc123' });
  try {
    const s = runState(dbPath, cfgPath);
    assert.ok(s.encryptionKeyHash && /^[0-9a-f]{64}$/.test(s.encryptionKeyHash));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});