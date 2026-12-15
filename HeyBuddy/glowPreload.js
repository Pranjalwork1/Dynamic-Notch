'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('heyBuddyGlow', {
  onUpdate: fn => {
    const h = (_, data) => fn(data);
    ipcRenderer.on('heybuddy-glow-update', h);
    return () => ipcRenderer.removeListener('heybuddy-glow-update', h);
  }
});
