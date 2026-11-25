// Executar no container n8n; recebe apenas o JSON publico do workflow por stdin.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { X509Certificate } from 'node:crypto';

const workflowId = 'supportatosSlaEmailLocal';
const credentialName = 'SupportAtos local - automacao n8n';
const source = JSON.parse(fs.readFileSync(0, 'utf8'));
assert.equal(source.active, false, 'Fonte deve permanecer desativada.');
const ca = new X509Certificate(fs.readFileSync(process.env.NODE_EXTRA_CA_CERTS));
assert.ok(ca.checkHost('host.docker.internal'), 'Certificado sem hostname local da API.');
assert.ok(Date.parse(ca.validTo) > Date.now(), 'Certificado local expirado.');
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, '0', 'Validacao TLS nao pode estar desabilitada.');

const database = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly:true });
let directory;
try {
  const credentials = database.prepare('SELECT id,name,type,data FROM credentials_entity WHERE name=?').all(credentialName);
  assert.equal(credentials.length, 1, 'Esperada uma unica credencial da etapa 2.');
  const credential = credentials[0];
  assert.equal(credential.type, 'httpHeaderAuth');
  const projects = database.prepare(`SELECT p.id FROM shared_credentials s
    JOIN project p ON p.id=s.projectId JOIN project_relation r ON r.projectId=p.id
    JOIN user u ON u.id=r.userId
    WHERE s.credentialsId=? AND p.type='personal' AND u.roleSlug='global:owner'`).all(credential.id);
  assert.equal(projects.length, 1, 'Credencial deve pertencer ao projeto do proprietario.');
  const projectId = projects[0].id;

  const expected = structuredClone(source);
  expected.id = workflowId;
  const config = expected.nodes.find(node => node.name === 'Configurar');
  assert.ok(config, 'No Configurar ausente.');
  for (const [name,value] of Object.entries({
    apiBaseUrl:'https://host.docker.internal:7099', portalBaseUrl:'https://localhost:5173',
  })) {
    const assignments = config.parameters.assignments.assignments.filter(item => item.name === name);
    assert.equal(assignments.length, 1);
    assignments[0].value = value;
  }
  const httpNames = ['Avaliar SLA','Reservar Email','Confirmar resultado'];
  const httpNodes = expected.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  assert.equal(httpNodes.length, httpNames.length);
  for (const node of httpNodes) {
    assert.ok(httpNames.includes(node.name), 'No HTTP inesperado.');
    assert.equal(node.parameters.authentication, 'genericCredentialType');
    assert.equal(node.parameters.genericAuthType, 'httpHeaderAuth');
    node.credentials = {httpHeaderAuth:{id:credential.id,name:credential.name}};
  }
  const smtp = expected.nodes.find(node => node.name === 'Enviar SMTP');
  assert.ok(smtp && !smtp.credentials, 'SMTP deve continuar sem credencial.');
  const nodeNames = new Set(expected.nodes.map(node => node.name));
  assert.equal(nodeNames.size, expected.nodes.length, 'Nomes de nos duplicados.');
  assert.equal(new Set(expected.nodes.map(node => node.id)).size, expected.nodes.length, 'IDs de nos duplicados.');
  for (const [name,connections] of Object.entries(expected.connections)) {
    assert.ok(nodeNames.has(name), 'Origem de conexao inexistente.');
    for (const edges of Object.values(connections)) for (const output of edges)
      for (const edge of output ?? []) assert.ok(nodeNames.has(edge.node), 'Destino de conexao inexistente.');
  }
  function validateExpressions(value) {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\$\(['"]([^'"]+)['"]\)/g))
        assert.ok(nodeNames.has(match[1]), 'Expressao referencia no inexistente.');
    } else if (value && typeof value === 'object') Object.values(value).forEach(validateExpressions);
  }
  expected.nodes.forEach(node => validateExpressions(node.parameters));

  const readWorkflow = () => database.prepare('SELECT * FROM workflow_entity WHERE id=?').get(workflowId);
  function validateImported(row) {
    assert.ok(row, 'Workflow importado nao encontrado.');
    assert.equal(row.name, expected.name);
    assert.equal(row.active, 0, 'Workflow deve estar desativado.');
    assert.equal(row.activeVersionId, null, 'Workflow nao pode estar publicado.');
    assert.equal(row.isArchived, 0);
    for (const field of ['nodes','connections','settings','pinData'])
      assert.deepEqual(JSON.parse(row[field] ?? '{}'), expected[field], `Campo ${field} diverge da copia local esperada.`);
    assert.ok(database.prepare('SELECT 1 FROM shared_workflow WHERE workflowId=? AND projectId=?').get(workflowId,projectId),
      'Workflow e credencial devem compartilhar o projeto.');
  }
  const totalBefore = database.prepare('SELECT count(*) n FROM workflow_entity').get().n;
  const executionsBefore = database.prepare('SELECT count(*) n FROM execution_entity').get().n;
  const existing = readWorkflow();
  const sameName = database.prepare('SELECT id FROM workflow_entity WHERE name=?').all(expected.name);
  assert.ok(sameName.every(row => row.id === workflowId), 'Workflow com mesmo nome e outro ID: revisar antes de importar.');
  if (existing) {
    // Nao sobrescrever edicoes manuais, credenciais SMTP futuras ou workflow publicado.
    validateImported(existing);
    console.log('Workflow local ja configurado: preservado com o mesmo ID, sem nova importacao.');
  } else {
    directory = fs.mkdtempSync('/dev/shm/supportatos-workflow-');
    fs.chmodSync(directory, 0o700);
    const input = directory + '/workflow.json';
    fs.writeFileSync(input,JSON.stringify(expected),{mode:0o600});
    const result = spawnSync('n8n',['import:workflow','--input='+input,'--projectId='+projectId,'--activeState=false'],
      {encoding:'utf8',timeout:60000});
    assert.equal(result.status,0,'CLI de importacao falhou; nenhuma execucao solicitada.');
    validateImported(readWorkflow());
    console.log('Workflow importado pela CLI oficial, desativado e sem versao publicada.');
  }
  assert.equal(database.prepare('SELECT count(*) n FROM workflow_entity').get().n,totalBefore+(existing?0:1));
  assert.equal(database.prepare('SELECT count(*) n FROM execution_entity').get().n,executionsBefore,'Nenhuma execucao deve ser criada.');
  const credentialAfter = database.prepare('SELECT id,name,type,data FROM credentials_entity WHERE id=?').get(credential.id);
  assert.ok(credentialAfter && Object.keys(credential).every(key => credentialAfter[key] === credential[key]),
    'Credencial existente foi alterada.');
  console.log(JSON.stringify({workflowId,nodes:expected.nodes.length,httpCredentials:httpNodes.length,
    apiBaseUrl:'https://host.docker.internal:7099',portalBaseUrl:'https://localhost:5173',
    active:false,published:false,smtpConfigured:false,executionsCreated:0}));
  console.log('Nos, grafo, expressoes, settings e referencias de credenciais validados; comportamentos da fonte preservados.');
} finally {
  database.close();
  if (directory) fs.rmSync(directory,{recursive:true,force:true});
}
