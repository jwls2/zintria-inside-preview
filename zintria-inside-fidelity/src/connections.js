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
import { showFormModal, closeFormModal } from "./modal.js";
import { navigate } from "./router.js";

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
  // WhatsApp Connection Part A (24 Dec 2026, SPEC §4.2 / DESIGN §1.1):
  // description verbatim from the spec; the connect card lives below.
  ["WhatsApp", "Connect your own WhatsApp Business number to receive customer messages in Zintria and reply after approval.", "whatsapp"],
  ["Calendar providers", "Live Google/Microsoft calendar sync is not yet implemented", "email_calendar"],
  ["Private document storage", "S3-compatible private file storage with tenant permissions and malware scanning. It remains disabled until your existing provider and scanner are configured and tested.", "private_file_storage"],
  ["Travel providers", "Trip.com and Duffel supplier access, live fares and price alerts are not verified in this comparison build", "travel_pricing"],
  ["Accounting", "Accountant export is available in Finance today. Live sync with Xero or QuickBooks is not connected.", "accounting"],
  ["GoCardless · Direct Debit", "Your own GoCardless account, so regular customers can pay by Direct Debit. GoCardless pays collections out to your bank account, about 2 working days after each payment is charged.", "gocardless_direct_debit"],
  ["Social publishing", "Instagram, Facebook, TikTok, YouTube and LinkedIn publishing are not connected", "social_publishing"],
  ["Stripe · Card payments", "Your own Stripe account, so customers can pay your invoices by card. Payments go straight into your Stripe account.", "stripe_card_payments"],
]);

export function mountConnections(root) {
  root.textContent = "";
  root.classList.add("connections");
  const ctx = { root, connectedKeys: new Set(), connections: [], catalogueWhatsApp: null };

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

  ctx.ddHost = el("div", "section-spacer");
  root.appendChild(ctx.ddHost);

  ctx.stripeHost = el("div", "section-spacer");
  root.appendChild(ctx.stripeHost);

  // WhatsApp Business card host (DESIGN §2.1): directly below the
  // readiness card, above the closing notice. Painted by
  // paintWhatsAppCard from the catalogue + connection list; stays empty
  // when the catalogue carries no WhatsApp item (State F).
  ctx.waCardHost = el("div");
  root.appendChild(ctx.waCardHost);
  const note = el("div", "notice section-spacer", "Zintria does not collect provider passwords. Future connections must use official OAuth or service credentials stored in the backend secret manager. Read-only access comes first. Sending, publishing, booking or paying remains behind separate approval and execution controls.");
  root.appendChild(note);

  // OAuth return outcomes land in the query string (DESIGN §1.13).
  try {
    const q = new URLSearchParams(window.location.search);
    const ce = q.get("connect_error");
    if (ce === "platform_controlled") {
      ctx.status.textContent = "That Stripe account is already connected to another service, so it can't be connected here as well. You can connect a separate Stripe account for your invoices instead — use Connect Stripe.";
    } else if (ce === "denied") {
      ctx.status.textContent = "The connection wasn't finished on Stripe. Nothing was changed — you can try again whenever you're ready.";
    }
    if (ce) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  } catch { /* no window (tests) */ }
  refresh(ctx, true);
  return ctx;
}

async function refresh(ctx, first = false) {
  // OAuth return outcomes land in the query string (DD build).
  try {
    const q = new URLSearchParams(window.location.search);
    const dd = q.get("dd");
    if (dd === "declined") ctx.status.textContent = "The Direct Debit connection wasn't finished on GoCardless. Nothing was changed — you can try again whenever you're ready.";
    else if (dd === "failed") ctx.status.textContent = "GoCardless couldn't be checked just now. Nothing was changed — use Refresh status on the Direct Debit card to check again.";
    if (dd) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  } catch { /* no window (tests) */ }
  // The connections read now runs in demo mode too: the demo resolver
  // answers it locally (empty), and the WhatsApp card/row states are
  // derived from the same records in every mode (DESIGN §2.1 — state
  // is re-derived from the server on every refresh, never optimistic).
  try {
    const j = await req("/connections");
    ctx.connections = itemsOf(j);
    ctx.connectedKeys = new Set(ctx.connections.filter((c) => c && c.status !== "revoked").map((c) => String(c.provider || c.key || c.kind || "")));
  } catch { ctx.connections = []; ctx.connectedKeys = new Set(); }
  try {
    const cj = await req("/connections/catalogue");
    ctx.catalogueWhatsApp = itemsOf(cj).find((i) => i && i.provider === "whatsapp") || null;
  } catch { ctx.catalogueWhatsApp = null; }
  if (!activeDemo()) {
    try { ctx.dd = await req("/direct-debit"); ctx.ddError = false; }
    catch { ctx.dd = null; ctx.ddError = true; }
    try { ctx.connect = await req("/stripe-connect"); ctx.connectError = false; }
    catch { ctx.connect = null; ctx.connectError = true; }
  }
  paintRows(ctx);
  paintDdCard(ctx);
  paintStripeCard(ctx);
  paintWhatsAppCard(ctx);
  if (!first) ctx.status.textContent = activeDemo()
    ? "Status refreshed. Local demonstration — nothing is connected."
    : "Status refreshed.";
}

function waRecord(ctx) {
  return (ctx.connections || []).find((c) => c && c.provider === "whatsapp" && c.status !== "revoked") || null;
}
// The test version may be offered only where this page is NOT running
// against the production service (DESIGN §2.3). The production inside
// is served from zintria.co.uk; staging/preview hosts are not. The
// server's fake-provider gate is the backstop: if a test connect is
// attempted where the gate is off, the server refuses in plain words
// and the form shows that refusal verbatim (§3.5).
function testVersionOffered() {
  try {
    const h = String(window.location.hostname || "").toLowerCase();
    return h !== "zintria.co.uk" && h !== "www.zintria.co.uk";
  } catch { return false; }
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
    if (key === "stripe_card_payments") {
      const pill = stripePill(ctx);
      row.appendChild(el("span", "status " + pill.cls, pill.text));
      host.appendChild(row);
      continue;
    }
    if (key === "gocardless_direct_debit") {
      const pill = ddPill(ctx);
      row.appendChild(el("span", "status " + pill.cls, pill.text));
      host.appendChild(row);
      continue;
    }
    if (key === "whatsapp") {
      // DESIGN §1.2 pill table (R1–R8). Needs-reconnect outranks the
      // connected states; a record's mode decides the connected wording.
      const rec = waRecord(ctx);
      let pillCls = "status blocked", pillText;
      if (rec && rec.needs_reconnect) { pillCls = "status pending"; pillText = "Needs reconnect"; }
      else if (rec && rec.mode === "test") { pillCls = "status connected"; pillText = "Test version connected — demonstration only"; }
      else if (rec) { pillCls = "status connected"; pillText = "Available in Zintria"; }
      else if (activeDemo()) { pillText = "Not connected in local demo"; }
      else if (ctx.catalogueWhatsApp) { pillText = ctx.catalogueWhatsApp.real_available ? "Not connected" : "Can't be connected yet"; }
      else { pillText = "Not integrated"; }
      row.appendChild(el("span", pillCls, pillText));
      host.appendChild(row);
      continue;
    }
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

// ------------------------------------------------------------ Direct Debit (GoCardless) card
// (Direct Debit build, 24 Dec 2026; RESEARCH.md in the DD build folder.)
// Sibling of the Stripe card, same anatomy and state language. Money
// principle on the card in EVERY state. Bacs timing stated plainly —
// never "instant". No claim about automatic retries: whether GoCardless
// retries a failed collection depends on the business's own GoCardless
// plan, and the per-collection record shows what GoCardless reports.
// No polling: state changes on load, on Refresh status, or after an
// action — never on a timer.
const DD_EXPLAINER = "Your customers set up a Direct Debit mandate on GoCardless's own pages. GoCardless collects each payment and pays it out to your own bank account. Zintria never receives or holds the money, and takes no cut of it.";
const DD_TIMING = "Direct Debit is not instant. With an existing mandate, a collection is charged about 3 working days after it is created and paid out to your bank about 2 working days after the charge date — roughly 5 working days from creating a collection to the money reaching your bank. GoCardless emails your customer at least 3 working days before each payment leaves their account.";
const DD_FEES = "GoCardless's fees are charged on your own GoCardless account and deducted from your payouts by GoCardless — they are GoCardless's prices, not Zintria's.";
const DD_DEMO_KEY = "zintria_demo_gocardless_connect";

function ddDemoOn() {
  const demo = activeDemo();
  if (!demo) return false;
  try {
    const raw = JSON.parse(sessionStorage.getItem(DD_DEMO_KEY) || "{}");
    return !!(raw && raw[demo.code]);
  } catch { return false; }
}
function setDdDemo(on) {
  const demo = activeDemo();
  if (!demo) return;
  try {
    const raw = JSON.parse(sessionStorage.getItem(DD_DEMO_KEY) || "{}");
    raw[demo.code] = on;
    sessionStorage.setItem(DD_DEMO_KEY, JSON.stringify(raw));
  } catch { /* storage blocked */ }
}

function ddView(ctx) {
  if (activeDemo()) return ddDemoOn() ? "demo_connected" : "demo_s0";
  const c = ctx.dd;
  if (ctx.ddJustDisconnected && c && c.onboarding_state === "not_started") return "s6";
  if (ctx.ddError) return "s1_checking";
  if (!c) return "s1_checking";
  if (c.configured === false) return "s8b";
  switch (c.onboarding_state) {
    case "ready": return "s3";
    case "action_needed": return "s5";
    case "deauthorized": return "s7";
    case "in_progress":
      return c.verification_status === "in_review" ? "s4" : "s2";
    default: return "s0";
  }
}
function ddPill(ctx) {
  const v = ddView(ctx);
  const map = {
    demo_s0: ["blocked", "Not connected"],
    demo_connected: ["draft", "Demo simulation"],
    s0: ["blocked", "Not connected"], s6: ["blocked", "Not connected"],
    s1_checking: ["pending", "Checking…"],
    s2: ["pending", "Setup not finished"],
    s3: ["connected", "Connected"],
    s4: ["pending", "Connected — GoCardless is still checking"],
    s5: ["blocked", "Action needed"],
    s7: ["blocked", "Connection lost"],
    s8b: ["draft", "Not available yet"],
  };
  const [cls, text] = map[v] || map.s0;
  return { cls, text };
}

function paintDdCard(ctx) {
  const host = ctx.ddHost;
  if (!host) return;
  host.textContent = "";
  const v = ddView(ctx);
  const pill = ddPill(ctx);
  const subtitles = {
    demo_s0: "Not connected", demo_connected: "Connected (demo simulation)",
    s0: "Not connected", s6: "Disconnected",
    s1_checking: "We're checking your GoCardless account",
    s2: "GoCardless still needs some details from you",
    s3: "Connected — Direct Debit collections are on",
    s4: "Connected, but customers can't be collected from yet",
    s5: "GoCardless needs more details from you",
    s7: "The connection to GoCardless was switched off from GoCardless's side",
    s8b: "Not available yet",
  };
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Direct Debit collections for your invoices"),
    el("div", "card-subtitle", subtitles[v] || subtitles.s0));
  head.appendChild(titles);
  head.appendChild(el("span", "status " + pill.cls, pill.text));
  card.appendChild(head);
  const bodyEl = el("div", "card-body");
  card.appendChild(bodyEl);
  host.appendChild(card);

  if (activeDemo()) bodyEl.appendChild(el("p", "paydemo-banner", "Demo simulation — connecting here doesn't open a real GoCardless account and no real money can move."));
  bodyEl.appendChild(el("p", null, DD_EXPLAINER));
  const actions = el("div", "heading-actions");
  const canManage = true; // the server enforces finance.pay; a refusal is announced via ctx.status

  const startLive = async (initialView) => {
    try {
      const out = await req("/direct-debit/start", { method: "POST", body: { initial_view: initialView } });
      if (out && out.url) window.location.assign(out.url);
    } catch (e) {
      ctx.status.textContent = (e && e.message) || "GoCardless couldn't be opened just now. Nothing was changed — try again.";
    }
  };
  const refreshLive = async () => {
    try {
      ctx.dd = await req("/direct-debit/refresh", { method: "POST" });
      ctx.ddError = false;
      paintRows(ctx); paintDdCard(ctx);
      ctx.status.textContent = "Status refreshed.";
    } catch (e) {
      ctx.status.textContent = (e && e.message) || "GoCardless couldn't be reached just now. Nothing was changed — try again.";
    }
  };
  const openDemoPanel = () => {
    const body = el("div");
    body.appendChild(el("p", null, "In the real product, this button takes you to GoCardless's own website. There, and only there, you confirm your business details and finish GoCardless's checks. Then GoCardless sends you back here."));
    body.appendChild(el("p", null, "In this demo, that step is simulated — nothing leaves Zintria and no details are collected."));
    const cont = btn("btn btn-primary", "Continue — simulate finishing on GoCardless", () => {
      setDdDemo(true); closeFormModal(); paintRows(ctx); paintDdCard(ctx);
      ctx.status.textContent = "Demo: GoCardless connection simulated.";
    });
    const cancel = btn("btn", "Cancel", () => closeFormModal());
    const row = el("div", "heading-actions"); row.append(cont, cancel);
    body.appendChild(row);
    showFormModal("The one step that happens on GoCardless", body);
  };

  switch (v) {
    case "demo_s0": case "s0": case "s6": {
      if (v === "s6") bodyEl.appendChild(el("p", null, "Zintria is disconnected from your GoCardless account. New mandate links and collections are off. Your GoCardless account itself is yours and is still open — disconnecting here does not close or delete it."));
      else bodyEl.appendChild(el("p", null, "Connect your own GoCardless account and you can send customers a Direct Debit mandate link, then collect invoices from Finance. You will need your business details and the bank account your payouts should go to. GoCardless asks for these — Zintria does not collect or store them."));
      actions.appendChild(activeDemo()
        ? btn("btn btn-primary", "Connect GoCardless (demo)", () => openDemoPanel())
        : btn("btn btn-primary", "Connect GoCardless", (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = "Opening GoCardless…"; ctx.status.textContent = "Opening GoCardless in this tab…"; startLive("signup"); }));
      if (!activeDemo()) actions.appendChild(btn("btn", "I already have a GoCardless account", () => startLive("login")));
      bodyEl.appendChild(actions);
      if (!activeDemo()) bodyEl.appendChild(el("p", null, "Connecting takes you to GoCardless's website to finish. Everything else — your invoices, mandates and collection records — stays here in Zintria."));
      break;
    }
    case "demo_connected": {
      bodyEl.appendChild(el("p", null, "This is a simulation with sample money. In the real product this connects your own GoCardless account."));
      const disc = btn("btn btn-danger", "Disconnect", () => {
        if (disc.dataset.sure) { setDdDemo(false); ctx.ddJustDisconnected = true; paintRows(ctx); paintDdCard(ctx); ctx.status.textContent = "Disconnected (demo)."; }
        else { disc.dataset.sure = "1"; disc.textContent = "Press again to disconnect"; }
      });
      actions.appendChild(disc); bodyEl.appendChild(actions);
      break;
    }
    case "s1_checking": {
      bodyEl.appendChild(el("p", null, "You've come back from GoCardless, but we couldn't check your account just now. Nothing is lost — use Refresh status to check again."));
      actions.appendChild(btn("btn btn-sm", "Refresh status", () => refreshLive()));
      bodyEl.appendChild(actions);
      break;
    }
    case "s2": {
      bodyEl.appendChild(el("p", null, "Your GoCardless account has been started, but GoCardless still needs some details before you can collect by Direct Debit. Mandate links can't be sent until this is finished."));
      actions.appendChild(btn("btn btn-primary", "Continue setup on GoCardless", () => startLive("login")));
      bodyEl.appendChild(actions);
      break;
    }
    case "s4": {
      bodyEl.appendChild(el("p", null, "Your GoCardless account is connected, but GoCardless hasn't finished checking your details, so collections can't start yet. This is GoCardless's check, not something Zintria can speed up. Zintria checks the status once each time you open this page — so come back and open this page to see whether GoCardless has finished — or press Refresh status below to check right now. If GoCardless needs more from you, this card will say so."));
      actions.appendChild(btn("btn btn-sm", "Refresh status", () => refreshLive()));
      bodyEl.appendChild(actions);
      break;
    }
    case "s5": {
      bodyEl.appendChild(el("p", null, "GoCardless needs more details before Direct Debit collections can continue. Until this is sorted, mandate links and collections are paused. Collections you've already received are unaffected — they are in your bank account via GoCardless."));
      if (ctx.dd && ctx.dd.verify_url) {
        const a = el("a", "btn btn-primary", "Continue on GoCardless");
        a.href = ctx.dd.verify_url; a.target = "_blank"; a.rel = "noopener";
        actions.appendChild(a);
      } else {
        actions.appendChild(btn("btn btn-primary", "Continue on GoCardless", () => startLive("login")));
      }
      bodyEl.appendChild(actions);
      break;
    }
    case "s3": {
      const c = ctx.dd || {};
      const facts = el("div");
      const acct = el("div", "settings-row"); const ac = el("div");
      ac.append(el("b", null, "Account"), el("small", null, "Your GoCardless account" + (c.organisation_masked ? ", ending " + c.organisation_masked : "")));
      acct.appendChild(ac); facts.appendChild(acct);
      const pay = el("div", "settings-row"); const pc = el("div");
      pc.append(el("b", null, "Collections"), el("small", null, "Customers with an active mandate can be collected from Finance. GoCardless pays out to your bank account on its normal Direct Debit cycle."));
      pay.appendChild(pc); facts.appendChild(pay);
      bodyEl.appendChild(facts);
      const disc = btn("btn btn-danger", "Disconnect", async () => {
        if (!disc.dataset.sure) { disc.dataset.sure = "1"; disc.textContent = "Press again to disconnect"; return; }
        try {
          ctx.dd = await req("/direct-debit/disconnect", { method: "POST" });
          ctx.ddJustDisconnected = true;
          paintRows(ctx); paintDdCard(ctx);
          ctx.status.textContent = "Disconnected. Mandate links and collections no longer work. Your GoCardless account itself is still open.";
        } catch (e) { ctx.status.textContent = (e && e.message) || FALLBACK_MSG; }
      });
      actions.appendChild(disc); bodyEl.appendChild(actions);
      break;
    }
    case "s7": {
      bodyEl.appendChild(el("p", null, "GoCardless has told us this account is no longer connected to Zintria — this can happen if the connection was removed in your GoCardless settings. Mandate links and collections no longer work. Reconnect to switch Direct Debit back on. Your GoCardless account and any money already paid out to you are unaffected."));
      actions.appendChild(btn("btn btn-primary", "Reconnect GoCardless", () => startLive("login")));
      bodyEl.appendChild(actions);
      break;
    }
    case "s8b": {
      bodyEl.appendChild(el("p", null, "Direct Debit isn't switched on for Zintria yet. There's nothing you need to do — this is on our side, not yours."));
      break;
    }
    default: break;
  }
  bodyEl.appendChild(el("p", null, DD_TIMING));
  bodyEl.appendChild(el("p", null, DD_FEES));
}

// ------------------------------------------------------------ Stripe card payments card
// (Invoice card payments build, 24 Dec 2026; SPEC §2.6, DESIGN §1.)
// States S0-S8 with the design's exact copy. The money principle line is on
// the card in EVERY state. No polling: state changes on load, on Refresh
// status, or after an action — never on a timer.
const EXPLAINER = "Customers pay by card on a payment page in your business's name. The money goes straight into your own Stripe account. Zintria never receives or holds it, and takes no cut of it.";
const LIMITS = "Card payments only. Zintria never sees or stores your customers' card details — those are entered on Stripe's own pages.";
const DEMO_CONNECT_KEY = "zintria_demo_stripe_connect";

function demoConnectOn() {
  const demo = activeDemo();
  if (!demo) return false;
  try {
    const raw = JSON.parse(sessionStorage.getItem(DEMO_CONNECT_KEY) || "{}");
    return !!(raw && raw[demo.code]);
  } catch { return false; }
}
function setDemoConnect(on) {
  const demo = activeDemo();
  if (!demo) return;
  try {
    const raw = JSON.parse(sessionStorage.getItem(DEMO_CONNECT_KEY) || "{}");
    raw[demo.code] = on;
    sessionStorage.setItem(DEMO_CONNECT_KEY, JSON.stringify(raw));
  } catch { /* storage blocked */ }
}

// Maps the server's stored state onto the design's S-states.
function connectView(ctx) {
  if (activeDemo()) return demoConnectOn() ? "demo_connected" : "demo_s0";
  const c = ctx.connect;
  if (ctx.justDisconnected && c && !c.connected) return "s6";
  if (ctx.connectError) return "s1_checking";
  if (!c) return "s1_checking";
  if (c.configured === false) return "s8b";
  switch (c.onboarding_state) {
    case "ready": return "s3";
    case "action_needed": case "disabled": return "s5";
    case "deauthorized": return "s7";
    case "in_progress": return c.details_submitted ? "s4" : "s2";
    default: return c.connected ? "s2" : "s0";
  }
}
function stripePill(ctx) {
  const v = connectView(ctx);
  const map = {
    demo_s0: ["blocked", "Not connected"],
    demo_connected: ["draft", "Demo simulation"],
    s0: ["blocked", "Not connected"], s6: ["blocked", "Not connected"],
    s1_checking: ["pending", "Checking…"],
    s2: ["pending", "Setup not finished"],
    s3: ["connected", "Connected"],
    s4: ["pending", "Connected — Stripe is still checking"],
    s5: ["blocked", "Action needed"],
    s7: ["blocked", "Connection lost"],
    s8b: ["draft", "Not available yet"],
  };
  const [cls, text] = map[v] || map.s0;
  return { cls, text };
}
// Plain-words requirements only — never a raw Stripe requirement key.
function plainRequirements(c) {
  const due = (c && c.requirements && c.requirements.currently_due) || [];
  const words = [];
  for (const k of due) {
    const key = String(k);
    if (key.includes("bank_account") || key.includes("external_account")) words.push("your payout bank account");
    else if (key.includes("id_number") || key.includes("verification") || key.includes("ssn")) words.push("identity verification");
    else if (key.includes("tos")) words.push("accepting Stripe's terms");
    else if (key.includes("address")) words.push("your business address");
    else if (key.includes("tax_id")) words.push("your tax details");
    else if (key.includes("name")) words.push("your business name");
  }
  return [...new Set(words)];
}
function requirementsBlock(c) {
  const words = plainRequirements(c);
  if (!words.length) return null;
  const host = el("div");
  host.appendChild(el("p", null, "Stripe is still waiting for:"));
  const ul = el("ul");
  for (const w of words) ul.appendChild(el("li", null, w));
  host.appendChild(ul);
  return host;
}

function paintStripeCard(ctx) {
  const host = ctx.stripeHost;
  if (!host) return;
  host.textContent = "";
  const view = connectView(ctx);
  const c = ctx.connect || {};
  const pill = stripePill(ctx);
  const subtitles = {
    demo_s0: "Not connected", demo_connected: "Connected (demo simulation)",
    s0: "Not connected", s1_checking: "We're checking your Stripe account",
    s2: "Stripe still needs some details from you",
    s3: "Connected — card payments are on",
    s4: "Connected, but customers can't pay by card yet",
    s5: "Stripe needs more details from you",
    s6: "Disconnected",
    s7: "The connection to Stripe was switched off from Stripe's side",
    s8b: "Not available yet",
  };
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Card payments for your invoices"),
    el("div", "card-subtitle", subtitles[view] || subtitles.s0));
  head.append(titles, el("span", "status " + pill.cls, pill.text));
  card.appendChild(head);
  const bodyEl = el("div", "card-body");
  card.appendChild(bodyEl);
  host.appendChild(card);

  const canManage = activeDemo() || !c || c.can_manage_payments !== false;
  const noPerm = () => bodyEl.appendChild(el("p", null, "Only someone with finance payment permission can change this."));
  const actions = el("div", "heading-actions");
  const explainer = () => bodyEl.appendChild(el("p", null, EXPLAINER));
  const limits = () => bodyEl.appendChild(el("small", "fin-cardpay-note", LIMITS));

  if (activeDemo()) bodyEl.appendChild(el("p", "paydemo-banner", "Demo simulation — connecting here doesn't open a real Stripe account and no real money can move."));
  explainer();

  const startLive = async (oauth) => {
    const b = document.activeElement;
    try {
      if (b) { b.disabled = true; b.textContent = "Opening Stripe…"; }
      ctx.status.textContent = "Opening Stripe in this tab…";
      const out = oauth
        ? await req("/stripe-connect/oauth/start")
        : await req("/stripe-connect/start", { method: "POST" });
      if (out && out.url) window.location.href = out.url;
    } catch {
      ctx.status.textContent = "Stripe couldn't be opened just now. Nothing was changed — try again.";
      paintStripeCard(ctx);
    }
  };
  const openDemoPanel = (oauth) => {
    const body = el("div");
    body.appendChild(el("p", null, oauth
      ? "In the real product, this button takes you to Stripe to sign in and approve the connection."
      : "In the real product, this button takes you to Stripe's own website. There, and only there, you confirm your business details and add your bank account and ID. Then Stripe sends you back here."));
    body.appendChild(el("p", null, "In this demo, that step is simulated — nothing leaves Zintria and no details are collected."));
    const acts = el("div", "heading-actions");
    acts.append(
      btn("btn btn-primary", "Continue — simulate finishing on Stripe", () => {
        setDemoConnect(true);
        closeFormModal();
        ctx.status.textContent = "Demo: Stripe connection simulated.";
        paintRows(ctx); paintStripeCard(ctx);
      }),
      btn("btn", "Cancel", () => closeFormModal()),
    );
    body.appendChild(acts);
    showFormModal("The one step that happens on Stripe", body);
  };
  const disconnectBtn = () => {
    const b = btn("btn btn-danger", "Disconnect", async () => {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to disconnect"; return; }
      if (activeDemo()) {
        setDemoConnect(false);
        ctx.status.textContent = "Disconnected. Pay links no longer work. Your Stripe account itself is still open.";
        paintRows(ctx); paintStripeCard(ctx);
        return;
      }
      try {
        await req("/stripe-connect/disconnect", { method: "POST" });
        ctx.justDisconnected = true;
        ctx.status.textContent = "Disconnected. Pay links no longer work. Your Stripe account itself is still open.";
        await refresh(ctx);
      } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
    });
    return b;
  };
  const dashboardBtn = () => {
    // No fallback URL: if the state payload carries no account-scoped
    // dashboard_url, the button is not rendered at all — a link to the
    // generic Stripe Dashboard would not open this business's account
    // (tester observation fix).
    if (!c || !c.dashboard_url) return null;
    const a = el("a", "btn", "Open Stripe Dashboard");
    a.href = c.dashboard_url;
    a.target = "_blank"; a.rel = "noopener";
    return a;
  };
  const appendDashboard = (parent) => {
    const b = dashboardBtn();
    if (b) parent.appendChild(b);
  };
  const refreshBtn = () => btn("btn btn-sm", "Refresh status", async () => { await refresh(ctx); ctx.status.textContent = "Status refreshed."; });
  const connectButtons = () => {
    if (activeDemo()) {
      actions.append(
        btn("btn btn-primary", "Connect Stripe", () => openDemoPanel(false)),
        btn("btn", "I already have a Stripe account", () => openDemoPanel(true)),
      );
    } else {
      actions.append(
        btn("btn btn-primary", "Connect Stripe", () => startLive(false)),
        btn("btn", "I already have a Stripe account", () => startLive(true)),
      );
      bodyEl.appendChild(el("small", "fin-cardpay-note", "Connecting takes you to Stripe's website to finish. Everything else — your invoices, the pay links and the records — stays here in Zintria."));
    }
    bodyEl.appendChild(actions);
  };

  switch (view) {
    case "s6": {
      bodyEl.appendChild(el("p", null, "Zintria is disconnected from your Stripe account. Invoices no longer include a pay-by-card link, and links already sent no longer work."));
      bodyEl.appendChild(el("p", null, "Your Stripe account itself is yours and is still open — disconnecting here does not close or delete it."));
      if (canManage) connectButtons(); else noPerm();
      break;
    }
    case "demo_s0": case "s0": {
      bodyEl.appendChild(el("p", null, "Connect your own Stripe account and every invoice you send can include a pay-by-card link. Chase messages from Gia include the same link."));
      bodyEl.appendChild(el("p", null, "You will need: your business details, the details of the person who owns the business, and the bank account your payouts should go to. Stripe asks for these — Zintria does not collect or store them."));
      if (canManage) connectButtons(); else noPerm();
      break;
    }
    case "s1_checking": {
      bodyEl.appendChild(el("p", null, "You've come back from Stripe, but we couldn't check your account just now. Nothing is lost — use Refresh status to check again."));
      actions.appendChild(refreshBtn());
      bodyEl.appendChild(actions);
      break;
    }
    case "s2": {
      bodyEl.appendChild(el("p", null, "Your Stripe account has been started, but Stripe still needs some details before customers can pay you by card. Invoices won't include a pay-by-card link until this is finished."));
      const rb = requirementsBlock(c); if (rb) bodyEl.appendChild(rb);
      if (canManage) {
        actions.appendChild(activeDemo()
          ? btn("btn btn-primary", "Continue setup on Stripe", () => openDemoPanel(false))
          : btn("btn btn-primary", "Continue setup on Stripe", () => startLive(false)));
        bodyEl.appendChild(actions);
      } else noPerm();
      break;
    }
    case "demo_connected": case "s3": {
      const facts = el("div");
      const acct = el("div", "settings-row");
      const ac = el("div");
      ac.append(el("b", null, "Account"), el("small", null, activeDemo() ? "Sample Stripe account (demo)" : "Your Stripe account, ending " + (c.account_id_masked || "••••")));
      acct.appendChild(ac);
      const pay = el("div", "settings-row");
      const pc = el("div");
      pc.append(el("b", null, "Payments"), el("small", null, "Customers can pay your invoices by card. Payments go straight into this account."));
      pay.appendChild(pc);
      const po = el("div", "settings-row");
      const poc = el("div");
      poc.append(el("b", null, "Payouts"), el("small", null, (c.payouts_enabled || activeDemo())
        ? "Stripe pays out to your bank account on Stripe's normal schedule."
        : "Stripe hasn't switched payouts on yet — see your Stripe Dashboard."));
      po.appendChild(poc);
      facts.append(acct, pay, po);
      bodyEl.appendChild(facts);
      if (activeDemo()) bodyEl.appendChild(el("p", null, "This is a simulation with sample money. In the real product this connects your own Stripe account."));
      if (canManage) {
        if (!activeDemo()) appendDashboard(actions);
        actions.appendChild(disconnectBtn());
        bodyEl.appendChild(actions);
      } else noPerm();
      bodyEl.appendChild(el("small", "fin-cardpay-note", "Refunds, disputes and payout settings are handled in your Stripe Dashboard."));
      break;
    }
    case "s4": {
      bodyEl.appendChild(el("p", null, "Your Stripe account is connected, but Stripe hasn't finished checking your details, so customers can't pay by card yet. This is Stripe's check, not something Zintria can speed up."));
      bodyEl.appendChild(el("p", null, "When Stripe finishes, card payments switch on by themselves — you don't need to do anything else here. If Stripe needs more from you, this card will say so."));
      // Same permission treatment as every other state (DESIGN §1.0):
      // without finance.pay the action buttons are replaced by the
      // permission line — Refresh status is a finance.pay endpoint and
      // would only fail (tester observation fix; the ungated state was
      // S4, S5 was already gated).
      if (canManage) {
        appendDashboard(actions);
        actions.appendChild(refreshBtn());
        bodyEl.appendChild(actions);
      } else noPerm();
      break;
    }
    case "s5": {
      bodyEl.appendChild(el("p", null, "Stripe needs more details before card payments can continue. Until this is sorted, invoices won't include a working pay-by-card link."));
      bodyEl.appendChild(el("p", null, "Payments you've already received are unaffected — they are in your Stripe account."));
      const rb = requirementsBlock(c); if (rb) bodyEl.appendChild(rb);
      if (canManage) {
        actions.appendChild(
          activeDemo() ? btn("btn btn-primary", "Continue on Stripe", () => openDemoPanel(false))
                       : btn("btn btn-primary", "Continue on Stripe", () => startLive(false)));
        appendDashboard(actions);
        bodyEl.appendChild(actions);
      } else noPerm();
      break;
    }
    case "s7": {
      bodyEl.appendChild(el("p", null, "Stripe has told us this account is no longer connected to Zintria — this can happen if the connection was removed in your Stripe settings. Invoices no longer include a working pay-by-card link."));
      bodyEl.appendChild(el("p", null, "Reconnect to switch card payments back on. Your Stripe account and any payments already in it are unaffected."));
      if (canManage) {
        actions.appendChild(activeDemo()
          ? btn("btn btn-primary", "Reconnect Stripe", () => openDemoPanel(true))
          : btn("btn btn-primary", "Reconnect Stripe", () => startLive(true)));
        bodyEl.appendChild(actions);
      } else noPerm();
      break;
    }
    case "s8b": {
      bodyEl.appendChild(el("p", null, "Card payments aren't switched on for Zintria yet. There's nothing you need to do — this is on our side, not yours."));
      break;
    }
    default: break;
  }
  limits();
}
// ------------------------------------------------------------ WhatsApp
// Business card (DESIGN §2). All customer-facing strings are from
// DESIGN §11; server messages are shown verbatim via serverMsg/req.
function paintWhatsAppCard(ctx) {
  const host = ctx.waCardHost;
  host.textContent = "";
  const item = ctx.catalogueWhatsApp;
  if (!item) return; // State F — catalogue unavailable: no card at all.
  const rec = waRecord(ctx);
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "WhatsApp Business"), el("div", "card-subtitle", "Your own number, under your own Meta account."));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  host.appendChild(card);

  if (rec && rec.needs_reconnect) { paintWaNeedsReconnect(ctx, body, rec); return; }
  if (rec) { paintWaConnected(ctx, body, item, rec); return; }
  if (!item.real_available && !activeDemo()) { paintWaCantConnect(ctx, body, item); return; }
  paintWaConnectable(ctx, body, item);
}

function waTestButton(ctx, cls) {
  return btn(cls, "Connect the test version", (ev) => openWhatsAppForm(ctx, "test", ev.currentTarget));
}

function paintWaConnectable(ctx, body, item) {
  body.appendChild(el("p", null, "Connect your own WhatsApp Business number so customer WhatsApp messages arrive in your Zintria Inbox, and replies you approve can be sent back. The number and the Meta account are yours — Zintria never uses its own number or its own Meta account for your messages."));
  const list = el("div");
  list.append(
    el("p", null, "Receive customer WhatsApp messages in the Inbox."),
    el("p", null, "Reply after approval — nothing is sent until someone approves it in Approvals."),
  );
  body.appendChild(list);
  body.appendChild(el("p", null, "You can reply with a typed message only within 24 hours of the customer's last message. After that, only a template WhatsApp has approved can be sent."));
  const cost = el("p", "helper-text");
  cost.append(document.createTextNode("Meta charges for WhatsApp messages on your own Meta account — see "));
  const link = el("a", null, "Meta's pricing page");
  link.href = "https://developers.facebook.com/docs/whatsapp/pricing";
  link.target = "_blank"; link.rel = "noopener";
  cost.append(link, document.createTextNode(" for current rates."));
  body.appendChild(cost);
  const acts = el("div", "heading-actions");
  const showReal = !activeDemo() && item.real_available;
  if (showReal) acts.appendChild(btn("btn btn-primary", "Connect WhatsApp", (ev) => openWhatsAppForm(ctx, "real", ev.currentTarget)));
  if (testVersionOffered()) acts.appendChild(waTestButton(ctx, showReal ? "btn btn-quiet" : "btn btn-primary"));
  body.appendChild(acts);
}

function paintWaCantConnect(ctx, body, item) {
  // State B: no Connect button, no form — the server's own setup
  // message verbatim in a notice, plus the one designer line.
  if (item.real_setup_message) body.appendChild(el("div", "notice", item.real_setup_message));
  body.appendChild(el("p", "helper-text", "WhatsApp will appear here as connectable as soon as the service is ready for it. Nothing is connected in the meantime."));
  if (testVersionOffered()) {
    body.appendChild(el("p", "helper-text", "You can practise with the test version meanwhile — it uses made-up data and sends nothing to WhatsApp."));
    const acts = el("div", "heading-actions");
    acts.appendChild(waTestButton(ctx, "btn btn-quiet"));
    body.appendChild(acts);
  }
}

function waScopeWords(item, rec) {
  const plain = {};
  for (const s of (item && item.scopes) || []) plain[s.key] = s.plain;
  const fallback = { "wa.read": "Receive customer messages", "wa.send": "Reply to customers after you approve" };
  return (rec.scopes || []).map((k) => plain[k] || fallback[k]).filter(Boolean);
}

function paintWaConnected(ctx, body, item, rec) {
  const isTest = rec.mode === "test";
  const row = el("div", "settings-row");
  const copy = el("div");
  copy.appendChild(el("b", null, isTest ? "Test version connected — demonstration only" : "Connected"));
  row.append(copy, el("span", "status connected", isTest ? "Test version connected — demonstration only" : "Available in Zintria"));
  body.appendChild(row);
  if (isTest) body.appendChild(el("div", "notice", "This is the test version. It uses made-up customers and messages, and nothing is sent to or received from real WhatsApp."));
  // Detail values come from the server record exactly as sent; a line
  // whose value the server did not send is omitted, never derived.
  const verified = rec.organisation || rec.verified_name || (rec.meta && rec.meta.verified_name) || "";
  if (rec.account) body.appendChild(el("p", "helper-text", "Number: " + rec.account));
  if (verified) body.appendChild(el("p", "helper-text", "Account: " + verified));
  body.appendChild(el("p", "helper-text", "Mode: " + (isTest ? "Test version — demonstration only" : "Real account")));
  const words = waScopeWords(item, rec);
  if (words.length) body.appendChild(el("p", "helper-text", "Zintria can: " + words.join(" · ")));
  const acts = el("div", "heading-actions");
  acts.append(
    btn("btn btn-sm", "Open Inbox", () => navigate("messages")),
    btn("btn btn-sm btn-danger", "Disconnect", (ev) => openWaDisconnect(ctx, rec, ev.currentTarget)),
  );
  body.appendChild(acts);
}

function paintWaNeedsReconnect(ctx, body, rec) {
  const row = el("div", "settings-row");
  const copy = el("div");
  copy.appendChild(el("b", null, "WhatsApp"));
  row.append(copy, el("span", "status pending", "Needs reconnect"));
  body.appendChild(row);
  body.appendChild(el("p", null, "This connection has stopped working. Connect again to fix it."));
  const acts = el("div", "heading-actions");
  acts.append(
    btn("btn btn-primary", "Connect again", (ev) => openWhatsAppForm(ctx, rec.mode === "test" ? "test" : "real", ev.currentTarget)),
    btn("btn btn-sm btn-quiet", "Disconnect", (ev) => openWaDisconnect(ctx, rec, ev.currentTarget)),
  );
  body.appendChild(acts);
}

// ------------------------------------------------------------ connect
// form (DESIGN §3). Secrets are write-only: password inputs, read once
// at submit, cleared on every close path, never logged or stored.
function openWhatsAppForm(ctx, mode, opener) {
  const item = ctx.catalogueWhatsApp;
  const wrap = el("div");
  wrap.appendChild(el("div", "notice", mode === "test"
    ? "Test version — practice data only. Nothing is sent to WhatsApp, and no real messages will arrive."
    : "Your real WhatsApp Business account. The details below come from your own Meta business account, for your own number."));

  const mkField = (id, labelText, input) => {
    const f = el("div", "field");
    const lab = el("label", null, labelText);
    lab.htmlFor = id;
    input.id = id;
    f.append(lab, input);
    return f;
  };
  const secretInput = () => { const i = el("input"); i.type = "password"; i.setAttribute("autocomplete", "off"); i.setAttribute("spellcheck", "false"); return i; };
  const idInput = () => { const i = el("input"); i.type = "text"; i.setAttribute("autocomplete", "off"); i.setAttribute("inputmode", "numeric"); return i; };
  const tokenIn = secretInput();
  const phoneIn = idInput();
  const wabaIn = idInput();
  const secretIn = secretInput();
  wrap.appendChild(mkField("wa-token", "System-user token", tokenIn));
  const phoneField = mkField("wa-phone-id", "Phone number ID", phoneIn);
  wrap.appendChild(phoneField);
  wrap.appendChild(el("p", "helper-text", "IDs, not the number itself — you'll find both IDs in your Meta app's WhatsApp API Setup page."));
  wrap.appendChild(mkField("wa-waba-id", "WhatsApp Business account ID (WABA ID)", wabaIn));
  wrap.appendChild(mkField("wa-app-secret", "App secret", secretIn));

  const scopeBox = el("div", "field");
  scopeBox.appendChild(el("label", null, "Zintria can:"));
  const boxes = [];
  for (const s of (item && item.scopes) || []) {
    const lab = el("label");
    const box = el("input");
    box.type = "checkbox";
    box.checked = s.default !== false;
    box.dataset.key = s.key;
    lab.append(box, document.createTextNode(" " + (s.plain || s.key)));
    scopeBox.appendChild(lab);
    boxes.push(box);
  }
  wrap.appendChild(scopeBox);
  wrap.appendChild(el("p", "helper-text", mode === "test"
    ? "Use the test details shown in the demo guide — the test version accepts only its own practice values."
    : "These come from your own Meta business account. Zintria never sees your Meta password."));

  const status = el("p", "w7-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const cancel = btn("btn", "Cancel", () => closeFormModal());
  const submitLabel = mode === "test" ? "Connect test version" : "Connect";
  const submit = btn("btn btn-primary", submitLabel);
  const carry = btn("btn btn-quiet", "Carry on without it", () => closeFormModal());
  carry.hidden = true;
  acts.append(cancel, carry, submit);
  wrap.append(acts, status);

  let connecting = false;
  const clearSecrets = () => { tokenIn.value = ""; secretIn.value = ""; };
  submit.addEventListener("click", async () => {
    if (connecting) return;
    const checks = [
      [tokenIn, "Enter the system-user token."],
      [phoneIn, "Enter the phone number ID."],
      [wabaIn, "Enter the WhatsApp Business account ID."],
      [secretIn, "Enter the app secret."],
    ];
    for (const [input, msg] of checks) {
      if (!input.value.trim()) { status.textContent = msg; input.focus(); return; }
    }
    const scopes = boxes.filter((b) => b.checked).map((b) => b.dataset.key);
    if (!scopes.length) { status.textContent = "Tick at least one thing Zintria can do."; return; }
    connecting = true;
    submit.disabled = true; cancel.disabled = true; carry.disabled = true;
    submit.textContent = "Connecting…";
    try {
      await req("/connections/whatsapp", {
        method: "POST",
        body: { mode, scopes, token: tokenIn.value, phone_number_id: phoneIn.value.trim(), waba_id: wabaIn.value.trim(), app_secret: secretIn.value },
      });
      connecting = false;
      clearSecrets();
      closeFormModal();
      await refresh(ctx);
      ctx.status.textContent = mode === "test"
        ? "WhatsApp test version connected. Demonstration only — no real messages will arrive."
        : "WhatsApp connected.";
    } catch (err) {
      connecting = false;
      submit.disabled = false; cancel.disabled = false; carry.disabled = false;
      submit.textContent = submitLabel;
      status.textContent = (err && err.serverText) || FALLBACK_MSG;
      clearSecrets();
      const code = err && err.data && err.data.code;
      if (code === "real_locked" || code === "planned" || code === "test_connections_unavailable") carry.hidden = false;
      tokenIn.focus();
    }
  });

  showFormModal(mode === "test" ? "Connect the WhatsApp test version" : "Connect WhatsApp", wrap, {
    guardClose: () => connecting,
    onClose: () => { clearSecrets(); if (opener) opener.focus(); },
  });
}

// ------------------------------------------------------------ disconnect
// confirm (DESIGN §2.7).
function openWaDisconnect(ctx, rec, opener) {
  const body = el("div");
  body.appendChild(el("p", "helper-text", "Customer WhatsApp messages will stop arriving in the Inbox, and replies can't be sent. Messages already in the Inbox stay there."));
  if (rec.mode === "test") body.appendChild(el("p", "helper-text", "This disconnects the test version only."));
  const status = el("p", "w7-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const keep = btn("btn", "Keep it", () => closeFormModal());
  const yes = btn("btn btn-danger", "Yes, disconnect", async () => {
    keep.disabled = true; yes.disabled = true;
    try {
      await req("/connections/" + encodeURIComponent(rec.id) + "/disconnect", { method: "POST", body: {} });
      closeFormModal();
      await refresh(ctx);
      ctx.status.textContent = "WhatsApp disconnected.";
    } catch (err) {
      status.textContent = (err && err.serverText) || FALLBACK_MSG;
      keep.disabled = false; yes.disabled = false;
    }
  });
  acts.append(keep, yes);
  body.append(acts, status);
  showFormModal("Disconnect WhatsApp", body, { onClose: () => { if (opener) opener.focus(); } });}
