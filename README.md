## Calls: how the notch decides (v1.6.2)

Two different things are watched, because they look different on screen (`helpers/calls.ps1`, shared logic in `helpers/callcommon.ps1`):

- **A call coming in** is a small pop-up (or Windows notification) of a calling app with **Accept and Decline** buttons. The notch grows into the incoming-call banner: caller, app badge, red Decline, green Accept. Accept presses the app's own button, checks the pop-up really went away (and presses again with a real click if the app ignored the first press), then brings the call screen forward. A call that only arrived as a Windows notification gets a couple of seconds for the app's own pop-up to show up, since that is the only thing with buttons that can be pressed.
- **A call that is going on** (you answered it, or you placed it) is a window of a calling app with an **End / Hang up / Leave** button. WhatsApp counts as a call the moment that screen opens (the microphone alone cannot tell a call from a voice note, so it used to wait 10 seconds). For other apps the microphone has to agree. The notch reads who it is with, shows the right timer from the moment the call really began, and knows whether it came in (it rang first) or you placed it.
- **Your own outgoing call is never shown as incoming.** A window that says "Calling...", "Ringing" or "Connecting", or that has an End button, is not a ringing call.
- **Hang Up** presses End in that very call window (the one the notch found), checks the End button is gone, and tries a real click if not. If the app hides its End button from Windows, the call screen is brought to the front and the notch says so. After a Hang Up the call does not reappear while Windows catches up with the microphone log.
- **Safe clicking.** If a button has to be clicked with the mouse, the window is brought forward first and the click only goes out when that button really is what is under the pointer position; a minimised window (which reports a position far off screen) is never clicked.
- **If something does not react**, run `powershell -ExecutionPolicy Bypass -File helpers\calldiag.ps1` while a call is ringing and again during a call. It lists every window and button the notch can see and what it decided.

## New: the Buddy

A little face that lives on the notch and blinks, even when nothing is going on. It is drawn from `buddy_v2` (cream capsule, thin black rim, two eyes), as an inline SVG so it stays sharp at any scale and sits on the notch's black with no box around it.

- **On the notch.** Idle, the notch shows the buddy in its clear middle (where a real island keeps its camera). Music, timers, calls and charging use the leading and trailing edges as before, and the buddy stays between them. The buddy tucks away with the notch when nothing is going on ("Hide the notch when idle") and slides back, buddy included, when you rest the pointer at the top-centre of the screen. If a long line of text (a download, say) would run under it, the buddy steps aside for that moment and comes back.
- **It blinks.** The eyelid comes down fast, rests a beat and opens slower, about 300 ms in all, with the eyes squashing from their centre and dropping a hair so they have weight. At rest it blinks every 2.4 to 6.2 seconds, one time in five twice in a row. **When you open the notch it blinks twice**, as if it had just woken up.
- **Settings.** Settings, General, Display, **Buddy** (on by default). "Hide the notch when idle" works with or without it. Reduce Motion keeps the buddy still (no blinks).
- Files: the markup is in `renderer/index.html` (`#buddy`), the look and the `buddy-blink` keyframes in `renderer/styles.css`, the blink timing, wake-up blink and step-aside rule in `renderer/renderer.js`, and a standalone copy of the drawing in `assets/buddy.svg`.

# Dynamic Ledge (v1.00), formerly WinIsland
A notch for Windows 10/11. It drops from the top-centre of your screen, and opens into a glass panel with music, calendar, timer, tray and more.

## New in v1.4: Calls in the notch

Voice and video calls from WhatsApp, Microsoft Teams, Zoom, Telegram, Discord, Skype, Signal, Slack, Viber, Messenger and Webex ring in the notch, styled after the iPhone's Dynamic Island.

- **Incoming call banner.** The notch grows into a pure-black banner with the caller's picture (initials on Apple's grey gradient, or a person silhouette for a number), their name, "WhatsApp Audio…" or "WhatsApp Video…" with a small app badge, a red **Decline** and a green **Accept** (a camera on video calls). Apple's system red `#ff453a` and green `#30d158`, SF Pro when the PC has it, otherwise the bundled Inter.
- **Accept answers it in the app, and the call screen comes forward by itself.** Accept presses the app's own Accept button (the video one on a video call) through Windows UI Automation, waits for the call window and brings it to the front. Decline presses Decline. If a button can't be pressed, the app is brought forward so you can answer there.
- **While you talk.** The notch shows a green phone, the caller's name, a live green waveform and the call timer. Open Home for the call card: **Mute**, **Open** (jumps back to the call window) and **End**.
- **Missed calls** show a short "Missed call from …" alert.
- **Try it without a caller:** tray icon, *Test incoming call* / *Test incoming video call*.
- **Settings:** Activities & Alerts, Calls & microphone.
- **How it finds a call.** `helpers/calls.ps1` looks, about every 0.7 s, for the small call pop-up of those apps (or a Windows toast from them) that has both an Accept and a Decline button, and reads the caller's name from it. Nothing is injected into the apps and no keys are sent. Best effort: an app update can rename its buttons, and a call that only rings inside the app's big main window (no pop-up, no toast) can't be seen.
- Files: `helpers/callcommon.ps1`, `helpers/calls.ps1`, `helpers/callact.ps1`; `tests/call-shots.js` renders screenshots of the banner.

## New in v1.1
- **A real Settings window.** Click the gear in the notch (or the tray menu's Settings, or Ctrl+Alt+G) and a separate window opens with a sidebar: General, Appearance, Home & Widgets, Activities & Alerts. It has search, back/forward, and sub-pages (About, Software Update, Now Playing, Coding Assistants). Asking again focuses the same window. The old in-notch Settings tab is gone from the notch.
- **New settings:** glass tint (Clear to Tinted), motion style (Springy, Standard, Calm), Reduce Motion, Calendar / Timer / Shortcuts cards in Home, Keep Awake duration, focus / break / long break lengths (every fourth break is the long one), Calls & microphone on/off, and a timer chime.
- **The space around the island is clear.** Found with a pixel test: a soft shadow under the open island painted a faint dark haze into the transparent window (up to 21% black, ~11,000 pixels). All outer shadows are gone, and `tests/paint.test.js` now fails if anything is ever painted outside the island again. The window around the island also lets clicks through to the apps underneath.
- Settings are now saved once they settle and replaced atomically, so dragging a slider can't leave a half-written file.

## New in v1.3: Dynamic Island look
- **Pure black, like Apple's island.** The collapsed notch is solid black with flared ears and a fully rounded underside: no glass, rim light or glow. Text uses Apple's label colours (white, 60% and 30% grey) and the system accent colours; the open panel is black with Apple's elevated greys.
- **It shows what is going on, not a logo.** Idle, the notch is empty. Music shows the music logo on the left and live bars on the right; a timer is an orange ring that drains; calls, downloads and alerts get a glyph on the left and text on the right.
- **Two things at once.** The main activity fills the notch and the next one gets its own small black pill beside it (for example a timer next to music).
- **Charging.** On plug-in (and whenever you rest the pointer on the notch while charging) a pie chart of the battery level appears with the time to full and the percentage.
- Fixed: the app logo no longer stays on the notch all the time (SVG elements ignore the `hidden` property).

## New in v1.00
- **New mark.** The notch drops a cone of light onto a glowing ledge: graphite squircle, one hairline rim, one gradient line. Files: `assets/logo.svg`, `icon.png` (512), `logo-lockup.svg/png`.
- **New notch.** Graphite glass instead of flat black, with a thin lit rim, so it reads as an object on dark windows too. A light under the notch says what is going on: pink for music, green for a call, red for a muted mic, orange for a timer, blue for an alert, purple for an agent request.
- **Apple type.** SF Pro is used when it is installed; otherwise the bundled **Inter** (SIL OFL, `renderer/fonts/`), the closest open face to SF. Apple's own SF fonts can't be shipped with an app.
- **Apple-style panel.** Dark material with large continuous corners, hairline edges, Apple system colours.
- **The tucked notch no longer leaves a dead area.** The window around the notch is click-through everywhere except on the island, so browser tabs and title bars stay usable. Resting the pointer at the top-centre of the screen brings the notch back (the main process watches the cursor, so this no longer depends on a 4px window catching the mouse).
- **No dark rectangle around the island.** Blur and large outer shadows are gone; the window background is explicitly transparent.

## Run
1. Install Node.js 18+
2. `npm install`
3. `npm start` (test) | `npm run dist` (installer in /dist) | `npm test` (logic, updater, main-process and UI tests)

## Install
- Installer: `npm run dist`, then run the setup .exe from /dist (or from your GitHub release).
- Homebrew is macOS only. On Windows the equivalents are **Scoop** and **winget**: ready-to-fill manifests are in `packaging/` (`scoop install win-island` once the bucket is published; `winget install Pranjal.WinIsland` once the manifest is accepted). Both need a published release first, so the URLs and sha256 hashes are placeholders.

## New in v0.7
- **Stats on the notch.** Switch Stats on from the Grid. With nothing else going on, CPU and memory show on the notch; click them to flip to disk space and network speed. (Ctrl+Alt+S still opens the full Stats panel, now with network.)
- **A paged Grid.** Five tiles to a row, two rows to a page; scroll or swipe sideways for more pages.
- **Tray preview.** The four newest items show as big tiles (hover for an X, or right-click to remove); the rest are a list below.
- **Drop to the notch, two places at once.** Dragging files shows **File Tray** and **Quick copy** side by side. Quick copy copies (never moves) into a folder you choose in Settings, Desktop by default. AirDrop is Apple-only, so this is the Windows stand-in.
- **Calls and headphones.** When an app has your microphone open the notch shows "On a call" and stays down; a new pair of headphones raises a heads-up. (Detection uses the Windows microphone-privacy log and audio-device list.)
- **After midnight**, today and tomorrow's events and to-dos roll over on their own, and feeds refresh.
- **Live streams** with no length can no longer break the music progress or clock.
- Left out on purpose: Apple's Reminders permission crash fix (not applicable on Windows) and the Shortcuts loading fix (Windows pins at most 4 shortcuts, which load instantly).

## New in v0.6
- **A real notch, on every screen.** Windows screens have no hardware notch, so WinIsland draws one: a black notch with flared ears at the top centre. It stays out of sight until something is going on (music, a timer, an alert, a muted mic), then slides down. Rest the pointer at the top centre and it slides down too; click it to open Home; move away and it slides back up. Turn it off in Settings, "Hide the notch when idle". Works on external monitors and with **All displays**.
- **Glass redesign.** Open, the notch grows into a glass panel and stays on top as a tab. Home, Tray and Clipboard sit on the left, Grid and Settings on the right, with quick Mic and Keep awake buttons. Home is three cards: Music, Calendar and Timer.
- **Smoother, subtler.** Opening has a little give, like the iPhone's island, and what's inside grows out of the notch. Sections slide in from the side you're moving towards. Quieter colours, hairline borders and iOS-style switches. Reduced-motion is respected. Everything you open sits evenly inside the notch instead of crowding the top.
- **New logo.** A Windows four-pane tile with a notch hanging off its top edge (`assets/logo.svg`, wordmark in `assets/logo-lockup.svg`).
- **Mute your mic during calls.** Mic button in the notch bar, Home and Grid, Ctrl+Alt+U, and the tray menu. The notch confirms it ("Mic muted") and keeps a red mic badge, and stays visible while you're muted. The helper now answers in about 0.1 s.
- **Keep Awake.** Ctrl+Alt+A, the notch bar, Home, Settings or the tray menu. The notch confirms it and shows a sun badge while it's on.
- **Heads-up for finished downloads.** The notch comes down with a download icon and the file name when a download in your Downloads folder completes (browsers' partial files are ignored).
- **Calendar and Reminders connect properly.** Press Connect on the Calendar card (or in Calendar, Grid or Settings) and paste a calendar link (Google, Outlook or iCloud's https/webcal `.ics` address) or choose an `.ics` file. Events (including repeating ones, time zones and all-day) and open to-dos from `VTODO` show up as soon as it connects, refresh every 15 minutes, and give the same 5-minute heads-up. Up to 8 feeds. Windows has no system calendar API like macOS, so this is how it connects. Your own events and reminders still work with no connection.
- **Clearer update button.** Check now, Install and Relaunch (a verified update is waiting), or **Download** when a copy can't update itself (portable or Store copy, a read-only install, a dev build, or a package that failed verification).
- **Gestures.** Two-finger swipe sideways changes section; pull down on the closed notch to open it. Touch and pen: swipe sideways, swipe down on the notch, swipe up on its bar to close.
- **Second screens, Tray and Home** as in v0.5: several players at once, click or hover with a 0.1 to 0.5 s delay, screens by name or All displays, Tray holds 30 files or links and empties on quit (the empty Tray says so).

## Use
Click the notch (or rest the pointer, if Settings says Hover). Esc closes. Shortcuts (Ctrl+Alt+): P grid, U mic mute, H home, F file tray, N notes, V clipboard, T timer, K calendar, M mirror, S stats, G settings, A keep awake. Drag files or links onto the notch to hold them in the tray. Drag files back out to any app.

## Signed, verified updates
The app checks for updates at launch and every 6 hours and installs on quit or when you press Install and Relaunch. Before anything is installed, electron-updater checks the installer's sha512 against the release feed and, on Windows, its code signature against `build.win.publisherName`. Anything that fails is deleted and reported in Settings. Downgrades and pre-releases are refused. Nothing happens in `npm start` builds.
To turn it on you must supply two things in `package.json` and your build machine:
1. `build.publish`: set `owner` (and `repo`) to where you publish releases (`npm run dist`, then upload the files in /dist, including `latest.yml`). The Download button opens that repo's latest release.
2. A code-signing certificate: set `CSC_LINK` and `CSC_KEY_PASSWORD` when building, and set `build.win.publisherName` to the certificate's subject name exactly.

## Notes
- The glass look is translucency and highlights. A transparent Electron window can't blur the desktop behind it.
- Calendar links are stored as-is in your user data folder (they can be secret URLs), like your settings. Remove a feed in Connect to forget it.

## Tests
`npm test` runs logic, updater, main-process (fake Electron) and UI (jsdom) tests. `npm run test:browser` runs the same UI cases in real Chromium and checks layout at all three sizes. `npm run test:smoke` launches real Electron.

## Not included
Outlook/Google account sign-in sync (use a feed link), AirDrop, Bluetooth/headphone alerts, album art.


## v0.8

Dynamic Ledge is the new name. Settings, notes, calendars and pins stay where they were (`%APPDATA%\\WinIsland`).

- **Glass** (Settings, Appearance): smoked glass at the top that clears to frosted glass along the bottom, with springier motion. Windows can't blur the desktop behind a transparent window, so the frost is a bright translucent gradient rather than a true blur.
- **Elongated layout** (Settings, Layout): Home stretches across the top with music, mirror, calendar, notes, a wheel timer and to-dos in one row.
- **A new Home**: up to three sections side by side. A call or music comes first (Hang Up and Mute on the call), a running timer keeps a place.
- **Download progress**: while a browser downloads, the notch shows size and speed, with *Show in folder* and *Hide*. A browser only reveals the growing partial file, so there is no percentage, and *Hide* can't stop the download itself (stop it in the browser).
- **Allow or Deny for coding agents**: a loopback-only server (random port, secret token) takes requests from a hook script, shows them in the notch (long ones scroll) and returns your answer. If you don't answer in 5 minutes, or the notch isn't running, the agent shows its own prompt: nothing is ever auto-allowed.
  - Tray menu, *Copy agent hook (Claude Code)* copies the command. Claude Code: add it as a `PermissionRequest` hook (`node ".../hooks/ledge-hook.js" claude`). Cursor: `... cursor` as a `beforeShellExecution` hook. Codex, Copilot CLI, Antigravity: `... codex` (or `copilot`, `antigravity`) prints `{"decision":"allow|deny"}`; point each tool's hook setting at it. Only the Claude Code and Cursor formats are matched to documented hook output; for the others check the tool's current hook docs.
- **Lyrics**: timed lyrics (LRCLIB) for the song playing, on Home. Settings, Activities turns them off. Titles that don't fit scroll while playing.
- **Only these apps**: Settings, Activities, *Music from*: tick the players you want, so browser videos stay out.
- **Clipboard**: search as you type, Return copies the first match, pin up to 20 clips (kept after you quit).
- **Tray**: pin files to keep them after you quit. Pins remember the file's path; a renamed or moved file is not followed.
- **Your own shortcuts beside Home**: up to three (Files and Clipboard to start). Hold a tile in the grid to add or remove it.
- **Hang Up** for Zoom, Teams, Webex and WhatsApp presses the call window's Leave/End button through Windows UI Automation. WhatsApp counts as a call after 10 seconds on the microphone, so short voice notes don't. Best effort: app updates can rename those buttons.
- **Update** appears as a round button beside the grid when a verified update is waiting. **Mirror** has a camera-off button.

Not applicable or not done: *Show on Lock Screen* (Windows doesn't let an app draw over the lock screen), macOS signing, permissions and Finder items, the headphones alert (kept: it is useful on Windows), the GNU GPL licence and a new cloud icon (your call, so no `LICENSE` file was added).

## Hey Buddy, Wallpapers, Phone Trackpad & Christmas Mode
- **Hey Buddy** (`Ctrl+Alt+B` or say `"Hey Buddy"`): Voice & typed AI assistant with non-focus-stealing top-right Answer Card, Siri-style Edge Glow, offline `sherpa-onnx` wake word, Windows speech-to-text, Gemini (`@google/genai`) with `safeStorage` API key encryption, Windows TTS voice replies, and built-in tools (timer, calendar, app launch, system toggles). Configure in **Settings → Hey Buddy** (or `Ctrl+Alt+Shift+B` for the debug panel). Audio and transcripts are never stored on disk by default.
- **Wallpapers**: Built-in live moving scenes (*Notchy Glow*, *Aurora*, *Waves of Light*), 16 pre-installed wallpapers, and custom picture/video support with Shuffle, Next, and Stop.
- **Phone Trackpad**: Scan the QR code in the **Trackpad** tab to turn your phone into a low-latency trackpad or Full HD touch-screen controller.
- **Christmas & Snow**: Optional festive twinkling lights and customizable snowfall around the notch and Settings (**Settings → Appearance → Christmas & Snow**).
