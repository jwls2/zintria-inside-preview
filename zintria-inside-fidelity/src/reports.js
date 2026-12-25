// reports.js — Business reports (GAP-CLOSING B3, 23 Dec 2026;
// FIX-FINREP F-2 layout fix, 23 Dec 2026: theirs' visual-overview
// section (header + Hide charts toggle + three separate cards with
// donut legends), attention bars at theirs' size/visibility, and
// operational summary rows stacked label-over-description — painted
// by the /* GAP-CLOSING FIX-FINREP */ CSS).
// Rebuilt to the comparison build's renderReports (theirs app.js L774-784)
// + buildReport/exportReport (L1536-1537): page head "Business reports" +
// "Export summary", three stat cards (Tasks completed / Invoice value
// recorded / Still outstanding), the "Operational performance" visual
// overview, the "Operational summary" rows, and "Gia's end-of-day note"
// with "Read report aloud".
// RESTORED (Reports fix, 25 Dec 2026 — skeptic §1: Julie's ruling was
// "one-click period buttons added AND the ask-box STAYS", and the B3
// rebuild had deleted the ask-box from this page): the "What do you
// want to see?" query form (ask / speak-input / drill machinery), the
// saved-report list, the slides builder, and "From your documents /
// Look it up" (buildDocLookup) are ported back from the clean lineage
// (app-src/apps/web/clean/src/reports.js) onto this page, wired to the
// existing server endpoints (POST /reports/interactive, saved reports,
// refresh, PDF/PPTX exports, /document-reading/ask) — a front-end
// restoration, no new engine. The ask-box, the period buttons and the
// date-range form now coexist on this one page. Everything else on
// this page is calculated from the same
// pipeline reads the other pages use (/tasks, /finance/documents,
// /approvals — demo-data.js serves the demo datasets through them).
// Read-aloud uses the product's existing speech facility (gia.js
// readAloud, the server clip route); where that route is unavailable it
// falls back to the browser's own speech synthesis, as theirs' speak()
// (app.js L1594) does — the button never silently does nothing.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { readAloud, syncVoiceControls, pauseAnyReadAloud, resumeAnyReadAloud, stopAnyReadAloud } from "./gia.js";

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
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
function fmtMoney(n) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(n) || 0);
}
function rowAmount(row) {
  const a = row.amount_inc_vat ?? row.amount_ex_vat ?? row.amount;
  return a != null && a !== "" ? Number(a) : 0;
}
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function invStatus(r) {
  const s = String(r.status || "").toLowerCase();
  if (s === "paid" || r.paid_at || String(r.desk_status || "").toLowerCase() === "paid") return "Paid";
  if (s === "draft") return "Draft";
  if (s === "void") return "Void";
  const due = String(r.due_at || r.due || "").slice(0, 10);
  if (due && due < todayStr()) return "Overdue";
  return "Due soon";
}
function taskDone(t) {
  return t.done === true || ["completed", "complete", "done"].includes(String(t.status || "").toLowerCase()) || !!t.completed_at;
}

export function mountReports(root) {
  root.textContent = "";
  root.classList.add("reports", "finrep", "finrep-reports");
  const ctx = { root, tasks: [], invoices: [], approvals: [], onSection: true, loaded: false, chartsVisible: true,
    // Ask-box state (restored 25 Dec 2026, clean-lineage field names
    // kept distinct from this page's own fields so nothing collides):
    askCurrentReport: null, asking: false, askSaving: false, askOpening: false,
    askLooking: false, askDrillKey: null };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Business reports"), el("p", "w6-sub", activeDemo() ? "A clear summary from the sample records in this workspace." : "A clear summary calculated from the connected workspace records."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn", "Export summary", () => exportSummary(ctx)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);
  // The restored ask-box sits at the top of the page, above the
  // summary body — its own host, so paint()/paintRangeReports()
  // repainting ctx.body never clears a report the user asked for.
  ctx.askHost = el("div", "ask-host");
  root.appendChild(ctx.askHost);
  paintAskBox(ctx);
  ctx.body = el("div", "b3-reports-body");
  root.appendChild(ctx.body);

  onNavigate(() => {
    const here = currentSection() === "reports";
    if (here && !ctx.onSection) { consumeDirty("reports"); load(ctx); loadAskArrival(ctx); }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "reports";
  load(ctx);
  return ctx;
}

async function load(ctx) {
  const soft = async (path) => { try { return itemsOf(await getJson(path)); } catch { return []; } };
  const [openTasks, doneTasks, invoices, approvals] = await Promise.all([
    soft("/tasks"), soft("/tasks?status=completed"), soft("/finance/documents"), soft("/approvals"),
  ]);
  const byId = new Map();
  for (const t of [...openTasks, ...doneTasks]) if (t && t.id != null) byId.set(String(t.id), t);
  ctx.tasks = [...byId.values()];
  ctx.invoices = invoices.filter((r) => String(r.kind || "").toLowerCase() === "invoice");
  ctx.approvals = approvals;
  ctx.loaded = true;
  paint(ctx);
  paintRangeReports(ctx);
}

function figures(ctx) {
  const done = ctx.tasks.filter(taskDone).length;
  const open = ctx.tasks.length - done;
  const unpaidRows = ctx.invoices.filter((r) => !["Paid", "Void", "Draft"].includes(invStatus(r)));
  const unpaid = unpaidRows.reduce((a, r) => a + rowAmount(r), 0);
  const total = ctx.invoices.filter((r) => invStatus(r) !== "Void").reduce((a, r) => a + rowAmount(r), 0);
  const pending = ctx.approvals.filter((a) => ["pending", "pending approval"].includes(String(a.status || "").toLowerCase())).length;
  const overdue = ctx.invoices.filter((r) => invStatus(r) === "Overdue").length;
  return { done, open, unpaid, total, pending, overdue };
}

function buildReportText(ctx) {
  const f = figures(ctx);
  const unpaidRows = ctx.invoices.filter((r) => !["Paid", "Void", "Draft"].includes(invStatus(r)));
  return "End-of-day report. " + f.done + " tasks completed and " + f.open + " remain open. "
    + f.pending + " approvals are waiting for your decision. Outstanding invoices total " + fmtMoney(f.unpaid) + ". "
    + "This total is calculated from " + (unpaidRows.map((r) => fmtMoney(rowAmount(r))).join(" plus ") || "zero invoices") + ".";
}

function exportSummary(ctx) {
  const blob = new Blob([buildReportText(ctx)], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url; a.download = "zintria-business-summary.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  ctx.status.textContent = "Report downloaded.";
}

// Two-way sync (final skeptic S1): gia.js broadcasts
// "zintria:voice-state" whenever the Gia row or a spoken command
// changes the shared clip/synthesiser; the live reports bar re-syncs
// so its Pause/Continue/Stop never show a state the playback has left.
let reportBarSync = null;
document.addEventListener("zintria:voice-state", () => { if (reportBarSync) reportBarSync(); });

// The three small controls alongside "Read report aloud" (Julie,
// 24 Dec 2026): Pause, Continue (resumes from the pause, never a
// restart) and Stop — the same small buttons as the Gia voice row and
// the topbar, acting on whichever read-aloud is live (the Gia clip or
// the synthesis fallback) through gia.js's Any-controls. The same
// three acts are spoken commands through Gia.
function reportVoiceBar(ctx) {
  const bar = el("div", "vc-bar reports-voice-controls");
  const mk = (cls, label, act) => {
    const b = btn("gia-vc-btn " + cls, label, () => { act(); sync(); });
    b.disabled = true;
    bar.appendChild(b);
    return b;
  };
  const pauseB = mk("gia-vc-pause", "Pause", () => { if (pauseAnyReadAloud()) ctx.status.textContent = "Paused."; });
  const contB = mk("gia-vc-continue", "Continue", () => { if (resumeAnyReadAloud()) ctx.status.textContent = ""; });
  const stopB = mk("gia-vc-stop", "Stop", () => { stopAnyReadAloud(); ctx.status.textContent = ""; });
  function sync() {
    const a = document.querySelector(".gia-audio");
    const clipPlaying = !!(a && a.src && !a.paused && !a.ended);
    const clipPaused = !!(a && a.src && a.paused && a.currentTime > 0 && !a.ended);
    const s = ("speechSynthesis" in window) ? window.speechSynthesis : null;
    const synthPlaying = !!(s && s.speaking && !s.paused);
    const synthPaused = !!(s && s.paused);
    pauseB.disabled = !(clipPlaying || synthPlaying);
    contB.disabled = !(clipPaused || synthPaused);
    stopB.disabled = !(clipPlaying || clipPaused || synthPlaying || synthPaused);
  }
  return { bar, sync };
}

// Pause/resume on this path too (24 Dec 2026): the server-clip route is
// governed by the Gia panel's voice row (the same clip); the synthesis
// fallback tracks its OWN utterance — a second tap pauses it, a third
// resumes it, and it never touches any other read-aloud in flight.
let reportUtterance = null;
async function readReportAloud(ctx) {
  if (reportUtterance && "speechSynthesis" in window) {
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      ctx.status.textContent = "Paused.";
      syncVoiceControls(); // the Gia row tracks synthesis state (checker D1)
      if (ctx.syncReportVoice) ctx.syncReportVoice();
      return;
    }
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      ctx.status.textContent = "";
      syncVoiceControls();
      if (ctx.syncReportVoice) ctx.syncReportVoice();
      return;
    }
  }
  const text = buildReportText(ctx);
  ctx.status.textContent = "Reading the report aloud…";
  const ok = await readAloud(text).catch(() => false);
  if (ok) {
    ctx.status.textContent = "";
    const a = document.querySelector(".gia-audio");
    if (a) a.addEventListener("ended", () => { if (ctx.syncReportVoice) ctx.syncReportVoice(); }, { once: true });
    if (ctx.syncReportVoice) ctx.syncReportVoice();
    return;
  }
  if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      reportUtterance = u;
      u.onend = () => { if (reportUtterance === u) reportUtterance = null; syncVoiceControls(); if (ctx.syncReportVoice) ctx.syncReportVoice(); };
      u.onerror = u.onend;
      window.speechSynthesis.speak(u);
      syncVoiceControls();
      if (ctx.syncReportVoice) ctx.syncReportVoice();
      ctx.status.textContent = "";
      return;
    } catch { reportUtterance = null; /* fall through to the honest line */ }
  }
  ctx.status.textContent = "Read-aloud is not available just now.";
}

// FIX-FINREP (F-2): theirs' visual-overview builders — separate cards
// with donut legends, and bar rows built as theirs' renderBarChart
// (label/value row over a full-width track). These REPLACE the old
// donutSVG/barsBlock single combined-card builders (deleted above in
// this edit, not layered over).
function visualCardHead(title, sub, mark) {
  const head = el("div", "finrep-visual-card-heading");
  const copy = el("div");
  copy.append(el("h3", "finrep-visual-card-title", title), el("p", "finrep-visual-card-sub", sub));
  head.append(copy, el("span", "finrep-visual-mark", mark));
  return head;
}

function donutCard(title, parts, centreText, centreLabel) {
  const card = el("section", "card finrep-visual-card");
  card.appendChild(visualCardHead(title, "Calculated from current workspace records", "◌"));
  const visible = parts.filter((p) => Number(p.value) > 0);
  const total = visible.reduce((a, p) => a + Number(p.value), 0);
  const layout = el("div", "finrep-donut-layout");
  const wrap = el("div", "finrep-donut-wrap");
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("class", "finrep-donut-svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", title + ". " + visible.map((p) => p.label + ": " + p.display).join("; "));
  const R = 46, C = 60, circ = 2 * Math.PI * R;
  if (total > 0) {
    let acc = 0;
    for (const p of visible) {
      const frac = p.value / total;
      const c = document.createElementNS(svgNS, "circle");
      c.setAttribute("cx", C); c.setAttribute("cy", C); c.setAttribute("r", R);
      c.setAttribute("fill", "none");
      c.setAttribute("stroke", p.color);
      c.setAttribute("stroke-width", "17");
      c.setAttribute("stroke-dasharray", (frac * circ) + " " + circ);
      c.setAttribute("stroke-dashoffset", String(-acc * circ + circ * 0.25));
      const t = document.createElementNS(svgNS, "title");
      t.textContent = p.label + " · " + p.display;
      c.appendChild(t);
      svg.appendChild(c);
      acc += frac;
    }
  } else {
    const c = document.createElementNS(svgNS, "circle");
    c.setAttribute("cx", C); c.setAttribute("cy", C); c.setAttribute("r", R);
    c.setAttribute("fill", "none"); c.setAttribute("stroke", "#4c535d"); c.setAttribute("stroke-width", "17");
    svg.appendChild(c);
  }
  wrap.appendChild(svg);
  const hole = el("div", "finrep-donut-hole");
  hole.append(el("strong", null, centreText), el("small", null, centreLabel));
  wrap.appendChild(hole);
  layout.appendChild(wrap);
  const legend = el("ul", "finrep-legend");
  if (total > 0) {
    for (const p of visible) {
      const li = el("li", "finrep-legend-item");
      const dot = el("i", "finrep-legend-dot"); dot.style.background = p.color;
      li.append(dot, el("span", "finrep-legend-name", p.label), el("b", "finrep-legend-val", p.display), el("small", "finrep-legend-pct", Math.round((p.value / total) * 100) + "%"));
      legend.appendChild(li);
    }
  } else {
    legend.appendChild(el("li", "finrep-legend-item", "No records to display yet."));
  }
  layout.appendChild(legend);
  card.appendChild(layout);
  return card;
}

function barsCard(title, rows) {
  const card = el("section", "card finrep-visual-card");
  card.appendChild(visualCardHead(title, "Relative size · values shown alongside each bar", "▥"));
  const chart = el("div", "finrep-bar-chart");
  const max = Math.max(1, ...rows.map((r) => r.value));
  rows.forEach((r, i) => {
    const row = el("div", "finrep-bar-row-static");
    const labelRow = el("div", "finrep-bar-labelrow");
    labelRow.append(el("span", null, r.label), el("b", null, r.display));
    const track = el("div", "finrep-bar-track");
    const fill = el("span", "finrep-bar-fill finrep-fill-" + (i % 4));
    fill.style.width = (r.value ? Math.max(2, (r.value / max) * 100) : 0) + "%";
    track.appendChild(fill);
    row.append(labelRow, track);
    chart.appendChild(row);
  });
  card.appendChild(chart);
  return card;
}

function paint(ctx) {
  const body = ctx.body;
  body.textContent = "";
  const f = figures(ctx);

  const grid = el("div", "grid grid-3");
  const c1 = el("section", "card stat-card");
  c1.append(el("div", "stat-label", "Tasks completed"), el("div", "report-number", f.done + " / " + ctx.tasks.length));
  const bar = el("div", "metric-bar"); const fill = el("span"); fill.style.width = (ctx.tasks.length ? (f.done / ctx.tasks.length) * 100 : 0) + "%"; bar.appendChild(fill);
  c1.appendChild(bar);
  const c2 = el("section", "card stat-card");
  c2.append(el("div", "stat-label", "Invoice value recorded"), el("div", "report-number", fmtMoney(f.total)), el("div", "stat-foot", activeDemo() ? "All sample invoices" : "All visible workspace invoices"));
  const c3 = el("section", "card stat-card");
  c3.append(el("div", "stat-label", "Still outstanding"), el("div", "report-number", fmtMoney(f.unpaid)), el("div", "stat-foot", "Derived from unpaid invoice statuses"));
  grid.append(c1, c2, c3);
  body.appendChild(grid);

  // FIX-FINREP (F-2): theirs' visualInsightsSection — "VISUAL OVERVIEW"
  // heading + working Hide/Show charts toggle + THREE separate cards
  // (Task progress donut with legend, Invoice position by value donut
  // with legend, Items needing attention bars at theirs' size).
  const visuals = el("section", "finrep-visual-section section-spacer");
  const vHeadRow = el("div", "finrep-visual-heading");
  const vHeadCopy = el("div");
  vHeadCopy.append(
    el("div", "finrep-eyebrow", ctx.chartsVisible ? "VISUAL OVERVIEW" : "DISPLAY PREFERENCE"),
    el("h2", "finrep-visual-title", "Operational performance"),
  );
  vHeadRow.append(vHeadCopy, btn("btn btn-sm finrep-quiet", ctx.chartsVisible ? "Hide charts" : "Show charts", () => { ctx.chartsVisible = !ctx.chartsVisible; paint(ctx); }));
  visuals.appendChild(vHeadRow);
  if (!ctx.chartsVisible) {
    visuals.appendChild(el("div", "finrep-hidden-note", "Charts are hidden for this user. Your figures and written summaries remain available."));
  } else {
    const vGrid = el("div", "finrep-visual-grid");
    vGrid.appendChild(donutCard("Task progress", [
      { label: "Completed", value: f.done, display: String(f.done), color: "#f3e6c7" },
      { label: "Open", value: f.open, display: String(f.open), color: "#d9dde2" },
    ], f.done + "/" + ctx.tasks.length, "completed"));
    const byStatus = ["Paid", "Due soon", "Overdue", "Draft"].map((label) => ({
      label, value: ctx.invoices.filter((r) => invStatus(r) === label).reduce((a, r) => a + rowAmount(r), 0),
    }));
    const invTotal = byStatus.reduce((a, s) => a + s.value, 0);
    vGrid.appendChild(donutCard("Invoice position by value",
      byStatus.map((s) => ({ ...s, display: fmtMoney(s.value), color: { Paid: "#f3e6c7", "Due soon": "#d9dde2", Overdue: "#bd777b", Draft: "#737c88" }[s.label] })),
      fmtMoney(invTotal), "recorded"));
    vGrid.appendChild(barsCard("Items needing attention", [
      { label: "Open tasks", value: f.open, display: String(f.open) },
      { label: "Pending approvals", value: f.pending, display: String(f.pending) },
      { label: "Overdue invoices", value: f.overdue, display: String(f.overdue) },
    ]));
    visuals.appendChild(vGrid);
  }
  body.appendChild(visuals);

  const content = el("div", "content-grid");
  const summary = el("section", "card");
  const sHead = el("div", "card-header"); sHead.appendChild(el("div", "card-title", "Operational summary")); summary.appendChild(sHead);
  const sBody = el("div", "card-body");
  for (const [label, sub, val] of [
    ["Open tasks", "Items not marked complete", f.open],
    ["Completed tasks", "Items marked complete", f.done],
    ["Pending approvals", "External actions held for owner approval", f.pending],
    ["Overdue invoices", "Invoice records marked overdue", f.overdue],
  ]) {
    const row = el("div", "settings-row");
    const copy = el("div", "settings-main");
    copy.append(el("b", null, label), el("small", null, sub));
    row.append(copy, el("strong", null, String(val)));
    sBody.appendChild(row);
  }
  summary.appendChild(sBody);
  content.appendChild(summary);

  const note = el("section", "card");
  const nHead = el("div", "card-header"); nHead.appendChild(el("div", "card-title", "Gia's end-of-day note")); note.appendChild(nHead);
  const nBody = el("div", "card-body");
  nBody.appendChild(el("p", "helper-text",
    "Today, " + f.done + " task(s) are complete and " + f.open + " remain open. There are " + f.pending
    + " approval(s) awaiting a decision. The outstanding invoice value is " + fmtMoney(f.unpaid)
    + ", calculated from unpaid invoice records."));
  nBody.appendChild(btn("btn btn-sm", "Read report aloud", () => readReportAloud(ctx)));
  const vBar = reportVoiceBar(ctx);
  nBody.appendChild(vBar.bar);
  ctx.syncReportVoice = vBar.sync;
  reportBarSync = vBar.sync; // two-way sync target (final skeptic S1)
  note.appendChild(nBody);
  content.appendChild(note);
  body.appendChild(content);
}


// ------------------------------------------------------------ item J (24 Dec 2026): range reports, forecast, schedule
// Shapes from reports_ext_api.py: GET /reports/range returns
// {range, late_payers, best_customers, gone_quiet}; /reports/forecast
// returns {projection, label, look_ahead, run_rate}; /reports/schedule
// GET/PUT {enabled, frequency, email, client, quiet_days, last_sent}.
// Demo twins are computed in demo-data.js in the same shapes.
async function reqJsonR(path, { method = "GET", body } = {}) {
  const r = await apiFetch(tenantBase() + path, { method, headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) { const e = new Error((data && data.detail && data.detail.message) || (data && data.message) || ("HTTP " + r.status)); throw e; }
  return data;
}
function repCard(parent, title, sub) {
  const c = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const hc = el("div");
  hc.appendChild(el("div", "card-title", title));
  if (sub) hc.appendChild(el("div", "card-subtitle", sub));
  head.appendChild(hc);
  c.appendChild(head);
  const body = el("div", "card-body");
  c.appendChild(body);
  parent.appendChild(c);
  return body;
}
function repField(label, control) {
  const f = el("div", "field");
  f.append(el("label", null, label), control);
  return f;
}
// One renderer for every generated report on this page (Reports
// added item, 24 Dec 2026): the date-range form below and the
// one-click Daily / Weekly / Monthly buttons both paint through
// renderRangeResult, from the same /reports/range-shaped payload the
// server builds from the same item-29 machinery — one implementation,
// never a second report engine for the buttons.
function renderRangeResult(out, j) {
  out.textContent = "";
  const rep = (j && j.range) || {};
  const stats = el("div", "grid grid-3");
  for (const [label, val] of [["Money in", rep.money_in], ["Money out", rep.money_out], ["Net", rep.net]]) {
    const sc = el("section", "card stat-card");
    sc.append(el("div", "stat-label", label), el("div", "report-number", fmtMoney(val)));
    stats.appendChild(sc);
  }
  out.appendChild(stats);
  if (rep.basis) out.appendChild(el("p", "helper-text", rep.basis));
  const section = (title, data, renderRow) => {
    out.appendChild(el("h3", null, title));
    const rows = (data && data.rows) || [];
    if (!rows.length) out.appendChild(el("p", "helper-text", "Nothing in this section for the period."));
    for (const r of rows) out.appendChild(el("p", "helper-text", renderRow(r)));
    if (data && data.basis) out.appendChild(el("p", "helper-text", data.basis));
  };
  section("Late payers", j.late_payers, (r) => r.client + ": " + r.average_days_late + " days late on average over " + r.invoices_paid + " invoice(s) (spread " + r.spread_days + " days)");
  section("Best customers", j.best_customers, (r) => r.client + ": " + fmtMoney(r.received) + " received (" + r.invoices_paid + " invoice(s) paid)");
  section("Gone quiet", j.gone_quiet, (r) => r.client + ": last bought " + r.last_bought + ", " + r.days_quiet + " days quiet (usually every " + r.usual_gap_days + " days)");
}

// ------------------------------------------------------------ the ask-box (restored 25 Dec 2026)
// Ported from the clean lineage (app-src/apps/web/clean/src/reports.js)
// — its ask(), saved-reports, slides and document-lookup machinery,
// adapted only where this page already has the same helper under the
// same name (el/btn/tenantBase are this file's own; the clean page's
// donutCard/barsCard names are taken here by the visual-overview
// builders, so the ask report's chart builders carry an Ask prefix).
// The ask result is a different payload shape from the range/period
// report ({figures, groups, records, slides, exports} from
// /reports/interactive, not {range, late_payers, ...}), so it paints
// through paintAskReport below — the clean lineage's own renderer for
// that shape — while range/period results keep painting through
// renderRangeResult above. One renderer per payload shape, no
// duplication: renderRangeResult cannot paint an interactive report
// and paintAskReport cannot paint a range report.
function askServerMsg(data, fallback) {
  return (data && data.detail && data.detail.message) || (data && typeof data.detail === "string" && data.detail) || (data && data.message) || fallback;
}
const ASK_FALLBACK_MSG = "It could not be completed.";
function askErrorStatus(err, fallback) {
  if (err && err.queued) return err.message;
  if (err && err.serverText) return err.serverText;
  return fallback;
}
async function askReq(path, { method = "GET", body } = {}) {
  const r = await apiFetch(tenantBase() + path, {
    method,
    headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON reply */ }
  if (data && data.queued) { const e = new Error("No connection. It was not saved."); e.queued = true; throw e; }
  if (!r.ok) { const e = new Error(askServerMsg(data, ASK_FALLBACK_MSG)); e.status = r.status; e.data = data; e.serverText = askServerMsg(data, ""); throw e; }
  return data;
}
function askFilenameOf(response, fallback) {
  const cd = (response.headers && response.headers.get && response.headers.get("Content-Disposition")) || "";
  const m = /filename="([^"]+)"/.exec(cd);
  return m ? m[1] : fallback;
}
async function askDownload(path, fallbackName) {
  const r = await apiFetch(path, { headers: authHeaders() });
  if (!r.ok) {
    let data = null;
    try { data = await r.json(); } catch { /* not JSON */ }
    const e = new Error(askServerMsg(data, ASK_FALLBACK_MSG));
    e.status = r.status; e.data = data; e.serverText = askServerMsg(data, "");
    throw e;
  }
  const blob = await r.blob();
  const name = askFilenameOf(r, fallbackName);
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (typeof URL.revokeObjectURL === "function") setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return { blob, name };
}

// The ask form: one label, one input, Speak, Clear, and the primary
// Show report — the clean lineage's form, in this page's existing
// fidelity classes (.ask-card/.ask-form/.ask-label/.ask-actions are
// already in build/styles.css for exactly this markup).
function paintAskBox(ctx) {
  const host = ctx.askHost;
  host.textContent = "";
  const askCard = el("section", "card ask-card");
  const form = el("form", "ask-form");
  const label = el("label", "ask-label", "What do you want to see?");
  const input = el("input", "ask-input");
  input.type = "text";
  input.maxLength = 500;
  input.autocomplete = "off";
  label.appendChild(input);
  const showBtn = btn("btn btn-primary primary", "Show report");
  showBtn.type = "submit";
  const speakBtn = btn("btn", "Speak", () => speakAsk(ctx));
  const clearBtn = btn("btn", "Clear", () => {
    input.value = "";
    ctx.askCurrentReport = null;
    ctx.askDrillKey = null;
    ctx.askResultBox.textContent = "";
    ctx.askStatus.textContent = "";
    input.focus();
  });
  const actions = el("div", "ask-actions");
  actions.append(showBtn, speakBtn, clearBtn);
  form.append(label, actions);
  form.addEventListener("submit", (e) => { e.preventDefault(); askReport(ctx); });
  const status = el("p", "helper-text status-line");
  status.setAttribute("role", "status");
  ctx.askStatus = status;
  askCard.append(form, status);
  host.appendChild(askCard);
  ctx.askInput = input;
  ctx.askShowBtn = showBtn;
  const resultBox = el("div", "report-zone");
  ctx.askResultBox = resultBox;
  host.appendChild(resultBox);
  const savedBox = el("div", "saved-slot");
  ctx.askSavedBox = savedBox;
  host.appendChild(savedBox);
  host.appendChild(buildDocLookup(ctx));
  loadAskArrival(ctx);
}

// Arrival loads for the ask machinery: refresh (once) then the saved
// list — event-driven through the router, never a timer.
async function loadAskArrival(ctx) {
  try { await askReq("/reports/interactive/refresh", { method: "POST", body: {} }); } catch { /* best-effort */ }
  loadSaved(ctx);
}
async function loadSaved(ctx) {
  let items = [];
  try {
    const data = await askReq("/reports/interactive/saved");
    items = (data && data.items) || [];
  } catch { items = []; }
  paintSaved(ctx, items);
}
function paintSaved(ctx, items) {
  const box = ctx.askSavedBox;
  if (!box) return;
  box.textContent = "";
  if (!items.length) return;
  const card = el("section", "card saved-card");
  const head = el("div", "card-header");
  head.appendChild(el("h2", "card-title", "Saved reports"));
  const body = el("div", "card-body saved-body");
  for (const item of items) {
    // No delete control: the backend has NO delete route for saved
    // reports, so the page offers none rather than a dead button.
    body.appendChild(btn("btn saved-row", item.title || "Report", () => openSaved(ctx, item)));
  }
  card.append(head, body);
  box.appendChild(card);
}
async function openSaved(ctx, item) {
  if (ctx.askOpening) return;
  const id = item.last_report_id || item.id;
  if (!id) return;
  ctx.askOpening = true;
  try {
    const report = await askReq("/reports/interactive/" + encodeURIComponent(id));
    if (report && report.request) ctx.askInput.value = report.request;
    ctx.askStatus.textContent = "";
    paintAskReport(ctx, report);
  } catch (err) { ctx.askStatus.textContent = askErrorStatus(err, ASK_FALLBACK_MSG); }
  finally { ctx.askOpening = false; }
}

// The ask itself: POST /reports/interactive with {request} only.
async function askReport(ctx) {
  const request = ctx.askInput.value.trim();
  if (!request) { ctx.askStatus.textContent = "Type what you want to see."; return; }
  if (ctx.asking) return;
  ctx.asking = true;
  ctx.askShowBtn.disabled = true;
  ctx.askStatus.textContent = "Making your report…";
  try {
    const report = await askReq("/reports/interactive", { method: "POST", body: { request } });
    ctx.askStatus.textContent = "";
    paintAskReport(ctx, report);
  } catch (err) {
    ctx.askCurrentReport = null;
    ctx.askDrillKey = null;
    ctx.askResultBox.textContent = "";
    ctx.askStatus.textContent = askErrorStatus(err, "The report could not be made. Try again.");
  } finally {
    ctx.asking = false;
    ctx.askShowBtn.disabled = false;
  }
}

// Speak: speech recognition where the browser offers it, one-shot;
// the heard text lands in the input and is NOT auto-submitted.
function speakAsk(ctx) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { ctx.askStatus.textContent = "This browser cannot listen. Type it instead."; return; }
  let rec;
  try { rec = new SR(); } catch { ctx.askStatus.textContent = "This browser cannot listen. Type it instead."; return; }
  rec.lang = "en-GB";
  rec.interimResults = false;
  rec.onresult = (event) => {
    const heard = (event && event.results && event.results[0] && event.results[0][0] && event.results[0][0].transcript || "").trim();
    if (!heard) return;
    ctx.askInput.value = heard;
    ctx.askStatus.textContent = "Heard: " + heard;
  };
  try { rec.start(); } catch { ctx.askStatus.textContent = "This browser cannot listen. Type it instead."; }
}

// The drill: clicking a figure/group/chart part highlights exactly
// its record_ids trace lines. A view change only — no fetch, no
// re-ask. Clicking the same control again clears the drill.
function drillAsk(ctx, key, ids) {
  const box = ctx.askResultBox;
  const idSet = new Set((ids || []).map(String));
  const toggleOff = ctx.askDrillKey === key;
  ctx.askDrillKey = toggleOff ? null : key;
  for (const li of box.querySelectorAll(".trace-line")) li.classList.remove("is-drilled");
  for (const c of box.querySelectorAll("[data-drill]")) {
    c.classList.remove("is-drilling");
    c.setAttribute("aria-pressed", "false");
  }
  if (toggleOff) return;
  let first = null;
  for (const li of box.querySelectorAll(".trace-line")) {
    if (!idSet.has(li.getAttribute("data-rec-id"))) continue;
    li.classList.add("is-drilled");
    const det = li.closest("details");
    if (det) det.open = true;
    if (!first) first = li;
  }
  for (const c of box.querySelectorAll("[data-drill]")) {
    if (c.getAttribute("data-drill") === key) {
      c.classList.add("is-drilling");
      c.setAttribute("aria-pressed", "true");
    }
  }
  if (first && typeof first.scrollIntoView === "function") {
    try { first.scrollIntoView({ block: "nearest" }); } catch { /* view only */ }
  }
}
function drillableAsk(elm, ctx, key, ids) {
  elm.setAttribute("data-drill", key);
  elm.setAttribute("aria-pressed", "false");
  elm.addEventListener("click", () => drillAsk(ctx, key, ids));
  return elm;
}

// ------------------------------------------------------------ ask report charts + paint
const ASK_PALETTE = ["#f3e6c7", "#d9dde2", "#a0a7b1", "#737c88", "#4c535d", "#bd777b"];
function partitionParts(parts, records) {
  if (!parts || parts.length < 2 || !records.length) return null;
  const all = new Set(records.map((r) => String(r.id)));
  const seen = new Set();
  for (const p of parts) {
    const ids = (p.record_ids || []).map(String);
    if (!ids.length) return null;
    for (const id of ids) {
      if (!all.has(id) || seen.has(id)) return null;
      seen.add(id);
    }
  }
  return seen.size === all.size ? parts : null;
}
function numOrNull(v) {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function askDonutCard(ctx, report, parts, records) {
  const card = el("div", "card visual-card");
  const head = el("div", "visual-card-head");
  const titles = el("div");
  titles.append(el("h3", "visual-card-title", report.title || "Report"),
    el("p", "visual-card-sub", "Calculated from this report's records"));
  head.append(titles, el("span", "visual-card-mark", "◌"));
  card.appendChild(head);
  const total = records.length;
  const totalFig = (report.figures || []).find((f) => {
    const ids = new Set((f.record_ids || []).map(String));
    return records.every((r) => ids.has(String(r.id)));
  });
  const centre = totalFig ? (totalFig.display || "") : total + " records";
  const centreLabel = totalFig ? "recorded" : null;
  const layout = el("div", "donut-layout");
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 150 150");
  svg.setAttribute("class", "donut-visual");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", report.title || "Report");
  const track = document.createElementNS(svgNS, "circle");
  track.setAttribute("cx", "75"); track.setAttribute("cy", "75"); track.setAttribute("r", "69.5");
  track.setAttribute("fill", "none"); track.setAttribute("stroke", "#30363f"); track.setAttribute("stroke-width", "11");
  svg.appendChild(track);
  const pt = (a) => [75 + 69.5 * Math.cos(a), 75 + 69.5 * Math.sin(a)];
  let ang = -Math.PI / 2;
  parts.forEach((p, i) => {
    const count = (p.record_ids || []).length;
    const sweep = (count / total) * Math.PI * 2;
    const end = parts.length === 1 ? ang + sweep - 0.01 : ang + sweep;
    const [x0, y0] = pt(ang); const [x1, y1] = pt(end);
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M " + x0.toFixed(2) + " " + y0.toFixed(2) + " A 69.5 69.5 0 " + (end - ang > Math.PI ? 1 : 0) + " 1 " + x1.toFixed(2) + " " + y1.toFixed(2));
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", ASK_PALETTE[i % ASK_PALETTE.length]);
    path.setAttribute("stroke-width", "11");
    path.setAttribute("class", "donut-seg");
    path.setAttribute("tabindex", "0");
    path.setAttribute("role", "button");
    const label = (p.label || "") + ": " + (p.display || "");
    path.setAttribute("aria-label", label);
    const t = document.createElementNS(svgNS, "title");
    t.textContent = label;
    path.appendChild(t);
    const key = "part-" + i;
    path.setAttribute("data-drill", key);
    path.setAttribute("aria-pressed", "false");
    const go = () => drillAsk(ctx, key, p.record_ids || []);
    path.addEventListener("click", go);
    path.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    svg.appendChild(path);
    ang += sweep;
  });
  const wrap = el("div", "donut-wrap");
  wrap.appendChild(svg);
  const hole = el("div", "donut-hole");
  hole.appendChild(el("strong", "donut-centre", centre));
  if (centreLabel) hole.appendChild(el("small", "donut-centre-label", centreLabel));
  wrap.appendChild(hole);
  layout.appendChild(wrap);
  const legend = el("ul", "chart-legend");
  parts.forEach((p, i) => {
    const li = el("li", "legend-item");
    const row = btn("legend-row", null, null);
    const dot = el("i", "legend-dot");
    dot.style.setProperty("--legend-color", ASK_PALETTE[i % ASK_PALETTE.length]);
    dot.style.background = ASK_PALETTE[i % ASK_PALETTE.length];
    const pct = Math.round(((p.record_ids || []).length / total) * 100); // % OF COUNTS (C-D)
    row.append(dot, el("span", "legend-name", p.label || ""), el("b", "legend-val", p.display || ""),
      el("small", "legend-pct", pct + "% of records"));
    drillableAsk(row, ctx, "part-" + i, p.record_ids || []);
    li.appendChild(row);
    legend.appendChild(li);
  });
  layout.appendChild(legend);
  card.appendChild(layout);
  return card;
}
function askBarCard(ctx, report, parts) {
  const card = el("div", "card visual-card");
  const head = el("div", "visual-card-head");
  const titles = el("div");
  titles.append(el("h3", "visual-card-title", report.title || "Report"),
    el("p", "visual-card-sub", "Relative size · values shown alongside each bar"));
  head.append(titles, el("span", "visual-card-mark", "▥"));
  card.appendChild(head);
  const amounts = parts.map((p) => numOrNull(p.amount));
  const useAmounts = amounts.every((n) => n != null);
  const values = parts.map((p, i) => useAmounts ? amounts[i] : (p.record_ids || []).length);
  const max = Math.max(0, ...values);
  const chart = el("div", "bar-chart");
  parts.forEach((p, i) => {
    const row = btn("bar-row", null, null);
    const headRow = el("span", "bar-chart-label");
    headRow.append(el("span", null, p.label || ""), el("b", "bar-value", p.display || ""));
    const trackEl = el("span", "bar-track");
    const fill = el("span", "bar-fill bar-fill-" + (i % 4));
    fill.style.width = (values[i] ? Math.max(2, (values[i] / max) * 100) : 0) + "%";
    trackEl.appendChild(fill);
    row.append(headRow, trackEl);
    drillableAsk(row, ctx, "part-" + i, p.record_ids || []);
    chart.appendChild(row);
  });
  card.appendChild(chart);
  return card;
}

// The ask report paint (the /reports/interactive reply, painted once).
function paintAskReport(ctx, report) {
  const box = ctx.askResultBox;
  box.textContent = "";
  ctx.askDrillKey = null;
  ctx.askCurrentReport = report || null;
  if (!report) return;
  const card = el("section", "card report-card");
  const head = el("div", "report-head");
  head.appendChild(el("h2", "report-title", report.title || "Report"));
  if (report.period_label) head.appendChild(el("p", "report-period", report.period_label));
  card.appendChild(head);
  if (report.hidden) {
    if (report.hidden_message) card.appendChild(el("p", "report-message", report.hidden_message));
    box.appendChild(card);
    return;
  }
  if (report.empty) {
    if (report.empty_message) card.appendChild(el("p", "report-message", report.empty_message));
    box.appendChild(card);
    return;
  }
  const body = el("div", "card-body report-body");
  card.appendChild(body);
  box.appendChild(card);
  const records = report.records || [];
  const byId = new Map(records.map((r) => [r.id, r]));
  const figures = report.figures || [];
  const groups = report.groups || [];
  if (figures.length) {
    const grid = el("div", "stats-grid grid-3");
    figures.forEach((fig, i) => {
      const ids = fig.record_ids || [];
      const make = ids.length ? btn("card stat-card", null, null) : el("div", "card stat-card");
      make.append(el("span", "stat-label", fig.label || ""), el("span", "report-number", fig.display || ""));
      if (ids.length) drillableAsk(make, ctx, "fig-" + i, ids);
      grid.appendChild(make);
    });
    body.appendChild(grid);
  }
  const parts = groups.length ? groups : figures;
  const donutParts = partitionParts(parts, records);
  const charts = el("div", "visual-insights-grid");
  let chartCount = 0;
  if (donutParts) { charts.appendChild(askDonutCard(ctx, report, donutParts, records)); chartCount++; }
  if (parts.length >= 2) { charts.appendChild(askBarCard(ctx, report, parts)); chartCount++; }
  if (chartCount) body.appendChild(charts);
  const traceBlock = (recs) => {
    const details = el("details", "trace");
    details.open = true;
    details.appendChild(el("summary", null, "Where this comes from"));
    const list = el("ul", "trace-list");
    for (const rec of recs) {
      const li = el("li", "trace-line", rec.trace || rec.reference || "Record");
      li.setAttribute("data-rec-id", String(rec.id));
      list.appendChild(li);
    }
    details.appendChild(list);
    return details;
  };
  const hasSlides = (report.slides || []).length > 0;
  const notices = report.notices || [];
  let col1 = null;
  if (groups.length) {
    col1 = el("div", "card groups-card");
    const gh = el("div", "card-header");
    gh.appendChild(el("div", "card-title", report.title || "Report"));
    const gb = el("div", "card-body groups-body");
    groups.forEach((group, i) => {
      const row = btn("settings-row group-row", null, null);
      const left = el("span", "settings-main");
      left.appendChild(el("b", null, group.label || ""));
      const n = (group.record_ids || []).length;
      if (n) left.appendChild(el("small", null, n + (n === 1 ? " record" : " records")));
      row.append(left, el("strong", "settings-value", group.display || ""));
      drillableAsk(row, ctx, "part-" + i, group.record_ids || []);
      gb.appendChild(row);
      const traces = (group.record_ids || []).map((id) => byId.get(id)).filter(Boolean);
      if (traces.length) gb.appendChild(traceBlock(traces));
    });
    col1.append(gh, gb);
  } else if (records.length) {
    col1 = el("div", "card groups-card");
    const gh = el("div", "card-header");
    gh.appendChild(el("div", "card-title", report.title || "Report"));
    const gb = el("div", "card-body groups-body");
    gb.appendChild(traceBlock(records));
    col1.append(gh, gb);
  }
  const slidesGrid = hasSlides ? buildAskSlides(report) : null;
  const notesStack = el("div", "notes-stack");
  for (const note of notices) notesStack.appendChild(el("p", "report-notice", note));
  if (col1) {
    const grid = el("div", "content-grid");
    grid.appendChild(col1);
    const col2 = el("div", "content-col2");
    if (slidesGrid) col2.appendChild(slidesGrid);
    if (notices.length) col2.appendChild(notesStack);
    grid.appendChild(col2);
    body.appendChild(grid);
  } else {
    if (slidesGrid) body.appendChild(slidesGrid);
    if (notices.length) body.appendChild(notesStack);
  }
  if (report.exports) {
    const downloads = el("div", "report-downloads");
    const mkDownload = (label, path, fallbackName) => btn("btn", label, async () => {
      try { await askDownload(path, fallbackName); }
      catch (err) { ctx.askStatus.textContent = askErrorStatus(err, ASK_FALLBACK_MSG); }
    });
    if (report.exports.pdf) downloads.appendChild(mkDownload("Download PDF", report.exports.pdf, "report.pdf"));
    if (report.exports.pptx) downloads.appendChild(mkDownload("Download slides", report.exports.pptx, "slides.pptx"));
    if (report.exports.slides_pdf) downloads.appendChild(mkDownload("Download slide PDF", report.exports.slides_pdf, "slides.pdf"));
    if (downloads.children.length) body.appendChild(downloads);
  }
  if (report.id) {
    const saveRow = el("div", "report-save");
    saveRow.appendChild(el("span", "save-label", "Save this report:"));
    for (const [cadence, label] of [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]]) {
      saveRow.appendChild(btn("btn btn-sm", label, () => saveAskReport(ctx, report.id, cadence)));
    }
    body.appendChild(saveRow);
  }
}
function buildAskSlides(report) {
  const grid = el("div", "slides-grid");
  for (const slide of report.slides || []) {
    const card = el("article", "card slide-card");
    if (slide.number != null && slide.of != null) {
      card.appendChild(el("p", "slide-kicker", "Slide " + slide.number + " of " + slide.of));
    }
    card.appendChild(el("h3", "slide-title", slide.title || ""));
    for (const line of slide.lines || []) card.appendChild(el("p", "slide-line", line));
    grid.appendChild(card);
  }
  return grid;
}
async function saveAskReport(ctx, reportId, cadence) {
  if (ctx.askSaving) return;
  ctx.askSaving = true;
  try {
    const data = await askReq("/reports/interactive/" + encodeURIComponent(reportId) + "/save", { method: "POST", body: { cadence } });
    ctx.askStatus.textContent = (data && data.message) || "Saved.";
    loadSaved(ctx);
  } catch (err) { ctx.askStatus.textContent = askErrorStatus(err, ASK_FALLBACK_MSG); }
  finally { ctx.askSaving = false; }
}

// From your documents: ask about a file you have uploaded, answered
// by the existing /document-reading/ask endpoint; the server's
// message and facts are shown verbatim, never fabricated.
function buildDocLookup(ctx) {
  const box = el("section", "card doc-card");
  const head = el("div", "card-header");
  head.appendChild(el("h2", "card-title", "From your documents"));
  box.appendChild(head);
  const body = el("div", "card-body");
  body.appendChild(el("p", "helper-text doc-help", "Ask about a file you have uploaded."));
  const form = el("form", "doc-form");
  const input = el("input", "doc-input");
  input.type = "text";
  input.setAttribute("aria-label", "Ask about a file you have uploaded.");
  const goBtn = btn("btn", "Look it up");
  goBtn.type = "submit";
  form.append(input, goBtn);
  const status = el("p", "helper-text status-line");
  status.setAttribute("role", "status");
  const list = el("ul", "doc-list");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question) { status.textContent = "Ask about a document you have uploaded."; return; }
    if (ctx.askLooking) return;
    ctx.askLooking = true;
    goBtn.disabled = true;
    list.textContent = "";
    try {
      const data = await askReq("/document-reading/ask", { method: "POST", body: { question } });
      status.textContent = (data && data.message) || "";
      for (const fact of (data && data.facts) || []) {
        if (!fact) continue;
        const li = el("li", "doc-fact");
        li.appendChild(el("p", "doc-quote", fact.text || ""));
        if (fact.citation) li.appendChild(el("span", "doc-cite", fact.citation));
        list.appendChild(li);
      }
    } catch (err) { status.textContent = askErrorStatus(err, ASK_FALLBACK_MSG); }
    finally { ctx.askLooking = false; goBtn.disabled = false; }
  });
  body.append(form, status, list);
  box.appendChild(body);
  ctx.docInput = input;
  ctx.docStatus = status;
  ctx.docList = list;
  return box;
}

// One-click period reports (Julie's ruling, 24 Dec 2026): Daily,
// Weekly and Monthly buttons alongside the existing date-range form,
// which stays. A click produces that period's report with no typing:
// the server works out the period's dates (daily = today; weekly =
// Monday of this week to today; monthly = the 1st of this month to
// today) and calculates the figures from the records. On the
// generated report: "Email it to me" (sent to the signed-in user's
// own account email address via the app's mail route — no address is
// typed or asked for) and Export as PDF / CSV — the server renders
// the file from the same report, so the figures match the screen.
function paintPeriodReports(ctx, host) {
  const body = repCard(host, "Quick reports", "One click — no typing. Each button produces that period's report, calculated from your records.");
  const acts = el("div", "heading-actions");
  const out = el("div");
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const state = { period: null };
  const runPeriod = async (period, label) => {
    out.textContent = "";
    status.textContent = "Working it out…";
    try {
      const j = await reqJsonR("/reports/period?period=" + period);
      state.period = period;
      status.textContent = label + " report — " + (j.from || "") + " to " + (j.to || "") + ".";
      renderRangeResult(out, j);
      paintReportActions();
    } catch (err) { state.period = null; status.textContent = err.message || "The report could not be run."; }
  };
  for (const [period, label] of [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]]) {
    acts.appendChild(btn("btn btn-primary", label, () => runPeriod(period, label)));
  }
  body.append(acts, out, status);
  function paintReportActions() {
    const bar = el("div", "heading-actions");
    bar.appendChild(btn("btn", "Email it to me", async () => {
      status.textContent = "Emailing your report…";
      try {
        const j = await reqJsonR("/reports/period/email", { method: "POST", body: { period: state.period } });
        status.textContent = j.message || (j.email_sent ? "Report emailed to " + j.to + "." : "The report was not sent.");
      } catch (err) { status.textContent = err.message || "The report could not be emailed."; }
    }));
    for (const [fmt, label] of [["pdf", "Export PDF"], ["csv", "Export CSV"]]) {
      bar.appendChild(btn("btn", label, async () => {
        status.textContent = "Preparing your " + label.replace("Export ", "") + "…";
        try {
          const r = await apiFetch(tenantBase() + "/reports/period/export?period=" + state.period + "&format=" + fmt, { headers: authHeaders() });
          if (!r.ok) throw new Error("HTTP " + r.status);
          const blob = await r.blob();
          const url = URL.createObjectURL(blob);
          const a = el("a");
          a.href = url; a.download = "zintria-" + state.period + "-report." + fmt;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          status.textContent = "Report downloaded.";
        } catch (err) { status.textContent = "The export could not be prepared."; }
      }));
    }
    out.appendChild(bar);
  }
}

function paintRangeReports(ctx) {
  const host = el("div");
  ctx.body.appendChild(host);
  paintPeriodReports(ctx, host);
  const body = repCard(host, "Reports by date range", "Pick a range and (optionally) one client — the figures come straight from Finance for that period.");
  const form = el("form", "form-grid");
  const fromIn = el("input"); fromIn.type = "date"; fromIn.value = todayStr().slice(0, 8) + "01";
  const toIn = el("input"); toIn.type = "date"; toIn.value = todayStr();
  const clientIn = el("input"); clientIn.type = "text"; clientIn.placeholder = "All clients";
  form.append(repField("From", fromIn), repField("To", toIn), repField("Client (optional)", clientIn));
  const acts = el("div", "heading-actions");
  const go = btn("btn btn-primary", "Run report"); go.type = "submit";
  acts.appendChild(go);
  form.appendChild(acts);
  const out = el("div");
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  body.append(form, out, status);
  const run = async () => {
    out.textContent = "";
    status.textContent = "Working it out…";
    try {
      const qs = "?from=" + encodeURIComponent(fromIn.value) + "&to=" + encodeURIComponent(toIn.value) + (clientIn.value.trim() ? "&client=" + encodeURIComponent(clientIn.value.trim()) : "");
      const j = await reqJsonR("/reports/range" + qs);
      status.textContent = "";
      renderRangeResult(out, j);
    } catch (err) { status.textContent = err.message || "The report could not be run."; }
  };
  form.addEventListener("submit", (ev) => { ev.preventDefault(); run(); });
  run();
  // Forecast
  const fBody = repCard(host, "Forecast", "");
  (async () => {
    try {
      const j = await reqJsonR("/reports/forecast");
      fBody.appendChild(el("p", "helper-text", (j.label || "Projection") + (activeDemo() ? " (Sample figures in this demo.)" : "")));
      const rr = j.run_rate || {};
      fBody.appendChild(el("p", "helper-text", "Run-rate: in " + fmtMoney(rr.avg_monthly_in) + " / out " + fmtMoney(rr.avg_monthly_out) + " / net " + fmtMoney(rr.avg_monthly_net) + " a month on average."));
      if (rr.basis) fBody.appendChild(el("p", "helper-text", rr.basis));
      const weeks = (j.look_ahead && j.look_ahead.weeks) || [];
      for (const w of weeks.slice(0, 8)) fBody.appendChild(el("p", "helper-text", "Week of " + (w.week_start || w.start || "") + ": in " + fmtMoney(w.due_in != null ? w.due_in : w["in"]) + ", out " + fmtMoney(w.due_out != null ? w.due_out : w.out) + "."));
      if (!weeks.length) fBody.appendChild(el("p", "helper-text", "No dated amounts are due in the look-ahead window."));
    } catch (err) { fBody.appendChild(el("p", "helper-text", err.message || "The forecast could not be loaded.")); }
  })();
  // Schedule
  const sBody = repCard(host, "Scheduled reports", "Have this report emailed on a rhythm you choose.");
  const sStatus = el("p", "w6-status"); sStatus.setAttribute("role", "status");
  (async () => {
    let sched = null;
    try { sched = await reqJsonR("/reports/schedule"); } catch { sched = null; }
    if (!sched) { sBody.appendChild(el("p", "helper-text", "The schedule could not be loaded.")); return; }
    const form = el("form", "form-grid");
    const enIn = el("input"); enIn.type = "checkbox"; enIn.checked = !!sched.enabled;
    const freqSel = el("select");
    for (const v of ["weekly", "monthly"]) { const o = el("option", null, v); o.value = v; if (sched.frequency === v) o.selected = true; freqSel.appendChild(o); }
    const emailIn = el("input"); emailIn.type = "email"; emailIn.value = sched.email || "";
    const clientIn2 = el("input"); clientIn2.type = "text"; clientIn2.value = sched.client || "";
    const quietIn = el("input"); quietIn.type = "number"; quietIn.value = String(sched.quiet_days != null ? sched.quiet_days : 90);
    form.append(repField("Send scheduled reports", enIn), repField("How often", freqSel), repField("Email to", emailIn), repField("Client (optional)", clientIn2), repField("Gone-quiet window (days)", quietIn));
    const save = btn("btn btn-primary", "Save schedule"); save.type = "submit";
    form.appendChild(save);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        if (activeDemo()) {
          const d = activeDemo();
          try { localStorage.setItem("zintria-batch-" + d.code + "-reportsched", JSON.stringify({ enabled: enIn.checked, frequency: freqSel.value, email: emailIn.value.trim(), client: clientIn2.value.trim(), quiet_days: Number(quietIn.value) || 90, last_sent: sched.last_sent || null })); } catch { /* session only */ }
          sStatus.textContent = "Schedule saved. (Demo: saved in this browser only.)";
          return;
        }
        await reqJsonR("/reports/schedule", { method: "PUT", body: { enabled: enIn.checked, frequency: freqSel.value, email: emailIn.value.trim(), client: clientIn2.value.trim(), quiet_days: Number(quietIn.value) || 90 } });
        sStatus.textContent = "Schedule saved.";
      } catch (err) { sStatus.textContent = err.message || "The schedule could not be saved."; }
    });
    sBody.append(form, sStatus);
    if (sched.last_sent) sBody.appendChild(el("p", "helper-text", "Last sent: " + String(sched.last_sent).slice(0, 10)));
  })();
}
