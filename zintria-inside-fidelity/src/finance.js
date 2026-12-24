// finance.js — Finance admin (GAP-CLOSING B3, 23 Dec 2026;
// FIX-FINREP F-1 layout fix, 23 Dec 2026: totals as 3 stat cards in a
// row, theirs' visual-overview section (header + Hide charts toggle +
// separate donut-with-legend and bars cards), invoice rows without the
// duplicated code in the sub-line and status as a pill, Add invoice in
// the page head — all painted by the /* GAP-CLOSING FIX-FINREP */ CSS).
// Rebuilt to the comparison build's renderFinance (theirs app.js L761-771):
// page head "Finance admin" + "＋ Add invoice", the three invoice totals
// (Recorded / Outstanding / Overdue — calculated from the invoice records),
// the "Invoice position" visual overview (donut + bars; donut segments are
// CLICKABLE and set the table filter, per Julie's ruling), the filter chips
// (All / Due soon / Overdue / Paid), the invoice TABLE, and theirs'
// "Payment preparation is deliberately disabled…" notice.
// REPLACED AND DELETED (replace-don't-layer): the KPI cards (Owed to you /
// Paid in / Bills to pay / Late), Add-a-bill + Add-a-receipt forms
// (paintAddForm), the receipts/photo upload (paintReceipt /
// paintReceiptFields), Bank connect/disconnect + transactions form
// (paintBank), the "Open My Day" toolbar button, the debt chips/detail
// machinery (paintDetail / paint / DEBT_CHIPS / debtBucket) and the nursery
// late-payments paint (paintLate — the pack gate in state/demo data is
// untouched). Data: GET /finance/documents (demo-data.js serves the demo
// datasets through it). Demo totals are data-driven: lh demo invoices sum
// to Recorded £1,006 / Outstanding £596 / Overdue £186. In a demo session,
// adds/edits/deletes act on the page's local copy of the data.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
import { onNavigate, currentSection, consumeNavIntent } from "./router.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";
import { createFinanceSections } from "./finance-extra.js";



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
  if (!r.ok) { const e = new Error((data && data.detail && data.detail.message) || (data && data.message) || ("HTTP " + r.status)); e.status = r.status; e.data = data; throw e; }
  return data;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }

function segKey(label) { return String(label || "Other").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "other"; }
export function isInvoiceRow(row) {
  return String((row && row.kind) || "").toLowerCase() === "invoice";
}
export function isOutstandingInvoice(row) {
  return isInvoiceRow(row) && !["paid", "void", "draft"].includes(String((row && row.status) || "").toLowerCase()) && !row.paid_at;
}
export function financeRowKey(row) {
  const label = row.status_label || (row.kind ? String(row.kind).charAt(0).toUpperCase() + String(row.kind).slice(1) : "Other");
  return segKey(label);
}
function rowAmount(row) {
  const a = row.amount_inc_vat ?? row.amount_ex_vat ?? row.amount;
  return a != null && a !== "" ? Number(a) : null;
}
function fmtAmt(v) {
  const n = typeof v === "number" ? v : rowAmount(v || {});
  return n != null && Number.isFinite(n) ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n) : "";
}
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
// Theirs' status buckets: Paid / Due soon / Overdue / Draft.
function statusOf(r) {
  const s = String(r.status || "").toLowerCase();
  if (s === "paid" || r.paid_at || String(r.desk_status || "").toLowerCase() === "paid") return "Paid";
  if (s === "draft") return "Draft";
  if (s === "void") return "Void";
  const due = String(r.due_at || r.due || "").slice(0, 10);
  if (due && due < todayStr()) return "Overdue";
  return "Due soon";
}
const STATUS_ORDER = ["Paid", "Due soon", "Overdue", "Draft"];
// Theirs' CHART_PALETTE (comparison app.js): champagne / pearl / alert / steel.
const SEG_COLORS = { Paid: "#f3e6c7", "Due soon": "#d9dde2", Overdue: "#bd777b", Draft: "#737c88", Void: "#4c535d" };

export function mountFinance(root) {
  root.classList.add("finrep", "finrep-finance");
  const ctx = { root, rows: null, error: null, filter: "All", intentFilter: null, intentLabel: null, onSection: false, chartsVisible: true };
  root.textContent = "";
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Finance admin"), el("p", "w6-sub", "Amounts are stored as pennies; totals below are calculated from the invoice records."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ Add invoice", () => openInvoiceForm(ctx, null)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "fin-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);
  // WS12–WS22 (24 Dec 2026): Finance section pills — Invoices (this
  // file's own body, wrapped untouched below) plus the restored
  // money-out side and the ruled additions, which live in
  // finance-extra.js and render into ctx.extraHost.
  ctx.navHost = el("div"); root.appendChild(ctx.navHost);
  ctx.invWrap = el("div"); root.appendChild(ctx.invWrap);
  ctx.extraHost = el("div"); ctx.extraHost.style.display = "none"; root.appendChild(ctx.extraHost);
  ctx.totals = el("div", "grid grid-3 b3-totals"); ctx.invWrap.appendChild(ctx.totals);
  ctx.visuals = el("div", "b3-visuals"); ctx.invWrap.appendChild(ctx.visuals);
  ctx.formHost = el("div", "b3-form-host"); ctx.invWrap.appendChild(ctx.formHost);
  ctx.filterLine = el("p", "fin-filter"); ctx.filterLine.setAttribute("role", "status");
  ctx.invWrap.appendChild(ctx.filterLine);
  ctx.chips = el("div", "toolbar section-spacer"); ctx.invWrap.appendChild(ctx.chips);
  const card = el("section", "card");
  ctx.tableHost = el("div", "table-wrap");
  card.appendChild(ctx.tableHost);
  ctx.invWrap.appendChild(card);
  const note = el("div", "notice section-spacer", "Payment preparation is deliberately disabled until the secure approval engine and a payment provider are connected. This demo cannot move money.");
  ctx.invWrap.appendChild(note);
  ctx.sections = createFinanceSections({ host: ctx.extraHost, invWrap: ctx.invWrap, navHost: ctx.navHost, setStatus: (t) => setStatus(ctx, t) });

  onNavigate(() => {
    const here = currentSection() === "finance";
    if (here) {
      const intent = consumeNavIntent("finance");
      if (intent) { ctx.intentFilter = intent.filter; ctx.intentLabel = intent.label; }
      else if (!ctx.onSection) { ctx.intentFilter = null; ctx.intentLabel = null; }
      if (intent || !ctx.onSection) { consumeDirty("finance"); load(ctx); }
    }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "finance";
  const intent = consumeNavIntent("finance");
  if (intent) { ctx.intentFilter = intent.filter; ctx.intentLabel = intent.label; }
  load(ctx);
  return ctx;
}

async function load(ctx) {
  try {
    const j = await getJson("/finance/documents");
    ctx.rows = itemsOf(j).filter(isInvoiceRow);
    ctx.error = null;
  } catch { ctx.rows = null; ctx.error = "Finance could not load. Try again."; }
  paint(ctx);
}
function setStatus(ctx, t) { if (ctx.status) ctx.status.textContent = t || ""; }

function totalsOf(rows) {
  const sum = (arr) => arr.reduce((a, r) => a + (rowAmount(r) || 0), 0);
  return {
    total: sum(rows),
    unpaid: sum(rows.filter((r) => !["Paid", "Void", "Draft"].includes(statusOf(r)))),
    overdue: sum(rows.filter((r) => statusOf(r) === "Overdue")),
    overdueCount: rows.filter((r) => statusOf(r) === "Overdue").length,
  };
}

function paint(ctx) {
  const rows = ctx.rows || [];
  // Totals (theirs L762-769, data-driven from our records)
  ctx.totals.textContent = "";
  if (ctx.error) {
    ctx.totals.appendChild(el("p", "fin-empty", ctx.error));
  } else {
    const t = totalsOf(rows);
    const cards = [
      ["Recorded invoices", fmtAmt(t.total), rows.length + " records"],
      ["Outstanding", fmtAmt(t.unpaid), "Calculated from unpaid, non-void invoices"],
      ["Overdue", fmtAmt(t.overdue), t.overdueCount + " overdue record(s)"],
    ];
    for (const [label, value, foot] of cards) {
      const c = el("div", "card stat-card");
      c.append(el("div", "stat-label", label), el("div", "stat-value", value), el("div", "stat-foot", foot));
      ctx.totals.appendChild(c);
    }
  }
  paintVisuals(ctx, rows);
  paintChips(ctx);
  paintTable(ctx);
}

// FIX-FINREP (F-1): theirs' visualInsightsSection structure — a
// "VISUAL OVERVIEW" heading row with a working Hide/Show charts toggle,
// then SEPARATE cards in a 3-column grid (donut card with legend, bars
// card). Replaces the old single combined card (deleted, not layered).
function visualCardHead(title, sub, mark) {
  const head = el("div", "finrep-visual-card-heading");
  const copy = el("div");
  copy.append(el("h3", "finrep-visual-card-title", title), el("p", "finrep-visual-card-sub", sub));
  head.append(copy, el("span", "finrep-visual-mark", mark));
  return head;
}

function paintVisuals(ctx, rows) {
  const host = ctx.visuals;
  host.textContent = "";
  if (ctx.error || !rows.length) return;
  const byStatus = STATUS_ORDER.map((label) => ({ label, value: rows.filter((r) => statusOf(r) === label).reduce((a, r) => a + Math.max(0, rowAmount(r) || 0), 0) })).filter((x) => x.value > 0);
  const total = byStatus.reduce((a, x) => a + x.value, 0);

  const sec = el("section", "finrep-visual-section section-spacer");
  const head = el("div", "finrep-visual-heading");
  const headCopy = el("div");
  headCopy.append(
    el("div", "finrep-eyebrow", ctx.chartsVisible ? "VISUAL OVERVIEW" : "DISPLAY PREFERENCE"),
    el("h2", "finrep-visual-title", "Invoice position"),
  );
  head.append(headCopy, btn("btn btn-sm finrep-quiet", ctx.chartsVisible ? "Hide charts" : "Show charts", () => { ctx.chartsVisible = !ctx.chartsVisible; paint(ctx); }));
  sec.appendChild(head);
  if (!ctx.chartsVisible) {
    sec.appendChild(el("div", "finrep-hidden-note", "Charts are hidden for this user. Your figures and written summaries remain available."));
    host.appendChild(sec);
    return;
  }
  const grid = el("div", "finrep-visual-grid");

  // Donut card — "Invoice position by value", with legend + percentages.
  // Round-12 fidelity fix: the reference's legend entries are STATIC
  // (li > dot/name/value/pct, exactly as Reports already builds them);
  // only the donut segments themselves stay clickable and set the
  // table filter, as they do here.
  const donutCard = el("section", "card finrep-visual-card");
  donutCard.appendChild(visualCardHead("Invoice position by value", "Calculated from current workspace records", "◌"));
  const layout = el("div", "finrep-donut-layout");
  if (total > 0) {
    const wrap = el("div", "finrep-donut-wrap");
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 120 120");
    svg.setAttribute("class", "finrep-donut-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Invoice position by value. Select a segment to filter the table.");
    const R = 46, C = 60, circ = 2 * Math.PI * R;
    let acc = 0;
    for (const seg of byStatus) {
      const frac = seg.value / total;
      const path = document.createElementNS(svgNS, "circle");
      path.setAttribute("cx", C); path.setAttribute("cy", C); path.setAttribute("r", R);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", SEG_COLORS[seg.label] || "#999");
      path.setAttribute("stroke-width", "17");
      path.setAttribute("stroke-dasharray", (frac * circ) + " " + circ);
      path.setAttribute("stroke-dashoffset", String(-acc * circ + circ * 0.25));
      path.setAttribute("tabindex", "0");
      path.setAttribute("role", "button");
      path.setAttribute("aria-label", "Filter to " + seg.label + " invoices, " + fmtAmt(seg.value));
      path.style.cursor = "pointer";
      const go = () => { ctx.filter = ctx.filter === seg.label ? "All" : seg.label; paint(ctx); };
      path.addEventListener("click", go);
      path.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      const title = document.createElementNS(svgNS, "title");
      title.textContent = seg.label + " · " + fmtAmt(seg.value);
      path.appendChild(title);
      svg.appendChild(path);
      acc += frac;
    }
    wrap.appendChild(svg);
    const hole = el("div", "finrep-donut-hole");
    hole.append(el("strong", null, fmtAmt(total)), el("small", null, "recorded"));
    wrap.appendChild(hole);
    layout.appendChild(wrap);
    const legend = el("ul", "finrep-legend");
    for (const seg of byStatus) {
      const li = el("li", "finrep-legend-item");
      const dot = el("i", "finrep-legend-dot"); dot.style.background = SEG_COLORS[seg.label] || "#999";
      li.append(dot, el("span", "finrep-legend-name", seg.label), el("b", "finrep-legend-val", fmtAmt(seg.value)), el("small", "finrep-legend-pct", Math.round((seg.value / total) * 100) + "%"));
      legend.appendChild(li);
    }
    layout.appendChild(legend);
  }
  donutCard.appendChild(layout);
  grid.appendChild(donutCard);

  // Bars card — "Invoice value by status"; rows clickable to same filter.
  const barsCard = el("section", "card finrep-visual-card");
  barsCard.appendChild(visualCardHead("Invoice value by status", "Relative size · values shown alongside each bar", "▥"));
  const chart = el("div", "finrep-bar-chart");
  const max = Math.max(1, ...byStatus.map((x) => x.value));
  byStatus.forEach((seg, i) => {
    const rowB = btn("finrep-bar-row", "", () => { ctx.filter = ctx.filter === seg.label ? "All" : seg.label; paint(ctx); });
    rowB.setAttribute("aria-label", "Filter to " + seg.label + " invoices");
    const labelRow = el("div", "finrep-bar-labelrow");
    labelRow.append(el("span", null, seg.label), el("b", null, fmtAmt(seg.value)));
    const track = el("div", "finrep-bar-track");
    const fill = el("span", "finrep-bar-fill finrep-fill-" + (i % 4));
    fill.style.width = (seg.value ? Math.max(2, (seg.value / max) * 100) : 0) + "%";
    track.appendChild(fill);
    rowB.append(labelRow, track);
    chart.appendChild(rowB);
  });
  barsCard.appendChild(chart);
  grid.appendChild(barsCard);

  sec.appendChild(grid);
  host.appendChild(sec);
}

function paintChips(ctx) {
  const host = ctx.chips;
  host.textContent = "";
  const row = el("div", "filter-row");
  for (const f of ["All", "Due soon", "Overdue", "Paid"]) {
    const c = btn("chip" + (ctx.filter === f ? " active" : ""), f, () => { ctx.filter = f; paint(ctx); });
    row.appendChild(c);
  }
  host.appendChild(row);
}

function visibleRows(ctx) {
  let rows = (ctx.rows || []).slice();
  if (ctx.filter && ctx.filter !== "All") rows = rows.filter((r) => statusOf(r) === ctx.filter);
  if (ctx.intentFilter) {
    if (ctx.intentFilter === "outstanding") rows = rows.filter(isOutstandingInvoice);
    else rows = rows.filter((r) => financeRowKey(r) === ctx.intentFilter || segKey(statusOf(r)) === ctx.intentFilter);
  }
  return rows;
}

function paintTable(ctx) {
  const host = ctx.tableHost;
  host.textContent = "";
  ctx.filterLine.textContent = "";
  if (ctx.intentFilter) {
    ctx.filterLine.append(
      el("span", "fin-filter-text", (ctx.intentLabel || ctx.intentFilter) + " · " + visibleRows(ctx).length + " of " + (ctx.rows || []).length),
      btn("fin-clear", "Show all", () => { ctx.intentFilter = null; ctx.intentLabel = null; paint(ctx); }),
    );
  }
  const table = el("table", "data-table");
  const thead = el("thead");
  const htr = el("tr");
  for (const h of ["Invoice", "Client", "Due date", "Amount", "Status", ""]) htr.appendChild(el("th", null, h));
  thead.appendChild(htr);
  table.appendChild(thead);
  const tbody = el("tbody");
  const shown = visibleRows(ctx);
  if (!shown.length) {
    const tr = el("tr"); const td = el("td", null, "No invoices in this filter.");
    td.colSpan = 6; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const r of shown) {
    const tr = el("tr");
    // FIX-FINREP (F-1.3): theirs' first cell is code over a description
    // sub-line. Our demo description is "CODE · party" — strip the
    // duplicated code prefix, and drop the sub-line entirely when what
    // remains is just the client name (already in the Client cell).
    const ref = r.reference || r.number || "Invoice";
    let sub = String(r.description || "");
    if (sub.startsWith(ref)) sub = sub.slice(ref.length).replace(/^\s*·\s*/, "");
    if (sub === (r.party_name || r.client || "")) sub = "";
    const invTd = el("td");
    invTd.appendChild(el("b", null, ref));
    if (sub) invTd.appendChild(el("small", null, sub));
    const due = String(r.due_at || r.due || "").slice(0, 10);
    const clientTd = el("td", null, r.party_name || r.client || "");
    if (r.clientProfileId || r.client_profile_id) clientTd.appendChild(el("small", null, "Client profile linked"));
    tr.append(invTd, clientTd, el("td", null, due), el("td", "amount", fmtAmt(r)));
    const stTd = el("td");
    const st = statusOf(r);
    stTd.appendChild(el("span", "status" + (st === "Paid" ? "" : st === "Overdue" ? " blocked" : st === "Draft" ? " draft" : " pending"), st));
    tr.appendChild(stTd);
    const actTd = el("td");
    const acts = el("div", "inline-actions");
    acts.append(btn("btn btn-sm", "Edit", () => openInvoiceForm(ctx, r)), twoStepDelete(ctx, r));
    actTd.appendChild(acts); tr.appendChild(actTd);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  host.appendChild(table);
}

function twoStepDelete(ctx, r) {
  const b = btn("btn btn-sm btn-danger", "Delete", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to delete"; return; }
    b.disabled = true;
    try {
      if (!activeDemo()) await reqJson("/finance/documents/" + encodeURIComponent(r.id), { method: "DELETE" });
      ctx.rows = (ctx.rows || []).filter((x) => x.id !== r.id);
      setStatus(ctx, "Invoice deleted" + (activeDemo() ? " from the local demo workspace." : "."));
      paint(ctx);
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = "Delete";
      setStatus(ctx, err.message || FALLBACK_MSG);
    }
  });
  return b;
}
const FALLBACK_MSG = "It could not be completed.";

function openInvoiceForm(ctx, r) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const numIn = el("input"); numIn.type = "text"; numIn.value = r ? (r.reference || r.number || "") : ""; numIn.placeholder = "INV-0000";
  const clientIn = el("input"); clientIn.type = "text"; clientIn.value = r ? (r.party_name || r.client || "") : ""; clientIn.placeholder = "Client";
  const descIn = el("input"); descIn.type = "text"; descIn.value = r ? (r.description || "") : ""; descIn.placeholder = "Description";
  const dueIn = el("input"); dueIn.type = "date"; dueIn.value = r ? String(r.due_at || r.due || "").slice(0, 10) : "";
  const amtIn = el("input"); amtIn.type = "number"; amtIn.min = "0"; amtIn.step = "0.01";
  const a0 = r ? rowAmount(r) : null; amtIn.value = a0 != null ? String(a0) : ""; amtIn.placeholder = "Amount (£)";
  const statusSel = el("select");
  for (const s of ["Due soon", "Overdue", "Paid", "Draft"]) {
    const o = el("option", null, s); o.value = s;
    if (r && statusOf(r) === s) o.selected = true;
    statusSel.appendChild(o);
  }
  form.append(mkField("Invoice number", numIn), mkField("Client", clientIn), mkField("Description", descIn, true), mkField("Due date", dueIn), mkField("Amount (£)", amtIn), mkField("Status", statusSel));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", r ? "Save invoice" : "Add invoice");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const amount = Number(amtIn.value);
    if (!numIn.value.trim() || !Number.isFinite(amount)) { status.textContent = "Give the invoice a number and an amount first."; return; }
    const st = statusSel.value;
    const rec = {
      ...(r || {}),
      id: r ? r.id : "inv-local-" + Date.now(),
      kind: "invoice",
      reference: numIn.value.trim(),
      party_name: clientIn.value.trim(),
      description: descIn.value.trim(),
      due_at: dueIn.value || todayStr(),
      amount_inc_vat: amount, amount_ex_vat: amount,
      status: st === "Paid" ? "paid" : st === "Draft" ? "draft" : "sent",
      desk_status: st === "Paid" ? "paid" : "unpaid",
      status_label: st === "Due soon" ? "Due soon" : st,
      paid_at: st === "Paid" ? (dueIn.value || todayStr()) : null,
    };
    try {
      if (!activeDemo()) {
        if (r) await reqJson("/finance/documents/" + encodeURIComponent(r.id), { method: "PATCH", body: rec });
        else await reqJson("/finance/documents", { method: "POST", body: rec });
      }
      if (r) ctx.rows = ctx.rows.map((x) => (x.id === r.id ? rec : x));
      else ctx.rows = [rec, ...(ctx.rows || [])];
      setStatus(ctx, (r ? "Invoice saved." : "Invoice added.") + (activeDemo() ? " (Demo: saved in this browser only.)" : ""));
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(r ? "Edit invoice" : "Add invoice", body);
}
