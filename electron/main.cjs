// ---------------------------------------------------------------------------
// Electron main: sobe um servidor estatico embutido (dist/ + assets/) e
// abre o jogo em um BrowserWindow. Sem servidor externo, sem file://.
// ---------------------------------------------------------------------------
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

// No Windows o Chromium escolhe a GPU antes de criar o renderer.
// A preferência passa a valer ao abrir o jogo novamente.
const gpuFile = path.join(app.getPath('userData'), 'gpu-preference.txt');
const gpuSwitches = { 'low-power': 'force_low_power_gpu', 'high-performance': 'force_high_performance_gpu' };
let gpuPref = 'auto';
if (process.platform === 'win32') {
  try {
    const saved = fs.readFileSync(gpuFile, 'utf8').trim();
    if (Object.hasOwn(gpuSwitches, saved)) {
      gpuPref = saved;
      app.commandLine.appendSwitch(gpuSwitches[saved]);
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Erro ao ler a preferência de GPU', err);
  }
  ipcMain.handle('gpu-preference', async (event, value) => {
    if (event.senderFrame?.url !== 'http://127.0.0.1:8765/') return false;
    if (!['auto', 'low-power', 'high-performance'].includes(value)) return false;
    await fs.promises.writeFile(gpuFile, value, 'utf8');
    return true;
  });
}

// Pasta de logs: MESMA pasta do executavel (portable: o proprio exe).
// Rotaciona por dia: hospicio-YYYY-MM-DD.log. O renderer (jogo) escreve
// via IPC (contextIsolation: nodeIntegration fica false).
const LOG_DIR = path.dirname(process.execPath);
function logFilePath() {
  const d = new Date();
  const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return path.join(LOG_DIR, 'logs', `hospicio-${day}.log`);
}
ipcMain.handle('log-write', (_e, line) => {
  try {
    fs.mkdirSync(path.dirname(logFilePath()), { recursive: true });
    fs.appendFileSync(logFilePath(), String(line) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle('log-dir', () => {
  try { fs.mkdirSync(path.dirname(logFilePath()), { recursive: true }); } catch { /* ignora */ }
  return path.dirname(logFilePath());
});

// Raiz dos arquivos servidos (dist/ + assets/). Em producao o electron-builder
// copia dist/ e assets/ para FORA do asar, ao lado do exe (process.resourcesPath
// ou ao lado do executavel). Em dev estao na raiz do projeto. Tentamos os
// lugares possiveis e usamos o primeiro que tiver dist/index.html.
function resolveRoot() {
  const candidates = [
    path.dirname(process.execPath),             // prod: pasta do executavel (win-unpacked/)
    process.resourcesPath,                      // prod: resources/ (alternativo)
    path.join(process.resourcesPath || '', '..'), // prod: ao lado do exe
    __dirname,                                  // dev: raiz do projeto
    path.join(__dirname, '..'),                 // dev: um acima
  ];
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(path.join(c, 'dist', 'index.html'))) return c;
    } catch { /* ignora */ }
  }
  // fallback: devolve a primeira que tenha dist/ (mesmo sem index)
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(path.join(c, 'dist'))) return c;
    } catch { /* ignora */ }
  }
  return __dirname;
}

const ROOT = resolveRoot();
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(ROOT, 'assets');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.map': 'application/json', '.basis': 'application/octet-stream',
  '.ktx2': 'image/ktx2', '.dds': 'image/vnd.ms-dds', '.env': 'application/octet-stream',
};

function serve(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:",
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': fs.statSync(filePath).size,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

function startServer(port) {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (urlPath === '/') urlPath = '/index.html';

    // tenta dist/ primeiro (app), depois assets/ (recursos do jogo)
    const candidates = [
      path.join(DIST, urlPath),
      path.join(ASSETS, urlPath.replace(/^\/+/, '')),
      path.join(ROOT, urlPath.replace(/^\/+/, '')),
    ];
    for (const c of candidates) {
      // protege contra path traversal
      const norm = path.normalize(c);
      if (!norm.startsWith(DIST) && !norm.startsWith(ASSETS) && !norm.startsWith(ROOT)) continue;
      if (fs.existsSync(norm) && fs.statSync(norm).isFile()) {
        serve(res, norm);
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404');
  });
  server.listen(port, '127.0.0.1');
  return server;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    title: 'Hospício São Judas — 1974',
    autoHideMenuBar: true,
    webPreferences: {
      additionalArguments: ['--game-gpu=' + gpuPref],
      contextIsolation: true,
      nodeIntegration: false,
      preload: preloadPath(),
    },
  });
  win.loadURL('http://127.0.0.1:8765/');
  win.webContents.on('before-input-event', (_e, input) => {
    // F11 alterna tela cheia; F5 recarrega
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
}

// preload: bridge IPC minimo para o renderer (logging em arquivo)
function preloadPath() {
  return path.join(__dirname, 'preload.cjs');
}

app.whenReady().then(() => {
  startServer(8765);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
