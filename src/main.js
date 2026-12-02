// NOVADENT Admin: Windows app for the NOVADENT Clinic dashboard.
// The app shows the live dashboard (always up to date with the website)
// and adds desktop features around it: tray, shortcuts, printing,
// downloads folder, offline screen, dark mode and automatic updates.

const { app, BrowserWindow, Tray, Menu, dialog, shell, session, screen, net } = require("electron");
const path = require("path");
const fs = require("fs");
const log = require("electron-log/main");

const config = require("./config");
const settings = require("./settings");
const downloads = require("./downloads");
const updater = require("./updater");
const darkmode = require("./darkmode");
const contextMenu = require("./contextMenu");
const appMenu = require("./menu");

log.initialize();
log.transports.file.level = "info";
log.info(`NOVADENT Admin ${app.getVersion()} starting`);

const ICON = path.join(__dirname, "assets", process.platform === "win32" ? "icon.ico" : "icon.png");
const PAGES = path.join(__dirname, "pages");

let mainWindow = null;
let splashWindow = null;
let tray = null;
let isQuitting = false;
let reconnectTimer = null;

// ---------------------------------------------------------------- helpers

function isAllowedUrl(url) {
    try {
        const u = new URL(url);
        const base = new URL(config.BASE_URL);
        return u.protocol === base.protocol && config.ALLOWED_HOSTS.includes(u.hostname) && u.port === base.port;
    } catch (e) {
        return false;
    }
}

function openExternal(url) {
    try {
        const u = new URL(url);
        if (["https:", "http:", "mailto:", "tel:", "whatsapp:"].includes(u.protocol)) {
            shell.openExternal(url);
        } else {
            log.warn("Blocked external link with protocol", u.protocol);
        }
    } catch (e) { /* not a URL */ }
}

function isLocalPage(url) {
    return typeof url === "string" && url.startsWith("file:");
}

function targetContents(win) {
    const w = win && !win.isDestroyed() ? win : mainWindow;
    return w.webContents;
}

function showMain() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
}

function quitApp() {
    isQuitting = true;
    app.quit();
}

// ------------------------------------------------------------ window state

function restoredBounds() {
    const st = settings.get("window");
    const bounds = { width: st.width || 1400, height: st.height || 900 };
    if (Number.isFinite(st.x) && Number.isFinite(st.y)) {
        // Only reuse the position if it is still on a connected screen.
        const visible = screen.getAllDisplays().some((d) => {
            const a = d.workArea;
            return st.x < a.x + a.width - 100 && st.x + bounds.width > a.x + 100 && st.y >= a.y - 20 && st.y < a.y + a.height - 100;
        });
        if (visible) {
            bounds.x = st.x;
            bounds.y = st.y;
        }
    }
    return bounds;
}

function saveWindowState() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const b = mainWindow.getNormalBounds();
    settings.set("window", { width: b.width, height: b.height, x: b.x, y: b.y, maximized: mainWindow.isMaximized() });
}

// ------------------------------------------------------------ offline page

function showOffline(failedUrl, reason) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const target = isAllowedUrl(failedUrl) ? failedUrl : config.START_URL;
    log.warn("Cannot load", failedUrl, reason);
    mainWindow.loadFile(path.join(PAGES, "offline.html"), { query: { target, reason: reason || "" } });

    clearInterval(reconnectTimer);
    reconnectTimer = setInterval(async () => {
        try {
            const res = await net.fetch(config.BASE_URL + "/", { method: "HEAD", cache: "no-store" });
            if (res.status < 500) {
                clearInterval(reconnectTimer);
                reconnectTimer = null;
                log.info("Server reachable again, reloading");
                if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(target);
            }
        } catch (e) { /* still offline */ }
    }, config.RECONNECT_INTERVAL_MS);
}

// ------------------------------------------------------------ splash

function createSplash() {
    splashWindow = new BrowserWindow({
        width: 420,
        height: 340,
        frame: false,
        resizable: false,
        movable: true,
        skipTaskbar: true,
        center: true,
        show: true,
        backgroundColor: "#ffffff",
        icon: ICON,
        webPreferences: { sandbox: true, contextIsolation: true }
    });
    splashWindow.loadFile(path.join(PAGES, "splash.html"), { query: { version: app.getVersion() } });
    splashWindow.on("closed", () => { splashWindow = null; });
}

function closeSplash() {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
}

// ------------------------------------------------------------ main window

function createMainWindow() {
    const st = settings.get("window");
    const dark = settings.get("darkMode");

    mainWindow = new BrowserWindow({
        ...restoredBounds(),
        minWidth: 900,
        minHeight: 600,
        show: false,
        title: "NOVADENT Admin",
        icon: ICON,
        backgroundColor: dark ? "#1b1b1f" : "#ffffff",
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: true
        }
    });

    let shown = false;
    const reveal = () => {
        if (shown || !mainWindow || mainWindow.isDestroyed()) return;
        shown = true;
        if (st.maximized) mainWindow.maximize();
        // Started by Windows at login with "--hidden": stay in the tray.
        if (!process.argv.includes("--hidden")) mainWindow.show();
        closeSplash();
    };
    mainWindow.once("ready-to-show", reveal);
    setTimeout(reveal, 15000); // never leave the user looking at the splash

    const wc = mainWindow.webContents;

    wc.on("did-fail-load", (e, code, description, url, isMainFrame) => {
        // -3 = navigation aborted (a normal redirect or a new click).
        if (!isMainFrame || code === -3 || isLocalPage(url)) return;
        showOffline(url, description);
    });

    wc.on("dom-ready", () => {
        const url = wc.getURL();
        if (!isLocalPage(url)) darkmode.apply(wc, settings.get("darkMode"));
        wc.setZoomLevel(settings.get("zoomLevel") || 0);
    });

    wc.on("page-title-updated", (e, title) => {
        e.preventDefault();
        const raw = String(title || "");
        if (isLocalPage(wc.getURL())) return mainWindow.setTitle(raw); // the app's own pages
        const clean = raw.replace(/^NOVADENT\s*/i, "").replace(/^[-–·|\s]+/, "");
        mainWindow.setTitle(clean && !/admin dashboard/i.test(clean) ? `${clean} - NOVADENT Admin` : "NOVADENT Admin");
    });

    wc.on("zoom-changed", (e, direction) => zoom(mainWindow, direction === "in" ? +0.5 : -0.5));

    wc.on("render-process-gone", (e, details) => {
        log.error("Page crashed:", details.reason);
        if (details.reason !== "clean-exit") setTimeout(() => !mainWindow.isDestroyed() && wc.reload(), 1000);
    });

    mainWindow.on("unresponsive", async () => {
        const { response } = await dialog.showMessageBox(mainWindow, {
            type: "warning",
            title: "Not responding",
            message: "The dashboard is not responding.",
            buttons: ["Wait", "Reload"],
            defaultId: 0,
            noLink: true
        });
        if (response === 1) wc.reload();
    });

    let saveTimer = null;
    const queueSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveWindowState, 500); };
    ["resize", "move", "maximize", "unmaximize"].forEach((ev) => mainWindow.on(ev, queueSave));

    mainWindow.on("show", () => updater.onWindowShown());

    mainWindow.on("close", (e) => {
        saveWindowState();
        if (isQuitting || !settings.get("closeToTray") || !tray) return;
        e.preventDefault();
        mainWindow.hide();
        if (!settings.get("trayHintShown")) {
            settings.set("trayHintShown", true);
            dialog.showMessageBox({
                type: "info",
                title: "NOVADENT Admin",
                message: "NOVADENT Admin is still running in the tray.",
                detail: "Click the tooth icon near the clock to open it again. To close it completely, right-click that icon and choose Quit. You can change this in Settings.",
                buttons: ["OK", "Quit now"],
                defaultId: 0,
                noLink: true
            }).then(({ response }) => { if (response === 1) quitApp(); });
        }
    });

    mainWindow.on("closed", () => { mainWindow = null; });

    mainWindow.loadURL(config.START_URL);
}

// ------------------------------------------------------------ actions

function zoom(win, step) {
    const w = win && !win.isDestroyed() ? win : mainWindow;
    const wc = w.webContents;
    const level = step === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + step));
    wc.setZoomLevel(level);
    if (w === mainWindow) settings.set("zoomLevel", level);
}

function print(wc) {
    wc.print({ printBackground: true }, (ok, reason) => {
        if (!ok && reason && reason !== "Print job canceled" && reason !== "cancelled") log.warn("Print failed:", reason);
    });
}

async function savePdf(wc) {
    const win = BrowserWindow.fromWebContents(wc) || mainWindow;
    const stamp = new Date().toISOString().slice(0, 10);
    const name = (wc.getTitle() || "NOVADENT").replace(/[<>:"/\\|?*]/g, "").slice(0, 60).trim() || "NOVADENT";
    const dir = downloads.getDir();
    fs.mkdirSync(dir, { recursive: true });
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: "Save page as PDF",
        defaultPath: downloads.uniquePath(path.join(dir, `${name} ${stamp}.pdf`)),
        filters: [{ name: "PDF", extensions: ["pdf"] }]
    });
    if (canceled || !filePath) return;
    try {
        const data = await wc.printToPDF({ printBackground: true, pageSize: "A4", landscape: true });
        fs.writeFileSync(filePath, data);
        downloads.afterSave(win, filePath);
    } catch (e) {
        log.error("Save as PDF failed", e);
        dialog.showErrorBox("Could not save PDF", String(e && e.message || e));
    }
}

function setDarkMode(on) {
    settings.set("darkMode", !!on);
    BrowserWindow.getAllWindows().forEach((w) => {
        const url = w.webContents.getURL();
        if (isAllowedUrl(url)) darkmode.apply(w.webContents, !!on);
    });
    refreshMenus();
}

function setOpenAtLogin(on) {
    if (!app.isPackaged) return;
    app.setLoginItemSettings({ openAtLogin: !!on, args: [] });
    refreshMenus();
}

function isOpenAtLogin() {
    if (!app.isPackaged) return false;
    return app.getLoginItemSettings().openAtLogin;
}

async function clearCache() {
    await session.defaultSession.clearCache();
    if (mainWindow) mainWindow.webContents.reloadIgnoringCache();
}

function about(win) {
    dialog.showMessageBox(win || mainWindow, {
        type: "info",
        title: "About NOVADENT Admin",
        message: `NOVADENT Admin ${app.getVersion()}`,
        detail: [
            "Windows app for the NOVADENT Clinic dashboard.",
            `Dashboard: ${config.START_URL}`,
            "Updates install automatically.",
            "",
            `Electron ${process.versions.electron} · Chrome ${process.versions.chrome}`
        ].join("\n"),
        buttons: ["OK"],
        icon: ICON
    });
}

const actions = {
    targetContents,
    mainContents: () => mainWindow.webContents,
    print,
    savePdf,
    openDownloads: () => downloads.openDir(),
    chooseDownloads: (win) => downloads.chooseDir(win || mainWindow),
    logout: () => { showMain(); mainWindow.loadURL(config.LOGOUT_URL); },
    quit: quitApp,
    home: () => { showMain(); mainWindow.loadURL(config.START_URL); },
    homeUrl: () => config.START_URL,
    zoom,
    isDarkMode: () => !!settings.get("darkMode"),
    setDarkMode,
    isOpenAtLogin,
    setOpenAtLogin,
    isCloseToTray: () => !!settings.get("closeToTray"),
    setCloseToTray: (on) => { settings.set("closeToTray", !!on); refreshMenus(); },
    checkUpdates: () => updater.checkManually(),
    updateReady: () => updater.getDownloadedVersion(),
    clearCache,
    openLogs: () => shell.openPath(path.dirname(log.transports.file.getFile().path)),
    about
};

// ------------------------------------------------------------ tray + menus

function trayMenu() {
    const ready = updater.getDownloadedVersion();
    return Menu.buildFromTemplate([
        { label: "Open NOVADENT Admin", click: showMain },
        { label: "Refresh", click: () => { showMain(); mainWindow.webContents.reload(); } },
        { type: "separator" },
        ready
            ? { label: `Restart to install version ${ready}`, click: () => updater.installNow() }
            : { label: "Check for updates…", click: () => { showMain(); updater.checkManually(); } },
        { label: "Start with Windows", type: "checkbox", checked: isOpenAtLogin(), enabled: app.isPackaged, click: (m) => setOpenAtLogin(m.checked) },
        { type: "separator" },
        { label: "Quit", click: quitApp }
    ]);
}

function createTray() {
    try {
        tray = new Tray(ICON);
        tray.setToolTip("NOVADENT Admin");
        tray.setContextMenu(trayMenu());
        tray.on("click", showMain);
        tray.on("double-click", showMain);
    } catch (e) {
        log.warn("Tray not available:", e.message);
        tray = null;
    }
}

function refreshMenus() {
    Menu.setApplicationMenu(appMenu.build(actions));
    if (tray) tray.setContextMenu(trayMenu());
}

// ------------------------------------------------------------ security & links
// Applied to every page the app opens (main window, pop-ups, PDF viewer).

const childWindowOptions = {
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true }
};

app.on("web-contents-created", (event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
        // Blank pop-ups are used by the dashboard to print estimates.
        if (url === "about:blank" || url === "" || isAllowedUrl(url)) {
            return { action: "allow", overrideBrowserWindowOptions: childWindowOptions };
        }
        openExternal(url);
        return { action: "deny" };
    });

    contents.on("will-navigate", (e, url) => {
        // Clinic pages (including "Try again" on the offline screen) stay
        // in the app; every other site opens in the normal browser.
        if (isAllowedUrl(url)) return;
        e.preventDefault();
        openExternal(url);
    });

    contents.on("will-attach-webview", (e) => e.preventDefault());

    contents.on("will-prevent-unload", (e) => {
        const win = BrowserWindow.fromWebContents(contents);
        const choice = dialog.showMessageBoxSync(win, {
            type: "question",
            title: "Leave this page?",
            message: "You have changes that are not saved yet.",
            detail: "Leave anyway? Your changes will be lost.",
            buttons: ["Leave", "Stay"],
            defaultId: 1,
            cancelId: 1,
            noLink: true
        });
        if (choice === 0) e.preventDefault();
        else isQuitting = false;
    });

    contents.on("destroyed", () => darkmode.forget(contents));

    contextMenu.attach(contents, isAllowedUrl);

    // Keyboard shortcuts (the menu bar only has Reload and Settings).
    contents.on("before-input-event", (e, input) => {
        if (appMenu.handleKey(input, contents)) e.preventDefault();
    });
});

function setupSession() {
    const ses = session.defaultSession;
    app.userAgentFallback = `${app.userAgentFallback} NOVADENTAdmin/${app.getVersion()}`;

    // Only the clinic website may use clipboard, camera (patient photos)
    // and full screen. Notifications are turned off on purpose.
    const allowed = new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen", "media"]);
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
        const origin = details && (details.requestingUrl || details.securityOrigin);
        callback(allowed.has(permission) && isAllowedUrl(origin || wc.getURL()));
    });
    ses.setPermissionCheckHandler((wc, permission, origin) => allowed.has(permission) && isAllowedUrl(origin));

    downloads.setup(ses, () => mainWindow, log);
}

// ------------------------------------------------------------ start

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on("second-instance", showMain);

    if (process.platform === "win32") app.setAppUserModelId(config.APP_ID);

    app.whenReady().then(() => {
        settings.load();
        setupSession();
        createSplash();
        createMainWindow();
        createTray();
        refreshMenus();
        updater.init({
            log,
            getWindow: () => mainWindow,
            onChange: refreshMenus,
            beforeInstall: () => { isQuitting = true; saveWindowState(); settings.saveNow(); }
        });
    });

    app.on("before-quit", () => {
        isQuitting = true;
        saveWindowState();
        settings.saveNow();
        // Make sure the login cookie is written to disk.
        session.defaultSession.cookies.flushStore().catch(() => {});
    });

    app.on("activate", showMain);

    app.on("window-all-closed", () => {
        if (process.platform !== "darwin") app.quit();
    });
}
