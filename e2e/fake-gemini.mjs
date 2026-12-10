/*
 * A stand-in for Gemini's generateContent, so the browser tests never call the real service or
 * need a key. It answers by the words in the request: "forecast" moves the forecast above
 * "Right now", "video" changes nothing, anything else breaks the contract.
 */
import { createServer } from 'node:http';

const port = Number(process.env.FAKE_GEMINI_PORT ?? 4292);
const reply = (proposal) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(proposal) }] } }] });

createServer((request, response) => {
  if (request.url === '/health') return response.end('ok');
  let body = '';
  request.on('data', (chunk) => (body += chunk));
  request.on('end', () => {
    const prompt = JSON.parse(body).contents[0].parts[0].text;
    // Only the request line, not the problems a retry adds after it.
    const asked = prompt.slice(prompt.lastIndexOf('Request: ')).split('\n')[0].toLowerCase();
    let proposal;
    if (asked.includes('video')) proposal = { summary: 'There is no video component in the catalog.', operations: [] };
    else if (asked.includes('forecast')) {
      const children = ['hero', 'controls', 'notice', 'forecast', 'now', 'hourly'];
      proposal = { summary: 'Moved the forecast above Right now.', operations: [{ op: 'replace', path: '/spec/elements/page/children', valueJson: JSON.stringify(children) }] };
    } else proposal = { summary: 'Broken.', operations: [{ op: 'replace', path: '/spec/elements/hero/type', valueJson: '"Marquee"' }] };
    response.writeHead(200, { 'content-type': 'application/json' }).end(reply(proposal));
  });
}).listen(port, '127.0.0.1');
