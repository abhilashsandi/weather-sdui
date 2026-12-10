/*
 * A stand-in for wttr.in, so the browser tests never call the real service. Any city gets the
 * saved Dallas reply, "Atlantis" is not found, and "Outage" is down.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const reply = readFileSync(new URL('../modules/weather/src/bff/adapters/wttr/fixtures/dallas.json', import.meta.url));
const port = Number(process.env.FAKE_WTTR_PORT ?? 4291);

createServer((request, response) => {
  const city = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname.slice(1));
  if (city === 'health') return response.end('ok');
  if (/atlantis/i.test(city)) return response.writeHead(500).end('location not found: upstream error');
  if (/outage/i.test(city)) return response.writeHead(503).end('busy');
  response.writeHead(200, { 'content-type': 'application/json' }).end(reply);
}).listen(port, '127.0.0.1');
