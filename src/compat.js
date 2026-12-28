// Small differences between the two Electron versions the app is built on:
//   - the normal build (Windows 10 / 11, 64-bit): current Electron
//   - the Windows 8 build (32-bit): Electron 22, the last version that
//     runs on Windows 7 / 8 / 8.1
// Everything else in the app is the same code for both.

const electron = require("electron");
const { net, session } = electron;

const LEGACY = parseInt(process.versions.electron, 10) < 30;

// ------------------------------------------------------------ dashboard view

// A page shown inside a window (the dashboard below the top bar).
function createView(webPreferences) {
    // (Electron 22 has an early, incomplete WebContentsView: not used.)
    if (!LEGACY && electron.WebContentsView) {
        const view = new electron.WebContentsView({ webPreferences });
        return {
            webContents: view.webContents,
            attach: (win) => win.contentView.addChildView(view),
            setBounds: (b) => view.setBounds(b),
            setBackgroundColor: (c) => view.setBackgroundColor(c)
        };
    }
    const view = new electron.BrowserView({ webPreferences });
    return {
        webContents: view.webContents,
        attach: (win) => win.addBrowserView(view),
        setBounds: (b) => view.setBounds(b),
        setBackgroundColor: (c) => { if (view.setBackgroundColor) view.setBackgroundColor(c); }
    };
}

// ------------------------------------------------------------ back / forward

function canGoBack(wc) {
    return wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
}
function goBack(wc) {
    if (wc.navigationHistory) wc.navigationHistory.goBack(); else wc.goBack();
}
function canGoForward(wc) {
    return wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward();
}
function goForward(wc) {
    if (wc.navigationHistory) wc.navigationHistory.goForward(); else wc.goForward();
}

// ------------------------------------------------------------ requests with the login

// fetch() with the app's login cookie. A redirect is not followed: it
// rejects with an error whose message contains "redirect" (the website
// redirects to the login page when the login has ended).
function sessionFetch(url, options = {}) {
    if (!LEGACY && session.defaultSession.fetch) {
        return session.defaultSession.fetch(url, { cache: "no-store", credentials: "include", redirect: "manual", ...options });
    }
    return new Promise((resolve, reject) => {
        const req = net.request({
            url,
            method: options.method || "GET",
            session: session.defaultSession,
            useSessionCookies: true,
            redirect: "manual",
            cache: "no-cache"
        });
        Object.entries(options.headers || {}).forEach(([k, v]) => req.setHeader(k, v));
        req.on("redirect", () => {
            req.abort();
            reject(new Error("Redirect was cancelled"));
        });
        req.on("response", (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => {
                const body = Buffer.concat(chunks).toString("utf8");
                const headers = res.headers || {};
                const header = (name) => {
                    const v = headers[name.toLowerCase()];
                    return Array.isArray(v) ? v.join(", ") : v || null;
                };
                resolve({
                    status: res.statusCode,
                    ok: res.statusCode >= 200 && res.statusCode < 300,
                    type: "default",
                    headers: { get: header },
                    text: async () => body,
                    json: async () => JSON.parse(body)
                });
            });
            res.on("error", reject);
        });
        req.on("error", reject);
        if (options.body) req.write(options.body);
        req.end();
    });
}

// Simple check that the server answers (offline screen).
function ping(url) {
    if (!LEGACY && net.fetch) {
        return net.fetch(url, { method: "HEAD", cache: "no-store" }).then((r) => r.status);
    }
    return new Promise((resolve, reject) => {
        const req = net.request({ url, method: "HEAD" });
        req.on("response", (res) => { resolve(res.statusCode); res.on("data", () => {}); });
        req.on("redirect", () => { req.abort(); resolve(302); });
        req.on("error", reject);
        req.end();
    });
}

module.exports = { LEGACY, createView, canGoBack, goBack, canGoForward, goForward, sessionFetch, ping };
