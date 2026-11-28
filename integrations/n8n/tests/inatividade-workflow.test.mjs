import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {buildWorkflow} from '../scripts/setup/build-inatividade-workflow.mjs';
const flow=buildWorkflow();
const node=name=>flow.nodes.find(n=>n.name===name);
const context={apiBaseUrl:'https://host.docker.internal:7099',tamanho:200,depoisId:0,lotes:0,totalAvaliados:0,totalFechados:0};
// Os Code nodes usam return no corpo; reproduzimos a funcao do executor.
const code=(name,json,previous=context)=>vm.runInNewContext('(function(){'+node(name).parameters.jsCode+'})()',{
  $input:{first:()=>({json})},$:()=>({item:{json:previous}}),
})[0].json;
test('JSON reproduzivel, desativado, sem segredos ou dados de execucao',async()=>{
  assert.equal((await readFile(new URL('../workflows/inatividade/supportatos-inatividade-cliente.workflow.json',import.meta.url),'utf8')).replace(/\r\n/g,'\n'),JSON.stringify(flow,null,2)+'\n');
  assert.equal(flow.active,false);assert.deepEqual(flow.pinData,{});
  assert.ok(flow.nodes.every(n=>!n.credentials));
  assert.equal(flow.settings.saveDataSuccessExecution,'none');assert.equal(flow.settings.saveDataErrorExecution,'none');
  assert.equal(flow.settings.saveManualExecutions,false);
});
test('gatilhos de 15 minutos e manual; grafo completo',()=>{
  assert.equal(node('A cada 15 minutos').parameters.rule.interval[0].minutesInterval,15);
  assert.equal(node('Execucao controlada').type,'n8n-nodes-base.manualTrigger');
  assert.equal(new Set(flow.nodes.map(n=>n.id)).size,flow.nodes.length);
  for(const [name,c]of Object.entries(flow.connections)) {assert.ok(node(name));for(const edges of c.main)for(const e of edges??[])assert.ok(node(e.node));}
});
test('contrato HTTP corresponde ao controller; POST sem prazo ou regras',async()=>{
  const controller=await readFile(new URL('../../../src/backend/src/SupportAtos.Api/Controllers/AutomacaoInatividadeClienteController.cs',import.meta.url),'utf8');
  assert.match(controller,/PolicyAutomacao/);assert.match(controller,/HttpPost\("execucoes"\)/);
  const http=node('Executar inatividade');assert.match(http.parameters.url,/api\/automacao\/inatividade-cliente\/execucoes/);
  assert.equal(http.parameters.method,'POST');assert.equal(http.parameters.genericAuthType,'httpHeaderAuth');
  assert.equal(http.retryOnFail,false);assert.equal(http.onError,'stopWorkflow');assert.equal(http.parameters.options.timeout,10000);
  assert.equal(http.parameters.options.redirect.redirect.followRedirects,false);
  assert.equal(http.parameters.options.response.response.fullResponse,true);
  assert.equal(http.parameters.options.response.response.neverError,undefined);
  assert.equal(http.parameters.jsonBody,'={{ { depoisId: $json.depoisId, tamanho: $json.tamanho } }}');
  assert.doesNotMatch(JSON.stringify(flow),/PrazoMinutos|4320|AguardandoDesde|MudarStatus|AguardandoCliente|Date\.now|emailSend/);
});
test('HTTPS obrigatorio e URLs inseguras recusadas',()=>{
  for(const url of ['http://localhost:7099','https://api.example.invalid','https://user:secret@host','https://host/?key=x','https://host:65536'])
    assert.throws(()=>code('Validar configuracao',{...context,apiBaseUrl:url}));
  const c=code('Validar configuracao',{...context,depoisId:900});assert.equal(c.depoisId,0);
});
test('limites do lote respeitam contrato',()=>{
  for(const tamanho of [0,1001,1.5,'200'])assert.throws(()=>code('Validar configuracao',{...context,tamanho}));
  for(const tamanho of [1,200,1000])assert.equal(code('Validar configuracao',{...context,tamanho}).tamanho,tamanho);
});
test('continua com avaliados positivos mesmo sem fechamentos',()=>{
  const result=code('Validar lote',{statusCode:200,body:{habilitada:true,avaliados:1,proximoId:5,fechados:0}});
  assert.equal(result.continuar,true);assert.equal(result.depoisId,5);assert.equal(result.totalFechados,0);
});
test('encerra quando desabilitada ou lote vazio',()=>{
  for(const habilitada of [true,false])assert.equal(code('Validar lote',{statusCode:200,body:{habilitada,avaliados:0,proximoId:0,fechados:0}}).continuar,false);
});
test('rejeita cursor sem progresso, contagens invalidas e HTTP inesperado',()=>{
  const good={habilitada:true,avaliados:1,proximoId:2,fechados:1};
  for(const patch of [{proximoId:0},{proximoId:-1},{proximoId:2147483648},{avaliados:201},{fechados:2},{fechados:-1},{habilitada:false},{habilitada:'true'}])
    assert.throws(()=>code('Validar lote',{statusCode:200,body:{...good,...patch}}));
  for(const statusCode of [400,401,403,429,500,503])assert.throws(()=>code('Validar lote',{statusCode,body:good}));
});
test('resumo expoe somente contadores',()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(code('Resumo',{...context,habilitada:true,totalAvaliados:3,totalFechados:1}))),{
    habilitada:true,lotes:0,avaliados:3,fechados:1,
  });
});
