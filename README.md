# NOVADENT Admin (Windows app)

Windows desktop app for the NOVADENT Clinic admin dashboard
(<https://novadentclinic-lb.com/admin-calendar.php>).

The app shows the **live** dashboard, so any change pushed to the website
appears in the app right away, without a new app version. Around the
dashboard, the app adds desktop features and updates itself.

## Features

| | |
|---|---|
| **Top bar** | A navy NOVADENT bar with two buttons: **Reload** and **Settings** (Start with Windows, tray, dark mode, zoom, print, PDF, saved files, updates, shortcuts, log out, quit). A green **Update ready** button appears when a new version has downloaded. There is no Windows menu bar. |
| **Desktop widgets** | Four small boxes on the desktop that refresh every minute: **Next patient** (name, treatment, countdown), **Today's summary** (seen, left, payments taken today; assistants don't see payments), **Today's appointments** (done / now / next) and **To-dos** (tick off or add tasks, saved to the dashboard). They stay behind other windows, so you see them when you minimize the app. Drag them anywhere; turn each on or off under Settings → Widgets. Clicking one opens today in the app. |
| **Installer** | `NOVADENT-Admin-Setup-x.y.z.exe`, with desktop and Start menu shortcuts. Installs for the current Windows user, so no administrator password is needed. |
| **Automatic updates** | Checks 15 seconds after start and then every 4 hours. Downloads in the background, shows progress on the taskbar icon, then asks *Restart now / Later*. *Later* installs on the next quit. Also available under Settings → Check for updates. |
| **Stays logged in** | The website's 20-day login is kept between launches. |
| **Remembers the window** | Size, position, maximized state and zoom are restored. |
| **Start with Windows** | Settings → Start with Windows. |
| **Tray icon** | Closing the window keeps the app in the tray (tooth icon near the clock), so it reopens instantly and stays logged in. Right-click the icon → Quit to close it completely. You can turn this off under Settings. |
| **Keyboard shortcuts** | See the table below, or press F1 in the app. |
| **Printing** | Ctrl+P prints the current page. Receipts open in a PDF window with a print button. File → Save page as PDF. |
| **Saved files** | Receipts go straight to `Documents\NOVADENT\Receipts`, and CSV exports and other files go to `Documents\NOVADENT`, without a "Save as" box. After saving, the app offers *Open / Show in folder*. You can change the folder under Settings. |
| **Offline screen** | If the internet drops, a clear "No connection" screen appears and the app reconnects by itself when the server is reachable again. |
| **Safe links** | Only novadentclinic-lb.com opens inside the app. WhatsApp, Maps, email and other links open in the normal browser. |
| **Splash screen and About** | Logo while the dashboard loads. Settings → About shows the version. |
| **Dark mode** | Settings → Dark mode (Ctrl+Shift+D). Photos, logos and X-rays keep their real colours. |
| **Right-click menu** | Spelling suggestions, cut/copy/paste, copy link, copy or save an image. |
| **Several clinic PCs** | Install the app on each PC; each person logs in with their own account (admin or assistant). |

There are no pop-up notifications.

### Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+F | Search patients and visits |
| Ctrl+N | New appointment |
| Ctrl+T | Go to today |
| Ctrl+H | Dashboard home |
| Ctrl+P | Print |
| Ctrl+S | Save page as PDF |
| F5 / Ctrl+R | Refresh |
| Alt+Left / Alt+Right | Back / Forward |
| Ctrl+Plus / Ctrl+Minus / Ctrl+0 | Zoom |
| Ctrl+Shift+D | Dark mode |
| F11 | Full screen |
| F1 | List of shortcuts |
| Ctrl+Q | Quit |

## Installing on a clinic PC

1. Download the installer from the
   [latest release](https://github.com/printlemon/novadent-app-windows/releases/latest):
   - Windows 10 / 11: `NOVADENT-Admin-Setup-x.y.z.exe`
   - Windows 7 / 8 / 8.1 (32-bit or 64-bit PCs): `NOVADENT-Admin-Win8-Setup-x.y.z.exe`
2. Run it. The app is not code-signed (signing certificates are paid), so
   Windows SmartScreen shows "Windows protected your PC". Click
   **More info → Run anyway**. This happens only for the first install;
   updates install without it.
3. Log in once. From then on, the app updates itself.

### Windows 7 / 8 version

Same app and features, built as a 32-bit program on Electron 22, the last
Electron that runs on Windows 7 and 8 (newer ones need Windows 10). It
updates itself from `legacy.yml`, so it only ever installs the next
Windows 8 version. Electron 22 no longer gets security fixes, so use it
only until the PC moves to Windows 10 / 11; then install the normal
version (it replaces this one). Settings: `build/win8.config.js`.

## Publishing a new version

Each release is built for free by GitHub Actions on a Windows machine.

1. Raise `"version"` in `package.json` (for example `1.0.0` → `1.0.1`), or
   run `npm version patch --no-git-tag-version`.
2. Commit and push to `main`.

GitHub Actions sees that `v1.0.1` has no release yet, builds the installer
and publishes the release, which creates the `v1.0.1` tag. About 5–10
minutes later, the release appears under *Releases*, and every installed
app picks it up at its next check. Pushes to `main` that keep the same
version build the installer without publishing anything. (Pushing a `v*`
tag yourself also publishes.)

Only app changes (the menus, tray, updates and so on) need a new version.
Changes to the dashboard itself are made in the
[website repository](https://github.com/printlemon/novadent-website) and
appear in the app immediately.

> **Automatic updates need this repository to be public** (Settings →
> General → Danger zone → Change visibility). Installed apps download
> updates from this repository's Releases, and GitHub only allows that
> without a password when the repository is public. The repository has no
> passwords or patient data: it contains only the app code, and the
> dashboard stays behind its login on the website.

## Development

```bash
npm install
npm start                                   # run the app from source
NOVADENT_URL=http://localhost:8000 npm start  # point it at a local copy of the website
npm run check                               # syntax check
npm run dist                                # build the installer locally (on Windows)
npm run dist:win8                           # build the Windows 7 / 8 installer (32-bit)
```

| File | Purpose |
|---|---|
| `src/main.js` | App start, main window, tray, security rules, offline handling |
| `src/menu.js` | Settings menu and keyboard shortcuts |
| `src/pages/toolbar.html`, `src/toolbar-preload.js` | The top bar with Reload and Settings |
| `src/updater.js` | Automatic updates (electron-updater, GitHub Releases) |
| `src/downloads.js` | Saved-files folder, receipt printing window |
| `src/darkmode.js` | Dark mode |
| `src/contextMenu.js` | Right-click menu |
| `src/settings.js` | Settings stored in `%APPDATA%\NOVADENT Admin\settings.json` |
| `src/config.js` | Website address and timing settings |
| `src/widgets.js`, `src/widgetData.js`, `src/widget-preload.js`, `src/pages/widget.html` | Desktop widgets and the data they load |
| `src/compat.js` | Small differences between Electron 45 (Windows 10/11) and Electron 22 (Windows 7/8) |
| `src/pages/` | Splash, offline, top bar and widget pages |
| `build/` | App and installer icons |
| `.github/workflows/build.yml` | Builds the installer; publishes releases on `v*` tags |

Logs are in `%APPDATA%\NOVADENT Admin\logs` (Settings → Troubleshooting → Open log folder).
