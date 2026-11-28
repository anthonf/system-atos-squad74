import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { buildWorkflow } from '../scripts/setup/build-sla-workflow.mjs';

const workflow = buildWorkflow();
const node = name => workflow.nodes.find(n => n.name === name);
const now = Date.parse('2026-11-23T12:00:00Z');
const config = { apiBaseUrl: 'https://api.test.local', portalBaseUrl: 'https://painel.test.local/app',
  remetente: 'suporte@test.local', depoisId: 0, reservas: 0, sucessos: 0, falhas: 0, inicioMs: now };
const entrega = { entregaId: '00000000-0000-0000-0000-000000000001', tokenReserva: '00000000-0000-0000-0000-000000000002',
  reservadaAte: '2026-11-23T12:05:00Z', destinatario: { id: 7, email: 'agente@test.local' }, canal: 'Email',
  codigoPublico: 'SA-123', dimensao: 'Resposta', nivel: 'Preventivo', prazo: '2026-11-23T12:10:00Z',
  notaInterna: 'NAO_DIVULGAR', descricao: 'NAO_DIVULGAR' };
async function run(name, json, history = {}) {
  class Clock extends Date { static now() { return now; } }
  const context = { Date: Clock, $input: { first: () => ({ json }) },
    $: key => ({ item: { json: history[key] }, first: () => ({ json: history[key] }) }) };
  return (await vm.runInNewContext('(async () => {' + node(name).parameters.jsCode + '})()', context))[0].json;
}

test('JSON reproduzivel, desativado, sem credenciais/pinData e sem salvar execucoes', async () => {
  assert.equal((await readFile(new URL('../workflows/sla/supportatos-sla-email.workflow.json', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'), JSON.stringify(workflow, null, 2) + '\n');
  assert.equal(workflow.active, false); assert.deepEqual(workflow.pinData, {});
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.settings.saveDataErrorExecution, 'none');
  assert.equal(workflow.settings.saveManualExecutions, false);
  assert.ok(workflow.nodes.every(n => !n.credentials));
  assert.ok(workflow.nodes.every(n => !n.parameters.headerParameters));
  assert.equal(workflow.settings.executionTimeout, 120);
});
test('grafo valido, agendamento de um minuto e apenas nos nativos', () => {
  assert.deepEqual(node('A cada minuto').parameters.rule.interval, [{ field: 'minutes', minutesInterval: 1 }]);
  for (const c of Object.values(workflow.connections))
    for (const output of c.main) for (const edge of output ?? []) assert.ok(node(edge.node));
  assert.equal(new Set(workflow.nodes.map(n => n.id)).size, workflow.nodes.length);
  assert.ok(workflow.nodes.every(n => ['scheduleTrigger', 'manualTrigger', 'set', 'code', 'httpRequest', 'if', 'emailSend']
    .includes(n.type.replace('n8n-nodes-base.', ''))));
});
test('rotas e limites correspondem ao controller real, autenticacao por credencial', async () => {
  const controller = await readFile(new URL('../../../src/backend/src/SupportAtos.Api/Controllers/AutomacaoSlaController.cs', import.meta.url), 'utf8').catch(() => '');
  // Caminho relativo a tests/; esta verificacao tambem acusa movimentacao do contrato no checkout.
  const real = controller || await readFile(new URL('../../../../src/backend/src/SupportAtos.Api/Controllers/AutomacaoSlaController.cs', import.meta.url), 'utf8');
  assert.ok(real.includes('PolicyAutomacao'));
  for (const [name, route] of [['Avaliar SLA', 'avaliacoes'], ['Reservar Email', 'entregas/reservas'], ['Confirmar resultado', 'entregas/resultados']]) {
    assert.ok(real.includes('[HttpPost("' + route + '")]'));
    const n = node(name); assert.ok(n.parameters.url.includes('/api/automacao/sla/' + route));
    assert.equal(n.parameters.genericAuthType, 'httpHeaderAuth'); assert.equal(n.parameters.options.timeout, 10000);
    assert.equal(n.parameters.options.redirect.redirect.followRedirects, false);
  }
  assert.ok(node('Avaliar SLA').parameters.jsonBody.includes('tamanho: 1000'));
  assert.ok(node('Reservar Email').parameters.jsonBody.includes('canal: "Email", limite: 1'));
  assert.equal(node('Reservar Email').retryOnFail, false);
  assert.equal(node('Enviar SMTP').retryOnFail, false);
  assert.equal(node('Confirmar resultado').retryOnFail, true);
  assert.equal(node('Enviar SMTP').parameters.options.appendAttribution, false);
  assert.equal(node('Enviar SMTP').parameters.toEmail, '={{ $json.entrega.destinatario.email }}');
});
test('configuracao exige URLs validas, sem segredo embutido nem placeholders ativos', async () => {
  for (const apiBaseUrl of ['http://example.org', 'https://user:secret@example.org', 'https://example.org?key=x', 'https://api.example.invalid'])
    await assert.rejects(run('Validar configuracao', { ...config, apiBaseUrl }));
  const valid = await run('Validar configuracao', config); assert.equal(valid.depoisId, 0);
});
test('paginacao percorre ate vazio e rejeita cursor sem progresso', async () => {
  const history = { 'Contexto avaliacao': { ...config, depoisId: 10 } };
  assert.equal((await run('Validar avaliacao', { statusCode: 200, body: { avaliados: 1, proximoId: 11, alertasCriados: 0 } }, history)).continuar, true);
  assert.equal((await run('Validar avaliacao', { statusCode: 200, body: { avaliados: 0, proximoId: 10, alertasCriados: 0 } }, history)).continuar, false);
  await assert.rejects(run('Validar avaliacao', { statusCode: 200, body: { avaliados: 1, proximoId: 10, alertasCriados: 0 } }, history));
});
test('200 nao valida corpo inesperado e status inesperado nao avanca', async () => {
  for (const statusCode of [200, 202, 401, 403, 429, 500])
    await assert.rejects(run('Validar avaliacao', { statusCode, body: '<html>erro</html>' }, { 'Contexto avaliacao': config }));
});
test('lote vazio com canceladas continua; vazio sem processadas encerra', async () => {
  const h = { 'Contexto reserva': config };
  const cancelled = await run('Validar reserva', { statusCode: 200, body: { entregas: [], processadas: 1, canceladas: 1 } }, h);
  assert.equal(cancelled.continuar, true); assert.equal(cancelled.temEntrega, false);
  const empty = await run('Validar reserva', { statusCode: 200, body: { entregas: [], processadas: 0, canceladas: 0 } }, h);
  assert.equal(empty.continuar, false);
});
test('canal Painel e lote maior que contratado nunca chegam ao SMTP', async () => {
  for (const entregas of [[{ ...entrega, canal: 'Painel' }], [entrega, entrega]])
    await assert.rejects(run('Validar reserva', { statusCode: 200, body: { entregas, processadas: entregas.length, canceladas: 0 } }, { 'Contexto reserva': config }));
});
for (const dimensao of ['Resposta', 'Resolucao']) for (const nivel of ['Preventivo', 'Estouro']) {
  test('mensagem e link minimos: ' + dimensao + '/' + nivel, async () => {
    const r = await run('Preparar email', { ...config, entrega: { ...entrega, dimensao, nivel } });
    assert.equal(r.enviar, true);
    assert.ok(r.assunto.includes(dimensao === 'Resposta' ? 'resposta' : 'resolução'));
    assert.ok(r.assunto.includes(nivel === 'Preventivo' ? 'proximidade' : 'estouro'));
    assert.ok(r.mensagem.includes('https://painel.test.local/app/chamados/SA-123'));
    assert.ok(!r.mensagem.includes('NAO_DIVULGAR'));
    assert.equal(r.entrega.destinatario.email, entrega.destinatario.email);
  });
}
test('nao reclassifica SLA pelo prazo; usa somente a decisao do backend', async () => {
  const r = await run('Preparar email', { ...config, entrega: { ...entrega, prazo: '2020-01-01T00:00:00Z', nivel: 'Preventivo' } });
  assert.ok(r.assunto.includes('proximidade'));
});
test('destinatario multiplo/injecao e recusado, sem escolher outro destinatario', async () => {
  for (const email of ['a@a.com,b@b.com', 'a@a.com\r\nBcc: x@b.com', null]) {
    const r = await run('Preparar email', { ...config, entrega: { ...entrega, destinatario: { id: 7, email } } });
    assert.equal(r.enviar, false);
  }
});
test('reserva expirada ou com menos de um minuto interrompe antes do envio', async () => {
  for (const reservadaAte of ['2026-11-23T11:59:00Z', '2026-11-23T12:00:59Z', 'invalida'])
    await assert.rejects(run('Preparar email', { ...config, entrega: { ...entrega, reservadaAte } }));
});
test('rejeicao SMTP vira Falha, aceita SMTP vira Sucesso; erro do provedor nao e copiado', async () => {
  const h = { 'Preparar email': { ...config, entrega } };
  assert.equal((await run('Resultado sucesso', { accepted: [entrega.destinatario.email], rejected: [] }, h)).resultado, 'Sucesso');
  assert.equal((await run('Resultado sucesso', { accepted: [], rejected: [entrega.destinatario.email] }, h)).resultado, 'Falha');
  const r = await run('Resultado falha', { error: 'SEGREDO_DO_PROVEDOR' }, h);
  assert.equal(r.resultado, 'Falha'); assert.ok(!JSON.stringify(r).includes('SEGREDO_DO_PROVEDOR'));
});
test('confirma somente resposta individual aceita; token e estado nao sao inventados', async () => {
  const c = { ...config, entrega, resultado: 'Sucesso' }; const h = { 'Contexto confirmacao': c };
  const ok = await run('Validar confirmacao', { statusCode: 200, body: [{ entregaId: entrega.entregaId, aceito: true }] }, h);
  assert.equal(ok.sucessos, 1); assert.equal(ok.entrega, undefined);
  for (const body of [[], { aceito: true }, [{ entregaId: entrega.entregaId, aceito: false }], [{ entregaId: 'outro', aceito: true }]])
    await assert.rejects(run('Validar confirmacao', { statusCode: 200, body }, h));
});
test('limita trabalho de reservas a 20 chamadas ou 45 segundos por execucao', async () => {
  assert.equal((await run('Contexto reserva', { ...config, reservas: 20 })).continuar, false);
  assert.equal((await run('Contexto reserva', { ...config, inicioMs: now - 45000 })).continuar, false);
});
