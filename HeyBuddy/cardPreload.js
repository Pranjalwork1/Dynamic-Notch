'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('heyBuddyCard', {
  getState: () => ipcRenderer.invoke('heybuddy-get'),
  submit: text => ipcRenderer.send('heybuddy-submit', text),
  cancel: () => ipcRenderer.send('heybuddy-cancel'),
  dismiss: () => ipcRenderer.send('heybuddy-dismiss'),
  ptt: () => ipcRenderer.send('heybuddy-ptt'),
  focusInput: which => ipcRenderer.send('heybuddy-focus-input', which),
  onFocusTarget: fn => {
    const h = (_, which) => fn(which);
    ipcRenderer.on('heybuddy-focus-target', h);
    return () => ipcRenderer.removeListener('heybuddy-focus-target', h);
  },
  resize: (height, expanded) => ipcRenderer.send('heybuddy-resize', { height, expanded }),
  confirmAction: () => ipcRenderer.send('heybuddy-confirm-action'),
  sendAudioFrame: frame => ipcRenderer.send('heybuddy-audio-frame', frame),
  sendWakeFrame: frame => ipcRenderer.send('heybuddy-wake-frame', frame),
  sendAudioError: msg => ipcRenderer.send('heybuddy-audio-error', msg),
  onState: fn => {
    const h = (_, evt) => fn(evt);
    ipcRenderer.on('heybuddy-state', h);
    return () => ipcRenderer.removeListener('heybuddy-state', h);
  }
});
