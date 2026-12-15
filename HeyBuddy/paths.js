'use strict';

// Files read by external processes (PowerShell scripts) or native code (sherpa-onnx models)
// cannot live inside app.asar; electron-builder unpacks them to app.asar.unpacked.
function unpacked(p) {
  return String(p).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

module.exports = { unpacked };
