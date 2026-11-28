import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Fonte versionada do JSON. Nenhum segredo, ambiente ou dependencia npm e necessario para gerar.
const scripts = {
  'Validar configuracao': `
const c = $input.first().json;
for (const key of ['apiBaseUrl', 'portalBaseUrl']) {
  // Subconjunto intencional de URL: sandbox Code nao expoe URL e nao exige modulos externos.
  const u = typeof c[key] === 'string' && /^(https?):\\/\\/([a-z0-9.-]+)(?::([0-9]{1,5}))?(\\/[a-z0-9/_~.%-]*)?$/i.exec(c[key]);
  if (!u || u[2].toLowerCase().endsWith('.invalid') || u[2].endsWith('.') ||
      (u[3] && (Number(u[3]) < 1 || Number(u[3]) > 65535)) ||
      (u[1].toLowerCase() !== 'https' && !['localhost', '127.0.0.1'].includes(u[2].toLowerCase())))
    throw new Error('RF09_CONFIGURACAO_URL');
  c[key] = c[key].replace(/\\/$/, '');
}
if (!/^[^\\s@<>,;]+@[^\\s@<>,;]+\\.[^\\s@<>,;]+$/.test(c.remetente)) throw new Error('RF09_REMETENTE');
return [{json: {...c, inicioMs: Date.now(), depoisId: 0, reservas: 0, sucessos: 0, falhas: 0}, pairedItem: 0}];`,
  'Contexto avaliacao': `return [{json: $input.first().json, pairedItem: 0}];`,
  'Validar avaliacao': `
const c = $('Contexto avaliacao').item.json;
const r = $input.first().json;
const b = r.body;
if (r.statusCode !== 200 || !b || !Number.isInteger(b.avaliados) || b.avaliados < 0 || b.avaliados > 1000 ||
    !Number.isInteger(b.proximoId) || b.proximoId < c.depoisId ||
    (b.avaliados > 0 && b.proximoId <= c.depoisId) || !Number.isInteger(b.alertasCriados) || b.alertasCriados < 0)
  throw new Error('RF09_RESPOSTA_AVALIACAO');
return [{json: {...c, depoisId: b.proximoId, continuar: b.avaliados > 0}, pairedItem: 0}];`,
  'Contexto reserva': `
const c = $input.first().json;
return [{json: {...c, continuar: c.reservas < 20 && Date.now() - c.inicioMs < 45000}, pairedItem: 0}];`,
  'Validar reserva': `
const c = $('Contexto reserva').item.json;
const r = $input.first().json; const b = r.body;
if (r.statusCode !== 200 || !b || !Array.isArray(b.entregas) || b.entregas.length > 1 ||
    !Number.isInteger(b.processadas) || b.processadas < 0 || b.processadas > 1 ||
    !Number.isInteger(b.canceladas) || b.canceladas < 0 || b.canceladas > 1 ||
    b.entregas.length + b.canceladas !== b.processadas) throw new Error('RF09_RESPOSTA_RESERVA');
if (b.entregas.some(e => !e || e.canal !== 'Email')) throw new Error('RF09_CANAL_INVALIDO');
return [{json: {...c, reservas: c.reservas + 1, continuar: b.processadas > 0,
  temEntrega: b.entregas.length === 1, entrega: b.entregas[0] ?? null}, pairedItem: 0}];`,
  'Preparar email': `
const c = $input.first().json; const e = c.entrega;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (!e || !uuid.test(e.entregaId) || !uuid.test(e.tokenReserva) ||
    typeof e.codigoPublico !== 'string' || !e.codigoPublico || e.codigoPublico.length > 80 || /[\\r\\n]/.test(e.codigoPublico) ||
    !['Resposta', 'Resolucao'].includes(e.dimensao) || !['Preventivo', 'Estouro'].includes(e.nivel) ||
    !Number.isFinite(Date.parse(e.prazo)) || !Number.isInteger(e.destinatario?.id) || e.destinatario.id <= 0)
  throw new Error('RF09_ENTREGA_INVALIDA');
// Esta comparacao e exclusivamente da reserva tecnica, nunca do prazo de SLA.
if (!Number.isFinite(Date.parse(e.reservadaAte)) || Date.parse(e.reservadaAte) - Date.now() < 60000)
  throw new Error('RF09_RESERVA_SEM_TEMPO');
const email = e.destinatario.email;
const enviar = typeof email === 'string' && /^[^\\s@<>,;]+@[^\\s@<>,;]+\\.[^\\s@<>,;]+$/.test(email);
const dimensao = e.dimensao === 'Resposta' ? 'resposta' : 'resolução';
const nivel = e.nivel === 'Preventivo' ? 'proximidade do vencimento' : 'estouro de prazo';
const link = c.portalBaseUrl + '/chamados/' + encodeURIComponent(e.codigoPublico);
const assunto = 'SupportAtos | SLA de ' + dimensao + ': ' + nivel + ' | ' + e.codigoPublico;
const mensagem = 'Olá,\\n\\nO SupportAtos registrou um alerta de ' + nivel + ' do SLA de ' + dimensao +
  ' para o chamado ' + e.codigoPublico + '.\\n\\nPrazo (UTC): ' + new Date(e.prazo).toISOString() +
  '\\nAcesse o chamado: ' + link + '\\n\\nConsulte no painel a situação atual do atendimento.';
return [{json: {...c, enviar, assunto, mensagem}, pairedItem: 0}];`,
  'Resultado sucesso': `
const c = $('Preparar email').item.json; const r = $input.first().json;
const email = c.entrega.destinatario.email.toLowerCase();
const aceito = Array.isArray(r.accepted) && r.accepted.some(v => typeof v === 'string' && v.toLowerCase() === email)
  && (!Array.isArray(r.rejected) || r.rejected.length === 0);
return [{json: {...c, resultado: aceito ? 'Sucesso' : 'Falha'}, pairedItem: 0}];`,
  'Resultado falha': `
// Nao propagar nem registrar a mensagem do provedor, que pode conter dados pessoais.
const c = $('Preparar email').item.json;
return [{json: {...c, resultado: 'Falha'}, pairedItem: 0}];`,
  'Contexto confirmacao': `return [{json: $input.first().json, pairedItem: 0}];`,
  'Validar confirmacao': `
const c = $('Contexto confirmacao').item.json; const r = $input.first().json;
// Full response conserva o array dentro de body; HTTP 200 sozinho nao atesta o resultado.
if (r.statusCode !== 200 || !Array.isArray(r.body) || r.body.length !== 1 ||
    r.body[0].entregaId !== c.entrega.entregaId || r.body[0].aceito !== true)
  throw new Error('RF09_CONFIRMACAO_NAO_ACEITA');
const {entrega, assunto, mensagem, enviar, resultado, ...estado} = c;
return [{json: {...estado, sucessos: c.sucessos + (resultado === 'Sucesso' ? 1 : 0),
  falhas: c.falhas + (resultado === 'Falha' ? 1 : 0)}, pairedItem: 0}];`,
  'Resumo': `
const c = $input.first().json;
return [{json: {reservas: c.reservas, sucessos: c.sucessos, falhas: c.falhas}, pairedItem: 0}];`,
};

export function buildWorkflow() {
  const nodes = []; const connections = {};
  const add = (name, type, typeVersion, parameters, position, extra = {}) => {
    nodes.push({ id: 'rf09-' + nodes.length, name, type: 'n8n-nodes-base.' + type, typeVersion, position, parameters, ...extra });
  };
  const code = (name, x, y) => add(name, 'code', 2, { jsCode: scripts[name].trim() }, [x, y]);
  const condition = (name, property, x, y) => add(name, 'if', 2.2, {
    conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [{ id: name, leftValue: '={{ $json.' + property + ' }}', rightValue: '',
        operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' },
  }, [x, y]);
  const http = (name, route, body, x, y, retry) => add(name, 'httpRequest', 4.2, {
    method: 'POST', url: '={{ $json.apiBaseUrl + "' + route + '" }}',
    authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
    sendBody: true, specifyBody: 'json', jsonBody: body,
    options: { timeout: 10000, redirect: { redirect: { followRedirects: false } },
      response: { response: { fullResponse: true, responseFormat: 'json' } } },
  }, [x, y], { retryOnFail: retry, maxTries: 3, waitBetweenTries: 1000, notes: 'Selecionar a credencial Header Auth: X-Api-Key, escopo automacao. Nunca colocar a chave no JSON.' });
  const link = (from, to, output = 0) => {
    connections[from] ??= { main: [] };
    connections[from].main[output] ??= [];
    connections[from].main[output].push({ node: to, type: 'main', index: 0 });
  };
  add('A cada minuto', 'scheduleTrigger', 1.2, { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }, [0, 0]);
  add('Execucao controlada', 'manualTrigger', 1, {}, [0, 180]);
  add('Configurar', 'set', 3.4, { assignments: { assignments: [
    { id: 'api', name: 'apiBaseUrl', value: 'https://supportatos-api.example.invalid', type: 'string' },
    { id: 'portal', name: 'portalBaseUrl', value: 'https://supportatos.example.invalid', type: 'string' },
    { id: 'sender', name: 'remetente', value: 'suporte@example.invalid', type: 'string' },
  ] }, options: {} }, [220, 80]);
  code('Validar configuracao', 440, 80);
  code('Contexto avaliacao', 660, 80);
  http('Avaliar SLA', '/api/automacao/sla/avaliacoes', '={{ { depoisId: $json.depoisId, tamanho: 1000 } }}', 880, 80, true);
  code('Validar avaliacao', 1100, 80);
  condition('Mais chamados?', 'continuar', 1320, 80);
  code('Contexto reserva', 1540, 240);
  condition('Dentro do limite?', 'continuar', 1760, 240);
  http('Reservar Email', '/api/automacao/sla/entregas/reservas', '={{ { canal: "Email", limite: 1 } }}', 1980, 200, false);
  code('Validar reserva', 2200, 200);
  condition('Tem entrega?', 'temEntrega', 2420, 200);
  condition('Foram processadas?', 'continuar', 2420, 500);
  code('Preparar email', 2640, 120);
  condition('Destinatario valido?', 'enviar', 2860, 120);
  add('Enviar SMTP', 'emailSend', 2.1, { operation: 'send', fromEmail: '={{ $json.remetente }}',
    toEmail: '={{ $json.entrega.destinatario.email }}', subject: '={{ $json.assunto }}',
    emailFormat: 'text', text: '={{ $json.mensagem }}', options: { appendAttribution: false } },
    [3080, 20], { retryOnFail: false, onError: 'continueErrorOutput', notes: 'Selecionar credencial SMTP. Sem CC/BCC e sem retry de envio pelo n8n.' });
  code('Resultado sucesso', 3300, 20);
  code('Resultado falha', 3300, 240);
  code('Contexto confirmacao', 3520, 120);
  http('Confirmar resultado', '/api/automacao/sla/entregas/resultados',
    '={{ { resultados: [{ entregaId: $json.entrega.entregaId, tokenReserva: $json.entrega.tokenReserva, resultado: $json.resultado }] } }}', 3740, 120, true);
  code('Validar confirmacao', 3960, 120);
  code('Resumo', 4180, 500);
  link('A cada minuto', 'Configurar'); link('Execucao controlada', 'Configurar');
  link('Configurar', 'Validar configuracao'); link('Validar configuracao', 'Contexto avaliacao');
  link('Contexto avaliacao', 'Avaliar SLA'); link('Avaliar SLA', 'Validar avaliacao'); link('Validar avaliacao', 'Mais chamados?');
  link('Mais chamados?', 'Contexto avaliacao'); link('Mais chamados?', 'Contexto reserva', 1);
  link('Contexto reserva', 'Dentro do limite?'); link('Dentro do limite?', 'Reservar Email'); link('Dentro do limite?', 'Resumo', 1);
  link('Reservar Email', 'Validar reserva'); link('Validar reserva', 'Tem entrega?');
  link('Tem entrega?', 'Preparar email'); link('Tem entrega?', 'Foram processadas?', 1);
  link('Foram processadas?', 'Contexto reserva'); link('Foram processadas?', 'Resumo', 1);
  link('Preparar email', 'Destinatario valido?'); link('Destinatario valido?', 'Enviar SMTP'); link('Destinatario valido?', 'Resultado falha', 1);
  link('Enviar SMTP', 'Resultado sucesso'); link('Enviar SMTP', 'Resultado falha', 1);
  link('Resultado sucesso', 'Contexto confirmacao'); link('Resultado falha', 'Contexto confirmacao');
  link('Contexto confirmacao', 'Confirmar resultado'); link('Confirmar resultado', 'Validar confirmacao');
  link('Validar confirmacao', 'Contexto reserva');
  return { name: 'SupportAtos RF09 - SLA Email', active: false, nodes, connections, pinData: {},
    settings: { executionOrder: 'v1', timezone: 'America/Sao_Paulo', executionTimeout: 120,
      saveExecutionProgress: false, saveManualExecutions: false, saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' } };
}

const target = new URL('../../workflows/sla/supportatos-sla-email.workflow.json', import.meta.url);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const json = JSON.stringify(buildWorkflow(), null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if ((await readFile(target, 'utf8')).replace(/\r\n/g, '\n') !== json) throw new Error('Workflow divergente: execute node integrations/n8n/scripts/setup/build-sla-workflow.mjs');
  } else await writeFile(target, json);
}
