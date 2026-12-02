// Menu bar (Reload + Settings) and keyboard shortcuts.

const { app, Menu, dialog, shell } = require("electron");

// Runs a small script in the dashboard page. Returns false when the
// element does not exist (for example on the login page).
function clickFirstVisible(webContents, ids) {
    const script = `(function () {
        var ids = ${JSON.stringify(ids)};
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el && el.offsetParent !== null) { el.click(); return true; }
        }
        return false;
    })()`;
    return webContents.executeJavaScript(script, true).catch(() => false);
}

function focusSearch(webContents) {
    const script = `(function () {
        var ids = ["patientSearch", "appointmentSearch"];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el && el.offsetParent !== null) { el.focus(); if (el.select) el.select(); return true; }
        }
        var any = document.querySelector('input[type="search"]');
        if (any && any.offsetParent !== null) { any.focus(); return true; }
        return false;
    })()`;
    return webContents.executeJavaScript(script, true).catch(() => false);
}

const SHORTCUTS = [
    ["Ctrl+F", "Search patients and visits"],
    ["Ctrl+N", "New appointment"],
    ["Ctrl+T", "Go to today"],
    ["Ctrl+H", "Dashboard home"],
    ["Ctrl+P", "Print this page"],
    ["Ctrl+S", "Save this page as PDF"],
    ["F5 / Ctrl+R", "Refresh"],
    ["Alt+Left / Alt+Right", "Back / Forward"],
    ["Ctrl+Plus / Ctrl+Minus / Ctrl+0", "Zoom in / out / reset"],
    ["Ctrl+Shift+D", "Dark mode on/off"],
    ["F11", "Full screen"],
    ["F1", "List of shortcuts"],
    ["Ctrl+Q", "Quit the app"]
];

function showShortcuts(win) {
    dialog.showMessageBox(win, {
        type: "info",
        title: "Keyboard shortcuts",
        message: "Keyboard shortcuts",
        detail: SHORTCUTS.map(([keys, what]) => `${keys}\t${what}`).join("\n"),
        buttons: ["OK"]
    });
}

// actions: callbacks provided by main.js
let actions = null;

// The menu bar has only two entries: Reload, and Settings (everything else).
// Shortcuts shown next to items are handled by handleKey below, so they
// work even though the old File/Edit/Go/View menus are gone.
function build(a) {
    actions = a;
    const wc = (win) => actions.targetContents(win);
    const key = (accelerator) => ({ accelerator, registerAccelerator: false });
    const updateLabel = actions.updateReady()
        ? `Restart to install version ${actions.updateReady()}`
        : "Check for updates…";

    const template = [
        {
            label: "⟳  Reload",
            click: (m, win) => wc(win).reload()
        },
        {
            label: "⚙  Settings",
            submenu: [
                {
                    label: "Start with Windows",
                    type: "checkbox",
                    checked: actions.isOpenAtLogin(),
                    enabled: app.isPackaged,
                    click: (m) => actions.setOpenAtLogin(m.checked)
                },
                {
                    label: "Keep running in the tray when closed",
                    type: "checkbox",
                    checked: actions.isCloseToTray(),
                    click: (m) => actions.setCloseToTray(m.checked)
                },
                {
                    label: "Dark mode",
                    type: "checkbox",
                    ...key("CmdOrCtrl+Shift+D"),
                    checked: actions.isDarkMode(),
                    click: (m) => actions.setDarkMode(m.checked)
                },
                {
                    label: "Zoom",
                    submenu: [
                        { label: "Zoom in", ...key("CmdOrCtrl+="), click: (m, win) => actions.zoom(win, +0.5) },
                        { label: "Zoom out", ...key("CmdOrCtrl+-"), click: (m, win) => actions.zoom(win, -0.5) },
                        { label: "Actual size", ...key("CmdOrCtrl+0"), click: (m, win) => actions.zoom(win, 0) }
                    ]
                },
                { type: "separator" },
                { label: "Print…", ...key("CmdOrCtrl+P"), click: (m, win) => actions.print(wc(win)) },
                { label: "Save page as PDF…", ...key("CmdOrCtrl+S"), click: (m, win) => actions.savePdf(wc(win)) },
                { label: "Open saved files folder", click: () => actions.openDownloads() },
                { label: "Change saved files folder…", click: (m, win) => actions.chooseDownloads(win) },
                { type: "separator" },
                { label: updateLabel, click: () => actions.checkUpdates() },
                { label: "Keyboard shortcuts", ...key("F1"), click: (m, win) => showShortcuts(win) },
                {
                    label: "Troubleshooting",
                    submenu: [
                        { label: "Clear cache and reload (stays logged in)", click: () => actions.clearCache() },
                        { label: "Open log folder", click: () => actions.openLogs() },
                        { label: "Developer tools", ...key("CmdOrCtrl+Shift+I"), click: (m, win) => wc(win).toggleDevTools() }
                    ]
                },
                { label: "Open website in browser", click: () => shell.openExternal(actions.homeUrl()) },
                { label: "About NOVADENT Admin", click: (m, win) => actions.about(win) },
                { type: "separator" },
                { label: "Log out", click: () => actions.logout() },
                { label: "Quit NOVADENT Admin", ...key("CmdOrCtrl+Q"), click: () => actions.quit() }
            ]
        }
    ];

    return Menu.buildFromTemplate(template);
}

// Keyboard shortcuts, checked on every key press in any app window.
// Returns true when the key was used (so the page does not also get it).
function handleKey(input, contents) {
    if (!actions || input.type !== "keyDown") return false;
    const BrowserWindow = require("electron").BrowserWindow;
    const win = BrowserWindow.fromWebContents(contents);
    const ctrl = input.control || input.meta;
    const k = input.key.length === 1 ? input.key.toLowerCase() : input.key;
    const main = () => actions.mainContents();
    const nav = contents.navigationHistory;

    const run = (fn) => { fn(); return true; };

    if (k === "F5") return run(() => (ctrl ? contents.reloadIgnoringCache() : contents.reload()));
    if (k === "F11") return run(() => win && win.setFullScreen(!win.isFullScreen()));
    if (k === "F1") return run(() => showShortcuts(win));
    if (input.alt && !ctrl && k === "ArrowLeft") return run(() => nav.canGoBack() && nav.goBack());
    if (input.alt && !ctrl && k === "ArrowRight") return run(() => nav.canGoForward() && nav.goForward());
    if (!ctrl || input.alt) return false;

    if (input.shift) {
        if (k === "d") return run(() => actions.setDarkMode(!actions.isDarkMode()));
        if (k === "i") return run(() => contents.toggleDevTools());
        if (k === "r") return run(() => contents.reloadIgnoringCache());
        if (k === "+") return run(() => actions.zoom(win, +0.5)); // Ctrl+Shift+= on most keyboards
        return false;
    }
    switch (k) {
        case "r": return run(() => contents.reload());
        case "f": return run(() => focusSearch(main()));
        case "n": return run(() => clickFirstVisible(main(), ["newAppointmentBtn", "dashboardNewAppointment"]));
        case "t": return run(() => clickFirstVisible(main(), ["todayTopBtn"]));
        case "h": return run(() => actions.home());
        case "p": return run(() => actions.print(contents));
        case "s": return run(() => actions.savePdf(contents));
        case "q": return run(() => actions.quit());
        case "=": case "+": return run(() => actions.zoom(win, +0.5));
        case "-": return run(() => actions.zoom(win, -0.5));
        case "0": return run(() => actions.zoom(win, 0));
        default: return false;
    }
}

module.exports = { build, handleKey, SHORTCUTS };
