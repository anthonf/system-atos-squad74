import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildWorkflow} from '../scripts/setup/build-distribuicao-workflow.mjs';
const w=buildWorkflow();
const code=name=>w.nodes.find(n=>n.name===name).parameters.jsCode;
const run=(name,input,context)=>vm.runInNewContext('(function(){'+code(name)+'})()',{$input:{first:()=>({json:input})},$:()=>({item:{json:context}})});
test('JSON sincronizado, webhook autenticado e recuperação periódica',()=>{
  assert.deepEqual(JSON.parse(readFileSync(new URL('../workflows/distribuicao/supportatos-distribuicao.workflow.json',import.meta.url))),w);
  assert.equal(w.active,false);
  assert.equal(w.nodes.find(n=>n.type.endsWith('.webhook')).parameters.authentication,'headerAuth');
  assert.equal(w.nodes.find(n=>n.type.endsWith('.scheduleTrigger')).parameters.rule.interval[0].minutesInterval,1);
  const http=w.nodes.find(n=>n.type.endsWith('.httpRequest'));
  assert.equal(http.parameters.genericAuthType,'httpHeaderAuth');assert.equal(http.maxTries,3);
  assert.equal(http.parameters.options.redirect.redirect.followRedirects,false);
});
test('Evento, repetição e recuperação apenas orquestram o backend',()=>{
  const input={apiBaseUrl:'https://localhost:7099',body:{evento:'chamado.criado',codigoPublico:'SA-123'}};
  const c=run('Preparar',input)[0].json;
  assert.equal(c.codigoPublico,'SA-123');
  for(const resultado of ['Atribuido','JaAtribuido','NaFila','Encerrado'])
    assert.equal(run('Validar resposta',{statusCode:200,body:{codigoPublico:'SA-123',id:1,agenteId:resultado==='NaFila'?null:2,resultado}},c)[0].json.continuar,false);
  const recovery=run('Preparar',{apiBaseUrl:input.apiBaseUrl})[0].json;
  const next=run('Validar resposta',{statusCode:200,body:{avaliados:100,proximoId:123}},recovery)[0].json;
  assert.equal(next.continuar,true);assert.equal(next.depoisId,123);
  assert.equal(run('Validar resposta',{statusCode:200,body:{avaliados:0,proximoId:123}},next)[0].json.continuar,false);
  assert.throws(()=>run('Validar resposta',{statusCode:200,body:{avaliados:1,proximoId:123}},next),/RF03_CURSOR/);
  assert.throws(()=>run('Preparar',{...input,body:{evento:'chamado.atualizado'}}),/RF03_EVENTO/);
  assert.throws(()=>run('Validar resposta',{statusCode:503},c),/RF03_RESPOSTA/);
});
