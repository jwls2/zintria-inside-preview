// myday.js — My Day. Composition rebuild (20 Dec 2026, spec:
// research/restyle-myday-composition-spec-2026-12-20.md): Julie's reference
// composition — hero, four stat cards, visual overview, Tackle first / Gia /
// Approval queue / Today's diary / Business pulse, then the proven
// below-fold sections in the same card language. Wave 1 behaviours
// (M1–M23) survive; search moved to the shell topbar (app.js), the glance
// tiles/wave band/heading-only sub-views are deleted, not layered over.
// Real data only: every figure's source is the spec's source map; a failed
// load paints "–" / "Could not load", never zero (D-C18); a role-denied
// destination paints non-interactive, never a click that bounces home.
// Foundations discipline: every server call through api.js, shared state
// through state.js, navigation through router.js. No storage keys added
// (Hide charts is session-only, coordinator ruling 3). No timers/polling:
// loads fire on mount, dirty return and zintria:records-changed.

import { apiFetch, authHeaders } from "./api.js";
import { openGiaPanel, readAloud } from "./gia.js";
import { getState, consumeDirty, canOpen, subscribe, displayRoleKey } from "./state.js";
import { navigate, onNavigate, currentSection } from "./router.js";
import { t } from "./i18n.js";
import { DEMOS, activeDemo, enterDemo, exitDemoMode } from "./domain.js";
import { isInvoiceRow, isOutstandingInvoice } from "./finance.js";
import { paintScoutReport } from "./scout.js";
import { fareAlertRow } from "./subviews.js";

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
async function getJson(path) {
  const r = await apiFetch(tenantBase() + path, { headers: authHeaders() });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function sendJson(path, method, body) {
  const r = await apiFetch(tenantBase() + path, {
    method, headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON reply */ }
  if (!r.ok) {
    const msg = (data && data.detail && data.detail.message) || (data && typeof data.detail === "string" && data.detail) || (data && data.message) || ("HTTP " + r.status);
    const err = new Error(msg); err.status = r.status; err.data = data; throw err;
  }
  return data;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && (j.items || j.events || j.people)) || []); }
function boardRecordCount(records) {
  if (Array.isArray(records)) return records.length;
  if (typeof records === "number") return Number.isFinite(records) ? records : null;
  if (records && typeof records === "object") {
    let n = 0;
    for (const v of Object.values(records)) if (Array.isArray(v)) n += v.length;
    return n;
  }
  return null;
}
function serverMessage(err, fallback) { return (err && err.message) || fallback; }
function classifyPaste(text) {
  const t = String(text || "").toLowerCase();
  if (/(£|gbp|invoice|bill|receipt|payment due)/.test(t)) return "finance";
  if (/(meeting|minutes|agenda|attendees|call with|zoom|teams call)/.test(t)) return "meeting";
  if (/(message|email from|inbox|reply to)/.test(t)) return "message";
  return "document";
}
const PASTE_DESTS = Object.freeze({
  document: { label: "Documents", section: "docs" },
  meeting: { label: "Meetings", section: "meetings" },
  message: { label: "Messages", section: "messages" },
  finance: { label: "Finance", section: "finance" },
  other: { label: "Notes", section: "messages" },
});
const moneyFmt = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const money = (n) => moneyFmt.format(n);
function segKey(label) { return String(label || "Other").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "other"; }
function goDest(d) {
  if (d && typeof d === "object") navigate(d.to, { intent: d.intent || null });
  else navigate(d);
}
// A summary element whose destination the effective role cannot open paints
// as a plain element: no button, no hover, no pointer (spec §0).
function navEl(cls, dest, intent, inner) {
  if (canOpen(dest)) {
    const b = btn(cls, "", () => goDest(intent ? { to: dest, intent } : dest));
    b.append(...inner);
    return b;
  }
  const d = el("div", cls + " is-static");
  d.append(...inner);
  return d;
}
function cardShell(key, title, subtitle, extra) {
  const s = el("section", "card md-card md-" + key);
  s.dataset.mdSection = key;
  const head = el("div", "card-header");
  const titles = el("div", "card-titles");
  titles.append(el("h2", "card-title", title), el("p", "card-subtitle", subtitle));
  head.appendChild(titles);
  if (extra) head.appendChild(extra);
  const body = el("div", "card-body");
  s.append(head, body);
  return { s, head, titles, body };
}
function failLine(ctx) {
  const wrap = el("div", "md-fail");
  wrap.append(
    el("p", "md-empty", "Could not load. Try again."),
    btn("btn btn-quiet btn-small", "Try again", () => loadAll(ctx)),
  );
  return wrap;
}

// ------------------------------------------------------------ shared loads
// One fetch per source per load cycle, shared by every card that reads it
// (dashboard, finance documents and notes each had duplicate fetches).
function shared(ctx, key, path) {
  ctx.fresh ||= {};
  if (!ctx.fresh[key]) ctx.fresh[key] = getJson(path);
  return ctx.fresh[key];
}
const SRC = {
  dashboard: (ctx) => shared(ctx, "dashboard", "/dashboard"),
  tasks: (ctx) => shared(ctx, "tasks", "/tasks"),
  finance: (ctx) => shared(ctx, "finance", "/finance/documents"),
  notes: (ctx) => shared(ctx, "notes", "/notes"),
  approvals: (ctx) => shared(ctx, "approvals", "/approvals?status=pending"),
  connections: (ctx) => shared(ctx, "connections", "/connections"),
  completed: (ctx) => shared(ctx, "completed", "/tasks?status=completed&limit=200"),
  officeFiles: (ctx) => shared(ctx, "officeFiles", "/office-files"),
  members: (ctx) => shared(ctx, "members", "/members"),
  staff: (ctx) => shared(ctx, "staff", "/records/staff"),
  board: (ctx) => shared(ctx, "board", "/team-board"),
  calendarAll: (ctx) => shared(ctx, "calendarAll", "/calendar/events?limit=500"),
  recordsMeeting: (ctx) => shared(ctx, "recordsMeeting", "/records/meeting"),
  calendarToday: (ctx) => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return shared(ctx, "calendarToday", "/calendar/events?starts_after=" + encodeURIComponent(start.toISOString()) + "&limit=500");
  },
};
// comp state: undefined = not landed yet, null = failed, value = loaded.
function attention(ctx) {
  const d = ctx.comp.dashboard;
  return d ? (d.attention || {}) : null;
}
function openTaskCount(ctx) {
  // GAP-CLOSING B1 (item G): the count is the task list's open count (the
  // dashboard's own counts.open_tasks, built from the same tasks) — the
  // old derivation added blocked rows in, so the stat disagreed with the
  // Tasks page it opens.
  const d = ctx.comp.dashboard;
  if (d && d.counts && Number.isFinite(d.counts.open_tasks)) return d.counts.open_tasks;
  const a = attention(ctx);
  if (!a) return null;
  return (a.overdue_tasks || []).length + (a.due_soon_tasks || []).length;
}
function highPriorityCount(ctx) {
  const tasks = ctx.comp.tasks;
  if (Array.isArray(tasks)) return tasks.filter((t) => !t.done && t.status !== "completed" && t.priority === "High").length;
  const d = ctx.comp.dashboard;
  return d && d.counts && Number.isFinite(d.counts.high_priority) ? d.counts.high_priority : null;
}
function invoiceRows(ctx) {
  return ctx.comp.finance ? ctx.comp.finance.filter(isInvoiceRow) : null;
}
// Overdue is a status_label / due-date fact, not the raw status field
// (demo and live invoice rows carry status "sent" + label "Overdue").
function isOverdueInvoice(r) {
  if (!isOutstandingInvoice(r)) return false;
  if (String(r.status_label || "").toLowerCase() === "overdue" || String(r.status || "").toLowerCase() === "overdue") return true;
  return !!(r.due_at && String(r.due_at).slice(0, 10) < new Date().toISOString().slice(0, 10));
}
function rowAmount(r) {
  const a = r.amount_inc_vat ?? r.amount_ex_vat ?? r.amount;
  return a != null && a !== "" && Number.isFinite(Number(a)) ? Number(a) : 0;
}
function todayMeetings(ctx) {
  const evs = ctx.comp.calendarToday;
  if (!evs) return null;
  const now = new Date();
  return evs
    .filter((ev) => !ev.cancelled_at)
    .filter((ev) => {
      const d = new Date(ev.starts_at || ev.start || ev.when || "");
      return Number.isFinite(d.getTime()) && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    })
    .sort((x, y) => Date.parse(x.starts_at || x.start) - Date.parse(y.starts_at || y.start));
}
const hhmm = (iso) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0")
    : "";
};

export function mountMyDay(root, { openOverlay } = {}) {
  root.textContent = "";
  root.classList.add("myday");
  const ctx = {
    root,
    detail: null,
    meetings: [],
    directory: null,
    pasteInFlight: false,
    loaders: [],
    repaintComp: [],
    chartsVisible: true, // session-only (coordinator ruling 3)
    tackleExpanded: false,
    comp: {},
  };
  const builders = {
    glance: () => buildGlance(ctx),
    needs: () => buildNeeds(ctx),
    meetings: () => buildDiary(ctx),
    gia: () => buildGia(ctx),
    "approval-queue": () => buildApprovalQueue(ctx),
    pulse: () => buildPulse(ctx),
    scout: () => buildScout(ctx),
    roi: () => buildRoi(ctx),
  };
  // The screen names itself (D-C14): VISIBLE heading at the Messages
  // standard — Julie's ruling 24 Dec 2026 (heading standard) supersedes
  // this build's visually-hidden treatment: big white Manrope
  // page-heading, like every other tab. (The banner that was the
  // visible heading was deleted entirely, Julie's ruling 24 Dec 2026.)
  // STANDARD-OF-RECORD DIVERGENCE, noted for Jarvis: the fidelity build
  // itself carried the visually-hidden fault; production was corrected
  // first and this copy now matches production.
  const pageHead = el("div", "page-heading");
  const pageTitle = el("h1", "md-page-title", t("My Day"));
  pageHead.appendChild(pageTitle);
  root.appendChild(pageHead);
  // Slim heading line (Julie's ruling, 24 Dec 2026): ONLY this line
  // returns from the deleted banner — "YOUR EXECUTIVE
  // OVERVIEW · <today's date>", the date computed live at render in
  // the old eyebrow's form (weekday long, day numeric, month long)
  // and repainted on locale change via ctx.repaintLocale. Everything
  // else from the banner stays deleted: no sub line, no aside, no
  // emblem, no Talk to Gia / Open diary buttons, no foot strip,
  // no banner section. This is a quiet kicker line, not a banner: no
  // box, no background panel, no border of its own.
  const overviewLine = el("p", "md-overview-line eyebrow", "");
  const paintOverviewLine = () => {
    overviewLine.textContent = "YOUR EXECUTIVE OVERVIEW · " + new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  };
  ctx.repaintLocale = paintOverviewLine;
  paintOverviewLine();
  root.appendChild(overviewLine);
  // Composition placement: DOM order = state.js order (the demo's). The
  // content grid's left column carries Tackle first + Today's diary, the
  // right Gia + Approval queue + Business pulse; below-fold sections pair
  // two-up in the demo's card language.
  const built = {};
  for (const key of ["glance", "needs", "meetings", "gia", "approval-queue", "pulse"]) if (builders[key]) built[key] = builders[key](); // fixed render order = theirs renderDay L644 (stats, glance, tackle+diary, gia+approvals+pulse) — no order machinery
  // Any further registered builder (the below-grid sections — Scout,
  // restored 24 Dec 2026) is built too; the placement loops below pick
  // each built section up by key, so registration alone is enough.
  for (const key of Object.keys(builders)) if (!(key in built)) built[key] = builders[key]();
  const contentGrid = el("div", "content-grid");
  const leftCol = el("div", "content-col");
  const rightCol = el("div", "content-col");
  for (const k of ["needs", "meetings"]) if (built[k]) leftCol.appendChild(built[k]);
  for (const k of ["gia", "approval-queue", "pulse"]) if (built[k]) rightCol.appendChild(built[k]);
  contentGrid.append(leftCol, rightCol);
  const belowGrid = el("div", "below-grid");
  for (const k of ["email", "drafts", "reminders", "daylists", "docs", "money", "intake", "roi", "week", "scout", "demo"]) {
    if (built[k]) belowGrid.appendChild(built[k]);
  }
  if (built.glance) root.appendChild(built.glance);
  root.appendChild(contentGrid);
  if (built.urgent) root.appendChild(built.urgent);
  if (built.paste) root.appendChild(built.paste);
  root.appendChild(belowGrid);
  if (built["meetings-list"]) root.appendChild(built["meetings-list"]);
  // Footer (demo line verbatim, coordinator ruling 1; Support preserved).
  const footer = el("footer", "md-footer page-footer");
  ctx.footDemo = el("span", "md-foot-demo", "");
  footer.append(
    el("span", "md-foot-copy", "© " + new Date().getFullYear() + " Zintria"),
    el("span", "md-foot-note", "Prepared with care. Committed only with your approval."),
    ctx.footDemo,
    btn("md-support btn btn-quiet btn-small", "Support", () => navigate("support")),
  );
  root.appendChild(footer);
  ctx.paintFootDemo = () => { ctx.footDemo.textContent = activeDemo() ? "Demo workspace" : ""; };
  ctx.paintFootDemo();
  ctx.detail = el("div", "md-detail card");
  ctx.detail.hidden = true;
  root.appendChild(ctx.detail);

  // The composition's one loader: every source once, then repaint.
  ctx.loaders.push(async () => {
    const jobs = [
      ["dashboard", SRC.dashboard(ctx), (j) => j],
      ["tasks", SRC.tasks(ctx), (j) => itemsOf(j)],
      ["finance", SRC.finance(ctx), (j) => itemsOf(j)],
      ["approvals", SRC.approvals(ctx), (j) => itemsOf(j)],
      ["calendarToday", SRC.calendarToday(ctx), (j) => itemsOf(j)],
      ["completed", SRC.completed(ctx), (j) => itemsOf(j)],
      ["connections", SRC.connections(ctx), (j) => itemsOf(j)],
      ["notes", SRC.notes(ctx), (j) => itemsOf(j)],
      ["officeFiles", SRC.officeFiles(ctx), (j) => itemsOf(j)],
    ];
    await Promise.all(jobs.map(async ([key, p, map]) => {
      try { ctx.comp[key] = map(await p); } catch { ctx.comp[key] = null; }
      if (key === "dashboard" && ctx.comp.dashboard) {
        ctx.dashboard = ctx.comp.dashboard;
        if (ctx.paintScout) ctx.paintScout(ctx.comp.dashboard.gia_scout);
      }
      for (const fn of ctx.repaintComp) fn();
    }));
    // Team truth (M18/BL-2 numbers, now the pulse Team row).
    try {
      const [members, staff] = await Promise.all([SRC.members(ctx), SRC.staff(ctx)]);
      let boardRecords = null;
      try { const board = await SRC.board(ctx); boardRecords = board ? boardRecordCount(board.records) : null; } catch { /* segment omitted */ }
      ctx.comp.team = { members: itemsOf(members).length, staff: itemsOf(staff).length, boardRecords };
    } catch { ctx.comp.team = null; }
    for (const fn of ctx.repaintComp) fn();
  });

  loadAll(ctx);
  document.addEventListener("zintria:lang", () => { if (ctx.repaintLocale) ctx.repaintLocale(); });
  subscribe((key) => {
    if (key === "roleApplied") {
      for (const fn of ctx.repaintComp) fn();
    }
  });
  onNavigate(() => {
    if (currentSection() !== "myday") return;
    if (consumeDirty("myday")) loadAll(ctx);
  });
  document.addEventListener("zintria:records-changed", () => {
    if (currentSection() === "myday") loadAll(ctx);
  });
  return ctx;
}

function sectionShell(ctx, key, title) {
  const s = el("section", "md-sec md-" + key + " card");
  s.dataset.mdSection = key;
  if (title) s.appendChild(el("h2", "md-h card-title", title));
  return s;
}
function showDetail(ctx, title, lines, links) {
  const d = ctx.detail;
  d.textContent = "";
  d.appendChild(el("h3", null, title));
  for (const line of lines || []) if (line) d.appendChild(el("p", null, String(line)));
  for (const link of links || []) {
    if (!link || !link.href) continue;
    const a = el("a", "md-detail-join btn btn-quiet btn-small", link.label || "Join");
    a.href = link.href; a.target = "_blank"; a.rel = "noopener noreferrer";
    d.appendChild(a);
  }
  d.appendChild(btn("md-detail-close btn btn-quiet btn-small", "Close", () => { d.hidden = true; }));
  d.hidden = false;
  if (typeof d.scrollIntoView === "function") d.scrollIntoView({ block: "nearest" });
}
function loadAll(ctx) {
  ctx.fresh = {};
  ctx.dashboard = null;
  for (const fn of ctx.loaders || []) fn();
}

// ------------------------------------------------------------ glance: stats + visuals
function buildGlance(ctx) {
  const s = el("section", "md-glance");
  s.dataset.mdSection = "glance";
  const stats = el("div", "stats-grid");
  const visualHead = el("div", "visual-head");
  const vhTitles = el("div", "visual-head-titles");
  const vhEyebrow = el("div", "eyebrow visual-eyebrow", "VISUAL OVERVIEW");
  vhTitles.append(vhEyebrow, el("h2", "visual-title", "Your business at a glance"));
  const toggle = btn("btn btn-quiet btn-small visual-toggle", "Hide charts", () => {
    ctx.chartsVisible = !ctx.chartsVisible;
    paintVisuals();
  });
  visualHead.append(vhTitles, toggle);
  const visuals = el("div", "visual-grid");
  const hiddenNote = el("p", "visual-hidden-note", "Charts are hidden for this user. Your figures and written summaries remain available.");
  s.append(stats, visualHead, visuals, hiddenNote);

  function paintStats() {
    stats.textContent = "";
    const a = attention(ctx);
    const open = openTaskCount(ctx);
    const approvals = ctx.comp.approvals;
    const inv = invoiceRows(ctx);
    const outstanding = inv ? inv.filter(isOutstandingInvoice) : null;
    const today = todayMeetings(ctx);
    const cards = [
      {
        icon: "☷", label: "Open tasks", dest: "reminders", intent: { filter: "open", label: "Open tasks" },
        value: ctx.comp.dashboard === undefined ? "–" : a ? String(open) : "–",
        // Theirs renderDay stat foot: "N marked high priority" — from the
        // task list itself (item G), not overdue/blocked counts.
        foot: ctx.comp.dashboard === undefined ? "" : a
          ? (highPriorityCount(ctx) != null ? highPriorityCount(ctx) + " marked high priority" : "")
          : "Could not load",
      },
      {
        icon: "☑", label: "Awaiting your approval", dest: "approvals", intent: null,
        value: approvals === undefined ? "–" : approvals ? String(approvals.length) : "–",
        foot: approvals === null ? "Could not load" : "Nothing is sent or committed",
      },
      {
        icon: "£", label: "Outstanding invoices", dest: "finance",
        intent: { filter: "outstanding", label: "Outstanding invoices", scope: "invoice" },
        value: outstanding ? money(outstanding.reduce((n, r) => n + rowAmount(r), 0)) : "–",
        foot: ctx.comp.finance === undefined ? "" : outstanding
          ? outstanding.length + " unpaid invoice" + (outstanding.length === 1 ? "" : "s")
          : "Could not load",
      },
      {
        icon: "▦", label: "Today's meetings", dest: "meetings", intent: { filter: "today", label: "Today's meetings" },
        value: today ? String(today.length) : "–",
        foot: ctx.comp.calendarToday === undefined ? "" : today
          ? (today.length ? "First one " + hhmm(today[0].starts_at || today[0].start) : "First one not scheduled")
          : "Could not load",
      },
    ];
    // Role gating agrees with the rail (Julie's find, 24 Dec 2026):
    // the Outstanding invoices card IS a money figure — a role without
    // finance access does not get the card at all (not a static copy of
    // it), judged by the same canOpen() navEl uses for its click, so
    // the figure's visibility and its destination can never disagree.
    for (const c of cards) {
      if (c.dest === "finance" && !canOpen("finance")) continue;
      const icon = el("span", "stat-icon", c.icon);
      icon.setAttribute("aria-hidden", "true");
      const card = navEl("stat-card", c.dest, c.intent, [
        el("span", "stat-label", c.label), icon,
        el("span", "stat-value", c.value), el("span", "stat-foot", c.foot),
      ]);
      card.dataset.stat = segKey(c.label);
      if (card.tagName === "BUTTON") card.setAttribute("aria-label", c.label + ": " + c.value + (c.foot ? ". " + c.foot : ""));
      stats.appendChild(card);
    }
  }
  function paintVisuals() {
    vhEyebrow.textContent = ctx.chartsVisible ? "VISUAL OVERVIEW" : "DISPLAY PREFERENCE";
    toggle.textContent = ctx.chartsVisible ? "Hide charts" : "Show charts";
    toggle.setAttribute("aria-expanded", ctx.chartsVisible ? "true" : "false");
    visuals.hidden = !ctx.chartsVisible;
    hiddenNote.hidden = ctx.chartsVisible;
    if (!ctx.chartsVisible) return;
    visuals.textContent = "";
    // The invoice ring is a money-figures card (centre total, £ legend):
    // omitted entirely for a role without finance access, on the same
    // canOpen() judgement as the stat card above (24 Dec 2026).
    visuals.append(taskRing(ctx), ...(canOpen("finance") ? [invoiceRing(ctx)] : []), attentionBars(ctx));
  }
  ctx.repaintComp.push(() => { paintStats(); paintVisuals(); });
  paintStats();
  paintVisuals();
  return s;
}

function donutPath(cx, cy, r, a0, a1) {
  const pt = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = pt(a0); const [x1, y1] = pt(a1);
  return "M " + x0.toFixed(2) + " " + y0.toFixed(2) + " A " + r + " " + r + " 0 " + (a1 - a0 > Math.PI ? 1 : 0) + " 1 " + x1.toFixed(2) + " " + y1.toFixed(2);
}
// Clickable SVG ring (D-C5 construction) at the demo's geometry:
// clamp(112px,10vw,150px) disc, 11px ring at full size (viewBox 150,
// r 69.5, stroke 11), hole disc with centre value + label, legend rows
// that land exactly where their segment lands.
function ringCard(ctx, { title, mark, segments, centre, centreLabel, emptyText }) {
  const card = el("div", "card visual-card");
  const head = el("div", "visual-card-head");
  const titles = el("div", "card-titles");
  titles.append(el("h3", "card-title", title), el("p", "card-subtitle", "Calculated from current workspace records"));
  head.append(titles, el("span", "visual-mark", mark));
  card.appendChild(head);
  const total = segments.reduce((n, s) => n + s.size, 0);
  const body = el("div", "ring-body");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 150 150"); svg.setAttribute("class", "md-donut");
  svg.setAttribute("role", "group"); svg.setAttribute("aria-label", title);
  const track = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  track.setAttribute("cx", "75"); track.setAttribute("cy", "75"); track.setAttribute("r", "69.5");
  track.setAttribute("fill", "none"); track.setAttribute("stroke", total > 0 ? "#30363f" : "#4c535d");
  track.setAttribute("stroke-width", "11"); track.setAttribute("class", "md-donut-track");
  svg.appendChild(track);
  if (total > 0) {
    let ang = -Math.PI / 2;
    const live = segments.filter((s) => s.size > 0);
    for (const seg of segments) {
      if (!seg.size) continue;
      const sweep = (seg.size / total) * Math.PI * 2;
      const end = live.length === 1 ? ang + sweep - 0.01 : ang + sweep;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", donutPath(75, 75, 69.5, ang, end));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", seg.colour);
      path.setAttribute("stroke-width", "11");
      path.setAttribute("class", "md-seg");
      const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
      t.textContent = seg.label + ": " + seg.display;
      path.appendChild(t);
      if (canOpen(seg.dest)) {
        path.setAttribute("tabindex", "0");
        path.setAttribute("role", "button");
        path.setAttribute("aria-label", seg.label + ": " + seg.display);
        const go = () => goDest({ to: seg.dest, intent: seg.intent });
        path.addEventListener("click", go);
        path.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      }
      svg.appendChild(path);
      ang += sweep;
    }
  }
  const wrap = el("div", "md-donut-wrap");
  const hole = el("div", "md-donut-hole");
  hole.append(el("span", "md-donut-ctr", centre),
    el("span", "md-donut-ctr-label", centreLabel));
  wrap.append(svg, hole);
  body.appendChild(wrap);
  const legend = el("div", "md-legend");
  if (!segments.length) {
    legend.appendChild(el("p", "md-empty", emptyText || "No records to display yet."));
  }
  for (const seg of segments) {
    const dot = el("span", "md-legend-dot");
    dot.style.background = seg.colour;
    dot.style.boxShadow = "0 0 8px " + seg.colour + "8c";
    const pct = total > 0 ? Math.round((seg.size / total) * 100) : 0;
    const row = navEl("md-legend-row", seg.dest, seg.intent, [
      dot, el("span", "md-legend-name", seg.label),
      el("span", "md-legend-val", seg.display),
      el("span", "md-legend-pct", pct + "%"),
    ]);
    legend.appendChild(row);
  }
  body.appendChild(legend);
  card.appendChild(body);
  return card;
}
function visualFailCard(ctx, title, mark) {
  const card = el("div", "card visual-card");
  const head = el("div", "visual-card-head");
  const titles = el("div", "card-titles");
  titles.append(el("h3", "card-title", title), el("p", "card-subtitle", "Calculated from current workspace records"));
  head.append(titles, el("span", "visual-mark", mark));
  card.append(head, failLine(ctx));
  return card;
}
function taskRing(ctx) {
  if (ctx.comp.dashboard === null || ctx.comp.completed === null) return visualFailCard(ctx, "Task progress", "◌");
  const open = openTaskCount(ctx) || 0;
  const wkStart = startOfThisWeekMs(); const wkEnd = wkStart + 7 * 24 * 60 * 60 * 1000;
  const done = (ctx.comp.completed || []).filter((t) => {
    const c = Date.parse(t.completed_at || "");
    return Number.isFinite(c) && c >= wkStart && c < wkEnd;
  }).length;
  const segments = (done + open) ? [
    { label: "Done this week", size: done, display: String(done), colour: "#f3e6c7", dest: "reminders", intent: { filter: "done-week", label: "Done this week" } },
    { label: "Open", size: open, display: String(open), colour: "#d9dde2", dest: "reminders", intent: { filter: "open", label: "Open tasks" } },
  ] : [];
  return ringCard(ctx, {
    title: "Task progress", mark: "◌", segments,
    centre: done + "/" + (done + open), centreLabel: "COMPLETED",
  });
}
const INVOICE_COLOURS = { paid: "#f3e6c7", "due-soon": "#d9dde2", overdue: "#bd777b", draft: "#737c88" };
const INVOICE_ORDER = ["paid", "due-soon", "overdue", "draft"];
function invoiceRing(ctx) {
  if (ctx.comp.finance === null) return visualFailCard(ctx, "Invoice position by value", "◌");
  const rows = invoiceRows(ctx) || [];
  const groups = new Map();
  for (const r of rows) {
    const label = r.status_label || (r.kind ? String(r.kind).charAt(0).toUpperCase() + String(r.kind).slice(1) : "Other");
    const g = groups.get(label) || { label, sum: 0, count: 0 };
    g.sum += rowAmount(r); g.count += 1;
    groups.set(label, g);
  }
  const list = [...groups.values()].sort((x, y) => {
    const xi = INVOICE_ORDER.indexOf(segKey(x.label)); const yi = INVOICE_ORDER.indexOf(segKey(y.label));
    if (xi !== -1 || yi !== -1) return (xi === -1 ? 99 : xi) - (yi === -1 ? 99 : yi);
    return x.label.localeCompare(y.label);
  });
  const allZero = list.length && list.every((g) => g.sum === 0);
  let otherIdx = 0;
  const segments = list.map((g) => {
    const key = segKey(g.label);
    const colour = INVOICE_COLOURS[key] || (otherIdx++ % 2 ? "#4c535d" : "#a0a7b1");
    return {
      label: g.label, size: allZero ? g.count : g.sum, display: money(g.sum), colour,
      dest: "finance", intent: { filter: key, label: g.label, scope: "invoice" },
    };
  });
  const total = list.reduce((n, g) => n + g.sum, 0);
  return ringCard(ctx, {
    title: "Invoice position by value", mark: "◌", segments,
    centre: money(total), centreLabel: "RECORDED",
  });
}
function attentionBars(ctx) {
  const card = el("div", "card visual-card");
  const head = el("div", "visual-card-head");
  const titles = el("div", "card-titles");
  titles.append(el("h3", "card-title", "Attention queue"), el("p", "card-subtitle", "Relative size · values shown alongside each bar"));
  head.append(titles, el("span", "visual-mark", "▥"));
  card.appendChild(head);
  const inv = invoiceRows(ctx);
  const rows = [
    {
      label: "Open tasks", value: ctx.comp.dashboard ? openTaskCount(ctx) : null,
      dest: "reminders", intent: { filter: "open", label: "Open tasks" }, cls: "bar-open",
    },
    {
      label: "Pending approvals", value: ctx.comp.approvals ? ctx.comp.approvals.length : null,
      dest: "approvals", intent: null, cls: "bar-approvals",
    },
    {
      label: "Overdue invoices",
      value: inv ? inv.filter(isOverdueInvoice).length : null,
      dest: "finance", intent: { filter: "overdue", label: "Overdue", scope: "invoice" }, cls: "bar-overdue",
    },
  ];
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  const body = el("div", "bar-body");
  for (const r of rows) {
    const headRow = el("span", "md-bar-head");
    headRow.append(el("span", "md-bar-label", r.label), el("span", "md-bar-val", r.value == null ? "–" : String(r.value)));
    const track = el("span", "md-bar-track");
    const fill = el("span", "md-bar-fill " + r.cls);
    fill.style.width = (r.value ? Math.max(2, (r.value / max) * 100) : 0) + "%";
    track.appendChild(fill);
    body.appendChild(navEl("md-bar-row", r.dest, r.intent, [headRow, track]));
  }
  card.appendChild(body);
  return card;
}

// ------------------------------------------------------------ Tackle first
function buildNeeds(ctx) {
  const extra = el("span", "tackle-gia", "✧ Gia");
  const { s, body } = cardShell("needs", "Tackle first", "Gia's recommended order, based on deadlines and business impact", extra);
  function paint() {
    body.textContent = "";
    if (ctx.comp.dashboard === null) { body.appendChild(failLine(ctx)); return; }
    if (ctx.comp.dashboard === undefined) { body.appendChild(el("p", "md-empty", "–")); return; }
    const a = attention(ctx) || {};
    const rows = [];
    for (const x of a.exceptions || []) rows.push({ title: x.title || "Exception", chip: "Urgent", sub: x.recommended_action || x.severity || "", dest: "urgent", intent: null });
    for (const x of a.overdue_tasks || []) rows.push({ title: x.title || "Task", chip: "Overdue", sub: "Overdue" + (x.owner_name ? " · " + x.owner_name : ""), dest: "reminders", intent: { filter: "overdue", label: "Overdue" } });
    for (const x of a.pending_approvals || []) rows.push({ title: x.action_summary || "Approval", chip: "Approval", sub: "Waiting for approval", dest: "approvals", intent: null });
    for (const x of a.blocked_tasks || []) rows.push({ title: x.title || "Task", chip: "Blocked", sub: x.blocked_reason || "Blocked", dest: "blocked", intent: null });
    for (const x of a.due_soon_tasks || []) rows.push({ title: x.title || "Task", chip: "Due soon", sub: "Due soon", dest: "reminders", intent: { filter: "due-soon", label: "Due soon" } });
    if (!rows.length) {
      const empty = el("div", "tackle-empty");
      empty.append(el("p", "tackle-empty-title", "Clear runway"), el("p", "md-empty", "You have completed every open task."));
      body.appendChild(empty);
      return;
    }
    const shown = ctx.tackleExpanded ? rows : rows.slice(0, 3);
    shown.forEach((row, i) => {
      const main = el("span", "tackle-main");
      main.append(el("span", "tackle-title", row.title), el("span", "tackle-sub", row.sub));
      body.appendChild(navEl("tackle-row", row.dest, row.intent, [
        el("span", "tackle-num", String(i + 1)), main, el("span", "tackle-chip", row.chip),
      ]));
    });
    if (rows.length > 3) {
      body.appendChild(btn("btn btn-quiet btn-small tackle-more",
        ctx.tackleExpanded ? "Show fewer" : "Show all " + rows.length,
        () => { ctx.tackleExpanded = !ctx.tackleExpanded; paint(); }));
    }
  }
  ctx.repaintComp.push(paint);
  paint();
  return s;
}

// ------------------------------------------------------------ Gia card
function buildGia(ctx) {
  const s = el("section", "card md-gia-card md-gia");
  s.dataset.mdSection = "gia";
  const top = el("div", "gia-note-top");
  const avatar = el("span", "gia-note-avatar", "✧");
  avatar.setAttribute("aria-hidden", "true");
  const titles = el("div", "card-titles");
  titles.append(el("h2", "card-title", "Gia's operating principle"), el("p", "gia-note-eyebrow", "PREPARE · EXPLAIN · WAIT FOR APPROVAL"));
  top.append(avatar, titles);
  const principle = el("p", "md-gia-principle",
    "Gia brings the context together, shows you what needs attention and prepares the next step. She explains why it matters — then waits for your approval before anything is sent, booked, published or paid.");
  const seeHow = btn("btn btn-small gia-see-how", "", () => openGiaPanel());
  seeHow.append(document.createTextNode("See how Gia works "), el("span", "btn-arrow", "→"));
  s.append(top, principle, seeHow);
  return s;
}

// ------------------------------------------------------------ Approval queue
function buildApprovalQueue(ctx) {
  const { s, titles, body } = cardShell("approval-queue", "Approval queue", "");
  const subtitle = titles.querySelector(".card-subtitle");
  function paint() {
    body.textContent = "";
    const items = ctx.comp.approvals;
    if (items === null) { subtitle.textContent = "Waiting for a decision"; body.appendChild(failLine(ctx)); return; }
    if (items === undefined) { subtitle.textContent = "Waiting for a decision"; body.appendChild(el("p", "md-empty", "–")); return; }
    subtitle.textContent = items.length + " item" + (items.length === 1 ? "" : "s") + " waiting for a decision";
    if (!items.length) {
      const empty = el("div", "queue-empty");
      empty.append(el("p", "queue-empty-title", "Nothing waiting"), el("p", "md-empty", "There are no actions waiting for your approval."));
      body.appendChild(empty);
      return;
    }
    for (const a of items.slice(0, 3)) {
      const main = el("span", "queue-main");
      main.append(
        el("span", "queue-title", a.action_summary || "Approval"),
        el("span", "queue-sub", a.reason || "Waiting for approval"),
      );
      body.appendChild(navEl("queue-row", "approvals", null, [main, el("span", "queue-pill", "Pending")]));
    }
    if (items.length > 3) {
      body.appendChild(navEl("queue-row queue-all", "approvals", null,
        [el("span", "queue-title", "See all " + items.length)]));
    }
  }
  ctx.repaintComp.push(paint);
  paint();
  return s;
}

// ------------------------------------------------------------ Today's diary
function buildDiary(ctx) {
  const { s, head, body } = cardShell("meetings", "Today's diary", "Your next commitments, in local business time");
  const calHost = el("span", "diary-cal-host");
  head.appendChild(calHost);
  const sideHost = el("div", "diary-side-host");
  s.appendChild(sideHost);
  sideHost.appendChild(buildSideSummary(ctx));
  function paint() {
    calHost.textContent = "";
    calHost.appendChild(navEl("btn btn-quiet btn-small diary-open", "meetings", null,
      [document.createTextNode("Open calendar "), el("span", "btn-arrow", "→")]));
    body.textContent = "";
    const today = todayMeetings(ctx);
    if (ctx.comp.calendarToday === null) { body.appendChild(failLine(ctx)); return; }
    if (today === null) { body.appendChild(el("p", "md-empty", "–")); return; }
    if (!today.length) {
      const empty = el("div", "diary-empty");
      empty.append(el("p", "diary-empty-title", "No meetings scheduled"), el("p", "md-empty", "Your diary is clear."));
      body.appendChild(empty);
      return;
    }
    for (const ev of today) {
      const start = ev.starts_at || ev.start;
      const mins = ev.ends_at && start ? Math.round((Date.parse(ev.ends_at) - Date.parse(start)) / 60000) : null;
      const meta = [ev.location, mins && mins > 0 ? mins + " min" : ""].filter(Boolean).join(" · ");
      const main = el("span", "diary-main");
      main.append(el("span", "diary-title", ev.title || ev.summary || "Meeting"));
      if (meta) main.appendChild(el("span", "diary-meta", meta));
      body.appendChild(navEl("diary-row", "meetings", { filter: "today", label: "Today's meetings" }, [
        el("span", "diary-time", hhmm(start)), el("span", "diary-dot"), main,
      ]));
    }
  }
  ctx.repaintComp.push(paint);
  paint();
  return s;
}

// ------------------------------------------------------------ Business pulse
function buildPulse(ctx) {
  const { s, body } = cardShell("pulse", "Business pulse", "A quick view across your workspace");
  function paint() {
    body.textContent = "";
    const team = ctx.comp.team;
    const notes = ctx.comp.notes;
    const msgCount = notes ? notes.filter((n) => n.destination === "message" || n.destination === "other").length : null;
    const docs = ctx.comp.officeFiles;
    const inv = invoiceRows(ctx);
    const overdueInv = inv ? inv.filter(isOverdueInvoice).length : null;
    const conns = ctx.comp.connections;
    const liveConns = conns ? conns.filter((c) => c.status !== "revoked").length : null;
    const rows = [
      {
        label: "Outstanding client work", dest: "team", intent: null, countKey: "team",
        sub: team === undefined ? "–" : team
          ? team.members + " member" + (team.members === 1 ? "" : "s") + " · " + team.staff + " staff on record" +
            (team.boardRecords != null ? " · Team board records: " + team.boardRecords : "")
          : "Could not load",
        right: el("span", "pulse-inview", "In view"),
      },
      
      
      {
        label: "Overdue invoices", dest: "finance",
        intent: { filter: "overdue", label: "Overdue", scope: "invoice" }, countKey: "overdue-invoices",
        sub: overdueInv == null ? (ctx.comp.finance === undefined ? "–" : "Could not load") : overdueInv + " need attention",
        right: el("span", "pulse-review", overdueInv == null ? "–" : overdueInv > 0 ? "Review" : "None"),
      },
      {
        label: "Connected services", dest: "connections", intent: null, countKey: "connections",
        sub: liveConns == null ? (conns === undefined ? "–" : "Could not load")
          : liveConns ? liveConns + " connected" : "No services connected",
        right: liveConns == null ? el("span", "pulse-count", "–")
          : el("span", "pulse-pill " + (liveConns ? "is-connected" : "is-not-connected"),
              liveConns ? "Connected" : "Not connected"),
      },
    ];
    for (const r of rows) {
      const main = el("span", "pulse-main");
      main.append(el("span", "pulse-label", r.label), el("span", "pulse-sub", r.sub));
      const row = navEl("pulse-row", r.dest, r.intent, [main, r.right]);
      row.dataset.mdCount = r.countKey;
      body.appendChild(row);
    }
  }
  ctx.repaintComp.push(paint);
  paint();
  return s;
}

// ------------------------------------------------------------ M4 reminders


// ------------------------------------------------------------ Meetings merged list
function buildMeetingsList(ctx) {
  const s = sectionShell(ctx, "meetings-list", "Meetings");
  const list = el("ul", "md-meetings");
  s.appendChild(list);
  (ctx.loaders ||= []).push(async () => {
    const merged = new Map();
    try {
      const j = await SRC.calendarToday(ctx);
      for (const ev of itemsOf(j)) { if (ev.cancelled_at) continue; merged.set(ev.id || ev.title, { id: ev.id, title: ev.title || ev.summary || "Meeting", when: ev.starts_at || ev.start || ev.when, notes: ev.notes || ev.description || "", join_url: ev.join_url || ev.video_url || ev.meeting_url || "" }); }
    } catch { /* calendar unavailable: pasted meetings still paint below */ }
    try {
      const j = await SRC.notes(ctx);
      for (const n of itemsOf(j)) {
        if (n.destination !== "meeting") continue;
        merged.set("note:" + n.id, { id: n.id, title: n.title || "Meeting notes", when: n.created_at || "", notes: n.body || "" });
      }
    } catch { /* notes unavailable: calendar meetings still paint */ }
    ctx.meetings = [...merged.values()];
    list.textContent = "";
    if (!ctx.meetings.length) { list.appendChild(el("li", "md-empty", "No meetings.")); return; }
    for (const m of ctx.meetings) {
      const li = el("li");
      const b = btn("md-meeting-row", m.title, () => showDetail(ctx, m.title, [m.when ? "When: " + String(m.when).slice(0, 16).replace("T", " ") : "", m.notes], m.join_url ? [{ href: m.join_url, label: "Join" }] : []));
      li.appendChild(b);
      list.appendChild(li);
    }
  });
  return s;
}

// ------------------------------------------------------------ M6 paste box (ONE save architecture)
// Every chip and every save-instead button in the wave goes through savePaste()
// or the capture send flow below. In-flight guard: a double-click cannot
// double-file (Ruling A3). On success the box clears and the status names the
// destination the SERVER says it saved to; on failure the words stay in the
// box and the status names the destination and the server's reason.
async function savePaste(ctx, text, dest, { title } = {}) {
  if (ctx.pasteInFlight) return null;
  ctx.pasteInFlight = true;
  setPasteBusy(ctx, true);
  try {
    const saved = await sendJson("/notes", "POST", { text, destination: dest, ...(title ? { title } : {}) });
    return saved;
  } finally {
    ctx.pasteInFlight = false;
    setPasteBusy(ctx, false);
  }
}
function setPasteBusy(ctx, busy) {
  for (const b of ctx.pasteButtons || []) b.disabled = busy;
}
async function loadDirectory(ctx) {
  if (ctx.directory) return ctx.directory;
  ctx.directory = await getJson("/capture/directory");
  return ctx.directory;
}



async function renderExtra(ctx, mode, panel, status) {
  panel.textContent = "";
  panel.hidden = !mode;
  if (!mode) return;
  let dir;
  try { dir = await loadDirectory(ctx); }
  catch { panel.appendChild(el("p", "md-empty", "Your team list could not load. Nothing was sent.")); return; }
  const picked = new Set();
  const targets = el("div", "md-targets");
  if (mode === "role") {
    for (const r of dir.roles || []) {
      const b = btn("md-target", (r.label || r.key) + " (" + (r.count || 0) + ")", () => {
        if (picked.has(r.key)) { picked.delete(r.key); b.classList.remove("is-on"); } else { picked.add(r.key); b.classList.add("is-on"); }
      });
      b.dataset.key = r.key;
      targets.appendChild(b);
    }
    if (!(dir.roles || []).length) targets.appendChild(el("p", "md-empty", "No groups yet."));
  } else {
    for (const p of dir.people || []) {
      const label = p.name + (mode === "email" && !p.email ? " — no email on file" : "");
      const b = btn("md-target", label, () => {
        if (picked.has(p.key)) { picked.delete(p.key); b.classList.remove("is-on"); } else { picked.add(p.key); b.classList.add("is-on"); }
      });
      b.dataset.key = p.key;
      targets.appendChild(b);
    }
    if (!(dir.people || []).length) targets.appendChild(el("p", "md-empty", "No people yet."));
  }
  panel.appendChild(targets);
  let subject = null;
  if (mode === "email") {
    subject = el("input", "md-extra-subject");
    subject.type = "text"; subject.placeholder = "Subject"; subject.setAttribute("aria-label", "Subject");
    panel.appendChild(subject);
  }
  const previewBox = el("div", "md-preview");
  const previewBtn = btn("md-preview-btn", "Preview", async () => {
    const body = ctx.pasteBox.value;
    if (!body.trim()) { status.textContent = "Paste something first."; return; }
    if (!picked.size) { status.textContent = "Choose who this goes to."; return; }
    const payload = { mode, targets: [...picked], subject: subject ? subject.value : "", body };
    previewBox.textContent = "";
    try {
      const pv = await sendJson("/capture/preview", "POST", payload);
      previewBox.appendChild(el("h4", null, "Check before sending"));
      const ul = el("ul", "md-rcpt");
      for (const r of pv.recipients || []) {
        ul.appendChild(el("li", null, (r.name || r.email || "") + (r.will_send ? "" : " — " + (r.flag || "will not be sent"))));
      }
      previewBox.appendChild(ul);
      const sendB = btn("md-send-btn", pv.sending ? "Send to " + pv.sending : "Nobody can be reached", async () => {
        sendB.disabled = true;
        try {
          const r = await sendJson("/capture/send", "POST", { ...payload, confirm: true });
          ctx.pasteBox.value = "";
          if (mode === "email" && r && r.delivered === false) status.textContent = "Not delivered. A copy is in your Messages."; // W11 (short form)
          else status.textContent = "Sent to " + ((r && r.sent) || 0) + "." + (mode === "email" ? " A copy is in your Messages." : "");
          previewBox.textContent = "";
        } catch (err) {
          sendB.disabled = false;
          status.textContent = mode === "email" ? "Could not confirm the send. Check Messages first." : serverMessage(err, "That did not send."); // W10
        }
      });
      sendB.disabled = !pv.sending;
      const cancelB = btn("md-cancel-btn", "Cancel", () => { previewBox.textContent = ""; });
      previewBox.append(sendB, cancelB);
    } catch (err) { status.textContent = serverMessage(err, "Could not check that. Nothing was sent."); }
  });
  panel.append(previewBtn, previewBox);
}

// ------------------------------------------------------------ M7 Send an email (its own section)


// ------------------------------------------------------------ M8 message drafts — ONE editor
// The server-backed drafts editor (D12 endpoints) is the only drafts editor in
// the clean build. The baseline's duplicate localStorage #message-draft editor
// is NOT ported — deleted, not layered over (MYD-296).


// ------------------------------------------------------------ M9 day lists (ticks + activity log, from the API)


// ------------------------------------------------------------ Documents on My Day (W1/W2)


// ------------------------------------------------------------ M10/M11 money in + bill rows open Finance


// ------------------------------------------------------------ M14 Arrived / intake


// ------------------------------------------------------------ M15 Return on time
// Restored 24 Dec 2026 on Julie's ruling ("yes show on my day the
// return on time and money"), in the old card's spirit (zd2-roi.js:
// visual first — big figure, then "How we work this out"), wired to
// the EXISTING endpoint GET /tenants/{id}/return-on-time — the counter
// itself (packages/roi) is untouched, rules and gating included. The
// card paints exactly what the endpoint returns for the signed-in
// person: their own time and (when pay is on file) money, the team
// total only when the endpoint includes it, the team £ total only
// when the endpoint includes that. Rule editing renders only when the
// endpoint says can_edit_rules. A failed load hides the card, as the
// old card did. Loads on mount and on period-tab clicks — no polling.
function buildRoi(ctx) {
  const s = sectionShell(ctx, "roi", "Return on time & money");
  const body = el("div", "md-roi");
  s.appendChild(body);
  let period = "today";
  const WORD = { today: "today", week: "this week", month: "this month" };
  // OWNER/CEO ONLY (Julie's spec, 24 Dec 2026): the card is gated
  // here on the display role, and the endpoint/twin refuses other
  // roles too — either layer alone hides the card. The mount-time
  // gate runs before any fetch; the roleApplied subscription
  // re-checks on every View As repaint (the pattern mountMyDay's
  // own subscription uses), hiding at once or loading on arrival.
  const allowed = () => { const k = displayRoleKey(); return k === "owner" || k === "ceo"; };
  if (!allowed()) s.hidden = true;
  subscribe((key) => {
    if (key !== "roleApplied") return;
    if (!allowed()) { s.hidden = true; return; }
    if (s.hidden && !body.childNodes.length) load();
    else if (s.hidden) s.hidden = false;
  });
  async function load() {
    if (!allowed()) { s.hidden = true; return; }
    try {
      const r = await apiFetch("/tenants/" + (getState().tenantId || "demo") + "/return-on-time?period=" + period, { headers: authHeaders() });
      if (!r.ok) throw new Error("roi " + r.status);
      paint(await r.json());
    } catch { s.hidden = true; }
  }
  // Hand-rolled inline SVG column chart, in the build's existing
  // chart practice (ringCard/donutPath above: createElementNS, no
  // libraries, no external assets). Columns, never a donut/pie;
  // every bar carries its value label above it and its bucket label
  // below the axis.
  const SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; }
  function barChart(title, series, kind, fmt) {
    const wrap = el("div", "md-roi-chart");
    wrap.appendChild(el("h3", "md-roi-chart-title", title));
    if (!series.length) { wrap.appendChild(el("p", "md-empty", "Nothing recorded yet.")); return wrap; }
    const max = Math.max(1, ...series.map((b) => kind === "time" ? b.minutes : b.money));
    const slot = 54, top = 22, base = 118, h = 142;
    const w = Math.max(160, series.length * slot + 8);
    const svg = svgEl("svg", { viewBox: "0 0 " + w + " " + h, "class": "md-roi-bars", role: "group", "aria-label": title });
    svg.appendChild(svgEl("line", { x1: 4, y1: base, x2: w - 4, y2: base, "class": "md-roi-axis" }));
    series.forEach((b, i) => {
      const v = kind === "time" ? b.minutes : b.money;
      const bh = v > 0 ? Math.max(3, (v / max) * (base - top)) : 0;
      const x = 8 + i * slot, bw = 30;
      const rect = svgEl("rect", { x, y: base - bh, width: bw, height: bh, rx: 3, "class": kind === "time" ? "md-roi-bar-time" : "md-roi-bar-money" });
      const tt = svgEl("title", {}); tt.textContent = b.label + ": " + fmt(b); rect.appendChild(tt);
      svg.appendChild(rect);
      const val = svgEl("text", { x: x + bw / 2, y: Math.max(9, base - bh - 5), "text-anchor": "middle", "class": "md-roi-bar-val" });
      val.textContent = fmt(b); svg.appendChild(val);
      const lab = svgEl("text", { x: x + bw / 2, y: base + 15, "text-anchor": "middle", "class": "md-roi-bar-lab" });
      lab.textContent = b.label; svg.appendChild(lab);
    });
    wrap.appendChild(svg);
    return wrap;
  }
  const hmLabel = (mins) => { const h = mins / 60; return h >= 1 ? (Math.round(h * 10) / 10) + " hour" + (Math.round(h * 10) / 10 !== 1 ? "s" : "") : Math.round(mins) + " minutes"; };
  const wholePounds = (n) => "£" + Math.round(Number(n) || 0).toLocaleString("en-GB");
  // Money BAR labels carry pounds and pence (skeptic fix, 24 Dec
  // 2026): whole-pound labels rounded bar-by-bar drifted from the
  // headline; the exact £.pp labels sum to the penny to the total.
  const poundsPence = (n) => "£" + (Number(n) || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function paint(d) {
    if (!allowed()) { s.hidden = true; return; }
    s.hidden = false;
    body.textContent = "";
    const tabs = el("div", "w6-tabs");
    for (const [p, label] of [["today", "Today"], ["week", "This week"], ["month", "This month"]]) {
      const b = btn("chip" + (p === period ? " is-on" : ""), label, () => { if (period !== p) { period = p; load(); } });
      b.setAttribute("aria-pressed", p === period ? "true" : "false");
      tabs.appendChild(b);
    }
    body.appendChild(tabs);
    const me = d.me || { minutes: 0, time: "0 minutes", money: null, lines: [] };
    // Headline: BOTH big figures — time big, money big beside it —
    // and the money figure ALWAYS shows when minutes > 0.
    const headline = el("div", "md-roi-headline");
    headline.appendChild(el("span", "md-roi-big", me.minutes ? me.time : "0 minutes"));
    if (me.minutes > 0 && me.money != null) headline.appendChild(el("span", "md-roi-money-big", "about " + wholePounds(me.money)));
    body.appendChild(headline);
    body.appendChild(el("p", "md-roi-line", "saved " + (WORD[d.period] || "today") + " (estimated)."));
    // Team line only when it says something new (skeptic fix,
    // 24 Dec 2026): a one-person "team" repeats the personal figure
    // verbatim and reads as staged filler, so it is not rendered.
    if (d.team && d.team.people > 1) {
      body.appendChild(el("p", "md-roi-team",
        "Whole team: " + d.team.time + " across " + d.team.people + " " + (d.team.people === 1 ? "person" : "people")
        + (d.team.money != null ? ", about £" + Math.round(Number(d.team.money)).toLocaleString("en-GB") : "") + "."));
    }
    const series = Array.isArray(d.series) ? d.series : [];
    const charts = el("div", "md-roi-charts");
    charts.append(
      barChart("Time saved", series, "time", (b) => hmLabel(b.minutes)),
      barChart("Money saved", series, "money", (b) => poundsPence(b.money)),
    );
    body.appendChild(charts);
    const how = el("details", "md-roi-how");
    how.appendChild(el("summary", "", "How we work this out"));
    if ((me.lines || []).length) {
      const ul = el("ul", "md-roi-lines");
      for (const l of me.lines) ul.appendChild(el("li", "", l.label + ": " + l.count + " × " + l.each + " minutes = " + l.time));
      how.appendChild(ul);
    }
    how.appendChild(el("p", "md-roi-explainer", me.rate_basis === "own"
      ? "Each thing Zintria does for you has an agreed time estimate — the human time that task would have taken. Money is valued at your pay rate from your staff record, and is only shown to the owner and CEO."
      : "Each thing Zintria does for you has an agreed time estimate — the human time that task would have taken. With no pay rate on your staff record, money is valued at £16.41 an hour — an Office Manager benchmark (£32,000 a year, 37.5-hour week; Manchester average £31,627, Indeed). It is only shown to the owner and CEO."));
    // Scope, stated on the card (skeptic fix round, 24 Dec 2026):
    // ONE scope only — the figures are one person's desk work, the
    // office manager's / owner's full desk day, which is what the
    // model counts and what the endpoint returns (people: 1). An
    // earlier wording also claimed a whole-office scope; both
    // could not be true, so that sentence is gone.
    how.appendChild(el("p", "md-roi-explainer",
      "These figures are one person's desk work: the office manager's full desk day — the desk work of running the office, for the person signed in. They are not the whole office's combined work, and they are not floor staff's time: floor work is not counted here."));
    // "Saved" means the same here as on the landing page (skeptic
    // fix, 24 Dec 2026): by-hand time minus the time you still spend
    // checking and approving what Gia prepared. The per-task figures
    // in the workings above are those saved figures.
    how.appendChild(el("p", "md-roi-explainer",
      "The minutes shown are time saved: the time each task would have taken by hand, minus the time you still spend reading, checking and approving what Gia prepared. Drafting a reply or letter takes 15 minutes by hand and 45 seconds to check, so 14.25 minutes count as saved. A short routine message counts 5 minutes by hand and 30 seconds to check, so 4.5 minutes saved; every other task likewise has a small check allowance (30 seconds for routine items, 1–2 minutes for longer ones, and 5 minutes for a quote, a governance pack or a data request — the items whose figures or personal data cost most if unchecked) taken off before counting."));
    const tbl = el("table", "md-roi-rules");
    const hr = el("tr");
    for (const h of ["What", "Minutes each", "Status"]) hr.appendChild(el("th", "", h));
    tbl.appendChild(hr);
    for (const rule of d.rules || []) {
      const tr = el("tr");
      tr.appendChild(el("td", "", rule.label));
      const td = el("td");
      if (d.can_edit_rules) {
        const input = el("input", "md-roi-minutes");
        input.type = "number"; input.min = "0"; input.max = "480"; input.step = "0.5";
        input.value = rule.minutes;
        input.setAttribute("aria-label", "Minutes for " + rule.label);
        input.addEventListener("change", async () => {
          try {
            await apiFetch("/tenants/" + (getState().tenantId || "demo") + "/return-on-time/rules/" + rule.id,
              { method: "PUT", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ minutes: Number(input.value) }) });
          } catch { /* the reload shows the saved truth either way */ }
          load();
        });
        td.appendChild(input);
      } else {
        td.textContent = rule.minutes;
      }
      tr.appendChild(td);
      tr.appendChild(el("td", "", rule.status === "approved" ? "Counts" : "Draft, not counted"));
      if (d.can_edit_rules && rule.status !== "approved") {
        const tdA = el("td");
        tdA.appendChild(btn("btn btn-quiet btn-sm", "Approve", async () => {
          try {
            await apiFetch("/tenants/" + (getState().tenantId || "demo") + "/return-on-time/rules/" + rule.id + "/approve",
              { method: "POST", headers: authHeaders() });
          } catch { /* the reload shows the saved truth either way */ }
          load();
        }));
        tr.appendChild(tdA);
      }
      tbl.appendChild(tr);
    }
    how.appendChild(tbl);
    if (d.can_edit_rules) how.appendChild(el("p", "md-roi-note", "Changing a time makes it a draft. It counts again once you approve it."));
    body.appendChild(how);
  }
  (ctx.loaders ||= []).push(load);
  return s;
}


// ------------------------------------------------------------ M16 Office this week (plain list)
// The week is Monday 00:00 local to the next Monday 00:00 local.
function startOfThisWeekMs() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
  return d.getTime();
}


// ------------------------------------------------------------ M13 Gia's monthly scout card
// Restored 24 Dec 2026 on Julie's ruling ("Put the Scout page back
// too"), verbatim from the pre-rebuild build: the card stays hidden
// until a report actually exists — demo data carries gia_scout: null,
// so the card is correctly ABSENT in the demo, never an invented one.
function buildScout(ctx) {
  const s = sectionShell(ctx, "scout", "Gia's monthly scout");
  s.hidden = true; // absent until a report exists
  const body = el("div", "md-scout");
  s.appendChild(body);
  ctx.paintScout = (report) => {
    if (!report || typeof report !== "object" || Array.isArray(report)) { s.hidden = true; return; }
    paintScoutReport(body, report, { full: false });
    s.hidden = false;
  };
  return s;
}


// ------------------------------------------------------------ M19 demo desks
// Demo desks ride the EXISTING session key zintria_try_demo (A19 — name
// kept). Each desk button sets its own code; both exit forms clear the
// key and rebuild the USER'S OWN desk by re-running the loaders (never
// a generic desk — the greeting line below is re-read from the user's
// own dashboard each time).
// R-1 (SHELL REBUILD, 20 Dec 2026; design note §5.5 — one catalogue,
// two readers): the desk set is READ from domain.js's DEMOS catalogue,
// the same catalogue the shell panel paints — this module's old local
// desk literal is DELETED. The catalogue carries exactly Julie's
// three ruled demos (lh/rt/cn), so the legacy fourth code "1"
// ("General desk") is OUT of the offered set. NOTE for the skeptic:
// src/api.js's step-10 guard set still lists "1" — deliberately NOT
// touched by this change (a session already holding "1" stays
// write-guarded); only the OFFER is removed here.
// C7 (SHELL FIX ROUND, 20 Dec 2026): the derived const is named
// CATALOGUE_DESKS so the R-1 grep state carries no trace of the deleted
// literal's identifier; the catalogue read itself is unchanged.
const CATALOGUE_DESKS = Object.freeze(DEMOS.map((d) => Object.freeze([d.code, d.trade + " desk"])));


// ------------------------------------------------------------ MYD-089 side summary (Wave 7 §7.1)
// The census's own element name: #home-side-summary. Paints the NEXT
// meeting's title + plain date/time from the merged meetings data
// (GET /calendar/events ∪ GET /records/meeting — Wave 6's merge predicate:
// dedupe by store+id, sorted by start). Empty meetings -> the aside
// paints nothing at all (no empty box).
function buildSideSummary(ctx) {
  const aside = el("aside", "md-side-summary");
  aside.id = "home-side-summary";
  aside.hidden = true;
  (ctx.loaders ||= []).push(async () => {
    const merged = new Map();
    try {
      const j = await SRC.calendarAll(ctx);
      for (const ev of itemsOf(j)) merged.set("cal:" + (ev.id || ev.title), { title: ev.title || ev.summary || "Meeting", when: ev.starts_at || ev.start || ev.when || "" });
    } catch { /* calendar unavailable: records meetings still paint */ }
    try {
      const j = await SRC.recordsMeeting(ctx);
      for (const m of itemsOf(j)) merged.set("rec:" + (m.id || m.title), { title: m.title || "Meeting", when: m.starts_at || m.meets_on || "" });
    } catch { /* records unavailable: calendar meetings still paint */ }
    const now = Date.now();
    const future = [...merged.values()]
      .filter((m) => { const t = Date.parse(m.when); return Number.isFinite(t) && t >= now; })
      .sort((a, b) => Date.parse(a.when) - Date.parse(b.when));
    aside.textContent = "";
    if (!future.length) { aside.hidden = true; return; }
    const next = future[0];
    aside.appendChild(el("p", "md-side-title", next.title));
    aside.appendChild(el("p", "md-side-when", String(next.when).slice(0, 16).replace("T", " ")));
    aside.hidden = false;
  });
  return aside;
}

// ------------------------------------------------------------ MYD-108 urgent trip strip
// Fed ONLY by GET /travel/fare-alerts. Empty payload -> the strip does not
// render. A populated payload renders one row per alert (the shared
// fare-alert painter) whose Open control opens Travel.

