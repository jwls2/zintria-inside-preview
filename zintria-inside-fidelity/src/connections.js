// connections.js — Connections (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderConnections (theirs app.js
// L1168-1189): page head "Connections" with the mode pill, ONE
// "Integration readiness" card listing the provider readiness rows
// (Business database / Anthropic · Gia intelligence / Email / inbox /
// Calendar providers / Private document storage / Travel providers /
// Accounting / Social publishing — names and descriptions verbatim from
// theirs L1169-1177), each "Not connected in local demo" in demo mode, a
// working "Refresh status", and theirs' closing OAuth notice.
// ("Anthropic" here is theirs' own provider label, matched as required;
// the banned vendor-product name appears nowhere in this file.)
// REPLACED AND DELETED (replace-don't-layer): the email-and-calendar
// summary card (paintMailcal), the catalogue + consent lifecycle
// (paintCatalogue / catalogueCard / openConsent / whatsappForm), the
// Connected list (paintConnected / connectedCard), the Approval rules
// card + Who-can-approve list + Company email domains form (paintPolicy),
// and the Google files card (paintGoogleFiles). Refresh re-reads the
// existing /connections read; in demo mode it re-paints the local-demo
// statuses and says so.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";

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

// Theirs' provider readiness list, verbatim (app.js L1169-1177).
const SERVICES = Object.freeze([
  ["Business database", "Tenant-scoped tasks, invoices, approvals and operational records", "workspace_records"],
  ["Anthropic · Gia intelligence", "Secure server-side reasoning endpoint; owner consent is required", "gia_ai"],
  ["Email / inbox", "Read inbox and prepare drafts; OAuth and mailbox sync are not yet implemented", "email_calendar"],
  ["Calendar providers", "Live Google/Microsoft calendar sync is not yet implemented", "email_calendar"],
  ["Private document storage", "S3-compatible private file storage with tenant permissions and malware scanning. It remains disabled until your existing provider and scanner are configured and tested.", "private_file_storage"],
  ["Travel providers", "Trip.com and Duffel supplier access, live fares and price alerts are not verified in this comparison build", "travel_pricing"],
  ["Accounting", "Accountant export is available in Finance today. Live sync with Xero or QuickBooks is not connected.", "accounting"],
  ["Social publishing", "Instagram, Facebook, TikTok, YouTube and LinkedIn publishing are not connected", "social_publishing"],
]);

export function mountConnections(root) {
  root.textContent = "";
  root.classList.add("connections");
  const ctx = { root, connectedKeys: new Set() };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Connections"), el("p", "w6-sub", "A clear view of what is connected to Zintria, what is available in its API and what still needs provider authorisation."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(el("span", "status " + (activeDemo() ? "draft" : "connected"), activeDemo() ? "Local demonstration" : "Secure API connected"));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "w7-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);

  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Integration readiness"), el("div", "card-subtitle", "An account you own is not automatically connected to Zintria. Each provider must be authorised and verified separately."));
  head.appendChild(titles);
  head.appendChild(btn("btn btn-sm", "Refresh status", () => refresh(ctx)));
  card.appendChild(head);
  ctx.rowsHost = el("div", "card-body");
  card.appendChild(ctx.rowsHost);
  root.appendChild(card);

  const note = el("div", "notice section-spacer", "Zintria does not collect provider passwords. Future connections must use official OAuth or service credentials stored in the backend secret manager. Read-only access comes first. Sending, publishing, booking or paying remains behind separate approval and execution controls.");
  root.appendChild(note);

  refresh(ctx, true);
  return ctx;
}

async function refresh(ctx, first = false) {
  if (!activeDemo()) {
    try {
      const j = await req("/connections");
      ctx.connectedKeys = new Set(itemsOf(j).filter((c) => c && c.status !== "revoked").map((c) => String(c.provider || c.key || c.kind || "")));
    } catch { ctx.connectedKeys = new Set(); }
  }
  paintRows(ctx);
  if (!first) ctx.status.textContent = activeDemo()
    ? "Status refreshed. Local demonstration — nothing is connected."
    : "Status refreshed.";
}

function paintRows(ctx) {
  const host = ctx.rowsHost;
  host.textContent = "";
  for (const [name, desc, key] of SERVICES) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, name), el("small", null, desc));
    row.appendChild(copy);
    const connected = !activeDemo() && ctx.connectedKeys.has(key);
    if (key === "accounting") {
      row.appendChild(el("span", "status draft", "Export available · sync not connected"));
      host.appendChild(row);
      continue;
    }
    row.appendChild(el("span", "status " + (connected ? "connected" : "blocked"),
      activeDemo() ? "Not connected in local demo" : connected ? "Available in Zintria" : "Not integrated"));
    host.appendChild(row);
  }
}
