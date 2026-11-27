// Executar SOMENTE no container descartavel documentado. Nao publica portas, nao usa API/SMTP externos.
import assert from 'node:assert/strict';
import { createServer as httpServer } from 'node:http';
import { createServer as smtpServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

if (process.env.RF09_ISOLATED !== '1') throw new Error('Use o comando Docker isolado do README.');
const root = await mkdtemp(join(tmpdir(), 'supportatos-n8n-'));
const apiKey = randomBytes(32).toString('hex');
const env = { ...process.env, N8N_USER_FOLDER: root, N8N_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_TEMPLATES_ENABLED: 'false',
  N8N_PERSONALIZATION_ENABLED: 'false', N8N_LOG_LEVEL: 'error', N8N_BLOCK_ENV_ACCESS_IN_NODE: 'true' };
const sanitize = text => text.replaceAll(apiKey, '[CHAVE_TESTE]').replaceAll(env.N8N_ENCRYPTION_KEY, '[CHAVE_TESTE]')
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+/gi, '[EMAIL_TESTE]');
async function cli(args) {
  return await new Promise((resolve, reject) => {
    const child = spawn('n8n', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Timeout do CLI n8n isolado.')); }, 180000);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, output: sanitize(output) }); });
  });
}

let state;
function reset(mode) { state = { mode, avaliacoes: [], reservas: 0, confirmacoes: [], smtp: [], rejeicoes: 0, confirm503: false }; }
function entrega(index, extra = {}) {
  return { entregaId: `00000000-0000-0000-0000-${String(index).padStart(12, '0')}`,
    tokenReserva: `10000000-0000-0000-0000-${String(index).padStart(12, '0')}`,
    reservadaAte: new Date(Date.now() + 300000).toISOString(), destinatario: { id: index, email: index === 2 ? 'rejeitado@qa.invalid' : `agente${index}@qa.invalid` },
    canal: 'Email', codigoPublico: 'SA-QA-' + index, dimensao: index <= 2 ? 'Resposta' : 'Resolucao',
    nivel: index % 2 ? 'Preventivo' : 'Estouro', prazo: new Date().toISOString(),
    assunto: 'Texto minimo do backend', mensagem: 'Sem notas internas', ...extra };
}
const api = httpServer(async (request, response) => {
  try {
    assert.equal(request.method, 'POST'); assert.equal(request.headers['x-api-key'], apiKey);
    let raw = ''; for await (const part of request) raw += part;
    const body = JSON.parse(raw);
    const send = (status, value) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
    if (request.url.endsWith('/avaliacoes')) {
      assert.deepEqual(Object.keys(body).sort(), ['depoisId', 'tamanho']); assert.equal(body.tamanho, 1000);
      state.avaliacoes.push(body.depoisId);
      if (state.mode === 'api-indisponivel') return send(503, { erro: 'indisponivel' });
      const avaliados = body.depoisId === 0 ? 2 : body.depoisId === 2 ? 1 : 0;
      return send(200, { avaliados, proximoId: body.depoisId === 0 ? 2 : 3, alertasCriados: 0 });
    }
    if (request.url.endsWith('/reservas')) {
      assert.deepEqual(body, { canal: 'Email', limite: 1 }); state.reservas++;
      if (state.mode === 'reserva-timeout') return; // socket fechado no cleanup, sem resposta: testa timeout real do node
      if (state.mode === 'canal-painel') return send(200, { entregas: [entrega(1, { canal: 'Painel' })], processadas: 1, canceladas: 0 });
      if (state.mode === 'confirmacao-recusada') return send(200, { entregas: [entrega(1)], processadas: 1, canceladas: 0 });
      if (state.reservas === 1) return send(200, { entregas: [], processadas: 1, canceladas: 1 });
      if (state.reservas <= 5) return send(200, { entregas: [entrega(state.reservas - 1)], processadas: 1, canceladas: 0 });
      return send(200, { entregas: [], processadas: 0, canceladas: 0 });
    }
    if (request.url.endsWith('/resultados')) {
      assert.equal(body.resultados.length, 1);
      const item = body.resultados[0];
      assert.deepEqual(Object.keys(item).sort(), ['entregaId', 'resultado', 'tokenReserva']);
      assert.ok(['Sucesso', 'Falha'].includes(item.resultado));
      const index = Number(item.entregaId.slice(-12)); assert.equal(item.tokenReserva, entrega(index).tokenReserva);
      state.confirmacoes.push(item);
      if (state.mode === 'confirmacao-recusada') return send(200, [{ entregaId: item.entregaId, aceito: false, erro: 'ReservaInvalida' }]);
      if (!state.confirm503) { state.confirm503 = true; return send(503, { erro: 'falha apos envio' }); }
      return send(200, [{ entregaId: item.entregaId, aceito: true, erro: null }]);
    }
    throw new Error('Rota inesperada');
  } catch { response.writeHead(400); response.end(); }
});
const sockets = new Set();
const smtp = smtpServer(socket => {
  sockets.add(socket); socket.on('close', () => sockets.delete(socket));
  socket.setEncoding('utf8'); socket.write('220 localhost SMTP de captura RF09\r\n');
  let buffer = ''; let data = false; let message = ''; let to = '';
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const index = buffer.indexOf('\r\n'); const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
      if (data) {
        if (line === '.') { state.smtp.push({ to, message }); data = false; message = ''; socket.write('250 2.0.0 capturado, sem encaminhamento\r\n'); }
        else message += line + '\r\n';
      } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-localhost\r\n250 SIZE 1000000\r\n');
      else if (/^MAIL FROM:/i.test(line)) socket.write('250 2.1.0 OK\r\n');
      else if (/^RCPT TO:/i.test(line)) {
        to = line.replace(/^RCPT TO:\s*</i, '').replace(/>.*$/, '');
        if (to === 'rejeitado@qa.invalid') { state.rejeicoes++; socket.write('550 5.1.1 rejeicao de teste\r\n'); }
        else socket.write('250 2.1.5 OK\r\n');
      } else if (line === 'DATA') { data = true; socket.write('354 termine com ponto\r\n'); }
      else if (line === 'QUIT') { socket.end('221 encerrado\r\n'); }
      else socket.write('250 OK\r\n');
    }
  });
});
await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
await new Promise(resolve => smtp.listen(0, '127.0.0.1', resolve));
try {
  const workflow = JSON.parse(await readFile(new URL('../workflows/sla/supportatos-sla-email.workflow.json', import.meta.url), 'utf8'));
  workflow.id = 'rf09SmokeFlow001';
  for (const node of workflow.nodes) {
    if (node.type.endsWith('.httpRequest')) node.credentials = { httpHeaderAuth: { id: 'rf09SmokeAuth001', name: 'RF09 teste efemero' } };
    if (node.type.endsWith('.emailSend')) node.credentials = { smtp: { id: 'rf09SmokeSmtp001', name: 'RF09 SMTP captura' } };
    if (node.name === 'Configurar') for (const field of node.parameters.assignments.assignments) {
      if (field.name === 'apiBaseUrl' || field.name === 'portalBaseUrl') field.value = 'http://127.0.0.1:' + api.address().port;
      if (field.name === 'remetente') field.value = 'suporte@qa.invalid';
    }
  }
  await writeFile(join(root, 'workflow.json'), JSON.stringify(workflow));
  await writeFile(join(root, 'credentials.json'), JSON.stringify([
    { id: 'rf09SmokeAuth001', name: 'RF09 teste efemero', type: 'httpHeaderAuth', data: { name: 'X-Api-Key', value: apiKey } },
    { id: 'rf09SmokeSmtp001', name: 'RF09 SMTP captura', type: 'smtp', data: { host: '127.0.0.1', port: smtp.address().port,
      secure: false, disableStartTls: true, user: '', password: '' } },
  ]), { mode: 0o600 });
  for (const args of [['import:credentials', '--input=' + join(root, 'credentials.json')], ['import:workflow', '--input=' + join(root, 'workflow.json')]]) {
    const imported = await cli(args); assert.equal(imported.code, 0, imported.output.slice(-4000));
  }
  const execute = () => cli(['execute', '--id=rf09SmokeFlow001', '--rawOutput']);
  reset('feliz');
  let result = await execute(); assert.equal(result.code, 0, result.output.slice(-5000));
  assert.deepEqual(state.avaliacoes, [0, 2, 3]); assert.equal(state.reservas, 6);
  assert.equal(state.smtp.length, 3); assert.equal(state.rejeicoes, 1);
  assert.equal(state.confirmacoes.length, 5); // inclui retry do mesmo sucesso apos HTTP 503
  assert.deepEqual(state.confirmacoes[0], state.confirmacoes[1]);
  assert.equal(state.confirmacoes.filter(c => c.resultado === 'Falha').length, 1);
  for (const captured of state.smtp) {
    const normalized = captured.message.replace(/=\r\n/g, '');
    assert.match(normalized, /\/chamados\/SA-QA-/); assert.doesNotMatch(normalized, /notas internas/);
    assert.ok(['agente1@qa.invalid', 'agente3@qa.invalid', 'agente4@qa.invalid'].includes(captured.to));
  }
  console.log('OK: importacao real, paginacao, canceladas, SMTP local (3 capturas/1 rejeicao), retry somente da confirmacao.');
  for (const mode of ['api-indisponivel', 'canal-painel', 'confirmacao-recusada', 'reserva-timeout']) {
    reset(mode); result = await execute();
    assert.notEqual(result.code, 0, 'Cenario deveria interromper: ' + mode);
    assert.equal(state.smtp.length, mode === 'confirmacao-recusada' ? 1 : 0);
    if (mode === 'reserva-timeout') assert.equal(state.reservas, 1, 'Reserva com timeout nao pode ser repetida imediatamente.');
    if (mode === 'confirmacao-recusada') { assert.equal(state.reservas, 1); assert.equal(state.confirmacoes.length, 1); }
    console.log('OK: ' + mode + ', sem reenvio/confirmacao inventada.');
  }
} finally {
  api.closeAllConnections(); for (const socket of sockets) socket.destroy();
  await Promise.all([new Promise(resolve => api.close(resolve)), new Promise(resolve => smtp.close(resolve))]);
  // /tmp pertence exclusivamente ao container --rm; nenhum diretorio do host e removido.
}
