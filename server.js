// RANZ server: menyajikan situs + API stok (tanpa dependency, cukup Node 16+)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 8080;
const ADMIN_PIN = String(process.env.ADMIN_PIN || '221504');   // ganti lewat env ADMIN_PIN
const ROOT = path.join(__dirname, 'public'), DATA_DIR = path.join(__dirname, 'data'), STOCK_FILE = path.join(DATA_DIR, 'stock.json');
const MIME = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ico':'image/x-icon'};
const BLOCKED = new Set(['_redirects','_headers']);

fs.mkdirSync(DATA_DIR, {recursive:true});
const readStock = () => { try { return JSON.parse(fs.readFileSync(STOCK_FILE,'utf8')); } catch { return {items:[], updatedAt:null}; } };
const send = (res, code, obj) => { res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(obj)); };

// PIN check + pembatasan percobaan salah (5x -> kunci 60 detik per IP)
const fails = new Map();
function pinOk(pin, ip) {
  const f = fails.get(ip) || {n:0, until:0};
  if (Date.now() < f.until) return 'locked';
  const a = crypto.createHash('sha256').update(String(pin||'')).digest(), b = crypto.createHash('sha256').update(ADMIN_PIN).digest();
  if (crypto.timingSafeEqual(a, b)) { fails.delete(ip); return true; }
  f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
  fails.set(ip, f); return false;
}
const body = req => new Promise((ok, no) => { let d=''; req.on('data', c => { d+=c; if (d.length > 200000) { req.destroy(); no(); } }); req.on('end', () => { try { ok(JSON.parse(d||'{}')); } catch { ok({}); } }); });
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g,' ').trim().slice(0, n);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const p = decodeURIComponent(url.pathname);
  const ip = req.socket.remoteAddress || '';
  try {
    if (p === '/api/stock' && req.method === 'GET') return send(res, 200, {status:true, ...readStock()});
    if ((p === '/api/stock/auth' || p === '/api/stock/save') && req.method === 'POST') {
      const b = await body(req); const ok = pinOk(b.pin, ip);
      if (ok === 'locked') return send(res, 429, {status:false, message:'Terlalu banyak percobaan. Coba lagi 1 menit.'});
      if (!ok) return send(res, 401, {status:false, message:'PIN salah.'});
      if (p === '/api/stock/auth') return send(res, 200, {status:true});
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(i => ({
        id: clean(i.id, 40) || crypto.randomUUID().slice(0,8),
        name: clean(i.name, 80), qty: Math.max(0, Math.min(9999999, parseInt(i.qty, 10) || 0)), note: clean(i.note, 200)
      })).filter(i => i.name);
      const data = {items, updatedAt: new Date().toISOString()};
      fs.writeFileSync(STOCK_FILE, JSON.stringify(data, null, 2));
      return send(res, 200, {status:true, ...data});
    }
    // file statis; /api/x/y -> file api__x__y (salinan respons hasil scrape)
    let rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    if (rel.startsWith('api/')) rel = rel.replace(/\//g, '__');
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || BLOCKED.has(rel.split('/')[0])) { res.writeHead(404); return res.end('Not found'); }
    let target = file; if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target) && fs.existsSync(target + '.html')) target += '.html';
    if (!fs.existsSync(target)) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(target), head = {'Content-Type': MIME[ext] || (rel.startsWith('api__') ? 'application/json' : 'application/octet-stream')};
    res.writeHead(200, head); fs.createReadStream(target).pipe(res);
  } catch { send(res, 500, {status:false, message:'Server error'}); }
}).listen(PORT, () => console.log('RANZ berjalan di http://localhost:' + PORT));
