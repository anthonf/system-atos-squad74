// Ponte TCP para um unico destino fixo; preserva HTTP/WebSocket da interface Mailpit.
import { createServer, createConnection } from 'node:net';

createServer(client => {
  const upstream = createConnection({host:'mailpit',port:8025});
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  client.pipe(upstream).pipe(client);
}).listen(8025,'0.0.0.0');
