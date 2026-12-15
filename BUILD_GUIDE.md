# Dynamic Notch — Build & Development Guide

Comprehensive guide for building, running, testing, and packaging **Dynamic Notch** on Windows.

---

## 1. Environment & Prerequisites

- **Operating System:** Windows 10 / Windows 11 (x64)
- **Node.js:** Node.js v20.x or v22.x LTS (Recommended). 
  - *Note regarding Node.js v26:* Bleeding-edge Node v26 changes libuv stream handle retention, which can cause older zip extraction libraries (`extract-zip`/`yauzl`) to terminate prematurely before finishing the extraction of `electron.zip`. If running on Node 26, `tar.exe` can extract the archive cleanly into `node_modules/electron/dist/`.
- **npm:** npm v10.x or v11.x
- **PowerShell:** Windows PowerShell 5.1 (standard on Windows 10/11)

---

## 2. Dependency Installation & Electron Setup

### Standard Installation
```powershell
npm install
```

### Electron Binary Setup & Troubleshooting
In npm v11, lifecycle scripts (`postinstall`) are gated behind `allowScripts`. If npm indicates that electron scripts must be approved:
```powershell
npm install-scripts approve electron
```

If `node_modules\electron\dist\electron.exe` is missing or was partially extracted:
```powershell
# 1. Run the Electron installer
node .\node_modules\electron\install.js

# 2. Or extract the downloaded cache directly with Windows tar:
tar.exe -xf "$env:LOCALAPPDATA\electron\Cache\*\electron-v33.4.11-win32-x64.zip" -C "node_modules\electron\dist"
Set-Content -Path "node_modules\electron\path.txt" -Value "electron.exe"
```

Verify that Electron is functioning:
```powershell
npx electron --version
# Expected: v33.4.11 (Node runtime reports v20.18.3)
```

---

## 3. Running in Development

To start the desktop application in development mode:
```powershell
npm start
```

### Important: `ELECTRON_RUN_AS_NODE`
When working inside IDEs (such as VS Code, Antigravity, or Cursor), the IDE may set `ELECTRON_RUN_AS_NODE=1` in child terminals. If this happens, `main.js` automatically detects this environment variable and relaunches the true Electron runtime with `ELECTRON_RUN_AS_NODE` stripped. You can also manually unset it:
```powershell
Remove-Item env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm start
```

---

## 4. Running Automated Tests

Dynamic Ledge includes three levels of automated testing:

### A. Unit & Integration Tests (Mocked Electron & JSDOM)
```powershell
npm test
```
Runs:
- `tests/lib.test.js`: Core coordinate math, shape hit testing, settings cleanup, parser functions
- `tests/updater.test.js`: Update verification, signature policy, version downgrade defense
- `tests/agents.test.js`: Loopback server & hook communication for Claude Code, Cursor, Codex, Copilot
- `tests/main.test.js`: Multi-display window handling, hot-plugging, IPC routing, click-through bounds
- `tests/ui.test.js`: UI logic harness and DOM behavior

### B. Headless Browser Layout & Rendering Tests (Playwright Chromium)
```powershell
npm run test:browser
```
Runs:
- `tests/ui.browser.js`: Full Chromium layout, responsive sizes (small, medium, large), widgets
- `tests/paint.test.js`: Pixel-level transparency verification (ensures zero painted pixels outside the notch)
- `tests/settings.browser.js`: Settings UI interaction, navigation, deep links, theme changes

### C. Live Electron Smoke Test
```powershell
npm run test:smoke
```
Launches the real Electron runtime with the application, expands and collapses tabs, verifies the IPC bridge, and checks that no unhandled errors were logged.

---

## 5. Building the Windows Installer & Binaries

To build local executables and installers without needing code signing or GitHub tokens:
```powershell
npm run dist
```

### Generated Artifacts
All output files are generated in the `dist\` directory:

1. **Windows NSIS Installer:**
   `dist\WinIsland-Setup-1.1.0.exe` (~82 MB)
   - One-click installer for Windows users.
   - Automatically installs to `%LOCALAPPDATA%\Programs\win-island\`.
   - Includes full uninstaller: `Uninstall Dynamic Ledge.exe`.
   - Supports silent installation via `/S`.

2. **Standalone Portable Executable:**
   `dist\WinIsland-Portable-1.1.0.exe` (~78 MB)
   - Runs immediately without installation.

3. **Unpacked Application Directory:**
   `dist\win-unpacked\`
   - Main binary: `dist\win-unpacked\Dynamic Ledge.exe`
   - Resources: `dist\win-unpacked\resources\app.asar`
   - Bundled extra resources:
     - `resources\helpers\devices.ps1`
     - `resources\helpers\hangup.ps1`
     - `resources\helpers\media.ps1`
     - `resources\helpers\sys.ps1`
     - `resources\hooks\ledge-hook.js`

---

## 6. Publishing Automated Updates to GitHub

To release an update that users can download via **"Check for updates"**:

### Option A: Via GitHub Actions (Automated CI/CD)
The project includes a ready-to-use workflow at [`.github/workflows/release.yml`](.github/workflows/release.yml).
1. Update `"version"` in `package.json` (e.g. `1.2.0`).
2. Commit and push a version tag:
   ```powershell
   git tag v1.2.0
   git push origin v1.2.0
   ```
3. GitHub Actions will build the NSIS installer and portable executable on a Windows runner and automatically publish them under GitHub Releases.

### Option B: Local Release Command
```powershell
$env:GH_TOKEN = "your_github_token"
npm run release
```

---

## 7. Common Troubleshooting

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| `Electron failed to install correctly` | Missing or interrupted extraction of `electron.exe` | Run `node node_modules/electron/install.js` or extract via `tar.exe` as described in Section 2. |
| `bad option: --no-sandbox` | Command line argument conflict on Windows CLI | Run `electron tests/smoke-main.js` (no-sandbox is set via `app.commandLine.appendSwitch`). |
| `TypeError: Cannot read properties of undefined (reading 'requestSingleInstanceLock')` | `ELECTRON_RUN_AS_NODE=1` active in terminal session | Cleared automatically in `main.js`, or run `Remove-Item env:ELECTRON_RUN_AS_NODE`. |
| PowerShell script execution errors | Restricted execution policy | Scripts are invoked with `-NoProfile -ExecutionPolicy Bypass` automatically by `main.js`. |
| GitHub publish error during `dist` | Placeholder GitHub configuration in `package.json` | `npm run dist` uses `-p never` to prevent any remote publish attempts. |

