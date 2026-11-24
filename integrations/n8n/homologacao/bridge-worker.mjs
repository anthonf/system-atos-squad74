// Ponte reversa local: preserva Kestrel em loopback e verifica CA sem alterar trust store.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { request } from 'node:https';
import { setTimeout as pause } from 'node:timers/promises';
const root = process.argv[2]; if (!root) throw Error('Pasta privada obrigatoria.');
const secret = (await readFile(join(root, 'shared/bridge.key'), 'utf8')).trim();
const ca = await readFile(join(root, 'shared/ca.pem'));
const headers = { 'X-Hml-Bridge': secret, 'content-type': 'application/json' };
console.log('Ponte reversa local pronta; API continua em loopback com TLS validado.');
for (;;) {
  const next = await fetch('http://127.0.0.1:17178/hml/next', { headers });
  if (next.status === 204) { await pause(100); continue; }
  if (!next.ok) throw Error('Ponte indisponivel: ' + next.status);
  const job = await next.json();
  const result = await new Promise(resolve => {
    const q = request({ hostname: 'localhost', port: 17177, path: job.path, method: 'POST', ca, timeout: 15000,
      headers: { 'content-type': 'application/json', 'x-api-key': job.key } }, r => {
      let body = ''; r.on('data', b => body += b); r.on('end', () => resolve({ status: r.statusCode, body }));
    });
    q.on('timeout', () => q.destroy()); q.on('error', () => resolve({ status: 502, body: '{}' })); q.end(job.body);
  });
  await fetch('http://127.0.0.1:17178/hml/result/' + job.id, { method: 'POST', headers, body: JSON.stringify(result) });
}
