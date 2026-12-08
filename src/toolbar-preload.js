// Bridge for the app's own top bar (pages/toolbar.html). The clinic
// website never gets this: it runs in a separate view without a preload.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("novadent", {
    reload: () => ipcRenderer.send("toolbar:reload"),
    installUpdate: () => ipcRenderer.send("toolbar:install-update"),
    // Resolves when the Settings menu closes.
    openSettings: (point) => ipcRenderer.invoke("toolbar:settings", point),
    onState: (callback) => ipcRenderer.on("toolbar:state", (event, state) => callback(state))
});
