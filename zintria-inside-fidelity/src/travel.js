// travel.js — Travel (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderTravel (theirs app.js L749-760):
// page head "Travel" + "＋ New travel request", ONE "Travel requests" card
// whose rows carry destination · purpose · dates · budget cap · status with
// Edit / Watch price drop / Delete, and the demo provider note. This is a
// request-RECORDS page, not a booking search.
// REPLACED AND DELETED (replace-don't-layer): the flight-search form
// (Flights/Hotels/Trains tabs, From/To/Depart/Return, travellers,
// doFlightSearch / doHotelSearch / doTrainSearch / paintFlightResults /
// paintTrains), Recent trips / Saved places / Fare watches / Bookings
// (loadSaved / paintSaved / savedCard), the booking overlay (openBooking)
// and the fare-watch button painter. Data comes through the existing
// pipeline reads (/travel/requests, falling back to /travel); in a demo
// session, creates/edits/deletes/price-watch act on the page's local copy,
// exactly as theirs' local demo acts on its own state. DATA NEED: the demo
// datasets carry no travel requests yet — the page consumes a `travel`
// array from the demo resolver when Builder 1 adds one (see B3 report).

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
  const ctx = { root, items: [], stale: true, onSection: true };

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
      ? "Demo mode: price-alert preferences are saved only in this browser. Trip.com/Duffel searches, live checks and notifications are not active."
      : "Trip.com and Duffel access: not verified in this build. Saved price alerts remain pending; no live checks or notifications run.")
    + " A saved alert is a preference only; it does not mean a fare is being monitored or that a notification will be sent.");
  root.appendChild(note);

  onNavigate(() => {
    const here = currentSection() === "travel";
    if (here && !ctx.onSection) { ctx.stale = false; consumeDirty("travel"); loadTravel(ctx); }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "travel";
  loadTravel(ctx);
  return ctx;
}

async function loadTravel(ctx) {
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
      ctx.status.textContent = (t ? "Travel request saved." : "Travel request created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paintList(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(t ? "Edit travel request" : "Prepare a travel request", body);
}
