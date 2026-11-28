// Destino TLS e rotas fixos; nao publica portas nem permite proxy arbitrario.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID, timingSafeEqual } from 'node:crypto';
const secret = (await readFile('/hml/bridge.key', 'utf8')).trim();
const pending = new Map(); const queue = [];
const paths = new Set(['/api/automacao/sla/avaliacoes', '/api/automacao/sla/entregas/reservas', '/api/automacao/sla/entregas/resultados']);
createServer(async (incoming, outgoing) => {
  const send = (status, body) => { outgoing.writeHead(status, { 'content-type': 'application/json' }); outgoing.end(JSON.stringify(body)); };
  if (incoming.url.startsWith('/hml/')) {
    const token = Buffer.from(incoming.headers['x-hml-bridge'] ?? ''); const expected = Buffer.from(secret);
    if (token.length !== expected.length || !timingSafeEqual(token, expected)) return send(401, {});
    if (incoming.method === 'GET' && incoming.url === '/hml/next') {
      while (queue.length) { const job = queue.shift(); if (pending.has(job.id)) return send(200, job); }
      return send(204, null);
    }
    if (incoming.method === 'POST' && incoming.url.startsWith('/hml/result/')) {
      const id = incoming.url.slice('/hml/result/'.length); const job = pending.get(id);
      if (!job) return send(404, {});
      let raw = ''; for await (const chunk of incoming) { raw += chunk; if (raw.length > 2000000) return send(413, {}); }
      const result = JSON.parse(raw); clearTimeout(job.timer); pending.delete(id);
      job.response.writeHead(Number.isInteger(result.status) ? result.status : 502, { 'content-type': 'application/json' }); job.response.end(result.body);
      return send(200, {});
    }
    return send(404, {});
  }
  if (incoming.method !== 'POST' || !paths.has(incoming.url)) { outgoing.writeHead(404); outgoing.end(); return; }
  let body = ''; for await (const chunk of incoming) { body += chunk; if (body.length > 100000) return send(413, {}); }
  if (pending.size >= 100) return send(503, {});
  const id = randomUUID();
  const timer = setTimeout(() => { pending.delete(id); if (!outgoing.headersSent) send(504, {}); }, 25000);
  pending.set(id, { response: outgoing, timer });
  queue.push({ id, path: incoming.url, key: incoming.headers['x-api-key'] ?? '', body });
}).listen(8080, '0.0.0.0');
