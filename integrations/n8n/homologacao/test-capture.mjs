import assert from 'node:assert/strict';
import { createConnection } from 'node:net';

// Destino sempre loopback e dominio de envelope sempre reservado .invalid. Nunca conecta a um SMTP externo.
async function exchange(recipient, accepted) {
  const socket = createConnection({ host: '127.0.0.1', port: 11025 });
  const lines = []; const waiting = [];
  let buffer = '';
  socket.setEncoding('utf8');
  socket.setTimeout(10000, () => socket.destroy(new Error('Timeout SMTP local')));
  socket.on('data', data => {
    buffer += data;
    while (buffer.includes('\r\n')) {
      const index = buffer.indexOf('\r\n'); const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
      if (waiting.length) waiting.shift().resolve(line); else lines.push(line);
    }
  });
  socket.on('error', e => { for (const waiter of waiting.splice(0)) waiter.reject(e); });
  const line = () => lines.length ? Promise.resolve(lines.shift()) : new Promise((resolve, reject) => waiting.push({ resolve, reject }));
  const reply = async () => { let value; do { value = await line(); } while (/^\d{3}-/.test(value)); return Number(value.slice(0, 3)); };
  const command = async value => { socket.write(value + '\r\n'); return await reply(); };
  try {
    assert.equal(await reply(), 220); assert.equal(await command('EHLO rf09.invalid'), 250);
    assert.equal(await command('MAIL FROM:<captura@rf09.invalid>'), 250);
    const code = await command('RCPT TO:<' + recipient + '>');
    if (!accepted) { assert.ok(code >= 500 && code < 600, 'Destinatario fora da lista deve ser recusado.'); return; }
    assert.equal(code, 250); assert.equal(await command('DATA'), 354);
    assert.equal(await command('From: captura@rf09.invalid\r\nTo: verificacao@rf09.invalid\r\nSubject: RF09 captura local\r\n\r\nSomente verificacao sintetica do SMTP de captura.\r\n.'), 250);
    assert.equal(await command('QUIT'), 221);
  } finally { socket.destroy(); }
}
const url = 'http://127.0.0.1:18025/api/v1/messages';
const before = await (await fetch(url)).json();
await exchange('verificacao@rf09.invalid', true);
await exchange('fora@outro.invalid', false);
const after = await (await fetch(url)).json();
assert.equal(after.total, before.total + 1);
console.log('OK: uma mensagem sintetica capturada; dominio fora de rf09.invalid recusado; nenhum encaminhamento.');
