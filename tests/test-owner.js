const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const owner = new BrowserWindow({ show: false, width: 0, height: 0, skipTaskbar: true });
  const w = new BrowserWindow({
    width: 500, height: 300,
    parent: owner,
    frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.showInactive();
  console.log('SUCCESS: isAlwaysOnTop:', w.isAlwaysOnTop());
  w.setFocusable(true);
  console.log('SUCCESS: isFocusable:', w.isFocusable());
  w.focus();
  console.log('SUCCESS: isFocused:', w.isFocused());
  app.exit(0);
});

