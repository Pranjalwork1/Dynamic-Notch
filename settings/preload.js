const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ledge', {
  get: () => ipcRenderer.invoke('settings-get'),
  set: s => ipcRenderer.send('set-settings', s),
  onSettings: cb => ipcRenderer.on('settings', (_, d) => cb(d)),
  onPage: cb => ipcRenderer.on('settings-page', (_, p) => cb(p)),
  update: () => ipcRenderer.send('update-act'),
  pickFolder: () => ipcRenderer.invoke('pick-drop-folder'),
  copyHook: name => ipcRenderer.send('copy-hook', name),
  openStartup: () => ipcRenderer.send('open-startup-settings'),
  hbGet: () => ipcRenderer.invoke('heybuddy-ui-get'),
  hbSet: patch => ipcRenderer.send('heybuddy-ui-set', patch),
  hbKeyStatus: () => ipcRenderer.invoke('heybuddy-key-status'),
  hbClearMemory: () => ipcRenderer.send('heybuddy-clear-memory'),
  win: cmd => ipcRenderer.send('settings-win', cmd)
});
