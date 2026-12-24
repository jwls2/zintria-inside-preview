// support.js — Support (WS9 REWIRE, 24 Dec 2026).
//
// REPLACED AND DELETED (replace-don't-layer): the B3 rebuild wired this
// page to /support/platform-cases, /support/cases and /support/knowledge
// — addresses that exist NOWHERE in the server, so in a real workspace
// the lists silently painted empty and creating a case failed outright:
// a subscriber could not reach support at all. Those calls, the two
// fictional desks ("Support your customers" cases — no such route) and
// the "Approved support knowledge" section are GONE. What remains is
// the one real desk, wired to the working routes:
//   GET  /tenants/{id}/support-requests          — your requests
//   POST /tenants/{id}/support-requests          — raise one
//   POST /tenants/{id}/support-requests/{id}/reply — reply on one
// (apps/api support_api.py; tickets are support_tickets rows, the
// alert goes to the support team straight away, and replies from the
// team come back on the ticket.)
//
// JULIE'S FEATURE-REQUEST LEG (24 Dec 2026): the create form can mark a
// request as a feature request — something Zintria hasn't got. The
// ticket carries kind='feature_request' (migration 179) and the
// Control Panel queue flags it "Build request — waiting for Julie's
// approval". The customer is only ever told the request has gone to
// the team; nothing about a build is promised on this screen.
//
// Page head keeps theirs' title ("Support, kept in the right place.").
// In demo mode the seeded rows come from the demo dataset's own
// support cases (GET /support-requests via the demo resolver) and new
// requests are saved only in this browser, as the demo note says.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { navigate } from "./router.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(cls, label, onClick) {
  const b = el("button", cls, label);
  if (typeof label === "string" && label.startsWith("＋")) b.classList.add("btn-plus"); // 24 Dec shell fix: glyph-led .btn keeps theirs' 37px line box (styles.css .btn-plus)
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}
function tenantBase() { return "/tenants/" + getState().tenantId; }
function serverMsg(data, fallback) {
  return (data && data.detail && data.detail.message) || (data && typeof data.detail === "string" && data.detail) || (data && data.message) || fallback;
}
const FALLBACK_MSG = "It could not be completed.";
async function req(path, { method = "GET", body } = {}) {
  const r = await apiFetch(tenantBase() + path, {
    method,
    headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON reply */ }
  if (data && data.queued) { const e = new Error("No connection. It was not saved."); e.queued = true; throw e; }
  if (!r.ok) { const e = new Error(serverMsg(data, FALLBACK_MSG)); e.status = r.status; e.data = data; e.serverText = serverMsg(data, ""); throw e; }
  return data;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
function statusLine() { const p = el("p", "w7-status"); p.setAttribute("role", "status"); return p; }

// Demo-created requests live in this browser only (the demo note says
// so); seeded rows always come fresh from the demo dataset.
const DEMO_KEY = "zintria-support-demo-ws9";
function demoCreated() {
  try { const v = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function saveDemoCreated(list) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}
function supportDate(v) {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
// The server's own status labels (support_api.py), used when a row
// arrives without one (demo-seeded rows carry their own).
const STATUS_LABELS = { new: "Sent", working: "Being worked on", waiting_customer: "Waiting for you", done: "Done" };
function statusLabel(t) { return t.status_label || STATUS_LABELS[t.status] || String(t.status || "Sent"); }
function statusTone(t) { return t.status === "done" ? "" : " pending"; }
function kindLabel(t) { return t.kind_label || (t.kind === "feature_request" ? "Feature request" : "Support"); }
// The build-request notice, word for word as the server sends it
// (support_api.build_request_notice) — demo thread parity.
const BUILD_REQUEST_NOTICE = "Thank you for suggesting this. What you've asked for isn't part of Zintria today — it would be an extra add-on, built specially. We've passed it on for a decision. If it's built, it will take a little while, and we'll get back to you either way to let you know. Thank you for helping us make Zintria better.";

export function mountSupport(root) {
  root.textContent = "";
  root.classList.add("support");
  const ctx = { root, requests: [] };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(
    el("div", "page-eyebrow", workspaceEyebrow()),
    el("h1", null, "Support, kept in the right place."),
    el("p", "w6-sub", "Help with Zintria, from the Zintria team. Send a request — or ask for something Zintria hasn't got yet — and follow it here."),
  );
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.append(btn("btn", "Help", () => navigate("help")));
  headActs.append(btn("btn btn-primary", "＋ New request", () => openRequestForm(ctx)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = statusLine();
  root.appendChild(ctx.status);
  ctx.listHost = el("div", "section-spacer");
  root.appendChild(ctx.listHost);
  // WS10: the customer's permission door (restored — see below).
  ctx.accessHost = el("div", "section-spacer");
  root.appendChild(ctx.accessHost);

  const note = el("div", "notice section-spacer", activeDemo()
    ? "DEMO · sample data only. Requests you create are saved only in this browser. In a connected workspace they go straight to the Zintria support team."
    : "Connected workspace · Owners and admins see every request for this business; everyone else sees only their own. Replies from the support team appear on the request itself.");
  root.appendChild(note);

  loadRequests(ctx);
  loadAccess(ctx);
  return ctx;
}

async function loadRequests(ctx) {
  try {
    const rows = itemsOf(await req("/support-requests"));
    ctx.requests = activeDemo() ? [...demoCreated(), ...rows] : rows;
  } catch (err) {
    // Honest failure, never a silently empty list (that was the old
    // page's fault): say it could not load and offer the retry.
    ctx.requests = [];
    ctx.listHost.textContent = "";
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "Your requests could not be loaded"), el("p", null, err.message || FALLBACK_MSG));
    empty.appendChild(btn("btn btn-sm", "Try again", () => loadRequests(ctx)));
    ctx.listHost.appendChild(empty);
    return;
  }
  paint(ctx);
}

function paint(ctx) {
  const host = ctx.listHost;
  host.textContent = "";
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(
    el("div", "card-title", "Your requests"),
    el("div", "card-subtitle", ctx.requests.length + " request(s) · newest first"),
  );
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  if (!ctx.requests.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No requests yet"), el("p", null, "Anything you send to Zintria support will appear here, with its state and the team's replies."));
    body.appendChild(empty);
  }
  for (const t of ctx.requests) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(
      el("b", null, t.subject || (t.message ? t.message.slice(0, 80) : "Support request")),
      el("small", null, kindLabel(t) + " · " + supportDate(t.updated_at || t.created_at)),
    );
    row.appendChild(copy);
    const acts = el("div", "inline-actions");
    acts.appendChild(el("span", "status" + statusTone(t), statusLabel(t)));
    acts.appendChild(btn("btn btn-sm", "Open", () => openRequest(ctx, t)));
    row.appendChild(acts);
    body.appendChild(row);
  }
  card.appendChild(body);
  host.appendChild(card);
}

function openRequest(ctx, t) {
  const body = el("div");
  body.appendChild(el("p", "helper-text",
    kindLabel(t) + " · " + statusLabel(t) + " · " + supportDate(t.created_at)
    + (t.kind === "feature_request" ? " · With the team — if it needs building, it waits for approval before anything is built." : "")));
  if (t.message) body.appendChild(el("p", "helper-text", t.message));
  const thread = el("div", "section-spacer");
  for (const r of t.replies || []) {
    thread.appendChild(el("p", "helper-text", (r.from || "You") + " · " + supportDate(r.at) + " — " + (r.body || "")));
  }
  if ((t.replies || []).length) body.appendChild(thread);

  const form = el("form", "form-grid");
  const replyIn = el("textarea");
  replyIn.placeholder = "Write a reply…";
  const nf = el("div", "field full");
  nf.append(el("label", null, "Reply"), replyIn);
  form.appendChild(nf);
  const status = statusLine();
  const acts = el("div", "heading-actions");
  const send = btn("btn btn-primary", "Send reply"); send.type = "submit";
  acts.append(btn("btn", "Close", () => closeFormModal()), send);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = replyIn.value.trim();
    if (!text) { status.textContent = "Write a reply first."; return; }
    try {
      if (activeDemo()) {
        t.replies = [...(t.replies || []), { from: "You", body: text, at: new Date().toISOString() }];
        if (String(t.id).startsWith("req-local-")) {
          const created = demoCreated().map((x) => (x.id === t.id ? t : x));
          saveDemoCreated(created);
        }
        ctx.status.textContent = "Reply added. (Demo: saved in this browser only.)";
      } else {
        await req("/support-requests/" + encodeURIComponent(t.id) + "/reply", { method: "POST", body: { body: text } });
        ctx.status.textContent = "Reply sent to the support team.";
        await loadRequests(ctx);
      }
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(t.subject || "Support request", body);
}

function openRequestForm(ctx) {
  const body = el("div");
  const form = el("form", "form-grid");
  form.id = "support-create-form";
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const subjIn = el("input"); subjIn.type = "text"; subjIn.maxLength = 120; subjIn.placeholder = "A short description (optional)";
  const msgIn = el("textarea"); msgIn.placeholder = "Tell us what you need…";
  form.append(mkField("Subject", subjIn, true), mkField("Your message", msgIn, true));
  const featWrap = el("div", "field full");
  const featLabel = el("label", null);
  const featIn = el("input"); featIn.type = "checkbox";
  featLabel.append(featIn, document.createTextNode(" This is a feature request — I'm asking for something Zintria hasn't got yet"));
  featWrap.appendChild(featLabel);
  featWrap.appendChild(el("p", "helper-text", "Feature requests go to the Zintria team like any other request. If yours needs building, it is held for approval before anything is built — nothing is promised, and the reply will come back here."));
  form.appendChild(featWrap);
  const status = statusLine();
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Send request"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const subject = subjIn.value.trim();
    const message = msgIn.value.trim();
    if (message.length < 10) { status.textContent = "Tell us a little more first — your message needs at least 10 characters."; return; }
    const kind = featIn.checked ? "feature_request" : "support";
    try {
      if (activeDemo()) {
        // WS9 notification leg (24 Dec 2026): a feature request is a
        // build request — the customer is told at once, in their own
        // thread, mirroring the server's wording exactly (support_api
        // build_request_notice). Demo: the note is stored locally.
        const rec = {
          id: "req-local-" + Date.now(), subject, message, kind,
          status: "new", status_label: "Sent",
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          replies: kind === "feature_request"
            ? [{ from: "Zintria support", body: BUILD_REQUEST_NOTICE, at: new Date().toISOString() }]
            : [],
        };
        saveDemoCreated([rec, ...demoCreated()]);
        ctx.status.textContent = kind === "feature_request"
          ? "Feature request saved. (Demo: saved in this browser only.)"
          : "Request saved. (Demo: saved in this browser only.)";
        await loadRequests(ctx);
      } else {
        const out = await req("/support-requests", { method: "POST", body: { subject, message, kind } });
        ctx.status.textContent = (out && out.message) || "Request sent.";
        await loadRequests(ctx);
      }
      closeFormModal();
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  // Item S (audit 44 drift 5): short plain privacy note, worded strictly
  // to what the server does today (support_api.py: the request is stored
  // as a ticket on this workspace, the support team sees it to answer or
  // fix, and an alert email about it goes to the support team).
  const privNote = el("p", "helper-text priv-note", "Your request is kept as a support ticket on this workspace. The Zintria support team sees it so they can answer or fix it, and an alert email about it goes to the team. See the ");
  const privLink = el("a", null, "Privacy policy"); privLink.href = "legal/privacy.html";
  privNote.appendChild(privLink);
  privNote.appendChild(document.createTextNode(" for how we handle your information."));
  form.appendChild(privNote);
  body.append(form, status);
  showFormModal("Contact Zintria support", body);
}

// ------------------------------------------------------------ support access (WS10)
// JULIE'S RULE (24 Dec 2026): support must be able to ANSWER and FIX —
// support asks "do I have permission to go in and fix it for you", the
// customer grants here, support fixes, and the only thing that leaves
// support for Julie is a build (WS9's leg). The guarded machinery was
// never removed server-side (support_api.py: GET/POST/DELETE
// /tenants/{id}/support-access; grants ≤72h, owner/admin only, every
// grant/revoke/look audit-appended) — what the fidelity rebuild dropped
// was the customer's door: the old build's §6.3 section on this page.
// Restored here in that shape, wired to the same endpoints — no new
// access path, nothing widened: the panel still sees metadata by
// default and content only under an active grant. The state response
// carries support_log — the customer's OWN record of support activity
// (support.* audit events) — painted below in plain sentences, so the
// customer can always see that support was in.
const SUPPORT_LOG_WORDS = {
  "support.access.granted": "Support access turned on",
  "support.access.revoked": "Support access turned off",
  "support.access.view": "Zintria support looked at your account",
  "support.request.create": "You asked Zintria support for help",
  "support.request.customer_reply": "You replied to Zintria support",
};
export function supportLogSentence(action) {
  return SUPPORT_LOG_WORDS[action] || "Support activity";
}
export function humanWhen(isoValue) {
  if (!isoValue) return "";
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// Demo state lives in this browser only (the demo note on the page
// says so); real mode always reads the server's state.
const ACCESS_DEMO_KEY = "zintria-support-access-demo-ws10";
function demoAccessState() {
  try {
    const v = JSON.parse(localStorage.getItem(ACCESS_DEMO_KEY) || "null");
    if (v && typeof v === "object") {
      if (v.active && v.until && new Date(v.until).getTime() <= Date.now()) v.active = false;
      return v;
    }
  } catch { /* fall through to the default */ }
  return { active: false, until: null, granted_at: null, can_change: true, support_log: [] };
}
function saveDemoAccess(state) {
  try { localStorage.setItem(ACCESS_DEMO_KEY, JSON.stringify(state)); } catch { /* storage blocked */ }
}
function demoGrant(hours) {
  const now = new Date();
  const state = demoAccessState();
  state.active = true;
  state.granted_at = now.toISOString();
  state.until = new Date(now.getTime() + hours * 3600 * 1000).toISOString();
  state.support_log = [{ action: "support.access.granted", at: now.toISOString() }, ...(state.support_log || [])];
  saveDemoAccess(state);
  return state;
}
function demoRevoke() {
  const state = demoAccessState();
  state.active = false;
  state.until = null;
  state.support_log = [{ action: "support.access.revoked", at: new Date().toISOString() }, ...(state.support_log || [])];
  saveDemoAccess(state);
  return state;
}

async function loadAccess(ctx) {
  try {
    const state = activeDemo() ? demoAccessState() : await req("/support-access");
    paintAccess(ctx, state);
  } catch {
    ctx.accessHost.textContent = "";
    const card = el("section", "card");
    const body = el("div", "card-body");
    body.appendChild(el("p", "helper-text", "Support access could not load. Try again."));
    body.appendChild(btn("btn btn-sm", "Try again", () => loadAccess(ctx)));
    card.appendChild(body);
    ctx.accessHost.appendChild(card);
  }
}

function paintAccess(ctx, state) {
  const host = ctx.accessHost;
  host.textContent = "";
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(
    el("div", "card-title", "Support access"),
    el("div", "card-subtitle", "Let the Zintria support team look inside this workspace to fix a problem — only with your permission, only for as long as you allow."),
  );
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  const status = statusLine();
  if (state && state.active) {
    body.appendChild(el("p", "helper-text", "Support access is ON until " + humanWhen(state.until) + ". Zintria support can look inside this workspace until then, or until you stop it."));
    for (const row of state.support_log || []) {
      body.appendChild(el("p", "helper-text", supportLogSentence(row.action) + (row.at ? " · " + humanWhen(row.at) : "")));
    }
    if (state.can_change) {
      body.appendChild(btn("btn", "Stop support access", async () => {
        try {
          paintAccess(ctx, activeDemo() ? demoRevoke() : await req("/support-access", { method: "DELETE" }));
          ctx.status.textContent = "Support access stopped.";
        } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
      }));
    }
  } else {
    body.appendChild(el("p", "helper-text", "Support access is off. Zintria support cannot look inside this workspace."));
    for (const row of (state && state.support_log) || []) {
      body.appendChild(el("p", "helper-text", supportLogSentence(row.action) + (row.at ? " · " + humanWhen(row.at) : "")));
    }
    // The grant switch shows ONLY when the server says this member may
    // change it (owner/admin — GRANT_ROLES server-side); no switch and
    // no prose otherwise (the old build's §6.3 discipline).
    if (state && state.can_change === true) {
      body.appendChild(el("p", "helper-text", "Zintria support can see your approvals, connected apps and recent activity while access is on. Every look is written into your activity record above."));
      const win = el("select");
      win.setAttribute("aria-label", "How long");
      for (const h of [24, 72]) {
        const o = el("option", null, h + " hours");
        o.value = String(h);
        win.appendChild(o);
      }
      win.value = "24";
      const sw = el("input");
      sw.type = "checkbox";
      sw.setAttribute("aria-label", "Allow support access");
      sw.addEventListener("change", async () => {
        if (!sw.checked) return;
        sw.disabled = true;
        try {
          paintAccess(ctx, activeDemo() ? demoGrant(Number(win.value)) : await req("/support-access", { method: "POST", body: { hours: Number(win.value) } }));
          ctx.status.textContent = "Support access turned on.";
        } catch (err) { status.textContent = err.message || FALLBACK_MSG; sw.checked = false; }
        finally { sw.disabled = false; }
      });
      const lab = el("label");
      lab.append(sw, document.createTextNode(" Allow support access for "));
      const row = el("div", "inline-actions");
      row.append(lab, win);
      body.appendChild(row);
    }
  }
  body.appendChild(status);
  card.appendChild(body);
  host.appendChild(card);
}
