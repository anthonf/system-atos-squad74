// Teste somente contra as duas APIs sinteticas fixas; nunca executa o workflow principal.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import https from 'node:https';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const {portal}=JSON.parse(fs.readFileSync(0,'utf8'));
const source=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const local=new DatabaseSync('/home/node/.n8n/database.sqlite',{readOnly:true});
const originalWorkflows=JSON.stringify(local.prepare('SELECT * FROM workflow_entity ORDER BY id').all());
const originalCredentials=JSON.stringify(local.prepare('SELECT * FROM credentials_entity ORDER BY id').all());
const root=fs.mkdtempSync('/dev/shm/supportatos-inatividade-test-');fs.chmodSync(root,0o700);
const env={...process.env,N8N_USER_FOLDER:root+'/engine',N8N_ENCRYPTION_KEY:randomBytes(32).toString('hex'),
  N8N_DIAGNOSTICS_ENABLED:'false',N8N_VERSION_NOTIFICATIONS_ENABLED:'false',N8N_TEMPLATES_ENABLED:'false',N8N_LOG_LEVEL:'info',
  N8N_RUNNERS_BROKER_PORT:'45679'};
let key;
const sanitize=value=>[key,portal,env.N8N_ENCRYPTION_KEY,process.env.N8N_ENCRYPTION_KEY].filter(Boolean)
  .reduce((text,secret)=>text.replaceAll(secret,'[SEGREDO]'),value);
async function cli(args,options={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn('n8n',args,{env:options.local?process.env:env,stdio:['ignore','pipe','pipe']});
    let output='',errors='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>errors+=b);
    const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Timeout CLI n8n.'));},120000);
    child.on('error',()=>{clearTimeout(timer);reject(new Error('CLI nao iniciou.'));});
    child.on('close',code=>{clearTimeout(timer);
      if(code!==0 && !options.expectedFailure)console.log('CLI '+args[0]+': '+sanitize(output+'\n'+errors).slice(-1800));
      resolve({code,output});});
  });
}
async function api(port,body,value=key) {
  assert.ok([37177,37178].includes(port));
  return new Promise((resolve,reject)=>{
    const req=https.request({hostname:'host.docker.internal',port,path:'/api/automacao/inatividade-cliente/execucoes',
      method:'POST',timeout:10000,headers:{'content-type':'application/json',...(value===null?{}:{'X-Api-Key':value})}},res=>{
      const authorized=res.socket.authorized;let text='';res.on('data',b=>text+=b);
      res.on('end',()=>{try{resolve({status:res.statusCode,authorized,body:JSON.parse(text)});}catch{reject(new Error('Resposta invalida.'));}});
      res.on('error',reject);
    });req.on('error',()=>reject(new Error('Falha HTTPS na API sintetica.')));
    req.on('timeout',()=>req.destroy());req.end(JSON.stringify(body));
  });
}
function execution(output) {
  for(let i=output.indexOf('{');i>=0;i=output.indexOf('{',i+1)) {
    let depth=0,quoted=false,escaped=false;
    for(let j=i;j<output.length;j++) {
      const char=output[j];
      if(quoted) {if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
      if(char==='"')quoted=true;
      else if(char==='{')depth++;
      else if(char==='}' && --depth===0) {
        try {const parsed=JSON.parse(output.slice(i,j+1));if(parsed.data?.resultData || parsed.resultData)return parsed;}catch{}
        break;
      }
    }
  }
  throw new Error('Saida JSON da execucao nao encontrada.');
}
try {
  const credential=local.prepare('SELECT id FROM credentials_entity WHERE name=?').get('SupportAtos local - automacao n8n');assert.ok(credential);
  const credentialFile=root+'/credential.json';
  assert.equal((await cli(['export:credentials','--id='+credential.id,'--decrypted','--output='+credentialFile],{local:true})).code,0);
  const exported=JSON.parse(fs.readFileSync(credentialFile,'utf8'));assert.equal(exported.length,1);
  assert.ok(exported[0].type==='httpHeaderAuth' && exported[0].data.name==='X-Api-Key');key=exported[0].data.value;
  const disabled=await api(37177,{depoisId:0,tamanho:1});
  assert.ok(disabled.authorized && disabled.status===200);
  assert.deepEqual(disabled.body,{habilitada:false,avaliados:0,proximoId:0,fechados:0});
  for(const [value,status]of [[null,401],[randomBytes(32).toString('base64url'),401],[portal,403]]) {
    const r=await api(37178,{depoisId:0,tamanho:1},value);assert.ok(r.authorized && r.status===status);
  }
  for(const body of [{depoisId:-1},{tamanho:1001},{prazoMinutos:1}])assert.equal((await api(37178,body)).status,400);
  console.log('API real: HTTPS confiavel; desabilitada sem efeito; chaves ausente/invalida 401, portal 403; contrato invalido 400.');
  assert.equal((await cli(['import:credentials','--input='+credentialFile])).code,0);
  const flow=structuredClone(source);flow.id='inatividadeIsolatedEngine';
  flow.nodes.find(n=>n.name==='Executar inatividade').credentials={httpHeaderAuth:{id:credential.id,name:'Teste isolado da credencial existente'}};
  const assignments=flow.nodes.find(n=>n.name==='Configurar').parameters.assignments.assignments;
  assignments.find(a=>a.name==='tamanho').value=1;
  const input=root+'/workflow.json';
  async function execute(port,expectFailure=false) {
    assignments.find(a=>a.name==='apiBaseUrl').value='https://host.docker.internal:'+port;
    fs.writeFileSync(input,JSON.stringify(flow),{mode:0o600});
    assert.equal((await cli(['import:workflow','--input='+input,'--activeState=false'])).code,0);
    const result=await cli(['execute','--id='+flow.id,'--rawOutput'],{expectedFailure:expectFailure});
    if(expectFailure) {assert.notEqual(result.code,0,'HTTP 401 deve interromper o workflow.');return;}
    assert.equal(result.code,0,'Execucao do workflow isolado falhou; saida suprimida.');
    const data=execution(result.output);
    const runData=data.data?.resultData?.runData ?? data.resultData?.runData;
    assert.ok(runData,'RunData ausente.');
    return {summary:runData.Resumo.at(-1).data.main[0][0].json,lots:runData['Executar inatividade'].length};
  }
  const off=await execute(37177);assert.equal(off.summary.habilitada,false);assert.equal(off.summary.fechados,0);assert.equal(off.lots,1);
  const enabled=await execute(37178);assert.equal(enabled.summary.avaliados,2);assert.equal(enabled.summary.fechados,1);assert.equal(enabled.lots,3);
  const repeat=await execute(37178);assert.equal(repeat.summary.fechados,0);
  const invalidId='inatividadeInvalidAuth';
  fs.writeFileSync(credentialFile,JSON.stringify([{id:invalidId,name:'Chave sintetica invalida',type:'httpHeaderAuth',
    data:{name:'X-Api-Key',value:randomBytes(32).toString('base64url')}}]),{mode:0o600});
  assert.equal((await cli(['import:credentials','--input='+credentialFile])).code,0);
  flow.nodes.find(n=>n.name==='Executar inatividade').credentials={httpHeaderAuth:{id:invalidId,name:'Chave sintetica invalida'}};
  await execute(37178,true);
  console.log('Motor n8n real: politica desabilitada encerra sem acao; 3 paginas com lote=1, inclusive pagina com fechados=0; 1 fechamento sintetico; reexecucao sem duplicacao.');
  console.log('Motor n8n real: HTTP 401 interrompe a execucao, sem continuar o processamento.');
  assert.ok(JSON.stringify(local.prepare('SELECT * FROM workflow_entity ORDER BY id').all())===originalWorkflows);
  assert.ok(JSON.stringify(local.prepare('SELECT * FROM credentials_entity ORDER BY id').all())===originalCredentials);
  console.log('Instancia principal: workflows e credenciais intactos; execucoes restritas ao SQLite temporario em memoria.');
} catch(error) {
  console.log('Falha no teste isolado de inatividade; detalhes sensiveis foram suprimidos.');
  let message=String(error.message);
  for(const secret of [key,portal,env.N8N_ENCRYPTION_KEY].filter(Boolean))message=message.replaceAll(secret,'[SEGREDO]');
  console.log(message.slice(0,600));
  process.exitCode=1;
} finally {local.close();fs.rmSync(root,{recursive:true,force:true});}
