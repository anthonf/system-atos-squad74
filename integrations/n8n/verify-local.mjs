// Executar dentro do container: valida somente transporte e autenticacao ausente.
import assert from 'node:assert/strict';
import https from 'node:https';

function request(path, method = 'GET') {
  const url = new URL(path, process.env.SUPPORTATOS_API_BASE_URL);
  assert.equal(url.protocol, 'https:', 'A API local deve usar HTTPS confiavel.');
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, timeout: 8000 }, response => {
      const authorized = response.socket.authorized;
      response.resume();
      response.on('end', () => resolve({ status: response.statusCode, authorized }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Timeout ao acessar a API do host.')));
    req.end();
  });
}

const readiness = await fetch('http://127.0.0.1:5678/healthz/readiness', {
  signal: AbortSignal.timeout(8000),
});
assert.equal(readiness.status, 200, 'n8n indisponivel.');
console.log('n8n readiness: HTTP 200');

const health = await request('/health');
assert.equal(health.authorized, true, 'Certificado da API nao confiavel.');
assert.equal(health.status, 200, 'API indisponivel.');
console.log('API /health: HTTP 200; TLS autorizado (CA e hostname verificados)');

// Sem chave, o middleware deve rejeitar ANTES da acao que avalia SLA.
const automation = await request('/api/automacao/sla/avaliacoes', 'POST');
assert.equal(automation.authorized, true);
assert.equal(automation.status, 401, 'Automacao deve recusar requisicao sem API Key.');
console.log('API automacao sem API Key: HTTP 401; nenhuma avaliacao autorizada');
