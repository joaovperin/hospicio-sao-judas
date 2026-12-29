// Preload do Electron: expoe um subconjunto minimo de IPC para o renderer
// (logging em arquivo). contextIsolation=true: o renderer NAO ve o ipcRenderer
// completo, so o bridge abaixo.
const { contextBridge, ipcRenderer } = require('electron');

if (process.platform === 'win32') {
  contextBridge.exposeInMainWorld('gpuSettings', {
    current: process.argv.find(arg => arg.startsWith('--game-gpu='))?.split('=')[1] || 'auto',
    save: value => ipcRenderer.invoke('gpu-preference', value),
  });
}

contextBridge.exposeInMainWorld('ipcRenderer', {
  invoke: (channel, ...args) => {
    // whitelist de canais que o renderer pode chamar
    if (channel === 'log-write' || channel === 'log-dir') {
      return ipcRenderer.invoke(channel, ...args);
    }
    return Promise.reject(new Error('canal nao permitido: ' + channel));
  },
});
