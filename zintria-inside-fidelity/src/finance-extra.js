// finance-extra.js — WS12–WS14, WS19, WS20, WS22 (24 Dec 2026):
// the money-out side of Finance and the ruled additions, restored
// alongside the invoice body (which finance.js still owns untouched).
// Section pills switch between Invoices (finance.js's own body) and
// these sections, which live in one host under the same page head.
// Every section reads/writes the verified server endpoints; in a
// demo session the reads come from demo-data.js's twins and writes
// act on a per-section local copy (localStorage), exactly as the
// rest of the demo behaves. Money figures are always calculated
// from the records shown — never typed totals that can disagree.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(cls, label, onClick) {
  const b = el("button", cls, label);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}
function tenantBase() { return "/tenants/" + getState().tenantId; }
async function reqJson(path, { method = "GET", body } = {}) {
  const r = await apiFetch(tenantBase() + path, {
    method,
    headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null; try { data = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) { const e = new Error((data && data.detail && data.detail.message) || (data && data.message) || ("HTTP " + r.status)); e.status = r.status; throw e; }
  return data;
}
async function getJson(path) { return reqJson(path); }
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
function fmt(v) { const n = Number(v); return Number.isFinite(n) ? GBP.format(n) : ""; }
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function monthStr() { return todayStr().slice(0, 7); }
function field(label, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  f.append(el("label", null, label), control);
  return f;
}
function inp(type, value, placeholder) {
  const i = el("input"); i.type = type || "text";
  if (value != null) i.value = value;
  if (placeholder) i.placeholder = placeholder;
  return i;
}
function sel(options, value) {
  const s = el("select");
  for (const [v, label] of options) { const o = el("option", null, label); o.value = v; if (String(v) === String(value)) o.selected = true; s.appendChild(o); }
  return s;
}
function cardSection(host, title, sub) {
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", title));
  if (sub) titles.append(el("div", "card-subtitle", sub));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  host.appendChild(card);
  return body;
}
const TABLE_CLASSES = {
  "Bill|Supplier|Due|Amount|Status|": "tbl-bills",
  "Date|Supplier|Category|Total|State": "tbl-expenses",
  "Subcontractor|CIS status|Rate|UTR|": "tbl-cis-subs",
  "Subcontractor|Bills|Gross|Labour|Materials|Deductions": "tbl-cis-month",
  "Quote|Customer|Total (from lines)|Status|": "tbl-quotes",
  "Account|Details|Balance|Currency": "tbl-bank",
  "Date|Journey|Miles|Rate|Amount": "tbl-mileage",
  "Date|In / out|What it was for|Who took it|Amount|Left after|Receipt": "tbl-petty",
  "Template|Repeats|State|Next due|Mode|Raised|": "tbl-repeats",
  "Category|Budget (£ / month)|Spent|Position": "tbl-budgets",
  "Week of|Due in|Due out|Net|Running position|": "tbl-lookahead-bal",
  "Week of|Due in|Due out|Net|": "tbl-lookahead",
};
function table(host, heads, rows) {
  const wrap = el("div", "table-wrap");
  const t = el("table", "data-table " + (TABLE_CLASSES[heads.join("|")] || "tbl-generic"));
  const thead = el("thead"); const htr = el("tr");
  for (const h of heads) htr.appendChild(el("th", null, h));
  thead.appendChild(htr); t.appendChild(thead);
  const tbody = el("tbody");
  if (!rows.length) {
    const tr = el("tr"); const td = el("td", null, "Nothing here yet.");
    td.colSpan = heads.length; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const cells of rows) {
    const tr = el("tr");
    for (const c of cells) {
      const td = el("td");
      if (c instanceof Node) td.appendChild(c); else td.textContent = c == null ? "" : String(c);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  t.appendChild(tbody); wrap.appendChild(t);
  host.appendChild(wrap);
  return tbody;
}
function actions(...buttons) { const d = el("div", "inline-actions"); for (const b of buttons) if (b) d.appendChild(b); return d; }
function statusPill(text, tone) { return el("span", "status" + (tone ? " " + tone : ""), text || ""); }

// ------------------------------------------------------------ VAT (VAT system build)
// The VAT tick + number live in the Settings business-identity section
// (the invoice-delivery build's invoice-settings home); Finance only
// reads them, once per load, through that endpoint. OFF means: no rate
// selectors, no VAT rows, no VAT summary section -- anywhere.
export async function loadVatSettings(api) {
  if (api && api.cache && api.cache.vatSettings) return api.cache.vatSettings;
  let s = { vat_enabled: false, vat_number: null };
  try {
    const j = await getJson("/invoice-settings");
    const id = (j && (j.identity || j)) || {};
    // S-1 (merge Phase 1): the landed identity home is the invoice
    // settings key -- VAT on exactly when vat_status is "registered".
    s = { vat_enabled: id.vat_status === "registered", vat_number: id.vat_status === "registered" ? (id.vat_number || null) : null };
  } catch { /* no identity section yet: VAT is off */ }
  if (api && api.cache) api.cache.vatSettings = s;
  return s;
}

export const VAT_TREATMENT_OPTIONS = [
  ["standard", "VAT 20%"], ["reduced", "VAT 5%"], ["zero", "VAT 0%"],
  ["exempt", "Exempt"], ["reverse_charge_20", "Reverse charge 20%"], ["reverse_charge_5", "Reverse charge 5%"],
];
function treatmentOf(selVal) {
  if (selVal === "reverse_charge_20") return { vat_treatment: "reverse_charge", vat_rate_pct: 20 };
  if (selVal === "reverse_charge_5") return { vat_treatment: "reverse_charge", vat_rate_pct: 5 };
  return { standard: { vat_treatment: "standard", vat_rate_pct: 20 }, reduced: { vat_treatment: "reduced", vat_rate_pct: 5 },
           zero: { vat_treatment: "zero", vat_rate_pct: 0 }, exempt: { vat_treatment: "exempt", vat_rate_pct: null } }[selVal]
         || { vat_treatment: "standard", vat_rate_pct: 20 };
}

// Client-side mirror of the server computation (SPEC sections 4/7),
// in pennies: line discounts, then the document discount apportioned
// pro-rata (largest remainder, ties to the earliest line), then VAT
// per line on the discounted net. Display only -- the server
// recomputes and its figures win.
export function computeDocTotals(rawLines, vatOn, docDiscount) {
  const rp = (x) => Math.round(x); // pennies, half-up for positives
  const lines = rawLines.map((l) => {
    const lineTotal = rp((Number(l.quantity) || 0) * (Number(l.unit_amount) || 0) * 100);
    let lineDisc = 0;
    if (l.discount_type === "percent") lineDisc = rp(lineTotal * (Number(l.discount_value) || 0) / 100);
    else if (l.discount_type === "amount") lineDisc = Math.min(rp((Number(l.discount_value) || 0) * 100), lineTotal);
    return { ...l, _total: lineTotal, _lineDisc: lineDisc, _after: lineTotal - lineDisc };
  });
  const S = lines.reduce((a, l) => a + l._after, 0);
  let D = 0;
  if (docDiscount && docDiscount.type === "percent") D = rp(S * (Number(docDiscount.value) || 0) / 100);
  else if (docDiscount && docDiscount.type === "amount") D = Math.min(rp((Number(docDiscount.value) || 0) * 100), S);
  const shares = lines.map(() => 0);
  if (D > 0 && S > 0) {
    const raws = lines.map((l) => (l._after > 0 ? (D * l._after) / S : 0));
    const bases = raws.map((r) => Math.floor(r));
    let left = D - bases.reduce((a, b) => a + b, 0);
    const order = lines.map((l, i) => i).filter((i) => lines[i]._after > 0)
      .sort((a, b) => ((raws[b] - bases[b]) - (raws[a] - bases[a])) || (a - b));
    for (let k = 0; k < order.length && left > 0; k++, left--) shares[order[k]] = 1;
    lines.forEach((l, i) => { shares[i] += bases[i]; });
  }
  let net = 0, vat = 0, rc = 0;
  const groups = new Map();
  lines.forEach((l, i) => {
    l._docDisc = shares[i];
    l._net = l._after - shares[i];
    l._vat = 0; l._rc = 0;
    if (vatOn) {
      const rate = l.vat_rate_pct;
      if (l.vat_treatment === "standard" || l.vat_treatment === "reduced") l._vat = rp(l._net * rate / 100);
      else if (l.vat_treatment === "reverse_charge") l._rc = rp(l._net * rate / 100);
      const key = l.vat_treatment + "|" + rate;
      const g = groups.get(key) || { treatment: l.vat_treatment, rate, net: 0, vat: 0, rc: 0 };
      g.net += l._net; g.vat += l._vat; g.rc += l._rc; groups.set(key, g);
    }
    net += l._net; vat += l._vat; rc += l._rc;
  });
  const subtotal = lines.reduce((a, l) => a + l._total, 0);
  const lineDiscTotal = lines.reduce((a, l) => a + l._lineDisc, 0);
  const stored = lines.map((l) => ({
    description: l.description, quantity: Number(l.quantity) || 0, unit_amount: Number(l.unit_amount) || 0,
    line_total: l._total / 100, discount_type: l.discount_type || null,
    discount_value: l.discount_type ? (Number(l.discount_value) || 0) : null,
    line_discount_amount: l._lineDisc / 100, doc_discount_amount: l._docDisc / 100, net_amount: l._net / 100,
    vat_treatment: vatOn ? l.vat_treatment : "zero", vat_rate_pct: vatOn ? l.vat_rate_pct : null,
    vat_amount: l._vat / 100, rc_vat_amount: l._rc / 100,
  }));
  return { lines: stored, subtotal: subtotal / 100, lineDiscountTotal: lineDiscTotal / 100,
           docDiscountTotal: D / 100, net: net / 100, vat: vat / 100, rc: rc / 100,
           total: (net + vat) / 100, breakdown: [...groups.values()].map((g) => ({ ...g, net: g.net / 100, vat: g.vat / 100, rc: g.rc / 100 })) };
}

// ONE lines editor, shared by the quote form here and the invoice form
// in finance.js (SPEC 3.1/3.2: do not duplicate it).
export function buildDocLinesEditor({ vatOn }) {
  const host = el("div");
  const linesHost = el("div"); host.appendChild(linesHost);
  const rows = [];
  const totalsHost = el("div"); totalsHost.setAttribute("aria-live", "polite");
  const docType = sel([["none", "No document discount"], ["percent", "Document discount %"], ["amount", "Document discount £"]], "none");
  const docVal = inp("number", "", "Value"); docVal.min = "0"; docVal.step = "0.01"; docVal.style.maxWidth = "110px";
  function rawLines() {
    return rows.map((r) => {
      const t = vatOn ? treatmentOf(r.treat.value) : {};
      return { description: r.desc.value.trim(), quantity: Number(r.qty.value) || 0, unit_amount: Number(r.unit.value) || 0,
               discount_type: r.discType.value === "none" ? null : r.discType.value,
               discount_value: r.discType.value === "none" ? null : (Number(r.discVal.value) || 0), ...t };
    });
  }
  function getDiscount() {
    if (docType.value === "none") return null;
    return { type: docType.value, value: Number(docVal.value) || 0 };
  }
  function compute() { return computeDocTotals(rawLines(), vatOn, getDiscount()); }
  function recalc() {
    const c = compute();
    totalsHost.textContent = "";
    const row = (txt) => totalsHost.appendChild(el("p", "helper-text", txt));
    row("Subtotal: " + fmt(c.subtotal));
    if (c.lineDiscountTotal > 0) row("Line discounts: −" + fmt(c.lineDiscountTotal));
    if (c.docDiscountTotal > 0) {
      const d = getDiscount();
      row((d && d.type === "percent" ? "Discount (" + d.value + "%)" : "Discount") + ": −" + fmt(c.docDiscountTotal));
    }
    row("Net: " + fmt(c.net));
    if (vatOn) {
      for (const g of c.breakdown) {
        if (g.treatment === "reverse_charge") row("Reverse charge " + g.rate + "% on " + fmt(g.net) + " — VAT due " + fmt(g.rc) + " (not added to the total)");
        else if (g.treatment === "exempt") row("Exempt on " + fmt(g.net) + " — " + fmt(0));
        else row("VAT at " + g.rate + "% on " + fmt(g.net) + " — " + fmt(g.vat));
      }
      row("VAT: " + fmt(c.vat));
    }
    row("Total: " + fmt(c.total) + " (calculated from the lines; the saved figures are worked out again when you save)");
  }
  function addLine(initial) {
    const row = el("div", "toolbar");
    const desc = inp("text", initial ? initial.description : "", "Line description"); desc.style.minWidth = "200px";
    const qty = inp("number", initial ? initial.quantity : 1, "Qty"); qty.min = "0"; qty.step = "0.01"; qty.style.maxWidth = "80px";
    const unit = inp("number", initial ? initial.unit_amount : "", "Unit £"); unit.min = "0"; unit.step = "0.01"; unit.style.maxWidth = "110px";
    const treat = vatOn ? sel(VAT_TREATMENT_OPTIONS, "standard") : null;
    const discType = sel([["none", "No discount"], ["percent", "Discount %"], ["amount", "Discount £"]], "none");
    const discVal = inp("number", "", "Value"); discVal.min = "0"; discVal.step = "0.01"; discVal.style.maxWidth = "90px";
    const rec = { desc, qty, unit, treat, discType, discVal, row };
    const remove = btn("btn btn-sm", "Remove line", () => {
      const i = rows.indexOf(rec); if (i >= 0) rows.splice(i, 1);
      row.remove(); recalc();
    });
    for (const i of [desc, qty, unit, discVal]) i.addEventListener("input", recalc);
    for (const s of [discType, ...(treat ? [treat] : [])]) s.addEventListener("change", recalc);
    row.append(desc, qty, unit);
    if (treat) row.append(treat);
    row.append(discType, discVal, remove);
    linesHost.appendChild(row);
    rows.push(rec);
    recalc();
    return rec;
  }
  addLine();
  const addBtn = btn("btn btn-sm", "＋ Add line", () => addLine());
  const docRow = el("div", "toolbar");
  docRow.append(docType, docVal);
  docType.addEventListener("change", recalc); docVal.addEventListener("input", recalc);
  host.append(addBtn, docRow, totalsHost);
  function collect() { return rawLines().filter((l) => l.description && l.quantity > 0); }
  function clear() {
    rows.length = 0; linesHost.textContent = "";
    docType.value = "none"; docVal.value = "";
    addLine();
  }
  return { host, collect, getDiscount, compute, clear, recalc };
}

// ---- demo local stores: one mechanism for every section ----
function demoKey(name) { const d = activeDemo(); return "zintria-fin-" + (d ? d.code : "live") + "-" + name; }
function demoLoad(name, seed) {
  try { const raw = localStorage.getItem(demoKey(name)); if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) return v; } } catch { /* fall through */ }
  return (seed || []).slice();
}
function demoSave(name, rows) { try { localStorage.setItem(demoKey(name), JSON.stringify(rows)); } catch { /* session only */ } }

const SECTIONS = [
  ["invoices", "Invoices"],
  ["bills", "Bills & receipts"],
  ["quotes", "Quotes"],
  ["bank", "Bank"],
  ["mileage", "Mileage"],
  ["pettycash", "Petty cash"],
  ["repeats", "Repeats"],
  ["budgets", "Budgets"],
  ["lookahead", "Look-ahead"],
  ["vat", "VAT summary"],
  ["export", "Accountant export"],
];

export function createFinanceSections({ host, invWrap, navHost, setStatus }) {
  const api = { host, invWrap, setStatus, current: "invoices", cache: {} };
  const nav = el("div", "toolbar section-spacer");
  const row = el("div", "filter-row");
  api.navButtons = {};
  for (const [key, label] of SECTIONS) {
    const b = btn("chip" + (key === "invoices" ? " active" : ""), label, () => selectSection(api, key));
    api.navButtons[key] = b;
    row.appendChild(b);
  }
  nav.appendChild(row);
  navHost.appendChild(nav);
  // VAT OFF: the VAT summary section is not rendered at all (SPEC 3).
  loadVatSettings(api).then((s) => { if (!s.vat_enabled && api.navButtons.vat) api.navButtons.vat.style.display = "none"; });
  return api;
}

function selectSection(api, key) {
  api.current = key;
  for (const [k] of SECTIONS) api.navButtons[k].classList.toggle("active", k === key);
  if (key === "invoices") {
    api.invWrap.style.display = "";
    api.host.style.display = "none";
    api.host.textContent = "";
    return;
  }
  api.invWrap.style.display = "none";
  api.host.style.display = "";
  api.host.textContent = "";
  const render = { bills: renderBills, quotes: renderQuotes, bank: renderBank, mileage: renderMileage, pettycash: renderPetty, repeats: renderRepeats, budgets: renderBudgets, lookahead: renderLookahead, vat: renderVatSummary, export: renderExport }[key];
  if (render) render(api).catch((err) => { api.host.textContent = ""; api.host.appendChild(el("p", "fin-empty", err.message || "This section could not load.")); });
}

// ------------------------------------------------------------ bills & receipts (WS12)
async function loadDocs(api) {
  if (api.cache.docs) return api.cache.docs;
  const j = await getJson("/finance/documents");
  api.cache.docs = itemsOf(j);
  return api.cache.docs;
}
// Phase 16 fix round, F3 (25 Dec 2026): the bill Reject action in this
// fidelity lineage still collected its reason with a native
// window.prompt — the Phase 15 Defect 2 defect, which the fix round
// repaired in the clean lineage only (SKEPTIC-MERGED Check 10b). This
// is the SAME repair as the clean lineage's openBillRejectForm: this
// file's own form-modal pattern — the same showFormModal / form-grid /
// field / heading-actions shape as openBillForm and openCisForm
// above/below: Cancel closes the modal and sends nothing (the old
// prompt's Cancel/null path); submitting sends the typed reason to
// the same /reject endpoint with the same body. No new CSS, no new
// visual language — the modal helpers and classes are this file's own.
function openBillRejectForm(api, d) {
  const body = el("div");
  const form = el("form", "form-grid");
  const reasonIn = inp("text", "", "Reason for rejecting this bill?");
  form.append(field("Reason for rejecting this bill?", reasonIn, true));
  const status = el("p", "helper-text"); status.setAttribute("role", "status");
  const save = btn("btn btn-danger", "Reject bill"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const reason = reasonIn.value;
    try {
      await reqJson("/finance/spending/" + encodeURIComponent(d.id) + "/reject", { method: "POST", body: { reason } });
      api.setStatus("Bill rejected.");
      api.cache.docs = null;
      closeFormModal();
      selectSection(api, "bills");
    } catch (e) { status.textContent = e.message; }
  });
  body.append(form, status);
  showFormModal("Reject " + (d.reference || "this bill"), body);
}
async function renderBills(api) {
  const demo = !!activeDemo();
  let docs = (await loadDocs(api)).filter((d) => d.kind === "expense");
  if (demo) docs = demoLoad("bills", docs);
  api.cache.bills = docs;
  let spending = [];
  try { spending = itemsOf(await getJson("/finance/spending")); } catch { spending = []; }
  const spendBy = Object.fromEntries(spending.map((s) => [s.id || s.document_id, s]));
  const body = cardSection(api.host, "Bills", "Money out: bills to pay, worked through the approval states. A bill is only paid when its state says so.");
  const toolRow = el("div", "toolbar");
  toolRow.append(
    btn("btn btn-primary", "＋ Add bill", () => openBillForm(api, null)),
    btn("btn", "＋ Add receipt", () => openReceiptForm(api)),
  );
  body.appendChild(toolRow);
  const rows = docs.map((d) => {
    const sp = spendBy[d.id] || {};
    const state = sp.state || sp.approval_state || d.desk_status || "";
    const acts = [];
    if (demo) {
      if (d.desk_status === "draft") acts.push(btn("btn btn-sm", "Mark ready", () => { d.desk_status = "unpaid"; d.status_label = "Unpaid"; demoSave("bills", api.cache.bills); selectSection(api, "bills"); }));
      if (d.desk_status === "unpaid") acts.push(btn("btn btn-sm", "Record payment", () => { d.desk_status = "paid"; d.status_label = "Paid"; d.paid_at = todayStr(); d.paid_amount = d.amount_inc_vat; demoSave("bills", api.cache.bills); selectSection(api, "bills"); }));
    } else {
      if (state && state !== "paid") {
        acts.push(btn("btn btn-sm", "Approve & pay", async () => { try { await reqJson("/finance/spending/" + encodeURIComponent(d.id) + "/approve-and-pay", { method: "POST", body: {} }); api.setStatus("Bill approved for payment."); api.cache.docs = null; selectSection(api, "bills"); } catch (e) { api.setStatus(e.message); } }));
        acts.push(btn("btn btn-sm", "Sole-owner confirm", async () => { try { await reqJson("/finance/spending/" + encodeURIComponent(d.id) + "/sole-owner-confirm", { method: "POST", body: { confirm: "I confirm" } }); api.setStatus("Bill confirmed by the sole owner."); api.cache.docs = null; selectSection(api, "bills"); } catch (e) { api.setStatus(e.message); } }));
        acts.push(btn("btn btn-sm btn-danger", "Reject", () => openBillRejectForm(api, d)));
      }
      if (d.desk_status !== "paid") acts.push(btn("btn btn-sm", "Record payment", async () => { try { await reqJson("/documents/" + encodeURIComponent(d.id) + "/payments", { method: "POST", body: { amount: d.amount_inc_vat, method: "bank" } }); api.setStatus("Payment recorded."); api.cache.docs = null; selectSection(api, "bills"); } catch (e) { api.setStatus(e.message); } }));
    }
    acts.push(btn("btn btn-sm", "CIS", () => openCisForm(api, d)));
    const label = d.status_label || (d.desk_status === "paid" ? "Paid" : d.desk_status === "draft" ? "Draft — not sent yet" : "Unpaid");
    const cells = [d.reference || "Bill", d.party_name || "", String(d.due_at || "").slice(0, 10), fmt(d.amount_inc_vat), statusPill(label, d.desk_status === "paid" ? "" : d.desk_status === "draft" ? "draft" : "pending"), actions(...acts)];
    if (d.image) { const img = el("img"); img.src = d.image; img.alt = "Receipt picture"; img.style.maxWidth = "72px"; img.style.borderRadius = "6px"; cells[1] = actions(el("span", null, d.party_name || ""), img); }
    return cells;
  });
  table(body, ["Bill", "Supplier", "Due", "Amount", "Status", ""], rows);
  if (demo) {
    const filed = demoLoad("expenses", []);
    if (filed.length) {
      body.appendChild(el("h3", null, "Receipts & expenses filed"));
      const erows = filed.map((e) => {
        const sup = e.image ? actions(el("span", null, e.supplier || ""), (() => { const img = el("img"); img.src = e.image; img.alt = "Receipt picture"; img.style.maxWidth = "72px"; img.style.borderRadius = "6px"; return img; })()) : (e.supplier || "");
        return [String(e.spent_on || "").slice(0, 10), sup, e.hmrc_category || "", fmt(e.amount), "Filed as expense record"];
      });
      table(body, ["Date", "Supplier", "Category", "Total", "State"], erows);
    }
  }
  body.appendChild(el("p", "helper-text", "Receipt capture: photograph or upload a receipt — the figures read from it are shown for your confirmation before anything is filed, and the picture stays attached to the entry. If the read is poor, the picture still files with the fields left for you to type."));
  await renderCis(api, body);
}
// ------------------------------------------------------------ CIS (item F, 24 Dec 2026)
// Subcontractors, the per-bill CIS split (deduction = rate x LABOUR
// only), monthly totals for the tax month (6th-5th) and the per-
// subcontractor payment-and-deduction statement — cis.py shapes.
const CIS_RATES = { gross: 0, standard: 20, unregistered: 30 };
const CIS_WORDS = { gross: "Gross payment status (no deduction)", standard: "Standard rate — registered (20%)", unregistered: "Higher rate — not registered or not verified (30%)" };
function cisTaxMonth(isoDay) {
  const d = new Date(String(isoDay).slice(0, 10) + "T12:00:00");
  let start;
  if (d.getDate() >= 6) start = new Date(d.getFullYear(), d.getMonth(), 6);
  else { const p = new Date(d.getFullYear(), d.getMonth(), 0); start = new Date(p.getFullYear(), p.getMonth(), 6); }
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 5);
  const f = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  return { start: f(start), end: f(end), label: f(start) + " – " + f(end), statement_due: f(new Date(end.getFullYear(), end.getMonth(), end.getDate() + 14)) };
}
async function loadSubs(api) {
  const demo = !!activeDemo();
  let fetched = [];
  try { fetched = itemsOf(await getJson("/finance/subcontractors")); } catch { fetched = []; }
  if (demo) return demoLoad("subs", fetched);
  return fetched;
}
function cisEntries(api) { return demoLoad("cis", []); }
async function renderCis(api, billsBody) {
  const demo = !!activeDemo();
  const body = cardSection(api.host, "CIS — Construction Industry Scheme", "Subcontractors and the deductions worked out on their bills. The deduction is the CIS rate on the LABOUR part only — never on materials or VAT.");
  let subs = [];
  try { subs = await loadSubs(api); } catch { subs = []; }
  api.cache.subs = subs;
  table(body, ["Subcontractor", "CIS status", "Rate", "UTR", ""], subs.map((sub) => [
    sub.name, sub.status_label || CIS_WORDS[sub.cis_status] || sub.cis_status, (sub.rate != null ? sub.rate : CIS_RATES[sub.cis_status]) + "%", sub.utr || "",
    actions(btn("btn btn-sm", "Statement", () => openCisStatement(api, sub))),
  ]));
  const addForm = el("form", "form-grid");
  const nameIn = inp("text", "", "Subcontractor name");
  const statusSel = sel([["gross", "Gross — no deduction"], ["standard", "Standard — registered (20%)"], ["unregistered", "Unregistered — higher rate (30%)"]], "standard");
  const utrIn = inp("text", "", "Unique Taxpayer Reference (optional)");
  addForm.append(field("Name", nameIn), field("CIS status", statusSel), field("UTR", utrIn));
  const addActs = el("div", "heading-actions");
  const addBtn = btn("btn btn-primary", "Add subcontractor"); addBtn.type = "submit";
  addActs.appendChild(addBtn);
  addForm.appendChild(addActs);
  addForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!nameIn.value.trim()) { api.setStatus("Name the subcontractor first."); return; }
    try {
      if (demo) {
        const rows = demoLoad("subs", subs);
        rows.push({ id: Date.now(), name: nameIn.value.trim(), cis_status: statusSel.value, status_label: CIS_WORDS[statusSel.value], rate: CIS_RATES[statusSel.value], utr: utrIn.value.trim() });
        demoSave("subs", rows);
      } else {
        await reqJson("/finance/subcontractors", { method: "POST", body: { name: nameIn.value.trim(), cis_status: statusSel.value, utr: utrIn.value.trim() || null } });
      }
      api.setStatus("Subcontractor added.");
      selectSection(api, "bills");
    } catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(addForm);
  // Monthly totals for the tax month containing the chosen date.
  const monthWrap = el("div", "section-spacer");
  body.appendChild(monthWrap);
  const paintMonthly = async (when) => {
    monthWrap.textContent = "";
    const tm = cisTaxMonth(when);
    let data = null;
    if (demo) {
      const entries = cisEntries(api);
      const rows = [];
      for (const sub of subs) {
        const mine = entries.filter((e) => String(e.subcontractor_id) === String(sub.id) && e.date >= tm.start && e.date <= tm.end);
        if (!mine.length) continue;
        rows.push({ name: sub.name, bills: mine.length, gross: mine.reduce((n, e) => n + (+e.bill_total || 0), 0), labour: mine.reduce((n, e) => n + (+e.labour || 0), 0), materials: mine.reduce((n, e) => n + (+e.materials || 0), 0), deductions: mine.reduce((n, e) => n + (+e.deduction || 0), 0) });
      }
      data = { tax_month: tm, rows, totals: { gross: rows.reduce((n, r) => n + r.gross, 0), deductions: rows.reduce((n, r) => n + r.deductions, 0) } };
    } else {
      try { data = await getJson("/finance/cis/monthly?month=" + encodeURIComponent(when)); } catch { data = null; }
    }
    monthWrap.appendChild(el("h3", null, "CIS totals — tax month " + ((data && data.tax_month && data.tax_month.label) || tm.label) + " (6th–5th)"));
    if (data && data.rows && data.rows.length) {
      table(monthWrap, ["Subcontractor", "Bills", "Gross", "Labour", "Materials", "Deductions"], data.rows.map((r) => [r.name, String(r.bills), fmt(r.gross), fmt(r.labour), fmt(r.materials), fmt(r.deductions)]));
      monthWrap.appendChild(el("p", "helper-text", "Totals: gross " + fmt(data.totals.gross) + " · deductions " + fmt(data.totals.deductions) + "."));
    } else monthWrap.appendChild(el("p", "helper-text", "No CIS bills in this tax month yet."));
    monthWrap.appendChild(el("p", "helper-text", "Zintria works out the figures — it does not file your CIS return with HMRC."));
  };
  const monthIn = inp("date", todayStr());
  const monthRow = el("div", "toolbar");
  monthRow.append(field("Tax month containing", monthIn), btn("btn", "Show totals", () => paintMonthly(monthIn.value || todayStr())));
  body.appendChild(monthRow);
  paintMonthly(todayStr());
}
async function openCisStatement(api, sub) {
  const demo = !!activeDemo();
  const bodyEl = el("div");
  bodyEl.appendChild(el("p", "helper-text", "Loading…"));
  showFormModal("CIS statement — " + sub.name, bodyEl);
  let st = null;
  if (demo) {
    const tm = cisTaxMonth(todayStr());
    const mine = cisEntries(api).filter((e) => String(e.subcontractor_id) === String(sub.id) && e.date >= tm.start && e.date <= tm.end);
    const ded = Math.round(mine.reduce((n, e) => n + (+e.deduction || 0), 0) * 100) / 100;
    st = { contractor_name: "This business (demo)", tax_month_label: tm.label, tax_month_end: tm.end, statement_due_by: tm.statement_due, subcontractor_name: sub.name, subcontractor_utr: sub.utr || "", cis_status: sub.cis_status, rate: sub.rate != null ? sub.rate : CIS_RATES[sub.cis_status], gross_paid: mine.reduce((n, e) => n + (+e.bill_total || 0), 0), materials: mine.reduce((n, e) => n + (+e.materials || 0), 0), deduction: ded, bills: mine.length, statement_owed: ded > 0, note: ded > 0 ? "A statement is owed to every subcontractor a deduction was taken from, within 14 days of the tax month's end." : "No deduction was taken this month, so a statement is good practice rather than a duty." };
  } else {
    try { st = await getJson("/finance/cis/statement?subcontractor_id=" + encodeURIComponent(sub.id) + "&month=" + encodeURIComponent(todayStr())); } catch (e) { bodyEl.textContent = ""; bodyEl.appendChild(el("p", "helper-text", e.message || "The statement could not be prepared.")); return; }
  }
  bodyEl.textContent = "";
  const rows = [
    ["Contractor", st.contractor_name || ""], ["Subcontractor", st.subcontractor_name], ["UTR", st.subcontractor_utr || ""],
    ["Tax month", st.tax_month_label || st.tax_month_end], ["Statement due by", st.statement_due_by || ""],
    ["Gross paid", fmt(st.gross_paid)], ["Materials", fmt(st.materials)], ["CIS deduction", fmt(st.deduction)],
    ["Rate", (st.rate != null ? st.rate : "") + "%"], ["Bills in the month", String(st.bills != null ? st.bills : "")],
  ];
  const t = el("table", "data-table");
  const tbody = el("tbody");
  for (const [k, v] of rows) { const tr = el("tr"); tr.append(el("td", null, k), el("td", null, v)); tbody.appendChild(tr); }
  t.appendChild(tbody);
  bodyEl.append(t, el("p", "helper-text", st.note || ""));
}
function openCisForm(api, bill) {
  const demo = !!activeDemo();
  const subs = api.cache.subs || [];
  const bodyEl = el("div");
  const form = el("form", "form-grid");
  const subSel = sel(subs.map((sub) => [String(sub.id), sub.name + " — " + (sub.rate != null ? sub.rate : CIS_RATES[sub.cis_status]) + "%"]), subs.length ? String(subs[0].id) : "");
  const labourIn = inp("number", "", "Labour (£)"); labourIn.min = "0"; labourIn.step = "0.01";
  const matIn = inp("number", "", "Materials (£)"); matIn.min = "0"; matIn.step = "0.01";
  form.append(field("Subcontractor", subSel), field("Labour (£)", labourIn), field("Materials (£)", matIn));
  const status = el("p", "helper-text"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Work out the CIS deduction"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const sub = subs.find((x) => String(x.id) === subSel.value);
    if (!sub) { status.textContent = "Add a subcontractor first (below the bills list)."; return; }
    const labour = Number(labourIn.value) || 0;
    const materials = Number(matIn.value) || 0;
    try {
      let out;
      if (demo) {
        const rate = sub.rate != null ? sub.rate : CIS_RATES[sub.cis_status];
        const deduction = Math.round(labour * rate) / 100;
        out = { document_id: bill.id, subcontractor: sub, labour, materials, deduction, bill_total: bill.amount_inc_vat, payable: Math.round(((bill.amount_inc_vat || 0) - deduction) * 100) / 100 };
        const entries = cisEntries(api);
        entries.push({ subcontractor_id: sub.id, labour, materials, deduction, bill_total: bill.amount_inc_vat || 0, date: String(bill.due_at || todayStr()).slice(0, 10) });
        demoSave("cis", entries);
        // mark the bill itself in the local bills copy
        const bills = demoLoad("bills", api.cache.bills || []);
        const b2 = bills.find((x) => String(x.id) === String(bill.id));
        if (b2) { b2.cis_deduction = deduction; b2.subcontractor_id = sub.id; demoSave("bills", bills); }
      } else {
        out = await reqJson("/finance/documents/" + encodeURIComponent(bill.id) + "/cis", { method: "POST", body: { subcontractor_id: Number(sub.id), labour, materials } });
      }
      status.textContent = "CIS deduction: " + fmt(out.deduction) + " (" + (out.subcontractor.rate != null ? out.subcontractor.rate : CIS_RATES[out.subcontractor.cis_status]) + "% of the labour element only). Bill total " + fmt(out.bill_total) + " — amount payable to the subcontractor: " + fmt(out.payable) + ".";
      api.setStatus("CIS recorded on " + (bill.reference || "the bill") + ": deduction " + fmt(out.deduction) + ", payable " + fmt(out.payable) + ".");
    } catch (e) { status.textContent = e.message || "It could not be completed."; }
  });
  bodyEl.append(form, status);
  showFormModal("CIS on " + (bill.reference || "this bill"), bodyEl);
}
async function openBillForm(api, existing) {
  // SPEC 3.4: VAT on -- Net + VAT amount fields (the VAT the supplier
  // charged, typed from their bill; it becomes input VAT). VAT off --
  // the single Amount field, exactly as before.
  const settings = await loadVatSettings(api);
  const vatOn = settings.vat_enabled && !existing;
  const body = el("div");
  const form = el("form", "form-grid");
  const party = inp("text", existing ? existing.party_name : "", "Supplier");
  const ref = inp("text", existing ? existing.reference : "", "BILL-0000");
  const due = inp("date", existing ? String(existing.due_at || "").slice(0, 10) : todayStr());
  let amt = null, net = null, vat = null, totalEl = null;
  if (vatOn) {
    net = inp("number", "", "Net (£)"); net.min = "0"; net.step = "0.01";
    vat = inp("number", "", "VAT amount (£)"); vat.min = "0"; vat.step = "0.01";
    totalEl = el("p", "helper-text", "Total: " + fmt(0));
    const upd = () => { totalEl.textContent = "Total: " + fmt((Number(net.value) || 0) + (Number(vat.value) || 0)); };
    net.addEventListener("input", upd); vat.addEventListener("input", upd);
    form.append(field("Supplier", party), field("Reference", ref), field("Net (£)", net), field("VAT amount (£)", vat), field("Due date", due));
  } else {
    amt = inp("number", existing ? existing.amount_inc_vat : "", "Amount (£)"); amt.min = "0"; amt.step = "0.01";
    form.append(field("Supplier", party), field("Reference", ref), field("Amount (£)", amt), field("Due date", due));
  }
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Add bill"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()),
    btn("btn", "Clear", () => { form.reset(); if (totalEl) totalEl.textContent = "Total: " + fmt(0); status.textContent = ""; }),
    save);
  form.append(acts);
  if (totalEl) form.append(totalEl);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const netV = vatOn ? Number(net.value) : Number(amt.value);
    const vatV = vatOn ? (Number(vat.value) || 0) : 0;
    if (!party.value.trim() || !Number.isFinite(netV)) { status.textContent = "Give the bill a supplier and an amount first."; return; }
    const rec = { id: "bill-local-" + Date.now(), kind: "expense", party_name: party.value.trim(), reference: ref.value.trim() || "BILL", amount_inc_vat: netV + vatV, amount_ex_vat: netV, vat_amount: vatV, due_at: due.value || todayStr(), desk_status: "unpaid", status_label: "Unpaid" };
    try {
      if (!activeDemo()) await reqJson("/finance/documents", { method: "POST", body: vatOn
        ? { kind: "bill", party_name: rec.party_name, reference: rec.reference, amount_ex_vat: netV, vat_amount: vatV, due_at: rec.due_at }
        : { kind: "bill", party_name: rec.party_name, reference: rec.reference, amount_ex_vat: netV, due_at: rec.due_at } });
      else { api.cache.bills = [rec, ...(api.cache.bills || [])]; demoSave("bills", api.cache.bills); }
      api.cache.docs = null;
      api.setStatus("Bill added." + (activeDemo() ? " (Demo: saved in this browser only.)" : ""));
      closeFormModal();
      selectSection(api, "bills");
    } catch (e) { status.textContent = e.message; }
  });
  body.append(form, status);
  showFormModal("Add bill", body);
}
function openReceiptForm(api) {
  const body = el("div");
  const form = el("form", "form-grid");
  const file = inp("file"); file.accept = "image/*";
  const preview = el("div");
  let imageData = "";
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    imageData = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result || "")); r.onerror = () => resolve(""); r.readAsDataURL(f); });
    preview.textContent = "";
    if (imageData) { const img = el("img"); img.src = imageData; img.alt = "Receipt picture"; img.style.maxWidth = "160px"; img.style.borderRadius = "8px"; preview.appendChild(img); }
    if (!activeDemo()) {
      try {
        const fd = new FormData(); fd.append("file", f);
        const r = await apiFetch(tenantBase() + "/receipts/read", { method: "POST", headers: authHeaders(), body: fd });
        if (r.ok) {
          const j = await r.json().catch(() => null);
          const got = (j && (j.fields || j)) || {};
          if (got.supplier) supplier.value = got.supplier;
          if (got.date || got.spent_on) dateIn.value = String(got.date || got.spent_on).slice(0, 10);
          if (got.net != null) net.value = got.net;
          if (got.vat != null) vat.value = got.vat;
          if (got.total != null) total.value = got.total;
          readNote.textContent = "Figures read from the picture — check them, correct anything wrong, then file.";
        } else readNote.textContent = "The picture could not be read — it will still file; type the figures in.";
      } catch { readNote.textContent = "The picture could not be read — it will still file; type the figures in."; }
    } else {
      readNote.textContent = "Demo: the picture is kept with the entry. Type the figures from the receipt, then file.";
    }
  });
  const readNote = el("p", "helper-text", "Choose the receipt picture first; anything the system reads appears below for your confirmation.");
  const supplier = inp("text", "", "Supplier");
  const dateIn = inp("date", todayStr());
  const net = inp("number", "", "Net (£)"); net.min = "0"; net.step = "0.01";
  const vat = inp("number", "", "VAT (£)"); vat.min = "0"; vat.step = "0.01";
  const total = inp("number", "", "Total (£)"); total.min = "0"; total.step = "0.01";
  const kindSel = sel([["expense", "File as an expense record"], ["bill", "File as a bill to pay"]], "expense");
  const catSel = sel([["office_costs", "Office, phone and software"], ["travel", "Travel"], ["clothing", "Clothing"], ["staff_costs", "Staff costs"], ["stock", "Stock and materials"], ["financial_costs", "Bank and finance charges"], ["premises", "Premises"], ["legal_professional", "Legal and accountancy"], ["marketing", "Advertising and marketing"], ["training", "Training"], ["client_entertaining", "Client entertaining"], ["other", "Other"]], "stock");
  form.append(field("Receipt picture", file, true), field("Supplier", supplier), field("Date", dateIn), field("Net (£)", net), field("VAT (£)", vat), field("Total (£)", total), field("File as", kindSel), field("Category", catSel));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Confirm & file receipt"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const tot = Number(total.value);
    if (!supplier.value.trim() || !Number.isFinite(tot)) { status.textContent = "Give the receipt a supplier and a total first — the picture files with whatever you type."; return; }
    const payload = { yes: true, kind: kindSel.value, supplier: supplier.value.trim(), date: dateIn.value || todayStr(), spent_on: dateIn.value || todayStr(), net: Number(net.value) || 0, vat: Number(vat.value) || 0, total: tot, hmrc_category: catSel.value, image: imageData || undefined };
    try {
      if (!activeDemo()) await reqJson("/receipts", { method: "POST", body: payload });
      else if (kindSel.value === "bill") {
        const rec = { id: "bill-local-" + Date.now(), kind: "expense", party_name: payload.supplier, reference: "RCPT-" + Date.now().toString().slice(-4), amount_inc_vat: tot, amount_ex_vat: Number(net.value) || tot, vat_amount: Number(vat.value) || 0, due_at: payload.date, desk_status: "unpaid", status_label: "Unpaid", image: imageData || null };
        api.cache.bills = [rec, ...(api.cache.bills || [])]; demoSave("bills", api.cache.bills);
      } else {
        // WS12 fix (checker, 24 Dec 2026): filing as an expense
        // record must leave a VISIBLE record — it joins the demo
        // expense records (shown under Bills & receipts below, and
        // counted in Budgets under its category), picture attached.
        const rec = { id: "exp-local-" + Date.now(), supplier: payload.supplier, spent_on: payload.date, amount: tot, net: Number(net.value) || 0, vat: Number(vat.value) || 0, hmrc_category: payload.hmrc_category, image: imageData || null };
        const filed = [rec, ...demoLoad("expenses", [])];
        demoSave("expenses", filed);
        api.cache.filedExpenses = filed;
      }
      api.setStatus(kindSel.value === "expense" && activeDemo()
        ? "Receipt filed as an expense record — it shows under Bills & receipts and counts in Budgets (" + catSel.options[catSel.selectedIndex].text + ")." + (imageData ? " Picture attached." : "")
        : "Receipt filed" + (imageData ? " with its picture attached." : ".") + (activeDemo() ? " (Demo: saved in this browser only.)" : ""));
      closeFormModal();
      api.cache.docs = null;
      selectSection(api, "bills");
    } catch (e) { status.textContent = e.message; }
  });
  body.append(preview, readNote, form, status);
  showFormModal("Add receipt — picture capture", body);
}

// ------------------------------------------------------------ quotes (WS13)
async function renderQuotes(api) {
  const demo = !!activeDemo();
  let quotes = (await loadDocs(api)).filter((d) => d.kind === "quote");
  if (demo) quotes = demoLoad("quotes", quotes);
  api.cache.quotes = quotes;
  const body = cardSection(api.host, "Quotes", "Quotes live here with invoices. Totals are calculated from the lines — never typed. An accepted quote converts to an invoice carrying the same lines and amounts, once only.");
  const toolRow = el("div", "toolbar");
  toolRow.appendChild(btn("btn btn-primary", "＋ New quote", () => openQuoteForm(api)));
  body.appendChild(toolRow);
  const rows = quotes.map((q) => {
    const acts = [];
    const setStatus = async (st) => {
      if (demo) { q.desk_status = st; q.status_label = { sent: "Sent", accepted: "Accepted", declined: "Declined", expired: "Expired" }[st]; if (st === "sent") q.sent_at = new Date().toISOString(); demoSave("quotes", api.cache.quotes); }
      else await reqJson("/finance/documents/" + encodeURIComponent(q.id) + "/quote-status", { method: "POST", body: { status: st } });
      api.cache.docs = null; selectSection(api, "quotes");
    };
    if (q.desk_status === "draft") acts.push(btn("btn btn-sm", "Mark sent", () => setStatus("sent").catch((e) => api.setStatus(e.message))));
    if (q.desk_status === "draft" || q.desk_status === "sent") acts.push(btn("btn btn-sm btn-primary", "Send to customer", () => openSendQuote(api, q)));
    if (q.desk_status === "sent") {
      acts.push(btn("btn btn-sm", "Accept", () => setStatus("accepted").catch((e) => api.setStatus(e.message))));
      acts.push(btn("btn btn-sm", "Decline", () => setStatus("declined").catch((e) => api.setStatus(e.message))));
      acts.push(btn("btn btn-sm", "Expire", () => setStatus("expired").catch((e) => api.setStatus(e.message))));
    }
    if (q.desk_status === "accepted") acts.push(btn("btn btn-sm btn-primary", "Convert to invoice", async () => {
      try {
        if (demo) {
          q.desk_status = "converted"; q.status_label = "Converted to invoice"; q.local_link = "#ws-finance";
          demoSave("quotes", api.cache.quotes);
          api.setStatus("Quote converted — the invoice carries the same lines and amounts. (Demo: the invoice joins the demo invoice list data.)");
        } else {
          const inv = await reqJson("/finance/documents/" + encodeURIComponent(q.id) + "/convert-to-invoice", { method: "POST", body: {} });
          api.setStatus("Quote converted to invoice " + ((inv && (inv.reference || inv.id)) || "") + ".");
        }
        api.cache.docs = null; selectSection(api, "quotes");
      } catch (e) { api.setStatus(e.message); }
    }));
    const stateCell = q.desk_status === "converted"
      ? actions(statusPill("Converted to invoice", ""), btn("btn btn-sm", "Open invoice", () => selectSection(api, "invoices")))
      : statusPill(q.status_label || q.desk_status, q.desk_status === "draft" ? "draft" : "pending");
    return [q.reference || "Quote", q.party_name || "", fmt(q.amount_inc_vat), stateCell, actions(...acts)];
  });
  table(body, ["Quote", "Customer", "Total (from lines)", "Status", ""], rows);
  const quiet = quotes.filter((q) => q.desk_status === "sent" && q.sent_at && (Date.now() - Date.parse(q.sent_at)) / 86400000 >= 7);
  if (quiet.length) body.appendChild(el("p", "helper-text", "Gone quiet: " + quiet.map((q) => q.reference + " to " + q.party_name).join("; ") + ". Gia prepares a follow-up for these in the “We've noticed” nudges — nothing is sent without your Yes."));
}
function openSendQuote(api, q) {
  // WS13 customer leg (audit addition, 24 Dec 2026): a real send —
  // the customer is emailed their own link, sees the quote, and
  // accepts or declines it themselves. The owner no longer marks
  // the outcome on the customer's behalf (the Accept/Decline buttons
  // above remain only as the owner's own record correction).
  const body = el("div");
  const form = el("form", "form-grid");
  const emailIn = inp("email", q.sent_to || "", "customer@example.com");
  form.append(field("Customer email", emailIn, true));
  body.appendChild(el("p", "helper-text", "The email goes out in your business's name with the customer's own link to this quote. They accept or decline it themselves — the quote's status updates when they answer. The link works for 30 days."));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Send quote"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!emailIn.value.trim()) { status.textContent = "Give the customer's email first."; return; }
    try {
      if (!activeDemo()) {
        const out = await reqJson("/finance/documents/" + encodeURIComponent(q.id) + "/send-quote", { method: "POST", body: { email: emailIn.value.trim() } });
        api.setStatus((out && out.message) || "Quote sent.");
      } else {
        q.desk_status = "sent"; q.status_label = "Sent"; q.sent_at = new Date().toISOString(); q.sent_to = emailIn.value.trim();
        demoSave("quotes", api.cache.quotes);
        api.setStatus("Demo: in the real product the customer is emailed their own link and answers it themselves. Nothing is emailed from the demo.");
      }
      api.cache.docs = null;
      closeFormModal();
      selectSection(api, "quotes");
    } catch (e) { status.textContent = e.message; }
  });
  body.append(form, status);
  showFormModal("Send quote to " + (q.party_name || "customer"), body);
}
async function openQuoteForm(api) {
  // SPEC 3.2: the old flat document-level VAT select is REPLACED by
  // the shared per-line editor (treatments + discounts per line,
  // document discount, live totals). VAT off: the same editor with
  // no treatment selectors and no VAT rows.
  const settings = await loadVatSettings(api);
  const vatOn = settings.vat_enabled;
  const body = el("div");
  const form = el("form", "form-grid");
  const party = inp("text", "", "Customer");
  const desc = inp("text", "", "What the quote is for");
  const valid = inp("date", "");
  const editor = buildDocLinesEditor({ vatOn });
  form.append(field("Customer", party), field("Description", desc), field("Valid until", valid), field("Lines", editor.host, true));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Create quote"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()),
    btn("btn", "Clear", () => { party.value = ""; desc.value = ""; valid.value = ""; editor.clear(); status.textContent = ""; }),
    save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const lines = editor.collect();
    if (!party.value.trim() || !lines.length) { status.textContent = "Give the quote a customer and at least one priced line."; return; }
    const discount = editor.getDiscount();
    const c = editor.compute();
    const rec = { id: "quote-local-" + Date.now(), kind: "quote", party_name: party.value.trim(), reference: "Q-" + Date.now().toString().slice(-5), description: desc.value.trim(), due_at: valid.value || null, lines: c.lines, discount_spec: discount ? { ...discount, amount_total: c.docDiscountTotal } : { type: null, value: null, amount_total: 0 }, amount_ex_vat: c.net, vat_amount: c.vat, amount_inc_vat: c.total, desk_status: "draft", status_label: "Draft", sent_at: null };
    try {
      if (!activeDemo()) await reqJson("/finance/documents", { method: "POST", body: { kind: "quote", party_name: rec.party_name, description: rec.description, due_at: rec.due_at, lines, discount } });
      else { api.cache.quotes = [rec, ...(api.cache.quotes || [])]; demoSave("quotes", api.cache.quotes); }
      api.cache.docs = null;
      api.setStatus("Quote created — total calculated from its lines." + (activeDemo() ? " (Demo: saved in this browser only.)" : ""));
      closeFormModal();
      selectSection(api, "quotes");
    } catch (e) { status.textContent = e.message; }
  });
  body.append(form, status);
  showFormModal("New quote", body);
}

// ------------------------------------------------ bank reconciliation
// Replaces the WS12 read-only bank view (deleted, not layered): the Bank
// section is now reconciliation over the server snapshot (migration 233, built as 190).
// Gia prepares matches; nothing is matched, recorded or paid until the
// owner presses Yes on a proposal. Fetching is on demand only — this
// page never polls the bank.
function fmtCur(v, currency) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  try { return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency || "GBP" }).format(n); }
  catch { return fmt(n); }
}
async function renderBank(api) {
  const demo = !!activeDemo();
  let recon;
  try { recon = await getJson("/bank/reconciliation"); }
  catch (e) {
    const body = cardSection(api.host, "Bank reconciliation", "Match bank lines to invoices and bills.");
    body.appendChild(el("p", "fin-empty", e.message || "Bank reconciliation could not load."));
    return;
  }
  const body = cardSection(api.host, "Bank reconciliation", "Gia prepares matches between your bank lines and your invoices and bills. Nothing is matched or recorded until you say Yes — Zintria never moves money from here.");
  if (!recon.connected) {
    body.appendChild(el("p", null, recon.available
      ? "No bank is connected, so there are no bank lines to reconcile. Nothing is invented in their place."
      : "The bank connection is not available right now, so no bank lines can be fetched or reconciled."));
    const row = el("div", "toolbar");
    row.append(
      btn("btn btn-primary", "Connect bank", async () => {
        if (demo) { api.setStatus("Demo: no live bank connection is made from the demo."); return; }
        try { const r = await reqJson("/bank/connect", { method: "POST", body: {} }); if (r && r.authorize_url) window.location.assign(r.authorize_url); else api.setStatus("The bank did not return an authorisation link."); }
        catch (e) { api.setStatus(e.message); }
      }),
      btn("btn", "Open Connections", () => { window.location.hash = "#ws-connections"; }),
    );
    body.appendChild(row);
    return;
  }

  // Fetch state, in plain words.
  const fetchRow = el("div", "toolbar");
  fetchRow.appendChild(btn("btn btn-primary", "Fetch latest from bank", async () => {
    if (demo) { api.setStatus("Demo: the bank is not fetched from the demo."); return; }
    try { await reqJson("/bank/reconciliation/fetch", { method: "POST", body: {} }); api.setStatus("Bank lines fetched. Proposals below are ready for your Yes or No."); api.cache.docs = null; selectSection(api, "bank"); }
    catch (e) { api.setStatus(e.message); }
  }));
  body.appendChild(fetchRow);
  const lf = recon.last_fetch;
  if (lf) {
    const when = String(lf.fetched_at || "").slice(0, 16).replace("T", " ");
    const backTo = lf.oldest_line_date || lf.window_from || "";
    body.appendChild(el("p", "helper-text", "Last fetched " + when + ". The bank feed returns the latest 40 lines per account" + (backTo ? ", covering back to " + backTo : "") + ". Lines already fetched stay saved here, so older lines are not lost when the window moves on."));
    if (lf.status === "failed") body.appendChild(el("p", "fin-empty", "The last fetch failed" + (lf.message ? ": " + lf.message : "") + " No lines were updated — this is a failed fetch, not an empty bank account."));
    else if (lf.status === "partial") body.appendChild(el("p", "fin-empty", "The last fetch only partly worked" + (lf.message ? ": " + lf.message : "") + " Failed accounts are marked below."));
    else if (lf.status === "not_connected") body.appendChild(el("p", "fin-empty", "The last fetch found no bank connection."));
  } else {
    body.appendChild(el("p", "helper-text", "Nothing has been fetched yet. Press \u201CFetch latest from bank\u201D to bring in the latest lines."));
  }
  for (const a of recon.accounts || []) {
    if (a.last_fetch_status === "failed") {
      body.appendChild(el("p", "fin-empty", (a.name || "Account") + ": transactions could not be loaded on the last fetch" + (a.last_fetch_error ? " — " + a.last_fetch_error : "") + " This account is shown as failed, not as having no transactions."));
    }
  }
  if ((recon.accounts || []).length && !lf) {
    // Connected but nothing ever fetched: the snapshot is empty, say so.
    body.appendChild(el("p", null, "Your bank is connected but no lines have been fetched into Zintria yet."));
  }

  // (c) Proposals awaiting the owner's Yes/No.
  const propBody = cardSection(api.host, "Proposed matches — your Yes or No", "Prepared by Gia from the bank lines. Confirming records the payment in the ledger against the invoice or bill. Nothing here has been recorded yet.");
  const proposals = recon.proposals || [];
  if (!proposals.length) propBody.appendChild(el("p", null, "No proposals are waiting. Fetch the latest lines, or check the unmatched lists below."));
  for (const p of proposals) {
    const wrap = el("div", "section-spacer");
    const title = (p.document_kind === "invoice" ? "Invoice " : "Bill ") + (p.document_reference || "") + (p.party_name ? " · " + p.party_name : "");
    wrap.appendChild(el("p", null, title + " — " + fmtCur(p.amount_applied, p.currency) + " of " + fmtCur(p.outstanding, p.currency) + " outstanding"));
    wrap.appendChild(el("p", "helper-text", "Bank line: " + (p.line_date || "") + " · " + (p.line_merchant || p.line_description || "") + " · " + fmtCur(p.line_amount, p.currency) + " · " + (p.account_name || "")));
    if ((p.reasons || []).length) wrap.appendChild(el("p", "helper-text", "Why Gia suggests it: " + p.reasons.join("; ") + "."));
    const acts = el("div", "inline-actions");
    acts.append(
      btn("btn btn-sm btn-primary", "Yes — record it", async () => {
        try { await reqJson("/bank/reconciliation/matches/" + encodeURIComponent(p.id) + "/confirm", { method: "POST", body: {} }); api.setStatus("Match confirmed and recorded in the ledger."); api.cache.docs = null; selectSection(api, "bank"); }
        catch (e) { api.setStatus(e.message); }
      }),
      btn("btn btn-sm", "No", async () => {
        try { await reqJson("/bank/reconciliation/matches/" + encodeURIComponent(p.id) + "/reject", { method: "POST", body: {} }); api.setStatus("Proposal rejected. It will not be suggested again for that document."); selectSection(api, "bank"); }
        catch (e) { api.setStatus(e.message); }
      }),
    );
    wrap.appendChild(acts);
    propBody.appendChild(wrap);
  }

  // (a) Bank lines not yet matched or explained.
  const linesBody = cardSection(api.host, "Bank lines not yet matched", "Every line fetched from the bank that is not matched to a document and not explained. Lines are never deleted. Card lines are card spend — they can be explained, but they are never proposed as bank settlement.");
  const lineRows = (recon.unmatched_lines || []).map((l) => {
    const acts = [btn("btn btn-sm", "Explain", () => openExplainForm(api, recon, l))];
    return [
      String(l.line_date || "").slice(0, 10),
      (l.merchant || l.description || "") + (l.account_kind === "card" ? " (card)" : ""),
      l.account_name || "",
      fmtCur(l.amount, l.currency),
      actions(...acts),
    ];
  });
  table(linesBody, ["Date", "Line", "Account", "Amount", ""], lineRows);

  // (b) Documents recorded but with no bank line.
  const docsBody = cardSection(api.host, "Invoices and bills with no bank line yet", "Recorded in Zintria with money still outstanding, and no confirmed bank line behind them.");
  const docRows = (recon.unmatched_documents || []).map((d) => [
    (d.kind === "invoice" ? "Invoice " : "Bill ") + (d.reference || ""),
    d.party_name || "",
    String(d.due_at || "").slice(0, 10),
    fmtCur(d.outstanding, d.currency) + " outstanding",
  ]);
  table(docsBody, ["Document", "Who", "Due", "Outstanding"], docRows);

  // Confirmed matches, with unmatch.
  if ((recon.matched || []).length) {
    const matchedBody = cardSection(api.host, "Matched", "Confirmed matches. Unmatching reverses the ledger entry — the original entry and the reversal both stay on the ledger — and returns the line and the document to the unmatched lists.");
    const matchedRows = recon.matched.map((m) => [
      String(m.line_date || "").slice(0, 10),
      m.line_description || "",
      (m.document_kind === "invoice" ? "Invoice " : "Bill ") + (m.document_reference || ""),
      fmtCur(m.amount_applied, m.currency),
      actions(btn("btn btn-sm", "Unmatch", async () => {
        try { await reqJson("/bank/reconciliation/matches/" + encodeURIComponent(m.id) + "/unmatch", { method: "POST", body: {} }); api.setStatus("Match undone. The payment was reversed on the ledger."); api.cache.docs = null; selectSection(api, "bank"); }
        catch (e) { api.setStatus(e.message); }
      })),
    ]);
    table(matchedBody, ["Date", "Bank line", "Document", "Amount", ""], matchedRows);
  }

  // Explained lines stay visible.
  if ((recon.explained || []).length) {
    const exBody = cardSection(api.host, "Explained lines", "Lines you explained instead of matching. They stay here on record.");
    const exRows = recon.explained.map((x) => [
      String(x.line_date || "").slice(0, 10),
      x.merchant || x.description || "",
      x.category_label || x.category || "",
      x.note || "",
      fmtCur(x.amount, x.currency),
    ]);
    table(exBody, ["Date", "Line", "Explanation", "Note", "Amount"], exRows);
  }

  const disc = btn("btn btn-danger", "Disconnect bank", async () => {
    if (disc.dataset.sure !== "1") { disc.dataset.sure = "1"; disc.textContent = "Press again to disconnect"; return; }
    try { await reqJson("/bank/disconnect", { method: "POST", body: {} }); api.setStatus("Bank disconnected."); selectSection(api, "bank"); }
    catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(disc);
}

function openExplainForm(api, recon, line) {
  const body = el("div");
  const form = el("form", "form-grid");
  const cats = (recon.explain_categories && recon.explain_categories.length)
    ? recon.explain_categories
    : [{ value: "bank_charges", label: "Bank charges" }, { value: "interest", label: "Interest" }, { value: "drawings", label: "Drawings" }, { value: "own_account_transfer", label: "Transfer between own accounts" }, { value: "other", label: "Other" }];
  const catSel = sel(cats.map((c) => [c.value, c.label]), "other");
  const noteIn = inp("text", "", "What is this line? (optional)");
  form.append(field("Explanation", catSel, true), field("Note", noteIn, true));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Save explanation"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      await reqJson("/bank/reconciliation/lines/" + encodeURIComponent(line.id) + "/explain", { method: "POST", body: { category: catSel.value, note: noteIn.value.trim() || null } });
      api.setStatus("Line explained. It stays on record in the explained list.");
      closeFormModal();
      selectSection(api, "bank");
    } catch (e) { status.textContent = e.message || "It could not be completed."; }
  });
  body.append(el("p", null, (line.line_date || "") + " · " + (line.merchant || line.description || "") + " · " + fmtCur(line.amount, line.currency)), form, status);
  showFormModal("Explain this bank line", body);
}

// ------------------------------------------------------------ mileage (WS12)
async function renderMileage(api) {
  const demo = !!activeDemo();
  const j = await getJson("/finance/mileage");
  let items = itemsOf(j).map((e) => ({ ...e, amount: e.amount != null ? e.amount : Math.round(e.miles * (e.rate_pence || 45)) / 100 }));
  if (demo) items = demoLoad("mileage", items);
  api.cache.mileage = items;
  const body = cardSection(api.host, "Mileage", "Journeys recorded for the business. The amount is calculated from the miles × the rate — never typed in.");
  const form = el("form", "form-grid");
  const dateIn = inp("date", todayStr());
  const journey = inp("text", "", "Journey");
  const miles = inp("number", "", "Miles"); miles.min = "0"; miles.step = "0.1";
  const rate = inp("number", 45, "Rate (p)"); rate.min = "0"; rate.step = "1";
  form.append(field("Date", dateIn), field("Journey", journey), field("Miles", miles), field("Rate (pence per mile)", rate));
  const save = btn("btn btn-primary", "Add journey"); save.type = "submit";
  const acts = el("div", "heading-actions"); acts.append(save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const m = Number(miles.value);
    if (!journey.value.trim() || !Number.isFinite(m) || m <= 0) { api.setStatus("Give the journey a name and its miles."); return; }
    const rec = { id: "mil-local-" + Date.now(), entry_on: dateIn.value || todayStr(), journey: journey.value.trim(), miles: m, rate_pence: Number(rate.value) || 45, amount: Math.round(m * (Number(rate.value) || 45)) / 100 };
    try {
      if (!demo) await reqJson("/finance/mileage", { method: "POST", body: { entry_on: rec.entry_on, journey: rec.journey, miles: rec.miles, rate_pence: rec.rate_pence } });
      else { api.cache.mileage = [rec, ...api.cache.mileage]; demoSave("mileage", api.cache.mileage); }
      api.setStatus("Journey recorded: " + fmt(rec.amount) + " calculated.");
      selectSection(api, "mileage");
    } catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(form);
  const rows = items.map((e) => [String(e.entry_on || "").slice(0, 10), e.journey || "", String(e.miles), (e.rate_pence || 45) + "p", fmt(e.amount)]);
  table(body, ["Date", "Journey", "Miles", "Rate", "Amount"], rows);
  const tm = items.reduce((n, e) => n + Number(e.miles || 0), 0);
  const ta = items.reduce((n, e) => n + Number(e.amount || 0), 0);
  body.appendChild(el("p", "helper-text", "Totals: " + tm + " miles · " + fmt(ta) + " (calculated from the entries above)."));
}

// ------------------------------------------------------------ repeats (WS14)
function advanceDate(iso, freq, interval) {
  const d = new Date(String(iso).slice(0, 10) + "T12:00:00");
  const n = Math.max(1, Number(interval) || 1);
  if (freq === "weekly") d.setDate(d.getDate() + 7 * n);
  else if (freq === "yearly") d.setFullYear(d.getFullYear() + n);
  else { const day = d.getDate(); d.setMonth(d.getMonth() + n); if (d.getDate() !== day) d.setDate(0); }
  return d.toISOString().slice(0, 10);
}
async function renderRepeats(api) {
  const demo = !!activeDemo();
  const j = await getJson("/finance/schedules");
  let items = itemsOf(j);
  if (demo) {
    items = demoLoad("schedules", items);
    // Demo raising: an active repeat whose next due date has passed
    // raises exactly one draft, once (the raises list is the ledger).
    let changed = false;
    for (const s of items) {
      if (s.state !== "active" || !s.next_due_on || s.next_due_on > todayStr()) continue;
      if ((s.raises || []).some((r) => r.due_on === s.next_due_on)) continue;
      s.raises = [...(s.raises || []), { due_on: s.next_due_on, document_id: "inv-raised-" + s.id + "-" + s.next_due_on, mode: s.mode || "draft", raised_at: new Date().toISOString() }];
      s.raised_count = (s.raised_count || 0) + 1;
      s.next_due_on = advanceDate(s.next_due_on, s.frequency, s.interval_count);
      changed = true;
    }
    if (changed) { demoSave("schedules", items); api.setStatus("A repeat fell due and raised one draft invoice (demo). Running again raises nothing more for that date."); }
  }
  api.cache.schedules = items;
  const body = cardSection(api.host, "Repeats — invoices that repeat themselves", "Each repeat raises the next invoice line for line when it falls due. The default is a draft waiting for you; automatic sending happens only where you chose it for that repeat. A due date can never raise twice.");
  const invoices = (await loadDocs(api)).filter((d) => d.kind === "invoice");
  const form = el("form", "form-grid");
  const invSel = sel(invoices.map((d) => [d.id, (d.reference || "Invoice") + " · " + (d.party_name || "")]), invoices.length ? invoices[0].id : "");
  const freqSel = sel([["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]], "monthly");
  const intIn = inp("number", 1, "Every N"); intIn.min = "1";
  const startIn = inp("date", todayStr());
  const endSel = sel([["never", "Until stopped"], ["on_date", "On a date"], ["after_count", "After N repeats"]], "never");
  const endDate = inp("date", "");
  const endCount = inp("number", "", "N repeats"); endCount.min = "1";
  const modeSel = sel([["draft", "Raise as a draft for my Yes"], ["send", "Send automatically (my standing instruction)"]], "draft");
  form.append(field("Invoice to repeat", invSel), field("Frequency", freqSel), field("Every", intIn), field("First due date", startIn), field("Ends", endSel), field("End date (if chosen)", endDate), field("Repeats (if chosen)", endCount), field("When due", modeSel));
  const save = btn("btn btn-primary", "Set repeat"); save.type = "submit";
  const acts = el("div", "heading-actions"); acts.append(save); form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const tpl = invoices.find((d) => d.id === invSel.value);
    if (!tpl) { api.setStatus("There is no invoice to repeat yet."); return; }
    const payload = { frequency: freqSel.value, interval_count: Number(intIn.value) || 1, start_on: startIn.value || todayStr(), end_mode: endSel.value, end_on: endSel.value === "on_date" ? (endDate.value || null) : null, end_count: endSel.value === "after_count" ? (Number(endCount.value) || null) : null, mode: modeSel.value };
    try {
      if (!demo) await reqJson("/finance/documents/" + encodeURIComponent(tpl.id) + "/schedule", { method: "POST", body: payload });
      else {
        const rec = { id: "sch-local-" + Date.now(), template_document_id: tpl.id, template_reference: tpl.reference, template_party: tpl.party_name, ...payload, state: "active", next_due_on: payload.start_on, raised_count: 0, raises: [] };
        api.cache.schedules = [rec, ...api.cache.schedules]; demoSave("schedules", api.cache.schedules);
      }
      api.setStatus(payload.mode === "send" ? "Repeat set — it will send automatically under your instruction." : "Repeat set — each due invoice is raised as a draft for your Yes.");
      selectSection(api, "repeats");
    } catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(form);
  const patch = async (s, bodyPatch, label) => {
    try {
      if (!demo) await reqJson("/finance/schedules/" + encodeURIComponent(s.id), { method: "PATCH", body: bodyPatch });
      else { Object.assign(s, bodyPatch); demoSave("schedules", api.cache.schedules); }
      api.setStatus(label);
      selectSection(api, "repeats");
    } catch (e) { api.setStatus(e.message); }
  };
  const rows = items.map((s) => {
    const acts = [];
    if (s.state === "active") acts.push(btn("btn btn-sm", "Pause", () => patch(s, { state: "paused" }, "Repeat paused — nothing will be raised while it is paused.")));
    if (s.state === "paused") acts.push(btn("btn btn-sm", "Resume", () => patch(s, { state: "active" }, "Repeat resumed.")));
    if (s.state !== "stopped") acts.push(btn("btn btn-sm btn-danger", "Stop", () => patch(s, { state: "stopped" }, "Repeat stopped.")));
    const hist = (s.raises || []).map((r) => r.due_on + " → " + (r.mode === "send" ? "sent" : "draft")).join("; ");
    return [s.template_reference || "Invoice", (s.frequency || "monthly") + " × " + (s.interval_count || 1), s.state, s.next_due_on || "—", (s.mode === "send" ? "Sends automatically" : "Draft for your Yes"), String(s.raised_count != null ? s.raised_count : (s.raises || []).length) + (hist ? " (" + hist + ")" : ""), actions(...acts)];
  });
  table(body, ["Template", "Repeats", "State", "Next due", "Mode", "Raised", ""], rows);
  if (!demo) {
    body.appendChild(btn("btn btn-sm", "Run the due check now", async () => {
      try { const r = await reqJson("/finance/schedules/run-due", { method: "POST", body: { as_of: todayStr() } }); api.setStatus("Due check run: " + ((r && r.raised && r.raised.length) || 0) + " invoice(s) raised. Running it again raises nothing more for the same dates."); selectSection(api, "repeats"); }
      catch (e) { api.setStatus(e.message); }
    }));
  }
}

// ------------------------------------------------------------ petty cash (WS12 amendment)
async function renderPetty(api) {
  const demo = !!activeDemo();
  const j = await getJson("/finance/petty-cash");
  let entries = (j.entries || []).map((e) => ({ ...e }));
  if (demo) entries = demoLoad("pettycash", entries);
  const asc = [...entries].sort((a, b) => String(a.entry_on).localeCompare(String(b.entry_on)) || String(a.id).localeCompare(String(b.id)));
  let bal = 0;
  for (const e of asc) { bal += e.kind === "in" ? Number(e.amount || 0) : -Number(e.amount || 0); e.balance_after = Math.round(bal * 100) / 100; }
  const putIn = asc.filter((e) => e.kind === "in").reduce((t, e) => t + Number(e.amount || 0), 0);
  const spent = asc.filter((e) => e.kind === "out").reduce((t, e) => t + Number(e.amount || 0), 0);
  api.cache.pettycash = asc;
  const body = cardSection(api.host, "Petty cash", "The tin: cash put in, cash taken out, and what's left — worked out from the log itself, never typed in. Left in the tin: " + fmt(putIn - spent) + " (put in " + fmt(putIn) + ", spent " + fmt(spent) + ").");
  const form = el("form", "form-grid");
  const kindSel = sel([["out", "Cash out"], ["in", "Cash in (top up)"]], "out");
  const dateIn = inp("date", todayStr());
  const purpose = inp("text", "", "What was it for?");
  const who = inp("text", "", "Who took it?");
  const amount = inp("number", "", "Amount £"); amount.min = "0"; amount.step = "0.01";
  const file = inp("file"); file.accept = "image/*";
  form.append(field("In or out", kindSel), field("Date", dateIn), field("What for", purpose), field("Who took it", who), field("Amount", amount), field("Receipt picture (optional)", file));
  const save = btn("btn btn-primary", "Add to the log"); save.type = "submit";
  const acts = el("div", "heading-actions"); acts.append(save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const amt = Number(amount.value);
    if (!Number.isFinite(amt) || amt <= 0) { api.setStatus("Enter the amount."); return; }
    if (kindSel.value === "out" && !purpose.value.trim()) { api.setStatus("Say what the cash was for."); return; }
    let image = null;
    if (file.files && file.files[0]) image = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(null); r.readAsDataURL(file.files[0]); });
    const rec = { id: "pc-local-" + Date.now(), entry_on: dateIn.value || todayStr(), kind: kindSel.value, purpose: purpose.value.trim(), amount: amt, taken_by: who.value.trim(), image, has_image: !!image };
    try {
      if (!demo) await reqJson("/finance/petty-cash", { method: "POST", body: { entry_on: rec.entry_on, kind: rec.kind, purpose: rec.purpose, amount: rec.amount, taken_by: rec.taken_by, image: rec.image } });
      else { api.cache.pettycash = [...api.cache.pettycash, rec]; demoSave("pettycash", api.cache.pettycash); }
      api.setStatus("Added to the petty-cash log.");
      selectSection(api, "pettycash");
    } catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(form);
  const rows = [...asc].reverse().map((e) => [String(e.entry_on || "").slice(0, 10), e.kind === "in" ? "In" : "Out", e.purpose || "—", e.taken_by || "—", fmt(e.amount), fmt(e.balance_after), e.has_image || e.image ? "Attached" : "—"]);
  table(body, ["Date", "In / out", "What it was for", "Who took it", "Amount", "Left after", "Receipt"], rows);
}

// ------------------------------------------------------------ budgets (WS20)
async function renderBudgets(api) {
  const demo = !!activeDemo();
  const body = cardSection(api.host, "Budget tracker", "A budget per spending category per month, tracked against what the records show was actually spent. A category with no budget simply shows its spend — no variance is claimed.");
  let month = api.cache.budgetMonth || monthStr();
  const monthIn = inp("month", month);
  monthIn.addEventListener("change", () => { api.cache.budgetMonth = monthIn.value || monthStr(); selectSection(api, "budgets"); });
  const bar = el("div", "toolbar"); bar.append(el("span", null, "Month"), monthIn);
  body.appendChild(bar);
  month = monthIn.value || month;
  const j = await getJson("/finance/budgets?month=" + encodeURIComponent(month));
  let items = (j && j.items) || [];
  if (demo) {
    const local = demoLoad("budgets", null);
    if (local) for (const it of items) { const o = local.find((x) => x.category === it.category && x.month === month); if (o) it.budget = o.amount; }
    // WS12 fix (checker, 24 Dec 2026): receipts filed as expense
    // records in this demo session count toward the spend, in their
    // own category and month — the same records Budgets tracks.
    for (const e of demoLoad("expenses", [])) {
      if (String(e.spent_on || "").slice(0, 7) !== month) continue;
      const it = items.find((x) => x.category === e.hmrc_category);
      if (it) it.spent = Math.round((it.spent + Number(e.amount || 0)) * 100) / 100;
    }
    for (const it of items) { it.left = it.budget != null ? Math.round((it.budget - it.spent) * 100) / 100 : null; it.over = it.budget != null && it.spent > it.budget; }
  }
  const rows = items.map((it) => {
    const amtIn = inp("number", it.budget != null ? it.budget : "", "No budget"); amtIn.min = "0"; amtIn.step = "0.01"; amtIn.style.maxWidth = "110px";
    const saveB = btn("btn btn-sm", it.budget != null ? "Save" : "Set budget", async () => {
      const amount = amtIn.value === "" ? null : Number(amtIn.value);
      try {
        if (!demo) await reqJson("/finance/budgets", { method: "PUT", body: { category: it.category, month, amount } });
        else {
          const local = demoLoad("budgets", (api.cache.budgetSeed || []));
          const ex = local.find((x) => x.category === it.category && x.month === month);
          if (ex) ex.amount = amount; else local.push({ category: it.category, month, amount });
          demoSave("budgets", local);
        }
        api.setStatus(amount == null ? "Budget cleared for " + it.label + "." : "Budget set for " + it.label + ": " + fmt(amount) + ".");
        selectSection(api, "budgets");
      } catch (e) { api.setStatus(e.message); }
    });
    const variance = it.budget == null ? el("span", null, "No budget set — spend only") : it.over ? statusPill(fmt(it.spent - it.budget) + " over", "blocked") : el("span", null, fmt(it.left) + " left");
    return [it.label, actions(amtIn, saveB), fmt(it.spent), variance];
  });
  api.cache.budgetSeed = items.filter((i) => i.budget != null).map((i) => ({ category: i.category, month, amount: i.budget }));
  table(body, ["Category", "Budget (£ / month)", "Spent", "Position"], rows);
  body.appendChild(el("p", "helper-text", "Spent is calculated from the expense records and mileage for the month — the same categories the money-out side uses. One category list, shared."));
}

// ------------------------------------------------------------ look-ahead (WS22)
async function renderLookahead(api) {
  const weeks = api.cache.cfWeeks || 8;
  const j = await getJson("/finance/cashflow?weeks=" + weeks);
  const body = cardSection(api.host, "Cash-flow look-ahead", (j && j.note) || "Due dates from your records — what is due, not a promise of what will be paid.");
  const wSel = sel([["4", "4 weeks"], ["8", "8 weeks"], ["12", "12 weeks"], ["26", "26 weeks"]], String(weeks));
  wSel.addEventListener("change", () => { api.cache.cfWeeks = Number(wSel.value); selectSection(api, "lookahead"); });
  const bar = el("div", "toolbar"); bar.append(el("span", null, "Horizon"), wSel); body.appendChild(bar);
  if (j && (j.overdue_in_total || j.overdue_out_total)) {
    body.appendChild(el("p", "helper-text", "Already overdue (shown on its own line, not folded into this week): " + fmt(j.overdue_in_total || 0) + " due in · " + fmt(j.overdue_out_total || 0) + " due out."));
  }
  const detail = el("div");
  const hasBalance = j && j.bank_balance != null;
  const heads = ["Week of", "Due in", "Due out", "Net", ...(hasBalance ? ["Running position"] : []), ""];
  const rows = ((j && j.weeks) || []).map((w) => {
    const cells = [w.week_start, fmt(w.due_in), fmt(w.due_out), fmt(w.net)];
    if (hasBalance) cells.push(fmt(w.running));
    cells.push(btn("btn btn-sm", "What makes this up", () => {
      detail.textContent = "";
      detail.appendChild(el("h3", null, "Week of " + w.week_start));
      const lines = [
        ...(w.in_items || []).map((i) => "Due in · " + (i.reference || "Invoice") + " · " + (i.party_name || "") + " · " + fmt(i.amount) + " · due " + i.due_at),
        ...(w.out_items || []).map((i) => "Due out · " + (i.reference || "Bill") + " · " + (i.party_name || "") + " · " + fmt(i.amount) + " · due " + i.due_at),
      ];
      if (!lines.length) detail.appendChild(el("p", null, "Nothing due this week on the records."));
      for (const l of lines) detail.appendChild(el("p", null, l));
    }));
    return cells;
  });
  table(body, heads, rows);
  if (!hasBalance) body.appendChild(el("p", "helper-text", "No bank balance is recorded, so no running position is shown — only what is due in and due out, from the records."));
  body.appendChild(detail);
}

// ------------------------------------------------------------ VAT summary (SPEC 5)
async function renderVatSummary(api) {
  const settings = await loadVatSettings(api);
  const body = cardSection(api.host, "VAT summary", "VAT on your sales and purchases for the period you choose, from your invoices and bills in Zintria — for your records and your accountant. Zintria does not file anything with HMRC.");
  if (!settings.vat_enabled) {
    body.appendChild(el("p", null, "VAT is switched off for this business."));
    return;
  }
  const now = new Date();
  const qStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  const qEnd = new Date(qStart.getFullYear(), qStart.getMonth() + 3, 0);
  const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const form = el("form", "form-grid");
  const start = inp("date", iso(qStart));
  const end = inp("date", iso(qEnd));
  form.append(field("From", start), field("To", end));
  const results = el("div");
  const show = btn("btn btn-primary", "Show"); show.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => selectSection(api, "invoices")),
    btn("btn", "Clear", () => { start.value = iso(qStart); end.value = iso(qEnd); results.textContent = ""; }),
    show);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    results.textContent = "";
    try {
      let s;
      if (activeDemo()) {
        const docs = (await loadDocs(api)).filter((d) => {
          // Fix round 2 (skeptic S-4): same tax-point basis as the
          // server summary (SPEC 5.1 / D-2) -- tax_point, falling
          // back to the creation date for undated rows, exactly the
          // server's COALESCE(tax_point, created_at::date). The old
          // due_at fallback was the rejected export diary rule and
          // could make demo figures disagree with the live summary.
          const day = String(d.tax_point || d.created_at || "").slice(0, 10);
          return day >= start.value && day <= end.value;
        });
        let out = 0, credit = 0, inp2 = 0, rcNet = 0, rcVat = 0;
        const groups = new Map();
        for (const d of docs) {
          if (d.kind === "invoice") {
            out += Number(d.vat_amount || 0);
            for (const l of d.lines || []) {
              const key = (l.vat_treatment || "zero") + "|" + l.vat_rate_pct;
              const g = groups.get(key) || { treatment: l.vat_treatment || "zero", vat_rate_pct: l.vat_rate_pct, net: 0, vat: 0 };
              g.net += Number(l.net_amount || 0); g.vat += Number(l.vat_amount || 0); groups.set(key, g);
              if (l.vat_treatment === "reverse_charge") { rcNet += Number(l.net_amount || 0); rcVat += Number(l.rc_vat_amount || 0); }
            }
          } else if (d.kind === "credit_note") credit += Number(d.vat_amount || 0);
          else if (d.kind === "expense") inp2 += Number(d.vat_amount || 0);
        }
        s = { vat_number: settings.vat_number, output_vat: out.toFixed(2), credit_notes_vat: credit.toFixed(2), input_vat: inp2.toFixed(2),
              net_vat: (out - credit - inp2).toFixed(2), rc_net: rcNet.toFixed(2), rc_vat: rcVat.toFixed(2), breakdown: [...groups.values()] };
      } else {
        s = await getJson("/money/vat-summary?start=" + encodeURIComponent(start.value) + "&end=" + encodeURIComponent(end.value));
      }
      if (s.vat_number) results.appendChild(el("p", null, "VAT number: " + s.vat_number));
      const rows = [
        ["VAT on sales", fmt(s.output_vat)],
        ["Less VAT on credit notes", fmt(s.credit_notes_vat)],
        ["VAT on purchases", fmt(s.input_vat)],
        ["Net VAT (sales minus purchases)", fmt(s.net_vat)],
      ];
      table(results, ["", ""], rows);
      if ((s.breakdown || []).length) {
        const brows = s.breakdown.map((g) => [
          g.treatment === "exempt" ? "Exempt" : g.treatment === "reverse_charge" ? "Reverse charge at " + g.vat_rate_pct + "%" : "VAT at " + g.vat_rate_pct + "%",
          "Net " + fmt(g.net), "VAT " + fmt(g.vat),
        ]);
        table(results, ["Rate", "", ""], brows);
      }
      if (Number(s.rc_vat) > 0 || Number(s.rc_net) > 0) {
        results.appendChild(el("p", "helper-text", "Reverse-charge sales: net " + fmt(s.rc_net) + ", VAT " + fmt(s.rc_vat) + " — accounted for by your customers, not included above."));
      }
      if (Number(s.undated_vat_count) > 0) {
        // S-5: undated_vat_amount includes reverse-charge VAT; label
        // that part as accounted for by customers, not charged VAT.
        const rcPart = Number(s.undated_rc_vat_amount) > 0
          ? ", including " + fmt(s.undated_rc_vat_amount) + " reverse-charge VAT accounted for by your customers, not charged VAT"
          : "";
        results.appendChild(el("p", "helper-text", s.undated_vat_count + " document(s) with VAT had no tax point recorded, so they are counted in the period of the date they were created (VAT " + fmt(s.undated_vat_amount) + rcPart + ")."));
      }
      results.appendChild(el("p", "helper-text", "Invoices count in the period of their tax point, whether or not they have been paid."));
      results.appendChild(el("p", "helper-text", "Expenses logged without a VAT amount are not included."));
      results.appendChild(el("p", "helper-text", "Credit notes recorded as adjustments on a bill are not yet included."));
    } catch (e) { results.appendChild(el("p", "fin-empty", e.message || "The summary could not load.")); }
  });
  body.appendChild(form);
  body.appendChild(results);
}

// ------------------------------------------------------------ accountant export (WS19)
async function renderExport(api) {
  const body = cardSection(api.host, "Accountant export", "One file for your accountant, for the period you choose: invoices, bills, receipts and payments, from the workspace's real figures. Its totals are Finance's own figures for the same period.");
  const form = el("form", "form-grid");
  const start = inp("date", monthStr() + "-01");
  const end = inp("date", todayStr());
  form.append(field("From", start), field("To", end));
  const save = btn("btn btn-primary", "Download accountant file (CSV)"); save.type = "submit";
  const acts = el("div", "heading-actions"); acts.append(save); form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      if (!activeDemo()) {
        const r = await apiFetch(tenantBase() + "/money/accountant.csv?start=" + encodeURIComponent(start.value) + "&end=" + encodeURIComponent(end.value), { headers: authHeaders() });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const blob = await r.blob();
        const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "accountant-export.csv"; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        api.setStatus("Accountant file downloaded for " + start.value + " to " + end.value + ".");
      } else {
        const docs = (await loadDocs(api)).filter((d) => String(d.due_at || d.created_at || "").slice(0, 10) >= start.value && String(d.due_at || d.created_at || "").slice(0, 10) <= end.value);
        const lines = ["Section,Date,Type,Party,Reference,Net,VAT,Total,Status", "SAMPLE EXPORT — demo figures only,,,,,,,,"];
        let tot = 0;
        for (const d of docs) { lines.push(["Finance documents", String(d.due_at || "").slice(0, 10), d.kind, JSON.stringify(d.party_name || ""), d.reference || "", d.amount_ex_vat || 0, d.vat_amount || 0, d.amount_inc_vat || 0, d.status_label || d.desk_status || ""].join(",")); tot += Number(d.amount_inc_vat || 0); }
        lines.push("Totals,,,,,," + "," + Math.round(tot * 100) / 100 + ",");
        const blob = new Blob([lines.join("\n")], { type: "text/csv" });
        const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "accountant-export-demo.csv"; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        api.setStatus("Sample accountant file downloaded from the demo figures.");
      }
    } catch (e) { api.setStatus(e.message); }
  });
  body.appendChild(form);
  body.appendChild(el("p", "helper-text", "Live sync with Xero or QuickBooks is not connected — Connections says so, plainly. This export is the file your accountant works from."));
}
