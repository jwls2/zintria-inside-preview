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
  ctx.countEl.style.fontSize = "13px";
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
        // Item G: completing a recurring task spawns exactly ONE next
        // occurrence (the server does the same on transition; in the
        // demo the spawn happens here, once, honouring count/until).
        if (check.checked && t.recurrence && t.recurrence.freq) {
          const nxt = nextOccurrence(t);
          if (nxt) { ctx.tasks = [nxt, ...ctx.tasks]; ctx.status.textContent = "Task completed — the next occurrence was added for " + (nxt.due_on || "") + "."; }
        }
        if (activeDemo()) saveTaskList(ctx.tasks);
        paint(ctx);
      } catch (err) { ctx.status.textContent = err.message || "It could not be completed."; check.checked = !check.checked; }
    });
    row.appendChild(check);
    const text = el("div", "task-text");
    text.append(el("b", null, t.title || "Task"), el("small", null, (taskDue(t) || "") + " · " + taskSource(t)));
    row.appendChild(text);
    row.appendChild(el("span", "priority-tag" + (taskPriority(t) === "High" ? "" : " medium"), taskPriority(t)));
    row.append(
      btn("btn btn-sm", "Details", () => openTaskDetail(ctx, t)),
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
      if (activeDemo()) saveTaskList(ctx.tasks);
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
  // Item G: recurrence fields (recurrence.py clean_rule shape).
  const recSel = el("select");
  for (const [v, l] of [["", "Does not repeat"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]]) { const o = el("option", null, l); o.value = v; if (t && t.recurrence && t.recurrence.freq === v) o.selected = true; recSel.appendChild(o); }
  const recInt = el("input"); recInt.type = "number"; recInt.min = "1"; recInt.value = String((t && t.recurrence && t.recurrence.interval) || 1);
  const recUntil = el("input"); recUntil.type = "date"; recUntil.value = (t && t.recurrence && t.recurrence.until) || "";
  const recCount = el("input"); recCount.type = "number"; recCount.min = "1"; recCount.value = (t && t.recurrence && t.recurrence.count) || "";
  form.append(mkField("Title", titleIn, true), mkField("Due", dueIn), mkField("Source", srcIn), mkField("Priority", priSel),
    mkField("Repeats", recSel), mkField("Repeat every", recInt), mkField("Repeats until", recUntil), mkField("Repeats (times)", recCount));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", t ? "Save task" : "Create task");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!titleIn.value.trim()) { status.textContent = "Give the task a title first."; return; }
    const recurrence = recSel.value ? { freq: recSel.value, interval: Math.max(1, Number(recInt.value) || 1), until: recUntil.value || null, count: recCount.value ? Number(recCount.value) : null } : null;
    const rec = { ...(t || {}), id: t ? t.id : "task-local-" + Date.now(), title: titleIn.value.trim(), due: dueIn.value.trim(), due_on: dueIn.value.trim(), due_at: dueIn.value.trim(), source: srcIn.value.trim(), priority: priSel.value, recurrence, done: t ? taskDone(t) : false, status: t && taskDone(t) ? "completed" : "open" };
    try {
      if (!activeDemo()) {
        if (t) await reqJson("/tasks/" + encodeURIComponent(t.id), { method: "PATCH", body: rec });
        else await reqJson("/tasks", { method: "POST", body: rec });
      }
      if (t) ctx.tasks = ctx.tasks.map((x) => (String(x.id) === String(t.id) ? rec : x));
      else ctx.tasks = [rec, ...ctx.tasks];
      if (activeDemo()) saveTaskList(ctx.tasks);
      ctx.status.textContent = (t ? "Task saved." : "Task created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  body.append(form, status);
  showFormModal(t ? "Edit task" : "Create a task", body);
}


// ------------------------------------------------------------ item G: task detail
function extrasKey() { const d = activeDemo(); return "zintria-batch-" + (d ? d.code : "live") + "-taskextras"; }
function loadExtras() { try { return JSON.parse(localStorage.getItem(extrasKey()) || "{}") || {}; } catch { return {}; } }
function saveExtras(all) { try { localStorage.setItem(extrasKey(), JSON.stringify(all)); } catch { /* session only */ } }
// FIX ROUND 2 (checker area 7): in the demo, created/edited/deleted/
// completed tasks lived only in this page's memory, so a demo-created
// task (and with it, access to its saved sub-steps/comments) vanished
// on reload and its detail read 404'd against the seed list. Persist
// the page's task list on every demo mutation — the demo twin in
// demo-data.js serves this same store (zintria-batch-<code>-tasklist)
// for /tasks and /tasks/{id}, exactly as studioposts/taskextras pair up.
function tasksKey() { const d = activeDemo(); return "zintria-batch-" + (d ? d.code : "live") + "-tasklist"; }
function saveTaskList(tasks) { try { localStorage.setItem(tasksKey(), JSON.stringify(tasks)); } catch { /* session only */ } }
function advanceDue(isoDay, rule) {
  const d = new Date(String(isoDay).slice(0, 10) + "T12:00:00");
  if (Number.isNaN(d.getTime())) return "";
  const n = Number(rule.interval) || 1;
  if (rule.freq === "daily") d.setDate(d.getDate() + n);
  else if (rule.freq === "weekly") d.setDate(d.getDate() + 7 * n);
  else if (rule.freq === "monthly") d.setMonth(d.getMonth() + n);
  else if (rule.freq === "yearly") d.setFullYear(d.getFullYear() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function nextOccurrence(t) {
  const rule = t.recurrence;
  const occ = Number(t.occurrence) || 1;
  const due = advanceDue(taskDue(t), rule);
  if (!due) return null;
  if (rule.count != null && occ >= Number(rule.count)) return null;
  if (rule.until && due > String(rule.until).slice(0, 10)) return null;
  return { ...t, id: "task-local-" + Date.now(), done: false, status: "open", completed_at: null, due, due_on: due, due_at: due, occurrence: occ + 1 };
}
async function openTaskDetail(ctx, t) {
  const demo = !!activeDemo();
  const body = el("div");
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  body.appendChild(el("p", "helper-text", (taskDue(t) || "No due date") + " · " + taskSource(t) + (t.recurrence ? " · Repeats " + t.recurrence.freq : "")));
  const subHost = el("div");
  const comHost = el("div");
  body.append(el("h3", null, "Sub-steps"), subHost, el("h3", null, "Comments"), comHost, status);
  showFormModal(t.title || "Task", body);
  let detail = { subtasks: [], comments: [] };
  if (demo) {
    try { detail = await reqJson("/tasks/" + encodeURIComponent(t.id)); } catch { detail = { subtasks: [], comments: [] }; }
  } else {
    try { detail = await reqJson("/tasks/" + encodeURIComponent(t.id)); } catch (err) { status.textContent = err.message || "The task could not be loaded."; }
  }
  let subtasks = detail.subtasks || [];
  let comments = detail.comments || [];
  const paintSubs = () => {
    subHost.textContent = "";
    if (!subtasks.length) subHost.appendChild(el("p", "helper-text", "No sub-steps yet."));
    for (const sub of subtasks) {
      const row = el("div", "task-row");
      const box = el("input", "task-check"); box.type = "checkbox"; box.checked = !!sub.done;
      box.setAttribute("aria-label", "Complete " + (sub.title || "sub-step"));
      box.addEventListener("change", async () => {
        try {
          if (demo) { sub.done = box.checked; const all = loadExtras(); all[t.id] = { subtasks, comments }; saveExtras(all); }
          else await reqJson("/tasks/" + encodeURIComponent(t.id) + "/subtasks/" + encodeURIComponent(sub.id), { method: "PATCH", body: { done: box.checked } });
          paintSubs();
        } catch (err) { status.textContent = err.message || "It could not be completed."; box.checked = !box.checked; }
      });
      row.append(box, el("span", null, sub.title || ""));
      subHost.appendChild(row);
    }
    const form = el("form", "form-grid");
    const inp2 = el("input"); inp2.type = "text"; inp2.placeholder = "New sub-step";
    form.append(mkFieldLocal("Add a sub-step", inp2, true));
    const add = btn("btn btn-sm btn-primary", "Add sub-step"); add.type = "submit";
    form.appendChild(add);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!inp2.value.trim()) return;
      try {
        if (demo) { const nu = { id: Date.now(), title: inp2.value.trim(), done: false, position: subtasks.length }; subtasks = [...subtasks, nu]; const all = loadExtras(); all[t.id] = { subtasks, comments }; saveExtras(all); }
        else { const out = await reqJson("/tasks/" + encodeURIComponent(t.id) + "/subtasks", { method: "POST", body: { title: inp2.value.trim() } }); subtasks = [...subtasks, out]; }
        inp2.value = "";
        paintSubs();
      } catch (err) { status.textContent = err.message || "It could not be completed."; }
    });
    subHost.appendChild(form);
  };
  const paintComs = () => {
    comHost.textContent = "";
    if (!comments.length) comHost.appendChild(el("p", "helper-text", "No comments yet."));
    for (const c of comments) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(el("b", null, c.author_name || "Team"), el("small", null, String(c.created_at || "").slice(0, 10)), el("p", null, c.body || ""));
      row.appendChild(copy);
      comHost.appendChild(row);
    }
    const form = el("form", "form-grid");
    const inp2 = el("textarea"); inp2.placeholder = "Write a comment…";
    form.append(mkFieldLocal("Add a comment", inp2, true));
    const add = btn("btn btn-sm btn-primary", "Add comment"); add.type = "submit";
    form.appendChild(add);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!inp2.value.trim()) return;
      try {
        if (demo) { const nu = { id: Date.now(), author_name: "Business Owner (demo)", body: inp2.value.trim(), created_at: new Date().toISOString() }; comments = [...comments, nu]; const all = loadExtras(); all[t.id] = { subtasks, comments }; saveExtras(all); }
        else { const out = await reqJson("/tasks/" + encodeURIComponent(t.id) + "/comments", { method: "POST", body: { body: inp2.value.trim() } }); comments = [...comments, out]; }
        inp2.value = "";
        paintComs();
      } catch (err) { status.textContent = err.message || "It could not be completed."; }
    });
    comHost.appendChild(form);
  };
  paintSubs();
  paintComs();
}
function mkFieldLocal(label, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  f.append(el("label", null, label), control);
  return f;
}
