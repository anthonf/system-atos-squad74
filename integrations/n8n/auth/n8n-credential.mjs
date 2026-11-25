// Usar no container n8n. Segredos entram somente pelo stdin; nenhum segredo em argv/logs.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import https from 'node:https';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const mode = process.argv[2];
const settings = JSON.parse(fs.readFileSync(0, 'utf8'));
const directory = fs.mkdtempSync('/dev/shm/supportatos-auth-');
fs.chmodSync(directory, 0o700);
const file = directory + '/credential.json';
const database = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
const countWorkflows = () => database.prepare('SELECT count(*) n FROM workflow_entity').get().n;
const workflowCount = countWorkflows();
function cli(args) {
  const result = spawnSync('n8n', args, { encoding: 'utf8', timeout: 60000 });
  // A saida da CLI nao e propagada, pois pode conter dados sensiveis em falhas.
  if (result.status !== 0) throw new Error('CLI de credenciais falhou; saida suprimida para proteger segredos.');
}
function decrypt() {
  cli(['export:credentials', '--id=' + settings.credentialId, '--decrypted', '--output=' + file]);
  fs.chmodSync(file, 0o600);
  const credentials = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(credentials.length, 1, 'Credencial exclusiva nao encontrada.');
  const credential = credentials[0];
  assert.ok(credential.type === 'httpHeaderAuth' && credential.data.name === 'X-Api-Key' &&
    credential.data.value === settings.key, 'Credencial armazenada diverge da chave local.');
  return credential.data;
}
async function request(path, body, value) {
  const url = new URL('/api/automacao/sla/' + path, settings.baseUrl);
  assert.ok(url.protocol === 'https:' && url.hostname === 'host.docker.internal' && url.port === '27177', 'Destino fora da API isolada recusado.');
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method:'POST', timeout:10000, headers: {
      'Content-Type':'application/json', ...(value === undefined ? {} : {'X-Api-Key':value}),
    } }, response => {
      const authorized = response.socket.authorized;
      let raw = '';
      response.on('data', chunk => raw += chunk);
      response.on('error', reject);
      response.on('end', () => {
        try { resolve({status:response.statusCode, authorized, body:JSON.parse(raw)}); }
        catch { reject(new Error('Resposta nao JSON da API isolada.')); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Timeout HTTPS.')));
    req.end(JSON.stringify(body));
  });
}
try {
  if (mode === 'configure') {
    const existing = database.prepare('SELECT id FROM credentials_entity WHERE id=?').get(settings.credentialId);
    if (!existing) {
      const project = database.prepare("SELECT p.id FROM project p JOIN project_relation r ON r.projectId=p.id JOIN user u ON u.id=r.userId WHERE p.type='personal' AND u.roleSlug='global:owner'").all();
      assert.equal(project.length, 1, 'Projeto pessoal do proprietario deve ser unico.');
      fs.writeFileSync(file, JSON.stringify([{
        id:settings.credentialId, name:'SupportAtos local - automacao n8n', type:'httpHeaderAuth',
        data:{name:'X-Api-Key',value:settings.key},
      }]), {mode:0o600});
      cli(['import:credentials', '--input=' + file, '--projectId=' + project[0].id]);
    }
    decrypt();
    const row = database.prepare('SELECT data FROM credentials_entity WHERE id=?').get(settings.credentialId);
    assert.ok(!row.data.includes(settings.key), 'Credencial deve estar criptografada no SQLite.');
    console.log('Header Auth configurada no projeto pessoal do proprietario; chave conferida e armazenamento criptografado.');
  } else if (mode === 'verify' || mode === 'verify-auth') {
    const credential = decrypt();
    const calls = [
      ['avaliacoes',{depoisId:0,tamanho:1000}],
      ['entregas/reservas',{canal:'Email',limite:1}],
      ['entregas/resultados',{resultados:[{entregaId:'00000000-0000-0000-0000-000000000000',tokenReserva:'00000000-0000-0000-0000-000000000000',resultado:'Falha'}]}],
    ];
    for (const [label,key,status] of [['ausente',undefined,401],['invalida',randomBytes(32).toString('base64url'),401],['portal',settings.portal,403]]) {
      for (const [path,body] of calls) {
        const response = await request(path,body,key);
        assert.ok(response.authorized && response.status === status, `Rejeicao ${label} em ${path}: esperado ${status}.`);
      }
      console.log(`Tres endpoints: chave ${label} rejeitada com HTTP ${status}.`);
    }
    if (mode === 'verify') {
    const call = async(path,body) => {
      const response = await request(path,body,credential.value);
      assert.ok(response.authorized && response.status === 200, `Chave n8n em ${path}: esperado HTTPS/200.`);
      return response.body;
    };
    const evaluation = await call(...calls[0]);
    assert.ok(evaluation.avaliados === 1, 'Esperado somente o chamado sintetico.');
    const reservation = await call(...calls[1]);
    assert.ok(reservation.entregas.length === 1, 'Esperada uma entrega sintetica reservada; fixtures podem ter sido consumidas.');
    const delivery = reservation.entregas[0];
    assert.ok(delivery.destinatario.email.endsWith('@n8n-auth.invalid'), 'Destinatario nao sintetico recusado.');
    const results = await call('entregas/resultados',{resultados:[{
      entregaId:delivery.entregaId,tokenReserva:delivery.tokenReserva,resultado:'Falha',
    }]});
    assert.ok(results.length === 1 && results[0].aceito === true, 'Resultado sintetico nao aceito.');
    // Sem SMTP: registra Falha, nunca finge que um email foi enviado.
    console.log('Credencial recuperada do n8n: avaliacao HTTP 200; reserva real HTTP 200; resultado Falha HTTP 200/aceito=true.');
    const repeat = await call(...calls[0]);
    assert.ok(repeat.alertasCriados === 0, 'Reavaliacao duplicou alertas.');
    console.log('Reavaliacao idempotente: nenhum novo alerta. TLS validado em todas as chamadas.');
    }
  } else throw new Error('Modo esperado: configure, verify ou verify-auth.');
  assert.equal(countWorkflows(),workflowCount,'Quantidade de workflows mudou.');
  console.log(`Workflows preservados: ${workflowCount}. Nenhum SMTP executado.`);
} catch {
  console.error('Validacao falhou; detalhes sensiveis suprimidos. Confira destino isolado, estado das fixtures, TLS e configuracao.');
  process.exitCode = 1;
} finally {
  database.close();
  fs.rmSync(directory, {recursive:true,force:true});
}
