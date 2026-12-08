// Loads the data the desktop widgets show, using the login the app
// already holds (the session cookie). Nothing is stored on disk.
//
//   events-fetch.php           today's appointments
//   novadent-admin-data.php    to-dos and visit payments (GET), to-do changes (POST)
//   admin-calendar.php         the security token for changes, and which
//                              pages this account may see (assistants: no payments)

const { session } = require("electron");
const config = require("./config");

let log = console;
let csrfToken = null;
let blockedModes = [];

class LoggedOut extends Error {}

async function request(path, options = {}) {
    let res;
    try {
        res = await session.defaultSession.fetch(config.BASE_URL + "/" + path, {
            cache: "no-store",
            credentials: "include",
            redirect: "manual",
            ...options
        });
    } catch (e) {
        // Electron reports a stopped redirect as an error ("Redirect was
        // cancelled"): the website sent us to the login page.
        if (/redirect/i.test(String(e && e.message))) throw new LoggedOut();
        throw e;
    }
    // Not logged in: the website redirects to the login page.
    if (res.status === 0 || (res.status >= 300 && res.status < 400) || res.type === "opaqueredirect") throw new LoggedOut();
    return res;
}

async function json(path, options) {
    const res = await request(path, options);
    const type = res.headers.get("content-type") || "";
    if (!type.includes("json")) throw new LoggedOut();
    const data = await res.json();
    if (!res.ok || data.success === false) {
        const err = new Error(data.message || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
    }
    return data;
}

// Reads the token and the account's hidden pages from the dashboard page.
async function loadPageInfo() {
    const res = await request("admin-calendar.php");
    const html = await res.text();
    const token = html.match(/NOVADENT_ADMIN_CSRF\s*=\s*"([^"]+)"/);
    const modes = html.match(/NOVADENT_BLOCKED_MODES\s*=\s*(\[[^\]]*\])/);
    if (!token) throw new LoggedOut();
    csrfToken = token[1];
    try { blockedModes = modes ? JSON.parse(modes[1]) : []; } catch (e) { blockedModes = []; }
}

function pad(n) {
    return String(n).padStart(2, "0");
}

// "2026-12-08T00:00:00+02:00" in this PC's time zone.
function localIso(d) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? "+" : "-";
    const abs = Math.abs(off);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function todayKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Everything the four widgets need, in one object.
async function load() {
    if (!csrfToken) await loadPageInfo();

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const [events, admin] = await Promise.all([
        json(`events-fetch.php?start=${encodeURIComponent(localIso(start))}&end=${encodeURIComponent(localIso(end))}`),
        json("novadent-admin-data.php")
    ]);

    const visits = admin.visits || {};
    const today = todayKey();

    const appointments = (events.events || [])
        .filter((e) => {
            const p = e.extendedProps || {};
            return p.event_type === "appointment" && !["cancelled", "denied"].includes(String(p.status || "").toLowerCase()) && !e.allDay;
        })
        .map((e) => {
            const p = e.extendedProps || {};
            const visit = visits[String(p.series_event_id || e.id)] || visits[String(e.id)];
            return {
                id: e.id,
                start: e.start,
                end: e.end,
                name: p.patient_name || e.title || "",
                service: p.service || "",
                doctor: p.doctor || "",
                status: p.status || "",
                done: !!(visit && visit.completed_at && String(visit.completed_at).slice(0, 10) === String(e.start).slice(0, 10))
            };
        })
        .sort((a, b) => String(a.start).localeCompare(String(b.start)));

    const canSeePayments = !blockedModes.includes("payments");
    let paidToday = 0;
    let paidCount = 0;
    if (canSeePayments) {
        Object.values(visits).forEach((v) => {
            if (v && v.status === "paid" && String(v.completed_at || "").slice(0, 10) === today) {
                paidToday += Number(v.amount) || 0;
                paidCount += 1;
            }
        });
    }

    return {
        status: "ok",
        updatedAt: Date.now(),
        appointments,
        todos: (admin.todos || []).map((t) => ({ id: Number(t.id), text: String(t.text || ""), done: !!Number(t.done) })),
        summary: {
            total: appointments.length,
            done: appointments.filter((a) => a.done).length,
            canSeePayments,
            paidToday,
            paidCount
        }
    };
}

// To-do changes from the widget: add, tick / untick.
async function todoAction(payload) {
    const allowed = { todo_add: ["title"], todo_update: ["id", "done"] };
    const fields = allowed[payload && payload.action];
    if (!fields) throw new Error("Unknown action");
    const body = { action: payload.action };
    fields.forEach((f) => { body[f] = payload[f]; });
    if (body.title !== undefined) body.title = String(body.title).trim().slice(0, 160);
    if (body.id !== undefined) body.id = Number(body.id);
    if (body.done !== undefined) body.done = !!body.done;

    const send = async () => {
        if (!csrfToken) await loadPageInfo();
        return json("novadent-admin-data.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, csrf_token: csrfToken })
        });
    };
    try {
        return await send();
    } catch (e) {
        if (e.status === 403) { // token changed (new login): fetch it again once
            csrfToken = null;
            return send();
        }
        throw e;
    }
}

// Called after a log in / log out in the dashboard.
function resetLogin() {
    csrfToken = null;
    blockedModes = [];
}

function setLogger(l) {
    log = l;
}

module.exports = { load, todoAction, resetLogin, setLogger, LoggedOut };
