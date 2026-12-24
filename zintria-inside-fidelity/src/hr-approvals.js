// hr-approvals.js — HR approvals, Phase 2 Wave 3 (spec:
// research/wave3-spec-2026-12-19.md §6). A queue screen only: the Hiring
// box (hire decisions through the records API's decide-hire route — the
// live screen's front-end-only Approve, which set a localStorage flag and
// called no API, is NOT reproduced) and the Waiting for you box (the one
// generic approvals system, decided through /approvals/<id>/decide).
// TRC-094: the two-person rule stands exactly as the server enforces it
// (a parked Julie ruling — nothing here changes it); this screen renders
// it honestly — an item I requested carries NO buttons and the barred
// line, never a silent no-op. No docs box, no roles box, no fold
// or disclosure region anywhere on this screen.
// Identity: my user id comes from GET /auth/me — the backend's own
// session-identity record, which returns the presented token's
// user_id — loaded once through state.js's ensureMyUserId and held in
// memory only (no storage key: the access token is opaque and carries
// no identity, and the old atlas_user key was never written by any
// sign-in in this tree). It is compared with each item's
// requested_by_id. FAIL-CLOSED: while identity is absent or unproven,
// EVERY item is treated as barred (no decide buttons) — the screen
// never fails open.
// Foundations discipline: every call through api.js, shared state only
// via state.js, paint only inside this screen's mount, no timers. A
// queued (never-stored) write is never reported as saved — req() throws it.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
import { paintApprovalQueue } from "./approvals.js";
import { onNavigate, currentSection, goBack } from "./router.js";

// ------------------------------------------------------------ small helpers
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
function errorStatus(err, fallback) {
  if (err && err.queued) return err.message;
  if (err && err.serverText) return err.serverText;
  return fallback;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
function twoStep(b, armedLabel, action) {
  b.addEventListener("click", async () => {
    if (b.disabled) return; // entry check: refuse re-entry while a write is in flight
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = armedLabel; return; }
    b.disabled = true;
    try { await action(); } finally { b.disabled = false; }
  });
  return b;
}
// ------------------------------------------------------------ the screen
export function mountHrApprovals(root) {
  root.textContent = "";
  root.classList.add("hr-approvals");
  const ctx = { root, stale: true, onHr: true };
  // Restyle §5.3: head carries a count pill painted ONLY after the queue
  // load resolves (never a pre-load "0 waiting"); pill is a label, not a
  // control. Count = rows the queue painter actually painted.
  const head = el("div", "hr-head");
  head.appendChild(el("h1", "hr-h", "HR approvals"));
  const countPill = el("span", "hr-count", "");
  countPill.hidden = true;
  head.appendChild(countPill);
  // F-B5-5 / TRC-049 (D8): the in-surface back-path. The product's view
  // pattern is a "Back" control (Users person panel, Nursery child
  // detail); forms abandon with "Cancel" (Team record form, Leave form)
  // and this screen is a view, not a form. This surface was the one view
  // with no in-surface Back at all. It calls the router's own goBack —
  // the same explicit-stack destination the shell pill names — so the
  // two can never disagree; no second back mechanism is added.
  head.appendChild(btn("hr-act", "Back", () => goBack()));
  ctx.countPill = countPill;
  root.appendChild(head);
  const status = el("p", "hr-status"); status.setAttribute("role", "status");
  ctx.status = status;
  root.appendChild(status);

  const hireBox = el("div", "hr-box hr-hiring");
  hireBox.appendChild(el("h2", "hr-h", "Hiring"));
  const hireList = el("div", "hr-hire-list");
  hireBox.appendChild(hireList);
  root.appendChild(hireBox);
  ctx.hireList = hireList;

  const waitBox = el("div", "hr-box hr-waiting");
  waitBox.appendChild(el("h2", "hr-h", "Waiting for you"));
  const allMine = el("p", "hr-all-mine");
  allMine.hidden = true;
  const waitList = el("div", "hr-wait-list");
  waitBox.append(allMine, waitList);
  root.appendChild(waitBox);
  Object.assign(ctx, { allMine, waitList });

  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "hr-approvals";
    if (here && !ctx.onHr) { ctx.stale = false; consumeDirty("hr-approvals"); loadAll(ctx); }
    ctx.onHr = here;
  });

  loadAll(ctx);
  return ctx;
}

function loadAll(ctx) {
  loadHiring(ctx);
  loadApprovals(ctx);
}

// ------------------------------------------------------------ Hiring (§6.1)
async function loadHiring(ctx) {
  const box = ctx.hireList;
  try {
    const data = await req("/records/candidate");
    const pending = itemsOf(data).filter((c) => c.hire_status === "pending");
    box.textContent = "";
    if (!pending.length) { box.appendChild(el("p", "hr-empty", "Nothing waiting.")); return; }
    for (const c of pending) {
      const row = el("div", "hr-hire-row");
      row.dataset.candidateId = c.id;
      row.appendChild(el("span", "hr-hire-name", c.full_name || "Candidate"));
      const vac = c.vacancy || c.vacancy_title || c.vacancy_id || "";
      if (vac) row.appendChild(el("span", "hr-hire-vacancy", String(vac)));
      const status = el("p", "hr-status"); status.setAttribute("role", "status");
      const decide = async (approve, b, label) => {
        try {
          await req("/records/candidate/" + encodeURIComponent(c.id) + "/decide-hire", { method: "POST", body: { approve } });
          ctx.status.textContent = "";
          loadHiring(ctx);
        } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); b.dataset.sure = ""; b.textContent = label; }
      };
      const ap = btn("primary", "Approve hire");
      twoStep(ap, "Press again to approve hire", () => decide(true, ap, "Approve hire"));
      const dc = btn("hr-act", "Decline");
      twoStep(dc, "Press again to decline", () => decide(false, dc, "Decline"));
      row.append(ap, dc, status);
      box.appendChild(row);
    }
  } catch (err) {
    box.textContent = "";
    box.appendChild(el("p", "hr-empty", errorStatus(err, FALLBACK_MSG)));
  }
}

// ------------------------------------------------------------ Waiting for you (§6.2/§6.3)
// The queue painter lives in approvals.js (shared with the Approvals
// screen, composition rebuild); this screen keeps its own heading, status
// and sole-owner elements.
async function loadApprovals(ctx) {
  await paintApprovalQueue(ctx.waitList, {
    allMineEl: ctx.allMine, statusEl: ctx.status, onReload: () => loadApprovals(ctx),
  });
  // §5.3 count pill: from the loaded queue only (painted rows), after load.
  if (ctx.countPill) {
    const n = ctx.waitList.querySelectorAll(".hr-appr-row").length;
    ctx.countPill.textContent = n === 1 ? "1 waiting" : n + " waiting";
    ctx.countPill.hidden = n === 0;
  }
}
