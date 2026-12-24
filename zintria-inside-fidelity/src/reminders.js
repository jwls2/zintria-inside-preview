// reminders.js — Tasks & reminders (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderTasks (theirs app.js L706):
// page head "Tasks & reminders" + "＋ New task", filter tabs
// All / Open / Completed with the "N total tasks" count, and task rows
// (checkbox, title, due · source, priority tag, Edit / Delete).
// REPLACED AND DELETED (replace-don't-layer): the two-box structure
// ("Open" / "Done this week" group blocks, groupBlock / OPEN_GROUPS) —
// "Done this week" has no counterpart in theirs. Data: GET /tasks plus
// GET /tasks?status=completed, merged by id (the demo resolver serves
// Builder 1's proper task list, so this page's counts agree with My Day
// and Reports); a My Day donut intent still lands on the
// matching tab (open -> Open, done-week -> Completed). In a demo session,
// creates/edits/deletes/toggles act on the page's local copy.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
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
async function getJson(path) {
  const r = await apiFetch(tenantBase() + path, { headers: authHeaders() });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function reqJson(path, { method = "GET", body } = {}) {
  const r = await apiFetch(tenantBase() + path, { method, headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) { const e = new Error((data && data.detail && data.detail.message) || (data && data.message) || ("HTTP " + r.status)); e.status = r.status; throw e; }
  return data;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && (j.items || j.events || j.people)) || []); }

function taskDone(t) {
  return t.done === true || ["completed", "complete", "done"].includes(String(t.status || "").toLowerCase()) || !!t.completed_at;
}
function taskDue(t) { return t.due || t.due_on || (t.due_at ? String(t.due_at).slice(0, 10) : ""); }
function taskSource(t) { return t.source || t.meta || "Task list"; }
function taskPriority(t) { return t.priority || "Normal"; }

export function mountReminders(root) {
  const ctx = { root, filter: "All", tasks: [], onSection: false };
  root.textContent = "";
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Tasks & reminders"), el("p", "w6-sub", "One reliable list of commitments, owners and due dates."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ New task", () => openTaskForm(ctx, null)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);

  const toolbar = el("div", "toolbar");
  ctx.chips = el("div", "filter-row");
  toolbar.appendChild(ctx.chips);
  ctx.countEl = el("span", "muted", "0 total tasks");
  ctx.countEl.style.fontSize = "9px";
  toolbar.appendChild(ctx.countEl);
  root.appendChild(toolbar);

  const card = el("section", "card");
  ctx.listHost = el("div", "card-body");
  card.appendChild(ctx.listHost);
  root.appendChild(card);
  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);

  onNavigate(() => {
    const here = currentSection() === "reminders";
    if (here) {
      const intent = consumeNavIntent("reminders");
      if (intent) ctx.filter = intent.filter === "done-week" || intent.filter === "done" ? "Completed" : "Open";
      if (intent || !ctx.onSection) { consumeDirty("reminders"); load(ctx); }
    }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "reminders";
  const intent = consumeNavIntent("reminders");
  if (intent) ctx.filter = intent.filter === "done-week" || intent.filter === "done" ? "Completed" : "Open";
  load(ctx);
  return ctx;
}

async function load(ctx) {
  const soft = async (path) => { try { return itemsOf(await getJson(path)); } catch { return []; } };
  const [tasks, done] = await Promise.all([soft("/tasks"), soft("/tasks?status=completed")]);
  const byId = new Map();
  for (const t of [...tasks, ...done]) if (t && t.id != null) byId.set(String(t.id), { ...(byId.get(String(t.id)) || {}), ...t });
  ctx.tasks = [...byId.values()];
  paint(ctx);
}

function paint(ctx) {
  ctx.chips.textContent = "";
  for (const f of ["All", "Open", "Completed"]) {
    ctx.chips.appendChild(btn("chip" + (ctx.filter === f ? " active" : ""), f, () => { ctx.filter = f; paint(ctx); }));
  }
  ctx.countEl.textContent = ctx.tasks.length + " total tasks";
  const host = ctx.listHost;
  host.textContent = "";
  const filtered = ctx.tasks.filter((t) => ctx.filter === "All" || (ctx.filter === "Open" ? !taskDone(t) : taskDone(t)));
  if (!filtered.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No tasks in this view"), el("p", null, "Try another filter or create a task."));
    host.appendChild(empty);
    return;
  }
  for (const t of filtered) {
    const row = el("div", "task-row" + (taskDone(t) ? " task-done" : ""));
    const check = el("input", "task-check");
    check.type = "checkbox";
    check.checked = taskDone(t);
    check.setAttribute("aria-label", "Complete " + (t.title || "task"));
    check.addEventListener("change", async () => {
      const next = { ...t, done: check.checked, status: check.checked ? "completed" : "open", completed_at: check.checked ? new Date().toISOString() : null };
      try {
        if (!activeDemo()) await reqJson("/tasks/" + encodeURIComponent(t.id), { method: "PATCH", body: { done: check.checked } });
        ctx.tasks = ctx.tasks.map((x) => (String(x.id) === String(t.id) ? next : x));
        paint(ctx);
      } catch (err) { ctx.status.textContent = err.message || "It could not be completed."; check.checked = !check.checked; }
    });
    row.appendChild(check);
    const text = el("div", "task-text");
    text.append(el("b", null, t.title || "Task"), el("small", null, (taskDue(t) || "") + " · " + taskSource(t)));
    row.appendChild(text);
    row.appendChild(el("span", "priority-tag" + (taskPriority(t) === "High" ? "" : " medium"), taskPriority(t)));
    row.append(
      btn("btn btn-sm", "Edit", () => openTaskForm(ctx, t)),
      twoStepDelete(ctx, t),
    );
    host.appendChild(row);
  }
}

function twoStepDelete(ctx, t) {
  const b = btn("btn btn-sm btn-danger", "Delete", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to delete"; return; }
    b.disabled = true;
    try {
      if (!activeDemo()) await reqJson("/tasks/" + encodeURIComponent(t.id), { method: "DELETE" });
      ctx.tasks = ctx.tasks.filter((x) => String(x.id) !== String(t.id));
      ctx.status.textContent = "Task deleted" + (activeDemo() ? " from the local demo workspace." : ".");
      paint(ctx);
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = "Delete";
      ctx.status.textContent = err.message || "It could not be completed.";
    }
  });
  return b;
}

function openTaskForm(ctx, t) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const titleIn = el("input"); titleIn.type = "text"; titleIn.value = t ? (t.title || "") : ""; titleIn.placeholder = "Task title"; titleIn.required = true;
  const dueIn = el("input"); dueIn.type = "text"; dueIn.value = t ? (taskDue(t) || "") : ""; dueIn.placeholder = "Due, e.g. Today · 10:00";
  const srcIn = el("input"); srcIn.type = "text"; srcIn.value = t ? (t.source || "") : ""; srcIn.placeholder = "Source";
  const priSel = el("select");
  for (const p of ["High", "Normal", "Low"]) {
    const o = el("option", null, p); o.value = p;
    if (t && taskPriority(t) === p) o.selected = true;
    priSel.appendChild(o);
  }
  form.append(mkField("Title", titleIn, true), mkField("Due", dueIn), mkField("Source", srcIn), mkField("Priority", priSel));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", t ? "Save task" : "Create task");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!titleIn.value.trim()) { status.textContent = "Give the task a title first."; return; }
    const rec = { ...(t || {}), id: t ? t.id : "task-local-" + Date.now(), title: titleIn.value.trim(), due: dueIn.value.trim(), due_on: dueIn.value.trim(), source: srcIn.value.trim(), priority: priSel.value, done: t ? taskDone(t) : false, status: t && taskDone(t) ? "completed" : "open" };
    try {
      if (!activeDemo()) {
        if (t) await reqJson("/tasks/" + encodeURIComponent(t.id), { method: "PATCH", body: rec });
        else await reqJson("/tasks", { method: "POST", body: rec });
      }
      if (t) ctx.tasks = ctx.tasks.map((x) => (String(x.id) === String(t.id) ? rec : x));
      else ctx.tasks = [rec, ...ctx.tasks];
      ctx.status.textContent = (t ? "Task saved." : "Task created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  body.append(form, status);
  showFormModal(t ? "Edit task" : "Create a task", body);
}
