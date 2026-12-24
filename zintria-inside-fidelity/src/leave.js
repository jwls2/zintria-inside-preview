// leave.js — Leave, Phase 2 Wave 3 (spec: research/wave3-spec-2026-12-19.md
// §5). The Leave desk reads ONE read model: GET /absence (L1). Every figure
// on this screen derives from that single response — taken/booked/left come
// ONLY from its balances[] (F-B5-8: the live fault was two computations on
// one page), row days come from items[].days as sent, and this file contains
// no day arithmetic of its own. The legacy demo read model is never called.
// The cover box is team.js's createCoverBox — ONE painter, two mounts.
// Foundations discipline: every call through api.js, shared state only via
// state.js, paint only inside this screen's mount, no timers. A queued
// (never-stored) write is never reported as saved — req() throws it.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe, ensureMyUserId } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { createCoverBox, mergePeople, assignableNames } from "./team.js";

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
function field(labelText, input) {
  const lab = el("label", "lv-field");
  lab.appendChild(el("span", "lv-field-label", labelText));
  lab.appendChild(input);
  return lab;
}
function dateInput(cls, value) {
  const i = el("input", cls);
  i.type = "date";
  if (value) i.value = String(value).slice(0, 10);
  return i;
}
function wbtn(cls, label, fn) {
  const b = btn(cls, label);
  b.addEventListener("click", async () => {
    if (b.disabled) return;
    b.disabled = true;
    try { await fn(); } finally { b.disabled = false; }
  });
  return b;
}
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
export function mountLeave(root) {
  root.textContent = "";
  root.classList.add("leave");
  const ctx = {
    root,
    data: null,            // the L1 payload of this arrival only
    staffNames: [],        // merged staff names for the Who select (§5.3)
    merged: [],
    kind: null,            // selected kind code from the payload's kinds[]
    draft: { who: "", from: "", to: "", note: "" }, // form draft, kept across kind-toggle repaints
    barred: new Map(),     // absence id -> the server's barred message (self_approval only; cleared on every fresh L1 read)
    myId: null,            // my proven user id (state.js identity), the strong Withdraw ownership key
    confirmFor: null,      // { id, decision, message } — the L3 409 confirmation line
    stale: true,
    onLeave: true,
  };
  root.appendChild(el("h1", "lv-h", "Leave"));
  const status = el("p", "lv-status"); status.setAttribute("role", "status");
  ctx.status = status;
  root.appendChild(status);
  const body = el("div", "lv-body");
  root.appendChild(body);
  ctx.body = body;
  // Cover requests (§5.4): the shared painter from team.js, its own box.
  ctx.cover = createCoverBox({ getAssignNames: () => assignableNames(ctx.merged) });
  root.appendChild(ctx.cover.box);

  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "leave";
    if (here && !ctx.onLeave) { ctx.stale = false; consumeDirty("leave"); loadAll(ctx); }
    ctx.onLeave = here;
  });

  loadAll(ctx);
  return ctx;
}

async function loadAll(ctx) {
  await loadAbsence(ctx);
  loadStaffNames(ctx);
  ctx.cover.load();
}

// The identity load (shared with HR approvals): GET /auth/me returns
// the session's own user_id through the one pipeline. Used only as the
// strong ownership key for Withdraw scoping; any failure leaves it
// unproven and the payload's own `me` name is the fallback — exactly
// the server's own _mine order (absence_api).
async function loadIdentity() {
  try {
    const r = await apiFetch("/auth/me", { headers: { ...authHeaders() } });
    if (!r.ok) return null;
    const j = await r.json().catch(() => null);
    return (j && j.user_id) || null;
  } catch { return null; }
}

async function loadAbsence(ctx) {
  try {
    ctx.data = await req("/absence");
    ctx.loadFailed = false;
    // A fresh read re-derives every row's state: a self_approval bar
    // from an earlier read does not survive it (the bar is re-earned
    // by a fresh 403 if the server still bars the decision).
    ctx.barred.clear();
    ctx.myId = await ensureMyUserId(loadIdentity);
  } catch {
    ctx.data = null;
    ctx.loadFailed = true;
  }
  paint(ctx);
}

// The Who select is fed by merged people (members + staff records, §2.3's
// merge) — best-effort beside the L1 load; L1's own names are the fallback.
async function loadStaffNames(ctx) {
  try {
    const [m, s] = await Promise.all([req("/members"), req("/records/staff")]);
    ctx.merged = mergePeople(itemsOf(m), itemsOf(s));
  } catch { ctx.merged = []; }
  const names = new Set();
  for (const r of ctx.merged) if (r.staff || r.member) names.add(r.name);
  for (const b of (ctx.data && ctx.data.balances) || []) names.add(b.person_name);
  for (const i of (ctx.data && ctx.data.items) || []) if (i.person_name) names.add(i.person_name);
  ctx.staffNames = [...names].filter(Boolean);
  paintForm(ctx);
}

function paint(ctx) {
  const body = ctx.body;
  body.textContent = "";
  if (ctx.loadFailed || !ctx.data) {
    const p = el("p", "lv-empty", "Leave could not load. Try again.");
    p.appendChild(btn("lv-act", "Try again", () => loadAll(ctx)));
    body.appendChild(p);
    return;
  }
  const d = ctx.data;
  // Off today
  const offBox = el("div", "lv-box lv-off");
  offBox.appendChild(el("h2", "lv-h", "Off today"));
  const off = d.off_today || [];
  if (!off.length) offBox.appendChild(el("p", "lv-empty", "Nobody off today."));
  for (const o of off) offBox.appendChild(el("p", "lv-off-row", (o.person_name || "") + " — " + (o.kind_label || o.kind || "")));
  body.appendChild(offBox);
  // Waiting for approval — managers only in practice: a non-manager's L1
  // is pre-scoped (own_only) and this box is not painted for them (§5.3/L6).
  if (!d.own_only && (d.pending || []).length) {
    const waitBox = el("div", "lv-box lv-waiting");
    waitBox.appendChild(el("h2", "lv-h", "Waiting for approval"));
    for (const item of d.pending) waitBox.appendChild(paintPendingRow(ctx, item));
    body.appendChild(waitBox);
  }
  // The leave list — the box carries its OWN name, never the section's
  // (§7.1.1: no box repeats its parent section's name).
  const listBox = el("div", "lv-box lv-list");
  listBox.appendChild(el("h2", "lv-h", "Time off"));
  const items = d.items || [];
  if (!items.length) listBox.appendChild(el("p", "lv-empty", "No leave yet."));
  for (const item of items) listBox.appendChild(paintItemRow(ctx, item));
  body.appendChild(listBox);
  // Holiday left — balances[] only (§5.2)
  const balBox = el("div", "lv-box lv-balances");
  balBox.appendChild(el("h2", "lv-h", "Holiday left"));
  for (const b of d.balances || []) balBox.appendChild(paintBalanceRow(ctx, b));
  body.appendChild(balBox);
  // The form (§5.3) — painted by paintForm so staff names can land async.
  const formSlot = el("div", "lv-form-slot");
  body.appendChild(formSlot);
  ctx.formSlot = formSlot;
  paintForm(ctx);
}

// ------------------------------------------------------------ rows
function coverLine(item) {
  if (item.cover_state === "unchecked_no_rota") return "Cover could not be checked — no rota in Zintria";
  if (item.cover_person) return "Cover: " + item.cover_person;
  return "";
}

function isOwnRow(ctx, item) {
  if (item.subject && item.subject !== "staff") return false;
  if (item.user_id && ctx.myId && String(item.user_id) === String(ctx.myId)) return true;
  const me = ((ctx.data && ctx.data.me) || "").trim().toLowerCase();
  return !!me && !!item.person_name && item.person_name.trim().toLowerCase() === me;
}

function paintItemRow(ctx, item) {
  const row = el("div", "lv-item");
  row.dataset.absenceId = item.id;
  row.appendChild(el("span", "lv-item-main",
    (item.person_name || "") + " — " + (item.kind_label || item.kind || "") + " · " +
    (item.starts_on || "") + " to " + (item.ends_on || "") + " · " + (item.days != null ? item.days + (item.days === 1 ? " day" : " days") : "")));
  row.appendChild(el("span", "lv-item-status", item.status_label || item.status || ""));
  const cl = coverLine(item);
  if (cl) row.appendChild(el("span", "lv-item-cover", cl));
  // Withdraw / Remove (L4): managers on any live row; non-managers only
  // on their OWN requested rows (§5.3) — the screen offers nothing the
  // server would hide (404). Ownership mirrors the server's own _mine
  // (absence_api): staff rows only; the row's user_id against my proven
  // identity when both are present, else the payload's `me` name
  // against the row's person_name (trimmed, case-insensitive).
  const live = !["cancelled", "declined"].includes(item.status);
  const canWithdraw = live && (ctx.data.can_manage || (item.status === "requested" && isOwnRow(ctx, item)));
  if (canWithdraw) {
    const label = item.status === "requested" ? "Withdraw" : "Remove";
    const b = btn("lv-act", label);
    twoStep(b, "Press again to " + label.toLowerCase(), async () => {
      try {
        await req("/absence/" + encodeURIComponent(item.id) + "/cancel", { method: "POST", body: {} });
        ctx.status.textContent = "";
        loadAbsence(ctx);
        ctx.cover.load();
      } catch (err) { ctx.status.textContent = errorStatus(err, FALLBACK_MSG); b.dataset.sure = ""; b.textContent = label; }
    });
    row.appendChild(b);
  }
  return row;
}

function paintPendingRow(ctx, item) {
  const row = el("div", "lv-pending-row");
  row.dataset.absenceId = item.id;
  row.appendChild(el("span", "lv-item-main",
    (item.person_name || "") + " — " + (item.kind_label || item.kind || "") + " · " +
    (item.starts_on || "") + " to " + (item.ends_on || "")));
  const status = el("p", "lv-status"); status.setAttribute("role", "status");
  if (ctx.barred.has(item.id)) {
    // The server barred this decision (self_approval): its own message
    // stands where the buttons were — never a silent no-op (§5.3).
    status.textContent = ctx.barred.get(item.id);
    row.appendChild(status);
    return row;
  }
  const acts = el("div", "lv-actions");
  const decide = async (decision) => {
    try {
      await req("/absence/" + encodeURIComponent(item.id) + "/decision", { method: "POST", body: { decision } });
      ctx.status.textContent = "";
      loadAbsence(ctx);
    } catch (err) {
      if (err.status === 409 && err.data && err.data.detail && err.data.detail.code === "confirm_required") {
        // Two-step by design: the 409's message IS the confirmation line.
        ctx.confirmFor = { id: item.id, decision, message: err.serverText || err.message };
        paint(ctx);
      } else if (err.status === 403 && err.data && err.data.detail && err.data.detail.code === "self_approval") {
        // Only a self_approval 403 bars the row. Any other refusal is
        // painted as the row's status and the buttons stay.
        ctx.barred.set(item.id, err.serverText || err.message);
        paint(ctx);
      } else status.textContent = errorStatus(err, FALLBACK_MSG);
    }
  };
  // First-step decision buttons go through wbtn like every other write
  // on this screen: one press, one dispatch, however fast the repeats.
  acts.appendChild(wbtn("lv-act", "Approve", () => decide("approve")));
  acts.appendChild(wbtn("lv-act", "Decline", () => decide("decline")));
  // Ask for more info: Question + Send question (L3 decision "ask").
  const askBox = el("div", "lv-ask-box");
  acts.appendChild(btn("lv-act", "Ask for more info", () => {
    askBox.textContent = "";
    const q = el("input", "lv-in-question");
    q.type = "text";
    q.setAttribute("aria-label", "Question");
    askBox.appendChild(field("Question", q));
    askBox.appendChild(wbtn("primary", "Send question", async () => {
      try {
        await req("/absence/" + encodeURIComponent(item.id) + "/decision", {
          method: "POST",
          body: { decision: "ask", message: q.value.trim() || "Please add a bit more detail." },
        });
        ctx.status.textContent = "";
        loadAbsence(ctx);
      } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
    }));
    askBox.appendChild(btn("lv-act", "Cancel", () => { askBox.textContent = ""; }));
    q.focus();
  }));
  row.appendChild(acts);
  row.appendChild(askBox);
  if (ctx.confirmFor && ctx.confirmFor.id === item.id) {
    const conf = el("div", "lv-confirm");
    conf.appendChild(el("p", "lv-confirm-msg", ctx.confirmFor.message));
    const yesLabel = ctx.confirmFor.decision === "approve" ? "Yes, approve" : "Yes, decline";
    conf.appendChild(wbtn("primary", yesLabel, async () => {
      try {
        await req("/absence/" + encodeURIComponent(item.id) + "/decision", {
          method: "POST",
          body: { decision: ctx.confirmFor.decision, confirm: true },
        });
        ctx.confirmFor = null;
        ctx.status.textContent = "";
        loadAbsence(ctx);
        ctx.cover.load();
      } catch (err) {
        if (err.status === 403 && err.data && err.data.detail && err.data.detail.code === "self_approval") { ctx.barred.set(item.id, err.serverText || err.message); ctx.confirmFor = null; paint(ctx); }
        else status.textContent = errorStatus(err, FALLBACK_MSG);
      }
    }));
    conf.appendChild(btn("lv-act", "Not now", () => { ctx.confirmFor = null; paint(ctx); }));
    row.appendChild(conf);
  }
  row.appendChild(status);
  return row;
}

function paintBalanceRow(ctx, b) {
  const row = el("div", "lv-balance");
  row.dataset.person = b.person_name;
  // §5.2's exact rendering: figures ONLY from this balances[] entry. A
  // null allowance renders taken/booked only — no left figure is ever
  // computed here from a missing allowance.
  let line = (b.person_name || "") + ": " + b.holiday_days + " taken · " + b.requested_days + " booked";
  if (b.allowance != null) line += " · " + b.left + " left of " + b.allowance;
  if (b.allowance_source) line += " · " + b.allowance_source;
  row.appendChild(el("span", "lv-balance-line", line));
  if (ctx.data && ctx.data.can_manage) {
    const days = el("input", "lv-in-allowance");
    days.type = "number";
    days.min = "0";
    days.max = "366";
    if (b.allowance != null) days.value = String(b.allowance);
    days.setAttribute("aria-label", "Days per year");
    const wrap = el("div", "lv-actions");
    wrap.appendChild(field("Days per year", days));
    wrap.appendChild(wbtn("primary", "Save allowance", async () => {
      const v = days.value.trim();
      if (v === "") { ctx.status.textContent = "Add the days per year."; return; }
      try {
        await req("/absence/allowance", { method: "PUT", body: { person_name: b.person_name, days_per_year: Number(v) } });
        ctx.status.textContent = "Saved.";
        loadAbsence(ctx);
      } catch (err) { ctx.status.textContent = errorStatus(err, FALLBACK_MSG); }
    }));
    row.appendChild(wrap);
  }
  return row;
}

// ------------------------------------------------------------ the form (§5.3)
function paintForm(ctx) {
  const slot = ctx.formSlot;
  if (!slot || !ctx.data) return;
  slot.textContent = "";
  const d = ctx.data;
  const form = el("form", "lv-form");
  const status = el("p", "lv-status"); status.setAttribute("role", "status");
  // Who — managers pick from merged staff names; a non-manager gets NO
  // Who field (naming someone else is a 403 the screen designs out).
  let whoSel = null;
  if (d.can_manage) {
    whoSel = el("select", "lv-in-who");
    whoSel.setAttribute("aria-label", "Who");
    for (const n of ctx.staffNames) {
      const o = el("option", null, n);
      o.value = n;
      whoSel.appendChild(o);
    }
    if (ctx.draft.who) whoSel.value = ctx.draft.who;
    whoSel.addEventListener("change", () => { ctx.draft.who = whoSel.value; });
    form.appendChild(field("Who", whoSel));
  }
  // Kind — buttons from the payload's kinds[], as the server labels them.
  const kinds = d.kinds || [];
  if (!ctx.kind || !kinds.some((k) => k.code === ctx.kind)) {
    const hol = kinds.find((k) => k.code === "holiday");
    ctx.kind = hol ? hol.code : (kinds[0] && kinds[0].code) || null;
  }
  const kindWrap = el("div", "lv-kinds");
  kindWrap.appendChild(el("span", "lv-field-label", "Kind"));
  for (const k of kinds) {
    const b = btn("lv-kind" + (ctx.kind === k.code ? " is-on" : ""), k.label, () => {
      const f = slot.querySelector(".lv-in-from"), t = slot.querySelector(".lv-in-to"), n = slot.querySelector(".lv-in-note"), w = slot.querySelector(".lv-in-who");
      if (w) ctx.draft.who = w.value;
      if (f) ctx.draft.from = f.value;
      if (t) ctx.draft.to = t.value;
      if (n) ctx.draft.note = n.value;
      ctx.kind = k.code;
      paintForm(ctx);
    });
    b.dataset.kind = k.code;
    kindWrap.appendChild(b);
  }
  form.appendChild(kindWrap);
  const from = dateInput("lv-in-from", ctx.draft.from);
  const to = dateInput("lv-in-to", ctx.draft.to);
  form.append(field("From", from), field("To", to));
  const note = el("input", "lv-in-note");
  note.type = "text";
  note.value = ctx.draft.note || "";
  form.appendChild(field("Note", note));
  // One form, one honest submit label, decided from the payload's own
  // can_manage — never from the View As role (§5.1.5).
  const submit = btn("primary", d.can_manage ? "Record leave" : "Ask for time off");
  submit.type = "submit";
  const cancel = btn("lv-act", "Cancel", () => {
    ctx.draft = { who: "", from: "", to: "", note: "" };
    from.value = ""; to.value = ""; note.value = "";
    if (whoSel) whoSel.selectedIndex = 0;
    status.textContent = "";
  });
  form.append(submit, cancel, status);
  let saving = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;
    const body = { kind: ctx.kind, starts_on: from.value, ends_on: to.value || from.value };
    if (d.can_manage && whoSel) body.person_name = whoSel.value;
    if (note.value.trim()) body.note = note.value.trim();
    if (!body.kind || !body.starts_on || (d.can_manage && !body.person_name)) {
      status.textContent = "Fill in who, the kind and the dates.";
      return;
    }
    saving = true;
    submit.disabled = true;
    try {
      const res = await req("/absence", { method: "POST", body });
      const msg = res && res.status === "requested"
        ? "Asked for. A manager needs to approve it."
        : "Recorded for " + ((res && (res.recorded_for || res.person_name)) || body.person_name || "") + ".";
      ctx.draft = { who: "", from: "", to: "", note: "" };
      from.value = ""; to.value = ""; note.value = "";
      await loadAbsence(ctx);
      ctx.cover.load();
      // The re-read repainted the form — the outcome line lands on the
      // screen-level status, which survives repaints.
      ctx.status.textContent = msg;
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
    finally { saving = false; submit.disabled = false; }
  });
  slot.appendChild(form);
}
