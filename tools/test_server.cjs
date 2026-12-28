// Testa o servidor embutido do electron/main.cjs sem abrir janela.
// Sobe o server na porta 8765 e faz fetch de / e /assets/manifest.json.
const path = require('path');
const fs = require('fs');

// simula o ROOT como a raiz do projeto (dist/ + assets/ existem aqui)
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(ROOT, 'assets');

const http = require('http');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary',
};

function serve(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const candidates = [
    path.join(DIST, urlPath),
    path.join(ASSETS, urlPath.replace(/^\/+/, '')),
    path.join(ROOT, urlPath.replace(/^\/+/, '')),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) { serve(res, c); return; }
  }
  res.writeHead(404); res.end('404');
});

server.listen(8765, '127.0.0.1', async () => {
  const get = (p) => new Promise((resolve) => {
    http.get('http://127.0.0.1:8765' + p, (r) => {
      let n = 0; r.on('data', (d) => (n += d.length));
      r.on('end', () => resolve({ status: r.statusCode, len: n }));
    }).on('error', (e) => resolve({ err: e.message }));
  });
  console.log('/ ->', JSON.stringify(await get('/')));
  console.log('/assets/manifest.json ->', JSON.stringify(await get('/assets/manifest.json')));
  console.log('/assets/models/wheelchair.glb ->', JSON.stringify(await get('/assets/models/wheelchair.glb')));
  server.close();
  process.exit(0);
});