// meetings.js — Meetings (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderMeetings (theirs app.js L707):
// page head "Meetings" + "＋ Prepare meeting", and one card per meeting
// (title, date · time, status pill, Attendees / Agenda / Notes, and
// "Open meeting pack" / Delete — both working).
// REPLACED AND DELETED (replace-don't-layer): the add-a-meeting form
// (buildAddForm / paintScheduleForm), the Meeting notes / transcript panel
// (buildTranscript), the calendar-event merge machinery and the
// connection-gated controls (calControls / gatedControls /
// syncedConnection / openPack / paintPack) — none of them is on theirs'
// Meetings page. Data: GET /records/meeting (demo-data.js serves the demo
// datasets' meetings through it). A My Day "today" nav intent still
// filters the cards to today's meetings. In a demo session, creates /
// edits / deletes act on the page's local copy.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
import { onNavigate, currentSection, consumeNavIntent } from "./router.js";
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
function meetDate(m) { return m.date || m.meets_on || (m.starts_at ? String(m.starts_at).slice(0, 10) : ""); }
function meetTime(m) { return m.time || (m.starts_at ? String(m.starts_at).slice(11, 16) : ""); }
function meetAttendees(m) {
  if (Array.isArray(m.attendees)) return m.attendees.map((a) => (typeof a === "string" ? a : a.name || "")).filter(Boolean).join(", ");
  return m.attendees || "";
}
function meetAgenda(m) { return m.agenda || m.notes || ""; }
function meetNotes(m) { return m.meeting_notes || m.notes_text || ""; }
function meetStatus(m) { return m.status || "Agenda prepared"; }
function isToday(when) {
  if (!when) return false;
  const now = new Date();
  const todayStr = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  return String(when).slice(0, 10) === todayStr;
}

export function mountMeetings(root) {
  root.textContent = "";
  root.classList.add("meetings");
  const ctx = { root, items: [], filter: null, filterLabel: null, stale: true, onSection: true };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Meetings"), el("p", "w6-sub", "Agendas, notes and follow-up actions stay together."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ Prepare meeting", () => openMeetingForm(ctx, null)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);
  ctx.filterLine = el("p", "w6-filter"); ctx.filterLine.setAttribute("role", "status");
  root.appendChild(ctx.filterLine);
  ctx.grid = el("div", "grid grid-2");
  root.appendChild(ctx.grid);
  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);

  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "meetings";
    if (here) {
      const intent = consumeNavIntent("meetings");
      if (intent) { ctx.filter = intent.filter; ctx.filterLabel = intent.label; }
      else if (!ctx.onSection) { ctx.filter = null; ctx.filterLabel = null; }
      if (intent || !ctx.onSection) { ctx.stale = false; consumeDirty("meetings"); loadList(ctx); }
    }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "meetings";
  const intent = consumeNavIntent("meetings");
  if (intent) { ctx.filter = intent.filter; ctx.filterLabel = intent.label; }
  loadList(ctx);
  return ctx;
}

async function loadList(ctx) {
  try {
    const j = await req("/records/meeting");
    ctx.items = itemsOf(j);
    ctx.status.textContent = "";
  } catch (err) {
    ctx.items = [];
    ctx.status.textContent = err.serverText || FALLBACK_MSG;
  }
  paintList(ctx);
}

function paintList(ctx) {
  const grid = ctx.grid;
  grid.textContent = "";
  ctx.filterLine.textContent = "";
  const shown = ctx.filter === "today" ? ctx.items.filter((m) => isToday(meetDate(m))) : ctx.items;
  if (ctx.filter) {
    ctx.filterLine.append(
      el("span", "w6-filter-text helper-text", (ctx.filterLabel || ctx.filter) + " · " + shown.length + " of " + ctx.items.length),
      btn("w6-clear btn btn-sm btn-quiet", "Show all", () => { ctx.filter = null; ctx.filterLabel = null; paintList(ctx); }),
    );
  }
  if (!shown.length) {
    grid.appendChild(el("div", "empty-state", ctx.filter ? "No meetings today." : "No meetings prepared yet."));
    return;
  }
  for (const m of shown) {
    const card = el("section", "card");
    const head = el("div", "card-header");
    const titles = el("div");
    titles.append(el("div", "card-title", m.title || "Meeting"), el("div", "card-subtitle", (meetDate(m) || "") + " · " + (meetTime(m) || "")));
    head.append(titles, el("span", "status draft", meetStatus(m)));
    card.appendChild(head);
    const body = el("div", "card-body");
    const field = (label, value) => {
      const f = el("div", "field");
      f.style.marginTop = "12px";
      f.append(el("label", null, label), el("div", "helper-text", value));
      return f;
    };
    const att = el("div", "field");
    att.append(el("label", null, "Attendees"), el("div", "helper-text", meetAttendees(m)));
    body.append(att, field("Agenda", meetAgenda(m)), field("Notes", meetNotes(m) || "No notes captured yet."));
    const acts = el("div");
    acts.style.marginTop = "14px";
    acts.append(
      btn("btn btn-sm", "Open meeting pack", () => openMeetingForm(ctx, m)),
      document.createTextNode(" "),
      twoStepDelete(ctx, m),
    );
    body.appendChild(acts);
    card.appendChild(body);
    grid.appendChild(card);
  }
}

function twoStepDelete(ctx, m) {
  const b = btn("btn btn-sm btn-danger", "Delete", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to delete"; return; }
    b.disabled = true;
    try {
      if (!activeDemo()) await req("/records/meeting/" + encodeURIComponent(m.id), { method: "DELETE" });
      ctx.items = ctx.items.filter((x) => x.id !== m.id);
      ctx.status.textContent = "Meeting pack deleted" + (activeDemo() ? " from the local demo workspace." : ".");
      paintList(ctx);
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = "Delete";
      ctx.status.textContent = err.serverText || FALLBACK_MSG;
    }
  });
  return b;
}

function openMeetingForm(ctx, m) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const titleIn = el("input"); titleIn.type = "text"; titleIn.value = m ? (m.title || "") : ""; titleIn.placeholder = "Meeting title"; titleIn.required = true;
  const dateIn = el("input"); dateIn.type = "date"; dateIn.value = m ? meetDate(m) : "";
  const timeIn = el("input"); timeIn.type = "time"; timeIn.value = m ? meetTime(m) : "";
  const attIn = el("input"); attIn.type = "text"; attIn.value = m ? meetAttendees(m) : ""; attIn.placeholder = "Names, separated by commas";
  const agendaIn = el("textarea"); agendaIn.value = m ? meetAgenda(m) : ""; agendaIn.placeholder = "Agenda";
  const notesIn = el("textarea"); notesIn.value = m ? meetNotes(m) : ""; notesIn.placeholder = "Notes";
  const statusSel = el("select");
  for (const s of ["Agenda prepared", "Held", "Follow-up needed", "Cancelled"]) {
    const o = el("option", null, s); o.value = s;
    if (m && meetStatus(m) === s) o.selected = true;
    statusSel.appendChild(o);
  }
  form.append(
    mkField("Title", titleIn, true), mkField("Date", dateIn), mkField("Time", timeIn),
    mkField("Attendees", attIn, true), mkField("Agenda", agendaIn, true), mkField("Notes", notesIn, true),
    mkField("Status", statusSel),
  );
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", m ? "Save meeting pack" : "Prepare meeting");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!titleIn.value.trim()) { status.textContent = "Give the meeting a title first."; return; }
    const rec = {
      ...(m || {}),
      id: m ? m.id : "meet-local-" + Date.now(),
      title: titleIn.value.trim(),
      meets_on: dateIn.value, date: dateIn.value,
      starts_at: dateIn.value && timeIn.value ? dateIn.value + "T" + timeIn.value + ":00" : (m ? m.starts_at : ""),
      time: timeIn.value,
      attendees: attIn.value.trim(),
      agenda: agendaIn.value, notes: agendaIn.value,
      meeting_notes: notesIn.value,
      status: statusSel.value,
    };
    try {
      if (!activeDemo()) {
        if (m) await req("/records/meeting/" + encodeURIComponent(m.id), { method: "PATCH", body: rec });
        else await req("/records/meeting", { method: "POST", body: rec });
      }
      if (m) ctx.items = ctx.items.map((x) => (x.id === m.id ? rec : x));
      else ctx.items = [rec, ...ctx.items];
      ctx.status.textContent = (m ? "Meeting pack saved." : "Meeting prepared.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paintList(ctx);
    } catch (err) { status.textContent = err.serverText || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(m ? "Meeting pack" : "Prepare a meeting pack", body);
}
