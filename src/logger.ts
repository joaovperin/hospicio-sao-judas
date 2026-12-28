import { Log, LogLevel } from 'gudangjs';

// ---------------------------------------------------------------------------
// Logging central do jogo (gudangjs).
// - Browser: console (navegador).
// - Electron (exe): console + ARQUIVO na pasta "logs" ao lado do .exe,
//   rotacionado por dia (hospicio-YYYY-MM-DD.log). O renderer nao tem fs
//   (contextIsolation), entao gravamos via IPC para o processo main.
// - Nivel: INFO no build de release, DEBUG em dev; o jogador pode alternar
//   em QUALQUER perfil via configuracao (menu: botao LOG). Persistido em
//   localStorage.
// ---------------------------------------------------------------------------

const LEVEL_KEY = 'hospicio_log_level';

export type Env = 'browser' | 'electron';

/** Detecta se estamos rodando dentro do wrapper Electron. */
export function detectEnv(): Env {
  // userAgent do Electron contem "Electron/"
  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
    && /electron/i.test(navigator.userAgent)) {
    return 'electron';
  }
  return 'browser';
}

export function isElectron(): boolean {
  return detectEnv() === 'electron';
}

/** IPC disponivel? (so no Electron com preload/contextBridge) */
function hasIpc(): boolean {
  return typeof window !== 'undefined'
    && !!(window as unknown as { ipcRenderer?: unknown }).ipcRenderer;
}

/** Appender custom: grava cada linha via IPC no processo main (arquivo). */
class ElectronFileAppender {
  append(line: { level: string; text: string; timestamp: Date }): void {
    const ipc = (window as unknown as {
      ipcRenderer?: { invoke: (ch: string, arg: string) => Promise<unknown> };
    }).ipcRenderer;
    if (!ipc) return;
    const stamp = line.timestamp.toISOString();
    void ipc.invoke('log-write', `[${stamp}] ${line.level.toUpperCase()} ${line.text}`);
  }
  flush(): void { /* IPC e fire-and-forget */ }
}

let configured = false;

/** Configura gudangjs uma vez (level inicial + appenders conforme o env). */
export function initLogger(): void {
  if (configured) return;
  configured = true;
  // nivel inicial: dev = DEBUG, release = INFO (pode ser alterado no menu)
  let level = import.meta.env.DEV ? LogLevel.DEBUG : LogLevel.INFO;
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    if (saved === 'debug' || saved === 'info') level = saved === 'debug' ? LogLevel.DEBUG : LogLevel.INFO;
  } catch { /* localStorage indisponivel */ }
  Log.level = level;
  // NO browser usamos o ConsoleLogAppender PADRAO do gudang: ele loga via
  // console.log/warn/error com a mensagem crua, e o console do navegador
  // identifica o level pelo proprio metodo chamado (facil de filtrar).
  // No Electron adicionamos o appender de arquivo (IPC -> main).
  if (isElectron() && hasIpc()) {
    Log.addAppender(new ElectronFileAppender());
  }
}

/** Nivel atual de log ('debug' | 'info'). */
export function logLevel(): 'debug' | 'info' {
  return Log.level === LogLevel.DEBUG ? 'debug' : 'info';
}

/** Alterna o level (persistido; vale para qualquer perfil). */
export function toggleLogLevel(): 'debug' | 'info' {
  const next = logLevel() === 'debug' ? 'info' : 'debug';
  Log.level = next === 'debug' ? LogLevel.DEBUG : LogLevel.INFO;
  try { localStorage.setItem(LEVEL_KEY, next); } catch { /* ignora */ }
  Log.info('nivel de log alterado para', next);
  return next;
}

// --- helpers de uso corrente -----------------------------------------------
// IMPORTANT: os helpers delegam DIRETAMENTE para os metodos estaticos do
// gudangjs (Log.info/debug/warn/error). Assim o console do navegador mostra a
// linha com o level nativo do gudang (facil de filtrar por level), e nao uma
// string pré-formatada. Os appenders custom (arquivo no exe) continuam
// recebendo as linhas normalmente.

export function logDebug(msg: string, ...args: unknown[]): void {
  Log.debug(msg, ...args);
}

export function logInfo(msg: string, ...args: unknown[]): void {
  Log.info(msg, ...args);
}

export function logWarn(msg: string, ...args: unknown[]): void {
  Log.warn(msg, ...args);
}

export function logError(msg: string, ...args: unknown[]): void {
  Log.error(msg, ...args);
}

/** Pasta de logs (electron) para exibir no menu; null no browser. */
export function logDirPath(): string | null {
  if (!isElectron() || !hasIpc()) return null;
  const ipc = (window as unknown as {
    ipcRenderer?: { invoke: (ch: string) => Promise<unknown> };
  }).ipcRenderer;
  if (!ipc) return null;
  try {
    // invoke e assincrono; o valor real chega depois. Retornamos um placeholder
    // sincrono — o menu mostra o caminho real apos o IPC responder.
    void ipc.invoke('log-dir').then(p => { logDirActual = String(p); });
  } catch { /* ignora */ }
  return logDirActual;
}
let logDirActual = '';