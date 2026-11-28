import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
export function buildWorkflow() {
  const nodes=[];
  const add=(name,type,version,parameters,position,extra={})=>nodes.push({id:'rf03-'+nodes.length,name,type:'n8n-nodes-base.'+type,typeVersion:version,parameters,position,...extra});
  add('Chamado criado','webhook',2,{httpMethod:'POST',path:'supportatos-rf03',authentication:'headerAuth',responseMode:'onReceived',options:{}},[0,0],{webhookId:'supportatos-rf03'});
  add('Recuperar a cada minuto','scheduleTrigger',1.2,{rule:{interval:[{field:'minutes',minutesInterval:1}]}},[0,180]);
  add('Execucao controlada','manualTrigger',1,{},[0,360]);
  add('Configurar','set',3.4,{includeOtherFields:true,assignments:{assignments:[{id:'api',name:'apiBaseUrl',value:'https://supportatos-api.example.invalid',type:'string'}]},options:{}},[230,100]);
  add('Preparar','code',2,{jsCode:String.raw`const c=$input.first().json;
if(typeof c.apiBaseUrl!=='string' || !/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(\/[a-z0-9/_~.%-]*)?$/i.test(c.apiBaseUrl) || c.apiBaseUrl.includes('.invalid')) throw new Error('RF03_URL_HTTPS');
let codigo=null;
if(c.body!==undefined) {
  if(c.body?.evento!=='chamado.criado' || typeof c.body.codigoPublico!=='string' || !/^SA-[A-Za-z0-9-]{1,17}$/.test(c.body.codigoPublico)) throw new Error('RF03_EVENTO');
  codigo=c.body.codigoPublico;
}
return [{json:{apiBaseUrl:c.apiBaseUrl.replace(/\/$/,''),codigoPublico:codigo,depoisId:0},pairedItem:0}];`},[460,100]);
  add('Contexto','code',2,{jsCode:'return [{json:$input.first().json,pairedItem:0}];'},[690,100]);
  add('Executar distribuicao','httpRequest',4.2,{
    method:'POST',url:'={{ $json.apiBaseUrl + "/api/automacao/distribuicao/" + ($json.codigoPublico ? "chamados/" + $json.codigoPublico : "recuperacoes") }}',
    authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendBody:true,specifyBody:'json',
    jsonBody:'={{ $json.codigoPublico ? {} : { depoisId: $json.depoisId, tamanho: 100 } }}',
    options:{timeout:30000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,responseFormat:'json'}}},
  },[920,100],{retryOnFail:true,maxTries:3,waitBetweenTries:1000,onError:'stopWorkflow',notes:'Backend decide elegibilidade/carga e persiste sob lock. Repetir é seguro. Selecionar Header Auth de automacao.'});
  add('Validar resposta','code',2,{jsCode:`const c=$('Contexto').item.json;
const r=$input.first().json,b=r.body;
if(r.statusCode!==200 || !b) throw new Error('RF03_RESPOSTA');
if(c.codigoPublico) {
  if(b.codigoPublico!==c.codigoPublico || !['Atribuido','JaAtribuido','NaFila','Encerrado'].includes(b.resultado) ||
    !Number.isInteger(b.id) || b.id<1 || (b.agenteId!==null && (!Number.isInteger(b.agenteId) || b.agenteId<1))) throw new Error('RF03_ATRIBUICAO');
  return [{json:{continuar:false,resultado:b.resultado},pairedItem:0}];
}
if(!Number.isInteger(b.avaliados) || b.avaliados<0 || b.avaliados>100 || !Number.isInteger(b.proximoId) || b.proximoId>2147483647 ||
  (b.avaliados>0 ? b.proximoId<=c.depoisId : b.proximoId!==c.depoisId)) throw new Error('RF03_CURSOR');
return [{json:{...c,depoisId:b.proximoId,continuar:b.avaliados>0},pairedItem:0}];`},[1150,100]);
  add('Mais pendentes?','if',2.2,{conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},conditions:[{id:'mais',leftValue:'={{ $json.continuar }}',rightValue:'',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'}},[1380,100]);
  const connections={};
  const link=(from,to,out=0)=>{connections[from]??={main:[]};connections[from].main[out]??=[];connections[from].main[out].push({node:to,type:'main',index:0});};
  for(const t of ['Chamado criado','Recuperar a cada minuto','Execucao controlada'])link(t,'Configurar');
  link('Configurar','Preparar');link('Preparar','Contexto');link('Contexto','Executar distribuicao');link('Executar distribuicao','Validar resposta');link('Validar resposta','Mais pendentes?');link('Mais pendentes?','Contexto');
  return {name:'SupportAtos - Distribuicao automatica RF03',active:false,nodes,connections,pinData:{},settings:{executionOrder:'v1',timezone:'America/Sao_Paulo',executionTimeout:300,saveExecutionProgress:false,saveManualExecutions:false,saveDataSuccessExecution:'none',saveDataErrorExecution:'none'}};
}
const target=new URL('../../workflows/distribuicao/supportatos-distribuicao.workflow.json',import.meta.url);
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const json=JSON.stringify(buildWorkflow(),null,2)+'\n';
  if(process.argv.includes('--check')) {if((await readFile(target,'utf8')).replace(/\r\n/g,'\n')!==json) throw new Error('RF03 JSON divergente');}
  else await writeFile(target,json);
}
