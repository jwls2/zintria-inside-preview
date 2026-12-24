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
// REPLACED AND DELETED (replace-don't-layer): the "What do you want to
// see?" query form (ask / speak-input / drill machinery), the saved-report
// list, the slides builder, and "From your documents / Look it up"
// (buildDocLookup). Everything on this page is calculated from the same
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
  const ctx = { root, tasks: [], invoices: [], approvals: [], onSection: true, loaded: false, chartsVisible: true };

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
  ctx.body = el("div", "b3-reports-body");
  root.appendChild(ctx.body);

  onNavigate(() => {
    const here = currentSection() === "reports";
    if (here && !ctx.onSection) { consumeDirty("reports"); load(ctx); }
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
