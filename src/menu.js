// Menu bar and keyboard shortcuts.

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
function build(actions) {
    const wc = (win) => actions.targetContents(win);
    const updateLabel = actions.updateReady()
        ? `Restart to install version ${actions.updateReady()}`
        : "Check for updates…";

    const template = [
        {
            label: "&File",
            submenu: [
                { label: "Print…", accelerator: "CmdOrCtrl+P", click: (m, win) => actions.print(wc(win)) },
                { label: "Save page as PDF…", accelerator: "CmdOrCtrl+S", click: (m, win) => actions.savePdf(wc(win)) },
                { type: "separator" },
                { label: "Open saved files folder", click: () => actions.openDownloads() },
                { label: "Change saved files folder…", click: (m, win) => actions.chooseDownloads(win) },
                { type: "separator" },
                { label: "Log out", click: () => actions.logout() },
                { type: "separator" },
                { label: "Quit NOVADENT Admin", accelerator: "CmdOrCtrl+Q", click: () => actions.quit() }
            ]
        },
        {
            label: "&Edit",
            submenu: [
                { role: "undo" },
                { role: "redo" },
                { type: "separator" },
                { role: "cut" },
                { role: "copy" },
                { role: "paste" },
                { role: "pasteAndMatchStyle", label: "Paste as plain text" },
                { role: "selectAll" }
            ]
        },
        {
            label: "&Go",
            submenu: [
                { label: "Dashboard home", accelerator: "CmdOrCtrl+H", click: () => actions.home() },
                { label: "Search patients and visits", accelerator: "CmdOrCtrl+F", click: () => focusSearch(actions.mainContents()) },
                {
                    label: "New appointment",
                    accelerator: "CmdOrCtrl+N",
                    click: () => clickFirstVisible(actions.mainContents(), ["newAppointmentBtn", "dashboardNewAppointment"])
                },
                { label: "Today", accelerator: "CmdOrCtrl+T", click: () => clickFirstVisible(actions.mainContents(), ["todayTopBtn"]) },
                { type: "separator" },
                { label: "Back", accelerator: "Alt+Left", click: (m, win) => { const c = wc(win); if (c.navigationHistory.canGoBack()) c.navigationHistory.goBack(); } },
                { label: "Forward", accelerator: "Alt+Right", click: (m, win) => { const c = wc(win); if (c.navigationHistory.canGoForward()) c.navigationHistory.goForward(); } }
            ]
        },
        {
            label: "&View",
            submenu: [
                { label: "Refresh", accelerator: "F5", click: (m, win) => wc(win).reload() },
                { label: "Refresh ", accelerator: "CmdOrCtrl+R", visible: false, acceleratorWorksWhenHidden: true, click: (m, win) => wc(win).reload() },
                { label: "Hard refresh (clear page cache)", accelerator: "CmdOrCtrl+F5", click: (m, win) => wc(win).reloadIgnoringCache() },
                { type: "separator" },
                { label: "Zoom in", accelerator: "CmdOrCtrl+=", click: (m, win) => actions.zoom(win, +0.5) },
                { label: "Zoom in ", accelerator: "CmdOrCtrl+Plus", visible: false, acceleratorWorksWhenHidden: true, click: (m, win) => actions.zoom(win, +0.5) },
                { label: "Zoom out", accelerator: "CmdOrCtrl+-", click: (m, win) => actions.zoom(win, -0.5) },
                { label: "Actual size", accelerator: "CmdOrCtrl+0", click: (m, win) => actions.zoom(win, 0) },
                { type: "separator" },
                {
                    label: "Dark mode",
                    type: "checkbox",
                    accelerator: "CmdOrCtrl+Shift+D",
                    checked: actions.isDarkMode(),
                    click: (m) => actions.setDarkMode(m.checked)
                },
                { role: "togglefullscreen", label: "Full screen", accelerator: "F11" }
            ]
        },
        {
            label: "&Settings",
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
                }
            ]
        },
        {
            label: "&Help",
            submenu: [
                { label: "Keyboard shortcuts", accelerator: "F1", click: (m, win) => showShortcuts(win) },
                { label: updateLabel, click: () => actions.checkUpdates() },
                { type: "separator" },
                {
                    label: "Troubleshooting",
                    submenu: [
                        { label: "Clear cache and reload (stays logged in)", click: () => actions.clearCache() },
                        { label: "Open log folder", click: () => actions.openLogs() },
                        { label: "Developer tools", accelerator: "CmdOrCtrl+Shift+I", click: (m, win) => wc(win).toggleDevTools() }
                    ]
                },
                { label: "Open website in browser", click: () => shell.openExternal(actions.homeUrl()) },
                { type: "separator" },
                { label: "About NOVADENT Admin", click: (m, win) => actions.about(win) }
            ]
        }
    ];

    return Menu.buildFromTemplate(template);
}

module.exports = { build, SHORTCUTS };
