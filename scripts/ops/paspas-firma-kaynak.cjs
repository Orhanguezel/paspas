const { createServer } = require('node:http');
const { timingSafeEqual } = require('node:crypto');
const { readPublicPage, websiteUrl } = require('/srv/musteri-bulma/workspace/backend/public-page.cjs');

const key = process.env.PASPAS_COMPANY_SCRAPER_KEY;
if (!key || key.length < 32) throw Error('Firma kaynak anahtarı tanımlı değil.');
const authorization = Buffer.from('Bearer ' + key);
let active = false;

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

createServer(async (req, res) => {
  if (req.url === '/health' && req.method === 'GET') return send(res, 200, { status: 'ok' });
  if (req.url !== '/api/v1/scrape' || req.method !== 'POST') return send(res, 404, {});
  const supplied = Buffer.from(req.headers.authorization ?? '');
  if (supplied.length !== authorization.length || !timingSafeEqual(supplied, authorization)) return send(res, 401, {});
  if (active) return send(res, 429, { success: false });
  active = true;
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk.toString();
      if (body.length > 4096) {
        send(res, 413, {});
        return;
      }
    }
    const input = JSON.parse(body);
    const target = websiteUrl(input.url);
    if (target.protocol !== 'https:' || input.mode !== 'fast') return send(res, 400, { success: false });
    const page = await readPublicPage(target, AbortSignal.timeout(14000));
    send(res, 200, { success: true, status_code: 200, final_url: page.url, html: page.html });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Firma sayfası okunamadı.';
    send(res, 200, { success: false, error: message.slice(0, 180) });
  } finally {
    active = false;
  }
}).listen(8894, '127.0.0.1');
