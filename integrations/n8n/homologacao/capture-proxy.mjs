import { createServer, createConnection } from 'node:net';

// Somente tres destinos Docker fixos. Nao interpreta URL, envelope ou parametros do cliente.
// Mailpit e n8n continuam exclusivamente na rede Docker internal; este processo publica loopback.
for (const [port, host] of [[8025, 'mailpit'], [1025, 'mailpit'], [5678, 'n8n']]) {
  createServer(client => {
    const upstream = createConnection({ host, port });
    const close = () => { client.destroy(); upstream.destroy(); };
    client.on('error', close); upstream.on('error', close);
    client.on('close', () => upstream.destroy()); upstream.on('close', () => client.destroy());
    client.pipe(upstream).pipe(client);
  }).listen(port, '0.0.0.0');
}
