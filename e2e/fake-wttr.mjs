/*
 * A stand-in for wttr.in, so the browser tests never call the real service. Any city gets the
 * saved Dallas reply, "Atlantis" and the zip code 00000 are not found, "Outage" is down, and a
 * name with "slow" in it takes 1.5 seconds. Any other zip code gets the Dallas reply too.
 *
 * Zip codes must come as "75201,us". The real wttr.in reads a bare "75201" as a town in
 * Estonia, so here a bare five-digit number is not found, and a test catches the mistake.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const reply = readFileSync(new URL('../apps/core-stub/src/adapters/wttr/fixtures/dallas.json', import.meta.url));
const port = Number(process.env.FAKE_WTTR_PORT ?? 4291);

createServer((request, response) => {
  const city = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname.slice(1));
  if (city === 'health') return response.end('ok');
  if (/^\d{5}$/.test(city)) return response.writeHead(500).end('location not found: bare zip code');
  if (/atlantis/i.test(city) || city === '00000,us') return response.writeHead(500).end('location not found: upstream error');
  if (/outage/i.test(city)) return response.writeHead(503).end('busy');
  setTimeout(() => response.writeHead(200, { 'content-type': 'application/json' }).end(reply), /slow/i.test(city) ? 1500 : 0);
}).listen(port, '127.0.0.1');
