// travel.js — Travel (GAP-CLOSING B3, 23 Dec 2026; search restored
// 24 Dec 2026 on Julie's ruling — see SEARCH RESTORED below).
// Built to the comparison build's renderTravel (theirs app.js L749-760):
// page head "Travel" + "＋ New travel request", ONE "Travel requests" card
// whose rows carry destination · purpose · dates · budget cap · status with
// Edit / Watch price drop / Delete, and the demo provider note. Data comes
// through the existing pipeline reads (/travel/requests, falling back to
// /travel); in a demo session, creates/edits/deletes/price-watch act on the
// page's local copy, exactly as theirs' local demo acts on its own state.
// SEARCH RESTORED (Julie's ruling, 24 Dec 2026, from the preview: "Put
// the hotel and train options back on our Travel page"): the pre-rebuild
// page's Flights/Hotels/Trains search — deleted on 23 Dec to match
// theirs, which has no search — is back alongside the requests card, a
// deliberate ruled exception. The implementation is ADAPTED from the
// pre-rebuild page (zintria-staging/swap-tree/apps/web/src/travel.js)
// onto this build's component language: flight search POSTs
// /travel/search (Duffel offers + the response's partner cards and
// catalogue), Select opens the backend's booking gate (POST
// /travel/book — booking stays OFF, Gate B untouched, the gate's own
// message is what paints), hotels build the Trip.com affiliate link
// from the partners catalogue (the search response's, or the shipped
// travel-partners.json the live page always read), trains POST
// /travel/trains/search (National Rail Darwin times; information
// only — Zintria never sells train tickets). In a demo session nothing
// live is called: searches paint clearly-labelled SAMPLE results.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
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
// Demo travel requests persist locally (Phase 17 port of production
// 899a0d3, finance-extra.js demoLoad/demoSave pattern): without a store
// a request created in the demo vanished on the next loadTravel — and a
// delete could not be told apart from that loss. Build-lineage
// adaptation: this lineage's demo resolver DOES serve seeded sample
// requests, so the first demo load seeds the store from the resolver's
// items (see loadTravel) instead of starting empty; after that the
// store is the demo truth. Real workspaces never touch this store.
function demoTravelKey() { const d = activeDemo(); return "zintria-travel-" + (d ? d.code : "live") + "-requests"; }
function demoTravelLoad() {
  try { const v = JSON.parse(localStorage.getItem(demoTravelKey()) || "null"); return Array.isArray(v) ? v : null; } catch { return null; }
}
function demoTravelSave(items) { try { localStorage.setItem(demoTravelKey(), JSON.stringify(items)); } catch { /* session only */ } }

function fmtMoney(pounds) {
  const n = Number(pounds);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n) : "";
}
// Row mapping: accept theirs' shape (budgetPence, priceWatch) and a plain
// shape (budget in pounds, price_watch flag) alike.
function budgetOf(t) {
  if (t.budgetPence != null) return Number(t.budgetPence) / 100;
  if (t.budget_minor != null) return Number(t.budget_minor) / 100;
  if (t.budget != null) return Number(t.budget);
  if (t.budget_cap != null) return Number(t.budget_cap);
  return null;
}
function watching(t) { return (t.priceWatch && t.priceWatch.enabled === true) || t.price_watch === true || (t.data && t.data.price_watch && t.data.price_watch.enabled === true); }
function datesOf(t) { return t.dates || t.date_range || ((t.starts_on || t.start_date || "") + (t.ends_on || t.end_date ? " – " + (t.ends_on || t.end_date) : "")); }

export function mountTravel(root) {
  root.textContent = "";
  root.classList.add("travel");
  const ctx = { root, items: [], stale: true, onSection: true, mode: "flights", partners: [], watches: [], lastSearch: null };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Travel"), el("p", "w6-sub", "Prepare trips, save price-alert preferences and review options. Booking and payment are never automatic."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ New travel request", () => openTravelForm(ctx, null)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);

  buildSearchCard(ctx);
  root.appendChild(ctx.searchCard);

  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Travel requests"), el("div", "card-subtitle", activeDemo() ? "Sample requests" : "Workspace travel requests"));
  head.appendChild(titles);
  card.appendChild(head);
  ctx.listHost = el("div", "card-body");
  card.appendChild(ctx.listHost);
  root.appendChild(card);

  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);

  const note = el("div", "notice section-spacer",
    (activeDemo()
      ? "Demo mode: searches show sample results only — nothing live is called — and price-alert preferences are saved only in this browser."
      : "Flight search runs through Duffel and Trip.com, hotel search opens Trip.com, and train times come from National Rail. You book and pay on the partner's site: Zintria never books travel or takes travel payments, and booking is never automatic.")
    + " A saved alert is a preference only; it does not mean a fare is being monitored or that a notification will be sent.");
  root.appendChild(note);

  onNavigate(() => {
    const here = currentSection() === "travel";
    if (here && !ctx.onSection) { ctx.stale = false; consumeDirty("travel"); loadTravel(ctx); }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "travel";
  loadTravel(ctx);
  if (!activeDemo()) { loadPartners(ctx); loadWatches(ctx); }
  return ctx;
}

async function loadTravel(ctx) {
  if (activeDemo()) {
    const stored = demoTravelLoad();
    if (stored) { ctx.items = stored; ctx.status.textContent = ""; paintList(ctx); return; }
    try {
      const j = await req("/travel/requests");
      ctx.items = itemsOf(j);
      demoTravelSave(ctx.items);
      ctx.status.textContent = "";
    } catch (err) {
      ctx.items = [];
      ctx.status.textContent = err.message || FALLBACK_MSG;
    }
    paintList(ctx);
    return;
  }
  try {
    let j = await req("/travel/requests");
    let items = itemsOf(j);
    if (!items.length) { j = await req("/travel"); items = itemsOf(j); }
    ctx.items = items;
    ctx.status.textContent = "";
  } catch (err) {
    ctx.items = [];
    ctx.status.textContent = err.message || FALLBACK_MSG;
  }
  paintList(ctx);
}

function paintList(ctx) {
  const host = ctx.listHost;
  host.textContent = "";
  if (!ctx.items.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No trips prepared"), el("p", null, "Create a travel request to record what needs researching."));
    host.appendChild(empty);
    return;
  }
  for (const t of ctx.items) {
    const row = el("div", "approval-row travel-request-row");
    const copy = el("div", "approval-copy");
    copy.appendChild(el("b", null, (t.destination || "Trip") + " · " + (t.purpose || "")));
    const sub = el("small", null, (datesOf(t) || "") + " · Budget cap " + fmtMoney(budgetOf(t)));
    copy.appendChild(sub);
    if (watching(t)) copy.appendChild(el("small", "travel-watch-note", "Price-alert preference saved · awaiting a verified live supplier monitor. No price checks are running yet."));
    row.appendChild(copy);
    row.appendChild(el("span", "status pending", t.status || "Options needed"));
    const acts = el("span", "travel-request-actions");
    acts.append(
      btn("btn btn-sm", "Edit", () => openTravelForm(ctx, t)),
      btn("btn btn-sm", watching(t) ? "Remove price alert" : "Watch price drop", async () => {
        const next = { ...t, priceWatch: { enabled: !watching(t) } };
        try {
          if (!activeDemo()) await req("/travel/requests/" + encodeURIComponent(t.id), { method: "PATCH", body: { price_watch: !watching(t) } });
          ctx.items = ctx.items.map((x) => (x.id === t.id ? next : x));
          if (activeDemo()) demoTravelSave(ctx.items);
          ctx.status.textContent = watching(t) ? "Price alert removed." : "Price-alert preference saved. No price checks are running yet.";
          paintList(ctx);
        } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
      }),
      twoStepDelete(ctx, t),
    );
    row.appendChild(acts);
    host.appendChild(row);
  }
}

function twoStepDelete(ctx, t) {
  const b = btn("btn btn-sm btn-danger", "Delete", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to delete"; return; }
    b.disabled = true;
    try {
      if (!activeDemo()) await req("/travel/requests/" + encodeURIComponent(t.id), { method: "DELETE" });
      ctx.items = ctx.items.filter((x) => x.id !== t.id);
      if (activeDemo()) demoTravelSave(ctx.items);
      ctx.status.textContent = "Travel request deleted" + (activeDemo() ? " from the local demo workspace." : ".");
      paintList(ctx);
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = "Delete";
      ctx.status.textContent = err.message || FALLBACK_MSG;
    }
  });
  return b;
}

function openTravelForm(ctx, t) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const destIn = el("input"); destIn.type = "text"; destIn.value = t ? (t.destination || "") : ""; destIn.placeholder = "City or country"; destIn.required = true;
  const purpIn = el("input"); purpIn.type = "text"; purpIn.value = t ? (t.purpose || "") : ""; purpIn.placeholder = "Why is the trip needed?";
  const datesIn = el("input"); datesIn.type = "text"; datesIn.value = t ? (datesOf(t) || "") : ""; datesIn.placeholder = "e.g. 12–13 January 2027";
  const budgetIn = el("input"); budgetIn.type = "number"; budgetIn.min = "0"; budgetIn.step = "1";
  const b0 = t ? budgetOf(t) : null; budgetIn.value = b0 != null ? String(b0) : ""; budgetIn.placeholder = "Maximum approved budget";
  /* FULL-COLOUR/TRAVEL FIX 23 Dec 2026 (confirmed fault #5): theirs'
     form has exactly four fields — Destination, Purpose, Dates,
     Budget limit (£) — plus one helper line. The old build's extra
     Status select is DELETED, not hidden. */
  form.append(mkField("Destination", destIn), mkField("Purpose", purpIn), mkField("Dates", datesIn), mkField("Budget limit (£)", budgetIn));
  form.appendChild(el("p", "helper-text", "This records the request only. No live prices are being quoted and no booking or payment will take place."));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", t ? "Save travel request" : "Save request");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!destIn.value.trim()) { status.textContent = "Give the request a destination first."; return; }
    const rec = {
      ...(t || {}),
      id: t ? t.id : "travel-local-" + Date.now(),
      destination: destIn.value.trim(),
      purpose: purpIn.value.trim(),
      dates: datesIn.value.trim(),
      budgetPence: budgetIn.value === "" ? 0 : Math.round(Number(budgetIn.value) * 100),
      status: t ? (t.status || "Options needed") : "Options needed",
    };
    try {
      if (!activeDemo()) {
        if (t) await req("/travel/requests/" + encodeURIComponent(t.id), { method: "PATCH", body: rec });
        else await req("/travel/requests", { method: "POST", body: rec });
      }
      if (t) ctx.items = ctx.items.map((x) => (x.id === t.id ? rec : x));
      else ctx.items = [rec, ...ctx.items];
      if (activeDemo()) demoTravelSave(ctx.items);
      ctx.status.textContent = (t ? "Travel request saved." : "Travel request created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paintList(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(t ? "Edit travel request" : "Prepare a travel request", body);
}

// ------------------------------------------------------------ search
// Restored 24 Dec 2026 on Julie's ruling (see the header): Flights /
// Hotels / Trains search alongside the requests card, adapted from the
// pre-rebuild page onto this build's components. Real mode calls the
// live backends through req(); demo mode calls nothing and paints
// clearly-labelled sample results in the same shapes.
const SEARCH_MODES = ["flights", "hotels", "trains"];
const SEARCH_MODE_LABELS = { flights: "Flights", hotels: "Hotels", trains: "Trains" };

function searchField(label, control) {
  const f = el("div", "field");
  f.append(el("label", null, label), control);
  return f;
}
function textIn(placeholder) { const i = el("input"); i.type = "text"; if (placeholder) i.placeholder = placeholder; return i; }
function dateIn() { const i = el("input"); i.type = "date"; return i; }
function guardBtn(cls, label, fn) {
  const b = btn(cls, label, async () => { if (b.disabled) return; b.disabled = true; try { await fn(); } finally { b.disabled = false; } });
  return b;
}
function fmtWhen(v) { return v ? String(v).slice(0, 16).replace("T", " ") : ""; }
function offerTotal(o) {
  const raw = (o && (o.total_amount != null ? o.total_amount : (o.price && o.price.total != null ? o.price.total : o.total)));
  const n = raw == null ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
}
function offerPriceText(o) {
  const cur = (o && (o.total_currency || o.currency || (o.price && o.price.currency))) || "";
  const raw = o && (o.total_amount != null ? o.total_amount : (o.price && o.price.total != null ? o.price.total : o.total));
  return raw == null ? "" : (cur ? cur + " " : "") + String(raw);
}

function buildSearchCard(ctx) {
  const card = el("section", "card travel-search-card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Search travel"), el("div", "card-subtitle", activeDemo() ? "Sample search — the demo does not search live" : "Flights, hotels and trains"));
  head.appendChild(titles);
  const tabs = el("div", "w6-tabs");
  ctx.tabBtns = {};
  for (const m of SEARCH_MODES) {
    const b = btn("chip", SEARCH_MODE_LABELS[m], () => setSearchMode(ctx, m));
    b.dataset.mode = m;
    ctx.tabBtns[m] = b;
    tabs.appendChild(b);
  }
  head.appendChild(tabs);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  ctx.modeEls = {};

  // Flights
  const fForm = el("div", "form-grid travel-mode-form");
  ctx.fFrom = textIn("City or airport"); ctx.fTo = textIn("City or airport");
  ctx.fDepart = dateIn(); ctx.fReturn = dateIn();
  ctx.fTrav = el("select");
  for (let n = 1; n <= 6; n++) { const o = el("option", null, String(n)); o.value = String(n); ctx.fTrav.appendChild(o); }
  const fActs = el("div", "heading-actions");
  fActs.appendChild(guardBtn("btn btn-primary", "Find flights", () => doFlightSearch(ctx)));
  ctx.fStatus = el("p", "w6-status"); ctx.fStatus.setAttribute("role", "status");
  ctx.fResults = el("div", "travel-results");
  fForm.append(searchField("From", ctx.fFrom), searchField("To", ctx.fTo), searchField("Depart", ctx.fDepart), searchField("Return", ctx.fReturn), searchField("Travellers", ctx.fTrav), fActs, ctx.fStatus, ctx.fResults);
  body.appendChild(fForm);
  ctx.modeEls.flights = fForm;

  // Hotels
  const hForm = el("div", "form-grid travel-mode-form");
  ctx.hTo = textIn("City or area"); ctx.hIn = dateIn(); ctx.hOut = dateIn();
  const hActs = el("div", "heading-actions");
  hActs.appendChild(guardBtn("btn btn-primary", "Find hotels", () => doHotelSearch(ctx)));
  ctx.hStatus = el("p", "w6-status"); ctx.hStatus.setAttribute("role", "status");
  ctx.hResults = el("div", "travel-results");
  hForm.append(searchField("To", ctx.hTo), searchField("Check-in", ctx.hIn), searchField("Check-out", ctx.hOut), hActs, ctx.hStatus, ctx.hResults);
  hForm.hidden = true;
  body.appendChild(hForm);
  ctx.modeEls.hotels = hForm;

  // Trains
  const tForm = el("div", "form-grid travel-mode-form");
  ctx.tFrom = textIn("Station"); ctx.tTo = textIn("Station"); ctx.tDate = dateIn();
  const tActs = el("div", "heading-actions");
  tActs.appendChild(guardBtn("btn btn-primary", "Find trains", () => doTrainSearch(ctx)));
  ctx.tStatus = el("p", "w6-status"); ctx.tStatus.setAttribute("role", "status");
  ctx.tResults = el("div", "travel-results");
  tForm.append(searchField("From", ctx.tFrom), searchField("To", ctx.tTo), searchField("Date", ctx.tDate), tActs, ctx.tStatus, ctx.tResults);
  tForm.hidden = true;
  body.appendChild(tForm);
  ctx.modeEls.trains = tForm;

  ctx.searchCard = card;
  setSearchMode(ctx, "flights");
}

function setSearchMode(ctx, mode) {
  ctx.mode = mode;
  for (const m of SEARCH_MODES) {
    ctx.modeEls[m].hidden = m !== mode;
    ctx.tabBtns[m].classList.toggle("active", m === mode);
    if (m === mode) ctx.tabBtns[m].setAttribute("aria-current", "page");
    else ctx.tabBtns[m].removeAttribute("aria-current");
  }
}

// The partners catalogue: the /travel/search response's own catalogue
// wins when present; until a search has run, the shipped
// travel-partners.json (the connect-list the live page always read,
// public affiliate IDs only) fills in — one normaliser for both shapes.
async function loadPartners(ctx) {
  try {
    const r = await apiFetch("travel-partners.json");
    if (!r.ok) return;
    const j = await r.json().catch(() => null);
    if (!j || !Array.isArray(j.partners)) return;
    const ids = j.tripcom || {};
    if (!ctx.partners.length) {
      ctx.partners = j.partners.map((p) => (p && p.key === "tripcom" && ids.alliance_id && ids.sid) ? { ...p, alliance_id: ids.alliance_id, sid: ids.sid } : p);
    }
  } catch { /* the search response's catalogue still applies when it lands */ }
}
async function loadWatches(ctx) {
  try {
    const w = await req("/travel/fare-watches");
    ctx.watches = (w && (w.watches || w.items)) || [];
  } catch { /* watch state unknown; the watch button stays available */ }
  paintWatchButton(ctx);
}

// ------------------------------------------------------------ flights
async function doFlightSearch(ctx) {
  ctx.fStatus.textContent = "";
  const body = {
    from: ctx.fFrom.value.trim(), to: ctx.fTo.value.trim(),
    date: ctx.fDepart.value || undefined, return: ctx.fReturn.value || undefined,
    travellers: Number(ctx.fTrav.value || 1),
  };
  if (activeDemo()) {
    if (!body.from || !body.to) { ctx.fStatus.textContent = "Say where from and where to."; return; }
    ctx.lastSearch = { from: body.from, to: body.to, date: body.date || "", travellers: body.travellers };
    paintFlightResults(ctx, demoFlightPayload(ctx), true);
    return;
  }
  try {
    const j = await req("/travel/search", { method: "POST", body });
    ctx.lastSearch = { from: body.from, to: body.to, date: body.date || "", travellers: body.travellers };
    if (Array.isArray(j.partners)) ctx.partners = j.partners;
    paintFlightResults(ctx, j, false);
    await loadWatches(ctx);
  } catch (err) { ctx.fStatus.textContent = err.message || FALLBACK_MSG; }
}

function demoFlightPayload(ctx) {
  const s = ctx.lastSearch || {};
  const day = s.date || new Date().toISOString().slice(0, 10);
  return {
    flights: {
      message: "Sample results — this demo does not search live fares. In a connected workspace, live flights from Duffel and Trip.com appear here.",
      adults: s.travellers || 1,
      offers: [
        { id: "sample-flight-1", airline: "Sample Air", from: s.from, to: s.to, departing_at: day + "T08:15", total_amount: "84.00", total_currency: "GBP" },
        { id: "sample-flight-2", airline: "Sample Air", from: s.from, to: s.to, departing_at: day + "T13:40", total_amount: "112.50", total_currency: "GBP" },
      ],
    },
    cards: [{ name: "Trip.com", message: "Sample — in a connected workspace, live Trip.com flight links appear here.", links: [] }],
  };
}

function paintFlightResults(ctx, j, demo) {
  const box = ctx.fResults;
  box.textContent = "";
  const flights = j && j.flights;
  if (flights && flights.message) box.appendChild(el("p", "helper-text", flights.message));
  const offers = (flights && flights.offers) || [];
  if (offers.length) {
    // The Cheapest badge is COMPUTED from the payload's own totals —
    // never positional, never invented.
    let cheapId = null; let cheapVal = Infinity;
    for (const o of offers) { const t = offerTotal(o); if (t != null && t < cheapVal) { cheapVal = t; cheapId = o.id; } }
    const tierBadges = {};
    const tiers = flights.tiers;
    if (tiers && Array.isArray(tiers.alternatives)) {
      for (const alt of tiers.alternatives) {
        if (alt && alt.offer && alt.offer.id && alt.label && alt.label !== "Cheapest") tierBadges[alt.offer.id] = alt.label;
      }
    }
    const list = el("div", "travel-offers");
    for (const o of offers) {
      const row = el("div", "approval-row");
      const copy = el("span", "approval-copy");
      copy.appendChild(el("b", null, [o.airline, (o.from || "") + " → " + (o.to || ""), fmtWhen(o.departing_at)].filter(Boolean).join(" · ")));
      copy.appendChild(el("small", null, offerPriceText(o) + (demo ? " · sample fare" : "")));
      row.appendChild(copy);
      if (demo) row.appendChild(el("span", "status draft", "Sample"));
      else if (o.id === cheapId) row.appendChild(el("span", "status pending", "Cheapest"));
      else if (tierBadges[o.id]) row.appendChild(el("span", "status pending", tierBadges[o.id]));
      if (!demo) row.appendChild(btn("btn btn-sm", "Select", () => openBooking(ctx, o)));
      list.appendChild(row);
    }
    if (flights.adults != null) list.appendChild(el("p", "helper-text", "Travellers: " + flights.adults));
    box.appendChild(list);
  }
  for (const c of (j && j.cards) || []) {
    const card = el("div", "travel-partner-card");
    const cCopy = el("span", "approval-copy");
    cCopy.appendChild(el("b", null, c.name || c.provider || ""));
    card.appendChild(cCopy);
    if (c.message) card.appendChild(el("p", "helper-text", c.message));
    for (const l of c.links || []) {
      if (!l || !/^https:\/\//.test(l.url || "")) continue;
      const a = el("a", "btn btn-sm", l.label || l.url);
      a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      card.appendChild(a);
    }
    box.appendChild(card);
  }
  if (!demo) {
    const wb = btn("btn btn-sm travel-watch-btn", "Watch this fare", async () => {
      if (wb.disabled) return;
      wb.disabled = true;
      try {
        const s = ctx.lastSearch || {};
        await req("/travel/fare-watches", { method: "POST", body: { from: s.from, to: s.to, date: s.date, travellers: s.travellers } });
        await loadWatches(ctx);
      } catch (err) { ctx.fStatus.textContent = err.message || FALLBACK_MSG; wb.disabled = false; }
    });
    box.appendChild(wb);
    paintWatchButton(ctx);
  }
}

function paintWatchButton(ctx) {
  const wb = ctx.fResults && ctx.fResults.querySelector(".travel-watch-btn");
  if (!wb || !ctx.lastSearch) return;
  const s = ctx.lastSearch;
  const watched = (ctx.watches || []).some((w) =>
    String(w.origin || "").toLowerCase() === String(s.from || "").toLowerCase() &&
    String(w.destination || "").toLowerCase() === String(s.to || "").toLowerCase());
  if (watched) { wb.textContent = "Watching this fare"; wb.disabled = true; }
  else if (wb.textContent !== "Watch this fare") { wb.textContent = "Watch this fare"; wb.disabled = false; }
}

// Booking gate: Select re-checks the quote, then asks the backend's
// booking route — whose own answer (booking stays OFF; Gate B
// untouched) is what the modal paints. Nothing here books or pays.
async function openBooking(ctx, offer) {
  try { await req("/travel/flights/offers/" + encodeURIComponent(offer.id)); } catch { /* the gate still applies */ }
  let gate = null;
  try { gate = await req("/travel/book", { method: "POST", body: {} }); } catch { /* fall through */ }
  const body = el("div");
  body.appendChild(el("p", null, (gate && gate.message) || "Booking is not available yet. Nothing has been booked."));
  const acts = el("div", "heading-actions");
  acts.appendChild(btn("btn", "Close", () => closeFormModal()));
  body.append(acts);
  showFormModal("Flight booking", body);
}

// ------------------------------------------------------------ hotels
function doHotelSearch(ctx) {
  const box = ctx.hResults;
  box.textContent = "";
  ctx.hStatus.textContent = "";
  const dest = ctx.hTo.value.trim();
  if (!dest) { ctx.hStatus.textContent = "Say where you are going."; return; }
  if (activeDemo()) {
    const card = el("div", "travel-partner-card");
    const cCopy = el("span", "approval-copy");
    cCopy.appendChild(el("b", null, "Trip.com"));
    card.appendChild(cCopy);
    card.appendChild(el("span", "status draft", "Sample"));
    card.appendChild(el("p", "helper-text", "Sample — in a connected workspace, this opens live hotel search on Trip.com for " + dest + ". You book and pay on Trip.com; Zintria does not take hotel payments."));
    box.appendChild(card);
    return;
  }
  const hotelPartners = (ctx.partners || []).filter((p) =>
    (p.kinds || []).includes("hotel") && (p.status === "connected" || p.status === "active"));
  let linked = false;
  for (const p of hotelPartners) {
    if (p.key === "tripcom" || /trip\.com/i.test(p.label || "")) {
      const cin = ctx.hIn.value, cout = ctx.hOut.value;
      const td = (cin ? "&checkin=" + cin.replace(/-/g, "/") : "") + (cout ? "&checkout=" + cout.replace(/-/g, "/") : "");
      let url = "https://uk.trip.com/hotels/list?keyword=" + encodeURIComponent(dest) + td + "&adult=1&crn=1";
      if (p.alliance_id && p.sid) url += "&Allianceid=" + encodeURIComponent(p.alliance_id) + "&SID=" + encodeURIComponent(p.sid);
      const a = el("a", "btn btn-sm", "Search hotels on " + (p.label || "Trip.com"));
      a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
      box.appendChild(a);
      linked = true;
    }
  }
  if (!linked) { ctx.hStatus.textContent = "Hotel search is not available yet."; return; }
  box.appendChild(el("p", "helper-text", "You book and pay on the partner's site. Zintria does not take hotel payments."));
}

// ------------------------------------------------------------ trains
async function doTrainSearch(ctx) {
  ctx.tStatus.textContent = "";
  const body = { from: ctx.tFrom.value.trim(), to: ctx.tTo.value.trim(), date: ctx.tDate.value || undefined };
  if (activeDemo()) {
    if (!body.from || !body.to) { ctx.tStatus.textContent = "Say where from and where to."; return; }
    paintTrains(ctx, {
      links: [],
      services: [
        { id: "sample-train-1", departure: "09:04", arrival: "11:21", operator: "Sample Rail", platform: "5", arrives_at: "On time" },
        { id: "sample-train-2", departure: "10:04", arrival: "12:24", operator: "Sample Rail", platform: "7", arrives_at: "On time" },
      ],
      note: "Sample times — live train times come from National Rail in a connected workspace. Zintria never sells train tickets; booking links out to National Rail and Trainline.",
    }, true);
    return;
  }
  try {
    const j = await req("/travel/trains/search", { method: "POST", body });
    paintTrains(ctx, j, false);
  } catch (err) {
    // The server's sentence paints verbatim, form intact (the pre-rebuild
    // page's proven behaviour on the trains 502).
    ctx.tResults.textContent = "";
    ctx.tStatus.textContent = err.message || FALLBACK_MSG;
  }
}

function paintTrains(ctx, j, demo) {
  const box = ctx.tResults;
  box.textContent = "";
  for (const l of (j && j.links) || []) {
    if (!l || !/^https:\/\//.test(l.url || "")) continue;
    const a = el("a", "btn btn-sm", l.label || l.url);
    a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    box.appendChild(a);
  }
  for (const s of (j && j.services) || []) {
    const parts = [s.departure, s.arrival, s.operator, s.platform ? "Platform " + s.platform : "", s.arrives_at].filter(Boolean);
    if (demo) {
      const row = el("div", "approval-row");
      const copy = el("span", "approval-copy");
      copy.appendChild(el("b", null, parts.join(" · ")));
      row.appendChild(copy);
      row.appendChild(el("span", "status draft", "Sample"));
      box.appendChild(row);
      continue;
    }
    const row = el("div", "approval-row");
    const b = btn("btn btn-sm travel-train-btn", parts.join(" · "), async () => {
      try {
        const d = await req("/travel/trains/service/" + encodeURIComponent(s.id));
        const det = el("div", "travel-train-detail");
        for (const cp of (d && d.calling_points) || []) {
          det.appendChild(el("p", "helper-text", [cp.station, cp.time].filter(Boolean).join(" · ")));
        }
        row.appendChild(det);
      } catch (err) { ctx.tStatus.textContent = err.message || FALLBACK_MSG; }
    });
    row.appendChild(b);
    box.appendChild(row);
  }
  if (j && j.note) box.appendChild(el("p", "helper-text", j.note));
}
