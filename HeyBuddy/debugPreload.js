'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('heyBuddy', {
  getState: () => ipcRenderer.invoke('heybuddy-get'),
  getUi: () => ipcRenderer.invoke('heybuddy-ui-get'),
  setUi: patch => ipcRenderer.send('heybuddy-ui-set', patch),
  getKeys: () => ipcRenderer.invoke('heybuddy-key-status'),
  setKey: (provider, val) => ipcRenderer.invoke('heybuddy-key-set', provider, val),
  clearMemory: () => ipcRenderer.send('heybuddy-clear-memory'),
  markFalseTrigger: () => ipcRenderer.send('heybuddy-false-trigger'),
  forceState: state => ipcRenderer.send('heybuddy-force-state', state),
  submit: text => ipcRenderer.send('heybuddy-submit', text),
  cancel: () => ipcRenderer.send('heybuddy-cancel'),
  dismiss: () => ipcRenderer.send('heybuddy-dismiss'),
  ptt: () => ipcRenderer.send('heybuddy-ptt'),
  onState: fn => {
    const h = (_, evt) => fn(evt);
    ipcRenderer.on('heybuddy-state', h);
    return () => ipcRenderer.removeListener('heybuddy-state', h);
  }
});
