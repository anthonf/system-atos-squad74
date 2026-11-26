import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {X509Certificate} from 'node:crypto';

const workflow=JSON.parse(fs.readFileSync(0,'utf8'));
const id='supportatosDistribuicaoLocal';
assert.equal(workflow.active,false);
const ca=new X509Certificate(fs.readFileSync(process.env.NODE_EXTRA_CA_CERTS));
assert.ok(ca.checkHost('host.docker.internal') && Date.parse(ca.validTo)>Date.now());
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,'0');
const db=new DatabaseSync('/home/node/.n8n/database.sqlite',{readOnly:true});
const beforeOthers=JSON.stringify(db.prepare('SELECT * FROM workflow_entity WHERE id<>? ORDER BY id').all(id));
const beforeCredentials=JSON.stringify(db.prepare('SELECT * FROM credentials_entity ORDER BY id').all());
const beforeExecutions=db.prepare('SELECT count(*) n FROM execution_entity').get().n;
let directory;
try {
  const credentials=db.prepare('SELECT id,name,type FROM credentials_entity WHERE name=?').all('SupportAtos local - automacao n8n');
  assert.equal(credentials.length,1);const credential=credentials[0];assert.equal(credential.type,'httpHeaderAuth');
  const projects=db.prepare(`SELECT p.id FROM shared_credentials s JOIN project p ON p.id=s.projectId
    JOIN project_relation r ON r.projectId=p.id JOIN user u ON u.id=r.userId
    WHERE s.credentialsId=? AND p.type='personal' AND u.roleSlug='global:owner'`).all(credential.id);
  assert.equal(projects.length,1);const project=projects[0].id;
  workflow.id=id;
  const config=workflow.nodes.find(n=>n.name==='Configurar');
  config.parameters.assignments.assignments.find(a=>a.name==='apiBaseUrl').value='https://host.docker.internal:7099';
  const http=workflow.nodes.filter(n=>n.type==='n8n-nodes-base.httpRequest');assert.equal(http.length,1);
  http[0].credentials={httpHeaderAuth:{id:credential.id,name:credential.name}};
  workflow.nodes.find(n=>n.type==='n8n-nodes-base.webhook').credentials={httpHeaderAuth:{id:credential.id,name:credential.name}};
  const check=(row,allowPublished=false)=>{
    assert.ok(row);assert.equal(row.name,workflow.name);
    // Validacao de existente aceita publicado; importacao nova exige desativado.
    if(!allowPublished){assert.equal(row.active,0);assert.equal(row.activeVersionId,null);}
    assert.equal(row.isArchived,0);
    for(const field of ['nodes','connections','settings','pinData'])assert.deepEqual(JSON.parse(row[field]??'{}'),workflow[field],`Workflow local editado: ${field}; importacao recusada.`);
    assert.ok(db.prepare('SELECT 1 FROM shared_workflow WHERE workflowId=? AND projectId=?').get(id,project));
  };
  const existing=db.prepare('SELECT * FROM workflow_entity WHERE id=?').get(id);
  assert.ok(db.prepare('SELECT id FROM workflow_entity WHERE name=?').all(workflow.name).every(w=>w.id===id),'Outro ID usa o nome do workflow; revisar.');
  if(existing) {check(existing,true);console.log('Distribuicao ja importada: mesmo ID preservado, sem duplicacao ou nova revisao.');}
  else {
    directory=fs.mkdtempSync('/dev/shm/supportatos-distribuicao-');fs.chmodSync(directory,0o700);
    const input=directory+'/workflow.json';fs.writeFileSync(input,JSON.stringify(workflow),{mode:0o600});
    const imported=spawnSync('n8n',['import:workflow','--input='+input,'--projectId='+project,'--activeState=false'],{encoding:'utf8',timeout:60000});
    assert.equal(imported.status,0,'CLI de importacao falhou.');
    check(db.prepare('SELECT * FROM workflow_entity WHERE id=?').get(id));
    console.log('Workflow de distribuicao importado desativado e sem versao publicada.');
  }
  assert.ok(JSON.stringify(db.prepare('SELECT * FROM workflow_entity WHERE id<>? ORDER BY id').all(id))===beforeOthers,'Outro workflow foi alterado.');
  assert.ok(JSON.stringify(db.prepare('SELECT * FROM credentials_entity ORDER BY id').all())===beforeCredentials,'Credenciais foram alteradas.');
  assert.equal(db.prepare('SELECT count(*) n FROM execution_entity').get().n,beforeExecutions);
  const finalRow=db.prepare('SELECT * FROM workflow_entity WHERE id=?').get(id);
  console.log(JSON.stringify({id,nodes:workflow.nodes.length,active:Boolean(finalRow.active),published:Boolean(finalRow.activeVersionId),intervalMinutes:1,
    apiBaseUrl:'https://host.docker.internal:7099',httpCredentials:1,otherWorkflowsPreserved:true,executionsCreated:0}));
} finally {db.close();if(directory)fs.rmSync(directory,{recursive:true,force:true});}
