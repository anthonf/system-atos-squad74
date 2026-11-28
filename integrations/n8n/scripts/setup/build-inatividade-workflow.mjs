import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export function buildWorkflow() {
  const nodes=[];
  const add=(name,type,typeVersion,parameters,position,extra={})=>nodes.push({
    id:'inatividade-'+nodes.length,name,type:'n8n-nodes-base.'+type,typeVersion,position,parameters,...extra,
  });
  add('A cada 15 minutos','scheduleTrigger',1.2,{rule:{interval:[{field:'minutes',minutesInterval:15}]}},[0,0]);
  add('Execucao controlada','manualTrigger',1,{},[0,180]);
  add('Configurar','set',3.4,{assignments:{assignments:[
    {id:'api',name:'apiBaseUrl',value:'https://supportatos-api.example.invalid',type:'string'},
    {id:'lote',name:'tamanho',value:200,type:'number'},
  ]},options:{}},[220,80]);
  add('Validar configuracao','code',2,{jsCode:String.raw`const c = $input.first().json;
const u = typeof c.apiBaseUrl === 'string' && /^https:\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?(\/[a-z0-9/_~.%-]*)?$/i.exec(c.apiBaseUrl);
if (!u || u[1].toLowerCase().endsWith('.invalid') || u[1].endsWith('.') ||
    (u[2] && (Number(u[2]) < 1 || Number(u[2]) > 65535))) throw new Error('INATIVIDADE_URL_HTTPS');
if (!Number.isInteger(c.tamanho) || c.tamanho < 1 || c.tamanho > 1000) throw new Error('INATIVIDADE_LOTE');
return [{json:{apiBaseUrl:c.apiBaseUrl.replace(/\/$/,''),tamanho:c.tamanho,depoisId:0,lotes:0,totalAvaliados:0,totalFechados:0},pairedItem:0}];`},[440,80]);
  add('Contexto lote','code',2,{jsCode:'return [{json:$input.first().json,pairedItem:0}];'},[660,80]);
  add('Executar inatividade','httpRequest',4.2,{
    method:'POST',url:'={{ $json.apiBaseUrl + "/api/automacao/inatividade-cliente/execucoes" }}',
    authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',
    sendBody:true,specifyBody:'json',jsonBody:'={{ { depoisId: $json.depoisId, tamanho: $json.tamanho } }}',
    options:{timeout:10000,redirect:{redirect:{followRedirects:false}},
      response:{response:{fullResponse:true,responseFormat:'json'}}},
  },[880,80],{retryOnFail:false,onError:'stopWorkflow',
    notes:'Selecionar Header Auth X-Api-Key de escopo automacao. Falhas interrompem; proxima varredura recomeca em zero. A politica pertence somente ao backend.'});
  add('Validar lote','code',2,{jsCode:`const c = $('Contexto lote').item.json;
const r = $input.first().json;
const b = r.body;
if (r.statusCode !== 200 || !b || typeof b.habilitada !== 'boolean' ||
    !Number.isInteger(b.avaliados) || b.avaliados < 0 || b.avaliados > c.tamanho ||
    !Number.isInteger(b.fechados) || b.fechados < 0 || b.fechados > b.avaliados ||
    !Number.isInteger(b.proximoId) || b.proximoId < c.depoisId || b.proximoId > 2147483647 ||
    (b.avaliados > 0 && b.proximoId <= c.depoisId) ||
    (b.avaliados === 0 && b.proximoId !== c.depoisId) ||
    (!b.habilitada && (b.avaliados !== 0 || b.fechados !== 0))) throw new Error('INATIVIDADE_CONTRATO');
return [{json:{...c,habilitada:b.habilitada,depoisId:b.proximoId,lotes:c.lotes+1,
  totalAvaliados:c.totalAvaliados+b.avaliados,totalFechados:c.totalFechados+b.fechados,
  continuar:b.habilitada && b.avaliados > 0},pairedItem:0}];`},[1100,80]);
  add('Mais lotes?','if',2.2,{conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},
    conditions:[{id:'continuar',leftValue:'={{ $json.continuar }}',rightValue:'',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'}},[1320,80]);
  add('Resumo','code',2,{jsCode:`const c = $input.first().json;
return [{json:{habilitada:c.habilitada,lotes:c.lotes,avaliados:c.totalAvaliados,fechados:c.totalFechados},pairedItem:0}];`},[1540,200]);
  const connections={};
  const link=(from,to,output=0)=>{connections[from]??={main:[]};connections[from].main[output]??=[];connections[from].main[output].push({node:to,type:'main',index:0});};
  link('A cada 15 minutos','Configurar');link('Execucao controlada','Configurar');link('Configurar','Validar configuracao');
  link('Validar configuracao','Contexto lote');link('Contexto lote','Executar inatividade');link('Executar inatividade','Validar lote');
  link('Validar lote','Mais lotes?');link('Mais lotes?','Contexto lote');link('Mais lotes?','Resumo',1);
  return {name:'SupportAtos - Inatividade do cliente',active:false,nodes,connections,pinData:{},settings:{
    executionOrder:'v1',timezone:'America/Maceio',executionTimeout:120,saveExecutionProgress:false,
    saveManualExecutions:false,saveDataSuccessExecution:'none',saveDataErrorExecution:'none',
  }};
}
const target=new URL('../../workflows/inatividade/supportatos-inatividade-cliente.workflow.json',import.meta.url);
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const json=JSON.stringify(buildWorkflow(),null,2)+'\n';
  if(process.argv.includes('--check')) {
    if((await readFile(target,'utf8')).replace(/\r\n/g,'\n')!==json) throw new Error('Workflow de inatividade divergente do gerador.');
  } else await writeFile(target,json);
}
