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
// (All / Due soon / Overdue / Paid) and the invoice TABLE.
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
import { onNavigate, currentSection, consumeNavIntent, navigate } from "./router.js";
import { demoDataset } from "./demo-data.js";
import { openSampleCheckout } from "./pay-demo.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";
import { createFinanceSections, buildDocLinesEditor, loadVatSettings } from "./finance-extra.js";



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
function fmtAmt(v, cur) {
  // Amounts render in the document's own currency (the workspace's
  // home currency, set at creation) — never a hard-coded £.
  const n = typeof v === "number" ? v : rowAmount(v || {});
  const code = cur || (v && typeof v === "object" && v.currency) || "GBP";
  return n != null && Number.isFinite(n) ? new Intl.NumberFormat("en-GB", { style: "currency", currency: code }).format(n) : "";
}
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
// Theirs' status buckets: Paid / Due soon / Overdue / Draft.
function statusOf(r) {
  if (String(r.kind || "").toLowerCase() === "proforma") {
    return "Draft"; // bucket only — the pill shows the proforma's own label; totals exclude proformas entirely
  }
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
  ctx.totals = el("div", "grid grid-3 b3-totals"); root.appendChild(ctx.totals);
  ctx.visuals = el("div", "b3-visuals"); root.appendChild(ctx.visuals);
  ctx.formHost = el("div", "b3-form-host"); root.appendChild(ctx.formHost);
  ctx.filterLine = el("p", "fin-filter"); ctx.filterLine.setAttribute("role", "status");
  root.appendChild(ctx.filterLine);
  ctx.chips = el("div", "toolbar section-spacer"); root.appendChild(ctx.chips);
  const card = el("section", "card");
  ctx.tableHost = el("div", "table-wrap");
  card.appendChild(ctx.tableHost);
  root.appendChild(card);
  ctx.note = el("div", "notice section-spacer");
  root.appendChild(ctx.note);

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
  if (!activeDemo()) { try { ctx.dd = await getJson("/direct-debit"); } catch { ctx.dd = null; } }
  try {
    const j = await getJson("/finance/documents");
    ctx.rows = itemsOf(j).filter((r) => isInvoiceRow(r) || String((r && r.kind) || "").toLowerCase() === "proforma");
    ctx.error = null;
  } catch { ctx.rows = null; ctx.error = "Finance could not load. Try again."; }
  if (!activeDemo()) {
    try { ctx.connect = await getJson("/stripe-connect"); }
    catch { ctx.connect = null; }
  }
  paint(ctx);
}
function paintNote(ctx) {
  const host = ctx.note;
  if (!host) return;
  host.textContent = "";
  if (activeDemo()) {
    host.textContent = "Demo: card payments here are a simulation with sample money. No real card is charged and no money moves.";
    return;
  }
  const c = ctx.connect;
  if (c && c.can_pay) {
    host.textContent = "Customers can pay by card from the link on each invoice. Payments go straight into your Stripe account — Zintria never receives them.";
    return;
  }
  if (c && c.onboarding_state === "action_needed") {
    host.append(document.createTextNode("Card payments are paused — Stripe needs more details from you. See "));
  } else {
    host.append(document.createTextNode("Card payments aren't on yet. Connect your Stripe account in Connections and every invoice can include a pay-by-card link. See "));
  }
  const link = el("button", "fin-note-link", "Connections");
  link.type = "button";
  link.addEventListener("click", () => navigate("connections"));
  host.appendChild(link);
  host.append(document.createTextNode("."));
}
function setStatus(ctx, t) { if (ctx.status) ctx.status.textContent = t || ""; }

// Balance still owed on a row (coordinator ruling R4): Outstanding and
// Overdue totals are computed from the balance due (amount - paid_amount),
// so the totals agree with the row-level part-paid figures.
function balanceDue(r) {
  const total = rowAmount(r) || 0;
  if (statusOf(r) === "Paid") return 0;
  return Math.max(0, total - (Number(r.paid_amount) || 0));
}
function isPartPaid(r) {
  const paid = Number(r.paid_amount) || 0;
  return paid > 0 && statusOf(r) !== "Paid" && (rowAmount(r) || 0) > paid;
}
function totalsOf(rows) {
  rows = (rows || []).filter(isInvoiceRow); // proformas never count in the money totals
  const sum = (arr) => arr.reduce((a, r) => a + (rowAmount(r) || 0), 0);
  const sumDue = (arr) => arr.reduce((a, r) => a + balanceDue(r), 0);
  return {
    total: sum(rows),
    unpaid: sumDue(rows.filter((r) => !["Paid", "Void", "Draft"].includes(statusOf(r)))),
    overdue: sumDue(rows.filter((r) => statusOf(r) === "Overdue")),
    overdueCount: rows.filter((r) => statusOf(r) === "Overdue").length,
  };
}

function paint(ctx) {
  paintNote(ctx);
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
  const byStatus = STATUS_ORDER.map((label) => ({ label, value: rows.filter((r) => statusOf(r) === label).reduce((a, r) => a + Math.max(0, label === "Paid" ? (rowAmount(r) || 0) : balanceDue(r)), 0) })).filter((x) => x.value > 0);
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
  const table = el("table", "data-table tbl-invoices");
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
    const amtTd = el("td", "amount");
    amtTd.appendChild(document.createTextNode(fmtAmt(r)));
    if (isPartPaid(r)) {
      amtTd.appendChild(el("small", "fin-partpaid",
        "Part-paid — " + fmtAmt(Number(r.paid_amount)) + " of " + fmtAmt(rowAmount(r)) + " paid · " + fmtAmt(balanceDue(r)) + " outstanding"));
    }
    tr.append(invTd, clientTd, el("td", null, due), amtTd);
    const stTd = el("td");
    const st = statusOf(r);
    const pillText = String(r.kind || "").toLowerCase() === "proforma" ? (r.status_label || "Proforma") : st;
    stTd.appendChild(el("span", "status" + (st === "Paid" ? "" : st === "Overdue" ? " blocked" : st === "Draft" ? " draft" : " pending"), pillText));
    if (st === "Paid" && r.card_pay && r.card_pay.has_card_payment) {
      const d = String(r.paid_at || "").slice(0, 10);
      stTd.appendChild(el("small", "fin-paidby", "Paid by card" + (d ? " · " + d : "")));
    }
    tr.appendChild(stTd);
    const actTd = el("td");
    const acts = el("div", "inline-actions");
    const payBtn = payControlFor(ctx, r);
    if (payBtn) acts.appendChild(payBtn);
    if (isInvoiceRow(r) || String(r.kind || "").toLowerCase() === "proforma") {
      if (statusOf(r) !== "Paid") acts.appendChild(btn("btn btn-sm", "Send", () => openSendModal(ctx, r, "invoice")));
      acts.appendChild(btn("btn btn-sm", "PDF", () => downloadPdf(ctx, r)));
      if (Number(r.paid_amount) > 0) acts.appendChild(btn("btn btn-sm", "Send receipt", () => openSendModal(ctx, r, "receipt")));
      if (r.party_id) acts.appendChild(btn("btn btn-sm", "Statement", () => openSendModal(ctx, r, "statement")));
      if (String(r.kind || "").toLowerCase() === "proforma" && String(r.desk_status || "") !== "converted") {
        acts.appendChild(btn("btn btn-sm", "Convert to invoice", () => convertProforma(ctx, r)));
      }
    }
    acts.append(btn("btn btn-sm", "Edit", () => openInvoiceForm(ctx, r)), twoStepDelete(ctx, r));
    const ddBtn = ddControlFor(ctx, r); if (ddBtn) acts.appendChild(ddBtn);
    actTd.appendChild(acts); tr.appendChild(actTd);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  host.appendChild(table);
}

async function copyText(ctx, text, okMsg) {
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    setStatus(ctx, okMsg);
    return true;
  } catch {
    setStatus(ctx, "Copying didn't work in this browser. Open the invoice to see the link in full.");
    return false;
  }
}
// The per-invoice pay control (DESIGN §2.2/§5.3). Returns null when no
// control may be shown: paid/draft/void invoices, and live mode whenever
// card payments are not connected and ready — never a dead button.
function payControlFor(ctx, r) {
  const st = statusOf(r);
  if (st === "Paid" || st === "Draft" || st === "Void") return null;
  if (activeDemo()) {
    const demo = activeDemo();
    return btn("btn btn-sm", "Pay by card (demo)", () => {
      const ds = demoDataset(demo.code);
      openSampleCheckout({
        code: demo.code,
        businessName: (ds && ds.company) || demo.name || "Demo business",
        row: r,
        balance: balanceDue(r),
        onDone: (kind) => {
          setStatus(ctx, kind === "full" ? "Sample payment made. Invoice marked paid." : "Sample part payment made. The rest is still outstanding.");
          load(ctx);
        },
        onCancel: () => setStatus(ctx, "Sample payment cancelled. Nothing was charged."),
      });
    });
  }
  if (!ctx.connect || !ctx.connect.can_pay) return null;
  const active = r.card_pay && r.card_pay.link_status === "active";
  const b = btn("btn btn-sm", active ? "Copy pay link" : "Pay link", async () => {
    try {
      const out = await reqJson("/finance/documents/" + encodeURIComponent(r.id) + "/pay-link", { method: "POST" });
      if (out && out.url) {
        const ok = await copyText(ctx, out.url, "Pay link for " + (r.reference || "invoice") + " copied. Anyone with this link can pay this invoice.");
        if (ok) { b.textContent = "Copied"; load(ctx); }
      } else {
        setStatus(ctx, "Pay link is active. Open the invoice to see the link in full.");
      }
    } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); }
  });
  return b;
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

async function openInvoiceForm(ctx, r) {
  if (!r) return openInvoiceCreateForm(ctx);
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
  if (r) { appendDocuments(ctx, r, body); appendCardPayments(ctx, r, body); }
  showFormModal(r ? "Edit invoice" : "Add invoice", body);
}

// VAT system build (SPEC 3.1, audit item 19): the invoice form is a
// line-item form -- the shared editor from finance-extra.js, the same
// one the quote form uses. Per-line VAT treatments and discount
// controls appear only when the business has VAT switched on.
async function openInvoiceCreateForm(ctx) {
  const settings = await loadVatSettings(ctx.sections);
  const vatOn = settings.vat_enabled;
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const mkIn = (type, val, ph) => { const i = el("input"); i.type = type; if (val != null) i.value = val; if (ph) i.placeholder = ph; return i; };
  const numIn = mkIn("text", "", "INV-0000");
  const clientIn = mkIn("text", "", "Client");
  const emailIn = mkIn("email", "", "Email");
  const descIn = mkIn("text", "", "Description");
  const dueIn = mkIn("date", "");
  const taxIn = mkIn("date", todayStr());
  const editor = buildDocLinesEditor({ vatOn });
  form.append(
    mkField("Invoice number", numIn), mkField("Client", clientIn), mkField("Email", emailIn),
    mkField("Description", descIn, true), mkField("Due date", dueIn), mkField("Tax point", taxIn),
    mkField("Lines", editor.host, true),
  );
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Add invoice"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()),
    btn("btn", "Clear", () => { numIn.value = ""; clientIn.value = ""; emailIn.value = ""; descIn.value = ""; dueIn.value = ""; taxIn.value = todayStr(); editor.clear(); status.textContent = ""; }),
    save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const lines = editor.collect();
    if (!clientIn.value.trim() || !lines.length) { status.textContent = "Give the invoice a client and at least one priced line."; return; }
    const discount = editor.getDiscount();
    const c = editor.compute();
    const rec = {
      id: "inv-local-" + Date.now(), kind: "invoice",
      reference: numIn.value.trim() || null, party_name: clientIn.value.trim(),
      description: descIn.value.trim(), due_at: dueIn.value || null, tax_point: taxIn.value || null,
      lines: c.lines, discount_spec: discount ? { ...discount, amount_total: c.docDiscountTotal } : { type: null, value: null, amount_total: 0 },
      amount_ex_vat: c.net, vat_amount: c.vat, amount_inc_vat: c.total,
      status: "sent", desk_status: "unpaid", status_label: "Due soon", paid_at: null,
    };
    try {
      if (!activeDemo()) {
        await reqJson("/finance/documents", { method: "POST", body: { kind: "invoice", party_name: rec.party_name, party_email: emailIn.value.trim() || null, reference: rec.reference, description: rec.description, due_at: rec.due_at, tax_point: rec.tax_point, lines, discount } });
      }
      ctx.rows = [rec, ...(ctx.rows || [])];
      setStatus(ctx, "Invoice added." + (activeDemo() ? " (Demo: saved in this browser only.)" : ""));
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal("Add invoice", body);
}

// ------------------------------------------------------------ Direct Debit (GoCardless)
// (Direct Debit build, 24 Dec 2026.) One control per unpaid invoice,
// shown only when the business's own GoCardless connection is ready —
// never a dead button. The panel shows the customer's mandate state
// truthfully (from GoCardless's events), offers "Send mandate link"
// (emailed via the existing mail leg; the customer signs up on
// GoCardless's own page) or "Collect by Direct Debit", and lists this
// invoice's collections with their real states. Bacs timing is stated
// plainly; nothing here promises instant payment or automatic retries.
const DD_TIMING_LINE = "Direct Debit is not instant. With an existing mandate, a collection is charged about 3 working days after it is created and paid out to your bank about 2 working days after the charge date — roughly 5 working days from creating a collection to the money reaching your bank.";

function ddControlFor(ctx, r) {
  const st = statusOf(r);
  if (st === "Paid" || st === "Draft" || st === "Void") return null;
  if (activeDemo()) return null; // demo DD journey is simulated from Connections (see DD build report)
  if (!ctx.dd || ctx.dd.onboarding_state !== "ready") return null;
  if (!r.party_id) return null;
  return btn("btn btn-sm", "Direct Debit", () => openDdPanel(ctx, r));
}

async function openDdPanel(ctx, r) {
  const body = el("div");
  body.appendChild(el("p", null, "Loading this customer's Direct Debit status…"));
  showFormModal("Direct Debit — invoice " + (r.reference || ""), body);
  let m = null;
  try { m = await getJson("/direct-debit/mandates/" + encodeURIComponent(r.party_id)); }
  catch { /* handled below */ }
  body.textContent = "";
  const acts = el("div", "heading-actions");
  if (!m) {
    body.appendChild(el("p", null, "The mandate status couldn't be loaded just now. Nothing was changed — close this and try again."));
    return;
  }
  if (m.ui_state === "active") {
    body.appendChild(el("p", null, "This customer has an active Direct Debit mandate. Collecting creates a payment on your own GoCardless account for the amount outstanding on this invoice."));
    acts.appendChild(btn("btn btn-primary", "Collect by Direct Debit", async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = "Creating collection…";
      try {
        const out = await reqJson("/direct-debit/collect/" + encodeURIComponent(r.id), { method: "POST" });
        setStatus(ctx, "Collection created on GoCardless (" + (out.status || "submitted") + "). " + DD_TIMING_LINE);
        closeFormModal(); load(ctx);
      } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); b.disabled = false; b.textContent = "Collect by Direct Debit"; }
    }));
  } else if (m.ui_state === "pending") {
    body.appendChild(el("p", null, "A mandate sign-up link has been sent to this customer, but the mandate isn't active yet — GoCardless and the customer's bank are still setting it up. Collections can start once it shows as active here."));
  } else {
    if (m.ui_state === "cancelled") body.appendChild(el("p", null, "This customer's Direct Debit mandate was cancelled, so collections can't be taken from it. You can send a fresh mandate sign-up link."));
    else if (m.ui_state === "failed") body.appendChild(el("p", null, "This customer's Direct Debit mandate failed to set up. You can send a fresh mandate sign-up link."));
    else body.appendChild(el("p", null, "This customer has no Direct Debit mandate yet. Send them a sign-up link — they enter their bank details on GoCardless's own page, and GoCardless emails them before any payment is taken."));
    acts.appendChild(btn("btn btn-primary", "Send mandate link", async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = "Sending…";
      try {
        await reqJson("/direct-debit/mandates/send", { method: "POST", body: { party_id: r.party_id } });
        setStatus(ctx, "Mandate sign-up link sent to this customer by email.");
        closeFormModal();
      } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); b.disabled = false; b.textContent = "Send mandate link"; }
    }));
  }
  if (acts.childNodes.length) body.appendChild(acts);
  // This invoice's collections, with their real GoCardless states.
  try {
    const cols = await getJson("/direct-debit/collections/" + encodeURIComponent(r.id));
    const items = (cols && cols.items) || [];
    if (items.length) {
      body.appendChild(el("p", null, "Collections for this invoice:"));
      const ul = el("ul");
      for (const c of items) {
        let line = fmtAmt(Number(c.amount_minor) / 100) + " · " + c.status;
        if (c.status === "failed") line += " — GoCardless reported: " + (c.failure_cause || "failed") + ". Zintria does not retry collections; whether GoCardless retries depends on your GoCardless plan, and this record will show it if it does.";
        if (c.status === "charged_back") line += " — Needs your attention: the customer reclaimed this payment under the Direct Debit Guarantee and the money has been returned to them. The invoice is outstanding again in Zintria (the chargeback re-opened it in the ledger), so it will be chased as an unpaid invoice. Please check the claim in GoCardless.";
        if (c.status === "failed" && c.needs_attention) line += " — Needs your attention: this collection failed after it had already been confirmed, so the money has been returned. The invoice is outstanding again in Zintria (the reversal re-opened it in the ledger), so it will be chased as an unpaid invoice.";
        ul.appendChild(el("li", null, line));
      }
      body.appendChild(ul);
    }
  } catch { /* collections list is best-effort in the panel */ }
  body.appendChild(el("p", null, DD_TIMING_LINE));
}

// ---- Customer documents (invoice-delivery build, 24 Dec 2026):
// Send / Download PDF / Send receipt / Send statement / send history,
// all through the real send leg. The server's response carries the
// transport truth and the result line shows it exactly: "emailed"
// only when the server says the email genuinely went.
function demoSendResult(ctx, r, what) {
  // Demo mode: no network, nothing is really emailed. The send is
  // recorded in the demo data only and labelled as a demo send.
  const key = "zintria_demo_sends";
  let log = [];
  try { log = JSON.parse(sessionStorage.getItem(key) || "[]"); } catch { log = []; }
  log.push({ at: new Date().toISOString(), to: r.party_email || r.email || "(demo customer)", what, reference: r.reference || "", outcome: "demo — recorded locally, nothing was emailed" });
  try { sessionStorage.setItem(key, JSON.stringify(log)); } catch { /* storage full/blocked */ }
  if (what === "invoice" && String(r.kind || "invoice") !== "proforma") { r.desk_status = "sent"; r.sent_at = new Date().toISOString(); }
  return { demo: true, items: log.filter((x) => x.reference === (r.reference || "")) };
}

function openSendModal(ctx, r, what) {
  const body = el("div");
  const form = el("form", "form-grid");
  const emailIn = el("input"); emailIn.type = "email";
  emailIn.value = r.party_email || r.email || "";
  emailIn.placeholder = "customer@example.co.uk";
  const f = el("div", "field full");
  const labels = { invoice: "Send invoice", receipt: "Send receipt", statement: "Send statement", credit_note: "Send credit note" };
  const whats = {
    invoice: "The invoice PDF will be attached" + (r.pay_url ? ", and the email includes the card payment link." : ", with the bank details for payment on it."),
    receipt: "The receipt PDF for the latest recorded payment will be attached.",
    statement: "The statement of account PDF for this customer will be attached.",
    credit_note: "The credit note PDF will be attached.",
  };
  f.append(el("label", null, "Send to"), emailIn, el("small", null, whats[what] || ""));
  form.appendChild(f);
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const submit = btn("btn btn-primary", labels[what] || "Send"); submit.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), submit);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const to = emailIn.value.trim();
    if (!to || !to.includes("@")) { status.textContent = "Enter the customer's email address first."; return; }
    try {
      if (activeDemo()) {
        demoSendResult(ctx, { ...r, party_email: to }, what);
        status.textContent = "Demo send recorded for " + to + ". In the demo nothing is really emailed; in the live product this emails the PDF to the customer.";
        setStatus(ctx, status.textContent);
        paint(ctx);
        return;
      }
      const path = what === "receipt"
        ? "/finance/documents/" + encodeURIComponent(r.id) + "/send-receipt"
        : what === "statement"
          ? "/finance/parties/" + encodeURIComponent(r.party_id) + "/send-statement"
          : what === "credit_note"
            ? "/debt-actions/" + encodeURIComponent(r.credit_note_id) + "/send-credit-note"
            : "/finance/documents/" + encodeURIComponent(r.id) + "/send";
      const out = await reqJson(path, { method: "POST", body: { to_email: to } });
      status.textContent = (out && out.message) || "Done.";
      setStatus(ctx, status.textContent);
      load(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(labels[what] || "Send", body);
}

async function downloadPdf(ctx, r) {
  if (activeDemo()) {
    setStatus(ctx, "In the demo, the PDF is generated in the live product from this invoice and the business identity in Settings. (Demo: no file is downloaded.)");
    return;
  }
  try {
    const resp = await apiFetch(tenantBase() + "/finance/documents/" + encodeURIComponent(r.id) + "/pdf", { headers: authHeaders() });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const blob = await resp.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (r.reference || "invoice") + ".pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); }
}

async function convertProforma(ctx, r) {
  if (activeDemo()) {
    r.desk_status = "converted"; r.status_label = "Proforma — converted to invoice";
    setStatus(ctx, "Demo: proforma marked converted. In the live product exactly one real invoice is created from it, line-for-line.");
    paint(ctx);
    return;
  }
  try {
    const out = await reqJson("/finance/documents/" + encodeURIComponent(r.id) + "/convert-proforma", { method: "POST" });
    setStatus(ctx, "Proforma converted. Invoice " + ((out && out.reference) || "") + " created.");
    load(ctx);
  } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); }
}

// Documents section on the invoice surface: send history + credit
// notes held against this invoice, each approved one sendable.
function appendDocuments(ctx, r, body) {
  const sec = el("section", "fin-cardpay");
  sec.appendChild(el("h3", "fin-cardpay-title", "Customer documents"));
  const acts = el("div", "inline-actions");
  if (statusOf(r) !== "Paid") acts.appendChild(btn("btn btn-sm", "Send", () => openSendModal(ctx, r, "invoice")));
  acts.appendChild(btn("btn btn-sm", "Download PDF", () => downloadPdf(ctx, r)));
  if (Number(r.paid_amount) > 0) acts.appendChild(btn("btn btn-sm", "Send receipt", () => openSendModal(ctx, r, "receipt")));
  if (r.party_id) acts.appendChild(btn("btn btn-sm", "Send statement", () => openSendModal(ctx, r, "statement")));
  sec.appendChild(acts);
  const hist = el("div");
  sec.appendChild(hist);
  body.appendChild(sec);
  if (activeDemo()) {
    let log = [];
    try { log = JSON.parse(sessionStorage.getItem("zintria_demo_sends") || "[]"); } catch { log = []; }
    const mine = log.filter((x) => x.reference === (r.reference || ""));
    hist.appendChild(el("p", "fin-cardpay-note", mine.length
      ? mine.map((x) => x.at.slice(0, 16).replace("T", " ") + " · " + x.what + " to " + x.to + " · " + x.outcome).join("\n")
      : "No sends recorded yet in this demo."));
    // F2 fix (24 Dec 2026): the demo branch used to return before the
    // credit-note rendering below, so "Send credit note" could never
    // appear in the demo. Render this invoice's approved demo credit
    // notes (served by the demo debt-actions read) with the same
    // control; sending runs the existing demo path in openSendModal
    // (recorded and labelled as a demo send — nothing is emailed).
    (async () => {
      try {
        const acts2 = await getJson("/debt-actions?document_id=" + encodeURIComponent(r.id));
        const notes = itemsOf(acts2).filter((a) => a.kind === "credit_note" && a.status === "approved");
        for (const a of notes) {
          const row = el("p", "fin-cardpay-row");
          row.append(document.createTextNode("Credit note " + fmtAmt(Number(a.amount)) + " · approved · "));
          row.appendChild(btn("btn btn-sm", "Send credit note", () => openSendModal(ctx, { ...r, credit_note_id: a.id }, "credit_note")));
          hist.appendChild(row);
        }
      } catch { /* no demo credit notes for this invoice — nothing to render */ }
    })();
    return;
  }
  (async () => {
    try {
      const data = await getJson("/finance/documents/" + encodeURIComponent(r.id) + "/send-history");
      const items = (data && data.items) || [];
      hist.appendChild(el("p", "fin-cardpay-note", items.length
        ? items.map((x) => String(x.at || "").slice(0, 16).replace("T", " ") + " · to " + (x.to || "") + " · " + (x.email_sent ? "sent" : x.outcome === "failed" ? "send failed" : "not sent — stored in outbox only")).join("\n")
        : "Not sent yet."));
    } catch { hist.appendChild(el("p", "fin-cardpay-note", "Send history could not load.")); }
    try {
      const acts2 = await getJson("/debt-actions?document_id=" + encodeURIComponent(r.id));
      const notes = itemsOf(acts2).filter((a) => a.kind === "credit_note" && a.status === "approved");
      for (const a of notes) {
        const row = el("p", "fin-cardpay-row");
        row.append(document.createTextNode("Credit note " + fmtAmt(Number(a.amount)) + " · approved · "));
        row.appendChild(btn("btn btn-sm", "Send credit note", () => openSendModal(ctx, { ...r, credit_note_id: a.id }, "credit_note")));
        hist.appendChild(row);
      }
    } catch { /* debt actions are the Deposits build's surface; absence is not an error here */ }
  })();
}

// ---- Card payments section on the invoice surface (DESIGN §2.5/§4.2).
// Shown only when the tenant is or was connected (live) or always in demo.
// Read-only history + link controls; refunds are deep-link only — there is
// deliberately NO refund button here (refunds happen in Stripe).
function appendCardPayments(ctx, r, body) {
  if (!activeDemo() && !(ctx.connect && ctx.connect.connected) && !r.card_pay) return;
  const sec = el("section", "fin-cardpay");
  sec.appendChild(el("h3", "fin-cardpay-title", "Card payments"));
  body.appendChild(sec);
  if (activeDemo()) {
    sec.appendChild(el("p", "fin-cardpay-note",
      "In the real product, refunds are made in your own Stripe Dashboard. Zintria records the refund here when Stripe confirms it."));
    const pays = (r.card_pay && r.card_pay.payments) || [];
    if (!pays.length) sec.appendChild(el("p", "fin-cardpay-note", "No card payments yet."));
    for (const p of pays) {
      sec.appendChild(el("p", "fin-cardpay-row",
        fmtAmt(Number(p.amount)) + " · Paid by card · " + String(p.paid_at || "").slice(0, 10) + " · Sample card payment"));
    }
    return;
  }
  const host = el("div");
  sec.appendChild(host);
  (async () => {
    try {
      const data = await getJson("/finance/documents/" + encodeURIComponent(r.id) + "/card-payments");
      await paintCardPayments(ctx, r, host, data);
    } catch { host.appendChild(el("p", "fin-cardpay-note", "Card payments could not load.")); }
  })();
}

async function paintCardPayments(ctx, r, host, data) {
  host.textContent = "";
  const st = statusOf(r);
  const unpaid = st !== "Paid" && st !== "Draft" && st !== "Void";
  let linkUrl = null;
  if (data.link_status === "active" && ctx.connect && ctx.connect.can_pay) {
    try {
      const out = await reqJson("/finance/documents/" + encodeURIComponent(r.id) + "/pay-link", { method: "POST" });
      linkUrl = out && out.url;
    } catch { linkUrl = null; }
  }
  if (linkUrl) {
    const line = el("p", "fin-cardpay-row");
    line.append(document.createTextNode("Pay link: "));
    const code = el("span", "fin-cardpay-url", linkUrl);
    line.appendChild(code);
    line.appendChild(btn("btn btn-sm", "Copy", () => copyText(ctx,
      linkUrl, "Pay link for " + (r.reference || "invoice") + " copied. Anyone with this link can pay this invoice.")));
    host.appendChild(line);
  }
  const items = (data && data.items) || [];
  if (items.some((x) => x.status === "refunded_part" || x.status === "refunded_full")) {
    host.appendChild(el("p", "fin-cardpay-note",
      "This invoice re-opened because of the refund above — reminders will ask for the amount still outstanding."));
  }
  let openCount = 0;
  for (const it of items) {
    if (it.status === "open") { openCount += 1; if (openCount > 1) continue; }
    const wording = {
      open: "Payment started — not completed",
      paid: "Paid by card",
      expired: "Payment link attempt expired — nothing was paid",
      failed: "Payment attempt failed — nothing was paid",
      refunded_part: "Partly refunded — see below",
      refunded_full: "Refunded in full",
    }[it.status] || it.status;
    const row = el("p", "fin-cardpay-row");
    row.append(document.createTextNode(
      fmtAmt(Number(it.amount)) + " · " + wording + (it.paid_at ? " · " + String(it.paid_at).slice(0, 10) : "")));
    if (Number(it.amount_refunded) > 0) {
      row.append(document.createTextNode(" · " + fmtAmt(Number(it.amount_refunded)) + " refunded"));
    }
    if (it.refund_status === "pending") {
      row.append(document.createTextNode(" · Refund started in Stripe — waiting for Stripe to complete it. This invoice still counts as paid until the refund completes."));
    }
    if (it.refund_status === "failed") {
      row.append(document.createTextNode(" · A refund didn't complete in Stripe — the payment still stands. See your Stripe Dashboard for details."));
    }
    if (it.stripe_dashboard_url && (it.status === "paid" || it.status.startsWith("refunded"))) {
      const a = el("a", "fin-cardpay-link", "View in Stripe");
      a.href = it.stripe_dashboard_url; a.target = "_blank"; a.rel = "noopener";
      row.appendChild(a);
    }
    host.appendChild(row);
  }
  if (items.some((x) => x.status === "open" && items.indexOf(x) > 0)) {
    host.appendChild(el("p", "fin-cardpay-note", "Earlier attempts didn't complete."));
  }
  if (items.length) {
    host.appendChild(el("p", "fin-cardpay-note",
      "To refund a card payment, open it in your Stripe Dashboard and refund it there. The money comes back out of your Stripe account, not Zintria's. Zintria records the refund here when Stripe confirms it."));
  }
  const acts = el("div", "inline-actions");
  if (unpaid && ctx.connect && ctx.connect.can_pay && data.link_status === "active") {
    const revoke = btn("btn btn-sm btn-danger", "Revoke link", async () => {
      if (revoke.dataset.sure !== "1") { revoke.dataset.sure = "1"; revoke.textContent = "Press again to revoke"; return; }
      try {
        await reqJson("/finance/documents/" + encodeURIComponent(r.id) + "/pay-link/revoke", { method: "POST" });
        setStatus(ctx, "Pay link for " + (r.reference || "invoice") + " revoked. Links already sent no longer work.");
        host.textContent = "";
        host.appendChild(el("p", "fin-cardpay-note", "Pay link revoked. Links already sent no longer work."));
        const again = btn("btn btn-sm", "Create new pay link", async () => {
          const out = await reqJson("/finance/documents/" + encodeURIComponent(r.id) + "/pay-link", { method: "POST" });
          if (out && out.url) await copyText(ctx, out.url, "New pay link for " + (r.reference || "invoice") + " copied.");
          load(ctx);
        });
        host.appendChild(again);
      } catch (err) { setStatus(ctx, err.message || FALLBACK_MSG); }
    });
    acts.appendChild(revoke);
    acts.appendChild(btn("btn btn-sm", "Take a part payment", () => openPartPaymentModal(ctx, r, linkUrl)));
  }
  if (acts.childNodes.length) host.appendChild(acts);
}

// Business-initiated part payment (DESIGN §2.4): an amount, validated
// against the balance, producing a part-payment link to send the customer.
function openPartPaymentModal(ctx, r, baseLinkUrl) {
  const due = balanceDue(r);
  const body = el("div");
  const form = el("form", "form-grid");
  const amtIn = el("input"); amtIn.type = "number"; amtIn.min = "0"; amtIn.step = "0.01";
  amtIn.placeholder = "Amount (£)";
  const f = el("div", "field full");
  f.append(el("label", null, "Amount (£)"), amtIn, el("small", null, "Up to " + fmtAmt(due) + " outstanding. You'll get a pay link for this amount to send to your customer."));
  form.appendChild(f);
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const result = el("div");
  const acts = el("div", "heading-actions");
  const submit = btn("btn btn-primary", "Create part-payment link");
  submit.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), submit);
  form.append(acts);
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const amount = Number(amtIn.value);
    if (!Number.isFinite(amount) || amount <= 0 || amount > due) {
      status.textContent = "Enter an amount more than £0 and no more than " + fmtAmt(due) + ".";
      return;
    }
    if (!baseLinkUrl) { status.textContent = "The pay link is not available just now."; return; }
    const partUrl = baseLinkUrl + "/pay-part?amount=" + amount.toFixed(2);
    result.textContent = "";
    const line = el("p", "fin-cardpay-row");
    line.append(document.createTextNode("This link pays " + fmtAmt(amount) + " towards invoice " + (r.reference || "") + ". The invoice stays outstanding for the rest. "));
    line.appendChild(btn("btn btn-sm", "Copy link", () => copyText(ctx, partUrl, "Part-payment link for " + (r.reference || "invoice") + " copied.")));
    result.appendChild(line);
    status.textContent = "";
  });
  body.append(form, status, result);
  showFormModal("Take a part payment", body);
}
