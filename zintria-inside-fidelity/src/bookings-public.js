// bookings-public.js — the public booking page (SPEC §9.3; DESIGN §2).
// Step order is FIXED (DESIGN decision 1): Service → Person → Day/time →
// Details → Review → Confirmed. "First available" is pre-selected and the
// confirmation names the RESOLVED person (decision 2). No slot hold, no
// silent substitution (decision 3): a slot is re-validated at Confirm and a
// 409 slot_taken lands in the designed recovery panel with details preserved.
// One service per booking (decision 4). Price is information only (decision
// 5). The business is the brand; Zintria appears once, muted, in the footer
// (decision 6). Public type scale lives under .bkp in styles.css (decision 7).
// No polling: slots load on page load and on explicit step actions only.
//
// Live mode talks to the SPEC §6.2 endpoints under /book/{token}. Demo mode
// runs against the bookings.js session-local demo store (SPEC §12) and is
// mounted as an overlay inside the app shell (no router change, SPEC §12/§16.4).

import {
  el, btn, toast, loadData, freeStarts, publicDayState, serviceById, staffById,
  staffForService, createBooking, todayStr, addDaysStr, fmtDayFull, fmtDayShort,
  fmtTime, durationWords, priceText, cutoffWords, localIso, hmToMin, minToHm,
  isoDate,
} from "./bookings.js";
import { activeDemo } from "./domain.js";

const STEPS = ["Service", "Person", "Time", "Details", "Review"];
let idemKey = null;
function newIdemKey() {
  idemKey = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "bk-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
  return idemKey;
}

async function publicFetch(token, path, opts = {}) {
  const r = await fetch("/book/" + encodeURIComponent(token) + path, {
    headers: { ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.idem ? { "Idempotency-Key": opts.idem } : {}) },
    method: opts.method || "GET",
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const j = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, body: j };
}
function errCode(r) { return (r.body && r.body.detail && r.body.detail.code) || (r.body && r.body.code) || ""; }

// Opens the demo public journey as a modal-free overlay (SPEC §12).
export function openDemoBookingPage() {
  const host = document.createElement("div");
  host.className = "bkp-overlay";
  document.body.appendChild(host);
  mountPublicPage(host, { demo: true, onClose: () => host.remove() });
  return host;
}

// mountPublicPage(rootEl, {demo, token, onClose, manageToken})
export async function mountPublicPage(rootEl, opts = {}) {
  const demo = !!opts.demo;
  const token = opts.token || "demo";
  const page = el("div", "bkp");
  page.setAttribute("lang", "en-GB");
  rootEl.appendChild(page);
  const live = el("div");
  live.setAttribute("role", "status"); live.setAttribute("aria-live", "polite"); live.className = "bkp-live";
  page.appendChild(live);
  const announce = (msg) => { live.textContent = msg; };

  let data = null, catalog = null, settings = null, businessName = "";
  const state = {
    step: 1, service_id: null, staff_id: "first_available", date: null, slot: null,
    name: "", email: "", phone: "", note: "", party_size: "",
    slotTaken: null, confirmed: null, manage: null, editingBooking: null,
  };
  // Restore an in-progress journey for this session (DESIGN §2.9).
  try {
    const saved = sessionStorage.getItem("bkp_journey_" + token);
    if (saved && !opts.manageToken) Object.assign(state, JSON.parse(saved));
  } catch { /* fresh journey */ }
  const persist = () => { try { sessionStorage.setItem("bkp_journey_" + token, JSON.stringify({ ...state, confirmed: null, slotTaken: null })); } catch { /* session only */ } };
  const clearJourney = () => { try { sessionStorage.removeItem("bkp_journey_" + token); } catch { /* ignore */ } };

  if (demo) {
    data = await loadData();
    settings = data.settings;
    businessName = data.business_name || (data.ctx && data.ctx.business_name) || "The Local Table";
    catalog = {
      business_name: businessName,
      services: data.services.filter((s) => s.active !== false && s.bookable_online !== false && staffForService(data, s.id).some((p) => p.bookable_online !== false)),
      staff: data.staff.filter((s) => s.active !== false),
      ask_party_size: !!(settings && settings.ask_party_size),
    };
  } else if (opts.manageToken) {
    // SEAM FIX ROUND 2: the bare /manage/{token} route is the HTML page
    // shell (SPEC §9.3) — fetching it as JSON returned the page and the
    // body parsed to null, crashing on business_name. The JSON the
    // manage flow needs lives at the /details endpoint (SPEC §6.2's
    // manage payload, served there by the server).
    const r = await publicFetch(token, "/manage/" + encodeURIComponent(opts.manageToken) + "/details");
    if (!r.ok) { renderShell(); renderManageDead(); return; }
    state.manage = r.body;
    businessName = r.body.business_name || "";
    // Rearrange re-enters the full step machine (Steps 3–5 + Confirmed),
    // which reads catalog + settings — load them too, or those renders
    // have nothing to work from in live manage mode.
    const cr = await publicFetch(token, "/catalog").catch(() => null);
    if (cr && cr.ok) { catalog = cr.body; settings = catalog.settings || settings; businessName = catalog.business_name || businessName; }
    renderShell(); renderManage();
    return;
  } else {
    const r = await publicFetch(token, "/catalog");
    if (!r.ok) { renderShell(); renderLoadError("This booking link is not available."); return; }
    catalog = r.body; settings = catalog.settings || null; businessName = catalog.business_name || "";
  }

  function renderShell() {
    page.querySelectorAll(".bkp-head,.bkp-main,.bkp-foot,.bkp-demo-banner").forEach((n) => n.remove());
    const head = el("header", "bkp-head");
    head.appendChild(el("h1", "bkp-biz", businessName || "Book an appointment"));
    if (catalog && catalog.address) head.appendChild(el("p", "bkp-addr", catalog.address));
    if (opts.onClose) {
      const close = btn("btn btn-quiet bkp-close", "✕ Close", () => opts.onClose());
      close.setAttribute("aria-label", "Close booking page");
      head.appendChild(close);
    }
    page.appendChild(head);
    if (demo) {
      const banner = el("div", "demo-banner bkp-demo-banner", "Demo — sample services and staff. Bookings here are not real.");
      page.appendChild(banner);
    }
    const main = el("main", "bkp-main");
    page.appendChild(main);
    const foot = el("footer", "bkp-foot", "Booking by Zintria");
    page.appendChild(foot);
    return main;
  }
  function renderLoadError(msg) {
    const main = page.querySelector(".bkp-main") || renderShell();
    main.textContent = "";
    const panel = el("div", "notice bkp-panel");
    panel.append(el("b", null, "Online booking isn't available at the moment."), el("p", null, msg + " Please contact " + (businessName || "the business") + " directly to book."));
    main.appendChild(panel);
  }
  // Online booking switched off: page loads, contact panel instead (SPEC §3.1).
  if (!demo && catalog && catalog.online_booking === false) { renderShell(); renderLoadError("Online booking is switched off."); return; }
  if (demo && settings && settings.online_booking_enabled === false) {
    const main = renderShell();
    main.textContent = "";
    const panel = el("div", "notice bkp-panel");
    panel.append(el("b", null, "Online booking is switched off"), el("p", null, "Online booking is switched off — contact " + businessName + " directly to book. (Demo: switch it back on in Settings → Bookings → Booking rules.)"));
    main.appendChild(panel);
    return;
  }

  function summaryBar(main) {
    if (state.step < 2 || state.confirmed) return;
    const bar = el("div", "bkp-summary");
    const svc = demo ? serviceById(data, state.service_id) : (catalog.services || []).find((s) => s.id === state.service_id);
    const seg = (label, stepNo) => {
      const b = btn("bkp-summary-seg", label, () => { state.step = stepNo; state.slotTaken = null; render(); });
      return b;
    };
    if (svc) bar.appendChild(seg(svc.name, 1));
    if (state.step >= 3) {
      const who = state.staff_id === "first_available" ? "First available" : ((demo ? staffById(data, state.staff_id) : (catalog.staff || []).find((s) => s.id === state.staff_id)) || {}).display_name || "First available";
      bar.appendChild(seg(who, 2));
    }
    if (state.step >= 4 && state.slot) bar.appendChild(seg(fmtDayShort(state.date) + " " + state.slot.time, 3));
    main.appendChild(bar);
  }
  function progress(main) {
    if (state.confirmed) return;
    const wrap = el("div", "bkp-progress");
    wrap.appendChild(el("p", "bkp-step-line", "Step " + state.step + " of 5 — " + STEPS[state.step - 1]));
    const pills = el("div", "onboarding-progress bkp-pills");
    STEPS.forEach((label, i) => {
      const done = i + 1 < state.step;
      const pill = done
        ? btn("onboarding-progress-step done", label, () => { state.step = i + 1; state.slotTaken = null; render(); })
        : el("span", "onboarding-progress-step" + (i + 1 === state.step ? " active" : ""), label);
      pills.appendChild(pill);
    });
    wrap.appendChild(pills);
    main.appendChild(wrap);
  }
  function stepHeading(main, text) {
    const h = el("h2", "bkp-h2", text);
    h.tabIndex = -1;
    main.appendChild(h);
    setTimeout(() => h.focus(), 0);
    announce(text);
    return h;
  }
  function navRow(main, { primaryLabel, onPrimary, primaryDisabled = false, helper = "", backStep = null }) {
    const row = el("div", "bkp-nav");
    if (backStep) row.appendChild(btn("btn btn-quiet", "Back", () => { state.step = backStep; render(); }));
    const primary = btn("btn btn-primary bkp-primary", primaryLabel, onPrimary);
    if (primaryDisabled) { primary.disabled = true; }
    row.appendChild(primary);
    main.appendChild(row);
    if (helper) main.appendChild(el("p", "helper-text", helper));
    if (state.step >= 2 && !state.confirmed) {
      main.appendChild(btn("btn-quiet bkp-cancel-journey", "Cancel booking", () => {
        Object.assign(state, { step: 1, service_id: null, staff_id: "first_available", date: null, slot: null, slotTaken: null });
        clearJourney();
        render();
        const main2 = page.querySelector(".bkp-main");
        const n = el("div", "notice", "Booking cancelled — nothing was booked.");
        main2.prepend(n);
      }));
    }
  }

  function slotsFor(dateStr) {
    if (demo) return freeStarts(data, state.service_id, state.staff_id, dateStr, { publicRoute: true });
    return null; // live: fetched per day below
  }
  async function liveSlots(dateStr) {
    const r = await publicFetch(token, "/slots?service_id=" + encodeURIComponent(state.service_id) + "&staff_id=" + encodeURIComponent(state.staff_id) + "&date=" + encodeURIComponent(dateStr));
    if (!r.ok) throw new Error("slots");
    return (r.body.slots || []).map((s) => ({ staff_id: s.staff_id, starts_at: s.starts_at, time: s.local_label || fmtTime(s.starts_at) }));
  }
  async function liveDayState(dateStr) {
    const r = await publicFetch(token, "/days?service_id=" + encodeURIComponent(state.service_id) + "&staff_id=" + encodeURIComponent(state.staff_id) + "&from=" + dateStr + "&to=" + dateStr);
    if (r.ok && Array.isArray(r.body) && r.body[0]) return r.body[0].state === "available" ? "available" : (r.body[0].state === "fully_booked" ? "fully_booked" : "not_working");
    const slots = await liveSlots(dateStr).catch(() => []);
    return slots.length ? "available" : "not_working";
  }

  // ---------------- Step 1: Service
  function renderService(main) {
    stepHeading(main, "Choose a service");
    const services = (catalog.services || []);
    if (!services.length) {
      const empty = el("div", "empty-state bkp-empty");
      empty.append(el("b", null, "Online booking isn't available right now"), el("p", null, "Please contact " + businessName + " directly to book."));
      main.appendChild(empty);
      return;
    }
    let list = services;
    const makeList = (rows) => {
      const group = el("div", "bkp-rows");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", "Services");
      for (const svc of rows) {
        const row = btn("bkp-row", "", () => { state.service_id = svc.id; state.staff_id = "first_available"; state.slot = null; state.date = null; state.step = 2; persist(); render(); });
        row.setAttribute("role", "radio"); row.setAttribute("aria-checked", String(state.service_id === svc.id));
        if (state.service_id === svc.id) row.classList.add("selected");
        const copy = el("span", "bkp-row-copy");
        copy.appendChild(el("span", "bkp-row-name", svc.name));
        copy.appendChild(el("span", "bkp-row-sub", durationWords(svc.duration_minutes)));
        if (svc.description) copy.appendChild(el("span", "bkp-row-desc", svc.description));
        if (svc.price_pence != null) copy.appendChild(el("span", "bkp-row-price", priceText(svc.price_pence) + " · Pay at your appointment"));
        row.append(copy, el("span", "bkp-row-chev", "›"));
        row.querySelector(".bkp-row-chev").setAttribute("aria-hidden", "true");
        group.appendChild(row);
      }
      return group;
    };
    if (services.length > 15) {
      const filter = document.createElement("input");
      filter.type = "search"; filter.className = "bkp-filter"; filter.placeholder = "Filter services"; filter.setAttribute("aria-label", "Filter services");
      const host = el("div");
      filter.addEventListener("input", () => { host.textContent = ""; host.appendChild(makeList(services.filter((s) => s.name.toLowerCase().includes(filter.value.toLowerCase())))); });
      main.append(filter, host);
      host.appendChild(makeList(services));
    } else main.appendChild(makeList(services));
  }
  // ---------------- Step 2: Person
  function renderPerson(main) {
    stepHeading(main, "Who with?");
    const group = el("div", "bkp-rows");
    group.setAttribute("role", "radiogroup"); group.setAttribute("aria-label", "Who with");
    const windowDays = settings ? Number(settings.booking_window_days || 60) : 60;
    const mkRow = (value, name, sub, opts = {}) => {
      const row = btn("bkp-row", "", () => {
        if (opts.disabled) return;
        state.staff_id = value; state.slot = null; state.date = null; state.step = 3; persist(); render();
      });
      row.setAttribute("role", "radio"); row.setAttribute("aria-checked", String(state.staff_id === value));
      if (state.staff_id === value) row.classList.add("selected");
      if (opts.disabled) { row.setAttribute("aria-disabled", "true"); row.classList.add("disabled"); row.disabled = true; }
      const copy = el("span", "bkp-row-copy");
      copy.appendChild(el("span", "bkp-row-name", name));
      if (sub) copy.appendChild(el("span", "bkp-row-sub", sub));
      row.append(copy);
      if (state.staff_id === value && !opts.disabled) row.appendChild(el("span", "bkp-row-check", "✓"));
      group.appendChild(row);
    };
    mkRow("first_available", "First available", "The soonest appointment with anyone who offers this service.");
    const people = demo ? staffForService(data, state.service_id).filter((p) => p.bookable_online !== false)
      : (catalog.staff || []).filter((p) => !catalog.service_staff || catalog.service_staff.some((x) => x.service_id === state.service_id && x.staff_id === p.id));
    for (const p of people) {
      let noAvail = false;
      if (demo) {
        noAvail = true;
        for (let d = 0; d <= windowDays && noAvail; d++) if (freeStarts(data, state.service_id, p.id, addDaysStr(todayStr(), d), { publicRoute: true }).length) noAvail = false;
      }
      mkRow(p.id, p.display_name, noAvail ? "No availability in the next " + windowDays + " days" : (p.role || ""), { disabled: noAvail });
    }
    main.appendChild(group);
    navRow(main, { primaryLabel: "Continue", onPrimary: () => { state.step = 3; render(); }, backStep: 1 });
  }
  // ---------------- Step 3: Day & time
  async function renderTime(main) {
    stepHeading(main, "Choose a day and time");
    const windowDays = settings ? Number(settings.booking_window_days || 60) : 60;
    const tzName = (settings && settings.timezone) || "Europe/London";
    try {
      const clientTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (clientTz && clientTz !== tzName) main.appendChild(el("div", "notice", "Times are shown in " + tzName + ". That's " + clientTz + " time on your device."));
    } catch { /* no tz info */ }
    const strip = el("div", "bkp-daystrip");
    strip.setAttribute("role", "radiogroup"); strip.setAttribute("aria-label", "Days");
    const daysHost = el("div", "bkp-days");
    const slotHost = el("div", "bkp-slots-host");
    slotHost.appendChild(el("p", "helper-text", "Loading times…"));
    let firstAvailableDate = null;
    const dayStates = {};
    const renderStrip = (offset) => {
      daysHost.textContent = "";
      for (let i = 0; i < 7; i++) {
        const dstr = addDaysStr(todayStr(), offset + i);
        if (offset + i > windowDays) break;
        const d = new Date(dstr + "T12:00:00");
        const label = d.toLocaleDateString("en-GB", { weekday: "short" }) + " " + d.getDate() + (d.getDate() === 1 ? " " + d.toLocaleDateString("en-GB", { month: "short" }) : "");
        const st = dayStates[dstr];
        const pill = btn("bkp-day" + (state.date === dstr ? " active" : ""), label, () => { state.date = dstr; state.slot = null; renderStrip(offset); loadSlots(); });
        pill.setAttribute("role", "radio"); pill.setAttribute("aria-checked", String(state.date === dstr));
        if (st && st !== "available") { pill.disabled = true; pill.classList.add("unavailable"); pill.setAttribute("aria-label", fmtDayFull(dstr) + (st === "fully_booked" ? ", fully booked" : ", closed")); }
        else pill.setAttribute("aria-label", fmtDayFull(dstr));
        daysHost.appendChild(pill);
      }
      const prev = btn("btn btn-sm bkp-daynav", "‹ Earlier days", () => renderStrip(Math.max(0, offset - 7)));
      prev.disabled = offset === 0; prev.setAttribute("aria-label", "Earlier days");
      const next = btn("btn btn-sm bkp-daynav", "Later days ›", () => renderStrip(offset + 7));
      next.disabled = offset + 7 > windowDays; next.setAttribute("aria-label", "Later days");
      strip.textContent = ""; strip.append(prev, daysHost, next);
    };
    main.append(strip, slotHost);
    const loadSlots = async () => {
      slotHost.textContent = "";
      slotHost.appendChild(el("p", "helper-text", "Loading times…"));
      let slots = [];
      try { slots = demo ? slotsFor(state.date) : await liveSlots(state.date); }
      catch {
        slotHost.textContent = "";
        const panel = el("div", "notice bkp-panel");
        panel.append(el("b", null, "This couldn't load."), el("p", null, "Check your connection and try again."));
        panel.appendChild(btn("btn btn-primary", "Try again", loadSlots));
        slotHost.appendChild(panel);
        return;
      }
      slotHost.textContent = "";
      if (!slots.length) {
        const st = demo ? publicDayState(data, state.service_id, state.staff_id, state.date) : dayStates[state.date] || "not_working";
        const empty = el("div", "empty-state bkp-empty");
        empty.appendChild(el("b", null, st === "fully_booked" ? "Fully booked on " + fmtDayShort(state.date) : "No appointments on " + fmtDayShort(state.date)));
        if (firstAvailableDate && firstAvailableDate !== state.date) empty.appendChild(btn("btn btn-primary", "Next available day — " + fmtDayShort(firstAvailableDate), () => { state.date = firstAvailableDate; state.slot = null; render(); }));
        empty.appendChild(btn("btn btn-quiet", "Choose a different person", () => { state.step = 2; render(); }));
        slotHost.appendChild(empty);
        return;
      }
      const groups = { Morning: [], Afternoon: [], Evening: [] };
      for (const s of slots) { const h = Number(String(s.time).slice(0, 2)); groups[h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening"].push(s); }
      for (const [gname, list] of Object.entries(groups)) {
        if (!list.length) continue;
        slotHost.appendChild(el("h3", "bkp-slot-group", gname));
        const grid = el("div", "bkp-slot-grid");
        grid.setAttribute("role", "radiogroup"); grid.setAttribute("aria-label", gname + " times");
        for (const s of list) {
          const isSel = state.slot && state.slot.starts_at.slice(0, 16) === s.starts_at.slice(0, 16);
          const b = btn("bkp-slot" + (isSel ? " active" : ""), s.time, () => { state.slot = s; state.slotTaken = null; persist(); render(); });
          b.setAttribute("aria-pressed", String(!!isSel)); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(!!isSel));
          grid.appendChild(b);
        }
        slotHost.appendChild(grid);
      }
    };
    // Compute day states + defaults.
    for (let d = 0; d <= windowDays; d++) {
      const dstr = addDaysStr(todayStr(), d);
      dayStates[dstr] = demo ? publicDayState(data, state.service_id, state.staff_id, dstr) : undefined;
      if (dayStates[dstr] === "available" && !firstAvailableDate) firstAvailableDate = dstr;
    }
    if (!demo) {
      // Live: ask the days endpoint for the whole window in one call.
      const r = await publicFetch(token, "/days?service_id=" + encodeURIComponent(state.service_id) + "&staff_id=" + encodeURIComponent(state.staff_id) + "&from=" + todayStr() + "&to=" + addDaysStr(todayStr(), windowDays)).catch(() => null);
      if (r && r.ok && Array.isArray(r.body)) for (const row of r.body) { dayStates[row.date] = row.state; if (row.state === "available" && !firstAvailableDate) firstAvailableDate = row.date; }
    }
    if (!state.date || dayStates[state.date] === "not_working" || dayStates[state.date] === "fully_booked") state.date = firstAvailableDate || todayStr();
    if (!firstAvailableDate) {
      slotHost.textContent = "";
      const empty = el("div", "empty-state bkp-empty");
      empty.append(el("b", null, "No availability in the next " + windowDays + " days"), el("p", null, "Try a different person or service, or contact " + businessName + " directly."));
      empty.append(
        btn("btn btn-primary", "Choose a different person", () => { state.step = 2; render(); }),
        btn("btn btn-quiet", "Choose a different service", () => { state.step = 1; render(); }),
      );
      slotHost.appendChild(empty);
      renderStrip(0);
      navRow(main, { primaryLabel: "Continue", onPrimary: () => {}, primaryDisabled: true, helper: "Choose a time to continue", backStep: 2 });
      return;
    }
    renderStrip(0);
    await loadSlots();
    navRow(main, {
      primaryLabel: "Continue", primaryDisabled: !state.slot, helper: state.slot ? "" : "Choose a time to continue", backStep: 2,
      onPrimary: () => { if (state.slot) { state.step = 4; persist(); render(); } },
    });
  }
  // ---------------- Step 4: Details
  function fieldWrap(main, labelText, input, helper) {
    const f = el("div", "field bkp-field");
    const l = el("label", null, labelText); l.htmlFor = input.id;
    f.appendChild(l); f.appendChild(input);
    if (helper) f.appendChild(el("p", "helper-text", helper));
    const err = el("p", "error bkp-error"); err.id = input.id + "-err"; err.hidden = true;
    input.setAttribute("aria-describedby", err.id);
    f.appendChild(err);
    main.appendChild(f);
    return err;
  }
  function renderDetails(main) {
    stepHeading(main, "Your details");
    const svc = demo ? serviceById(data, state.service_id) : (catalog.services || []).find((s) => s.id === state.service_id);
    const who = state.staff_id === "first_available" ? "First available" : ((demo ? staffById(data, state.staff_id) : (catalog.staff || []).find((s) => s.id === state.staff_id)) || {}).display_name || "";
    const line = el("p", "bkp-restate", (svc ? svc.name : "") + " · " + who + " · " + fmtDayFull(state.date) + ", " + (state.slot ? state.slot.time : "") + (svc ? " – " + minToHm(hmToMin(state.slot.time) + Number(svc.duration_minutes)) : ""));
    const change = btn("btn-quiet bkp-change", "Change", () => { state.step = 3; render(); });
    line.appendChild(change);
    main.appendChild(line);
    const mk = (type, value, ac) => { const i = document.createElement("input"); i.type = type; i.value = value || ""; i.autocomplete = ac || ""; i.id = "bkp-f-" + Math.random().toString(36).slice(2, 7); i.className = "bkp-input"; return i; };
    const nameI = mk("text", state.name, "name");
    const emailI = mk("email", state.email, "email"); emailI.inputMode = "email";
    const phoneMode = settings ? (settings.phone_mode || "optional") : "optional";
    const phoneI = phoneMode === "hidden" ? null : mk("tel", state.phone, "tel");
    if (phoneI) phoneI.inputMode = "tel";
    const noteI = document.createElement("textarea"); noteI.rows = 3; noteI.id = "bkp-f-note"; noteI.className = "bkp-input"; noteI.value = state.note || "";
    const errs = {};
    errs.name = fieldWrap(main, "Your name (required)", nameI);
    errs.email = fieldWrap(main, "Email address (required)", emailI, "Your confirmation and reminder go to this email.");
    if (phoneI) errs.phone = fieldWrap(main, "Phone number" + (phoneMode === "required" ? " (required)" : ""), phoneI, "Only used about this appointment.");
    fieldWrap(main, "Note for " + businessName, noteI, "Anything they should know before your appointment.");
    if (catalog && catalog.ask_party_size) {
      const partyI = mk("number", state.party_size); partyI.min = "1"; partyI.max = "100";
      errs.party = fieldWrap(main, "How many people?", partyI);
      partyI.addEventListener("input", () => { state.party_size = partyI.value; });
      var partyInput = partyI;
    }
    const reminderOn = !settings || settings.reminder_enabled !== false;
    const timing = settings && settings.reminder_mode === "morning_of" ? "on the morning of" : ((settings && settings.reminder_minutes_before ? (Number(settings.reminder_minutes_before) >= 1440 ? Math.round(Number(settings.reminder_minutes_before) / 1440) + " day(s)" : Math.round(Number(settings.reminder_minutes_before) / 60) + " hours") : "24 hours"));
    main.appendChild(el("p", "bkp-consent", reminderOn ? "We'll email your confirmation straight away and a reminder " + timing + " before your appointment." : "We'll email your confirmation straight away."));
    const privacy = el("p", "helper-text", "Your details go to " + businessName + " for this appointment. They're not used for anything else. ");
    const link = el("a", null, "Privacy notice"); link.href = (catalog && catalog.privacy_url) || "/legal/privacy.html"; link.target = "_blank"; link.rel = "noopener";
    privacy.appendChild(link);
    main.appendChild(privacy);
    const showErr = (key, input, msg) => { if (!errs[key]) return; errs[key].textContent = msg; errs[key].hidden = !msg; input.setAttribute("aria-invalid", msg ? "true" : "false"); };
    navRow(main, {
      primaryLabel: "Review booking", backStep: 3,
      onPrimary: () => {
        state.name = nameI.value.trim(); state.email = emailI.value.trim();
        if (phoneI) state.phone = phoneI.value.trim();
        state.note = noteI.value.trim();
        let firstBad = null;
        if (!state.name) { showErr("name", nameI, "Enter your name"); firstBad = firstBad || nameI; } else showErr("name", nameI, "");
        if (!state.email) { showErr("email", emailI, "Enter your email address"); firstBad = firstBad || emailI; }
        else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(state.email)) { showErr("email", emailI, "That email address doesn't look complete"); firstBad = firstBad || emailI; }
        else showErr("email", emailI, "");
        if (phoneI && phoneMode === "required" && !state.phone) { showErr("phone", phoneI, "Enter your phone number"); firstBad = firstBad || phoneI; }
        if (firstBad) { firstBad.focus(); return; }
        state.step = 5; persist(); render();
      },
    });
  }
  // ---------------- Step 5: Review
  function renderReview(main) {
    stepHeading(main, state.editingBooking ? "Check your new time" : "Check your booking");
    if (state.slotTaken) {
      const panel = el("div", "notice bkp-panel bkp-taken");
      panel.setAttribute("role", "alert");
      panel.append(el("b", null, "That time has just been taken"),
        el("p", null, "Sorry — someone booked " + state.slotTaken.time + " just now. Your details are saved below; choose another time and confirm again — you won't need to type them again."));
      const row = el("div", "bkp-nav");
      row.appendChild(btn("btn btn-primary", "See other times on " + fmtDayShort(state.date), () => { state.step = 3; render(); }));
      row.appendChild(btn("btn btn-quiet", "Start again", () => { Object.assign(state, { step: 1, service_id: null, slot: null, slotTaken: null }); clearJourney(); render(); }));
      panel.appendChild(row);
      main.appendChild(panel);
    }
    const svc = demo ? serviceById(data, state.service_id) : (catalog.services || []).find((s) => s.id === state.service_id);
    const card = el("section", "card bkp-card");
    const body = el("div", "card-body");
    const row = (label, value, stepNo, extraCls) => {
      const r = el("div", "settings-row bkp-review-row");
      const copy = el("div");
      copy.append(el("b", null, label), el("small", extraCls || null, value));
      r.appendChild(copy);
      if (stepNo) r.appendChild(btn("btn-quiet bkp-change", "Change", () => { state.step = stepNo; render(); }));
      body.appendChild(r);
    };
    row("Service", (svc ? svc.name : "") + " · " + durationWords(svc ? svc.duration_minutes : 0), 1);
    row("With", state.staff_id === "first_available" ? "First available — we'll confirm who when you book" : (((demo ? staffById(data, state.staff_id) : (catalog.staff || []).find((s) => s.id === state.staff_id)) || {}).display_name || ""), 2);
    const whenVal = state.slot ? fmtDayFull(state.date) + ", " + state.slot.time + " – " + minToHm(hmToMin(state.slot.time) + Number(svc ? svc.duration_minutes : 0)) : "No time chosen";
    row("When", state.slotTaken ? whenVal + " — No longer available" : whenVal, 3, state.slotTaken ? "bkp-unavailable" : null);
    if (svc && svc.price_pence != null) row("Price", priceText(svc.price_pence) + " · Pay at your appointment", null);
    row("Your name", state.name, 4);
    row("Email", state.email, 4);
    if (state.phone) row("Phone", state.phone, 4);
    if (state.note) row("Note", state.note, 4);
    const cutoff = settings ? Number(settings.cancel_cutoff_minutes || 0) : 0;
    body.appendChild(el("p", "bkp-cancel-line", cutoff
      ? "Need to change it? You can cancel or rearrange free of charge until " + cutoffWords(cutoff) + " using the link in your confirmation email."
      : "Need to change it? You can cancel or rearrange using the link in your confirmation email."));
    card.appendChild(body);
    main.appendChild(card);
    const confirmBtn = btn("btn btn-primary bkp-primary", state.editingBooking ? "Confirm new time" : "Confirm booking", async (ev) => {
      confirmBtn.disabled = true; confirmBtn.textContent = "Booking…";
      try {
        let booking;
        if (state.editingBooking) {
          booking = await confirmRearrange();
        } else if (demo) {
          booking = await createBooking(data, {
            service_id: state.service_id, staff_id: state.staff_id, starts_at: state.slot.starts_at,
            client_name: state.name, client_email: state.email, client_phone: state.phone,
            party_size: state.party_size ? Number(state.party_size) : null, notes: state.note, source: "public",
            idempotency_key: idemKey || newIdemKey(),
          });
        } else {
          const r = await publicFetch(token, "/book", {
            method: "POST", idem: idemKey || newIdemKey(),
            body: { service_id: state.service_id, staff_id: state.staff_id, starts_at: state.slot.starts_at, client_name: state.name, client_email: state.email, client_phone: state.phone || undefined, party_size: state.party_size ? Number(state.party_size) : undefined, notes: state.note || undefined, reminder_consent: true },
          });
          if (!r.ok) {
            if (errCode(r) === "slot_taken" || r.status === 409) throw { slotTaken: true };
            throw new Error((r.body && r.body.detail && r.body.detail.message) || "The booking could not be made.");
          }
          booking = r.body;
        }
        state.confirmed = booking;
        state.editingBooking = null;
        clearJourney();
        newIdemKey();
        render();
      } catch (e) {
        confirmBtn.disabled = false; confirmBtn.textContent = state.editingBooking ? "Confirm new time" : "Confirm booking";
        if (e && (e.slotTaken || e.code === "slot_taken")) {
          state.slotTaken = { time: state.slot.time };
          state.slot = null;
          render();
          return;
        }
        const panel = el("div", "notice bkp-panel");
        panel.setAttribute("role", "alert");
        panel.append(el("b", null, "The booking could not be made."), el("p", null, (e && e.message) || "Please try again."));
        main.prepend(panel);
      }
    });
    if (state.slotTaken || !state.slot) confirmBtn.disabled = true;
    const nav = el("div", "bkp-nav");
    nav.append(btn("btn btn-quiet", "Back", () => { state.step = 4; render(); }), confirmBtn);
    main.appendChild(nav);
    if (state.editingBooking) main.appendChild(el("p", "helper-text", "Your original appointment stays booked until you confirm a new time."));
  }
  async function confirmRearrange() {
    if (demo) {
      const { rearrangeBooking } = await import("./bookings.js");
      const b = data.bookings.find((x) => x.id === state.editingBooking.id);
      await rearrangeBooking(data, b, state.slot.starts_at, {});
      return b;
    }
    const r = await publicFetch(token, "/manage/" + encodeURIComponent(opts.manageToken) + "/reschedule", { method: "POST", body: { starts_at: state.slot.starts_at } });
    if (!r.ok) { if (r.status === 409) throw { slotTaken: true }; throw new Error("The new time could not be booked."); }
    return r.body;
  }
  // ---------------- Step 6: Confirmed
  function renderConfirmed(main) {
    const b = state.confirmed;
    const disc = el("div", "bkp-check-disc", "✓");
    main.appendChild(disc);
    const h = el("h2", "bkp-h2", "You're booked in"); h.tabIndex = -1; main.appendChild(h);
    setTimeout(() => h.focus(), 0);
    const staffName = b.staff_name || (demo ? (staffById(data, b.staff_id) || {}).display_name : "") || "";
    const svc = demo ? serviceById(data, b.service_id) : (catalog.services || []).find((s) => s.id === b.service_id);
    main.appendChild(el("p", "bkp-sub", demo
      ? "Demo — no email was sent. In a live workspace the confirmation email would go to " + state.email + "."
      : (b.email_sent === false ? "Your booking is confirmed." : "We've emailed your confirmation to " + state.email + ".")));
    const card = el("section", "card bkp-card");
    const body = el("div", "card-body");
    const row = (label, value) => { if (!value) return; const r = el("div", "settings-row bkp-review-row"); const c = el("div"); c.append(el("b", null, label), el("small", null, value)); r.appendChild(c); body.appendChild(r); };
    row("Business", businessName + ((catalog && catalog.address) ? " · " + catalog.address : ""));
    row("Service", (b.service_name || (svc ? svc.name : "")) + " · " + durationWords(svc ? svc.duration_minutes : 0));
    row("With", staffName);
    row("When", fmtDayFull(isoDate(new Date(b.starts_at))) + ", " + fmtTime(b.starts_at) + " – " + fmtTime(b.ends_at));
    if (svc && svc.price_pence != null) row("Price", priceText(svc.price_pence) + " · Pay at your appointment");
    if (b.id && !demo) row("Booking reference", b.booking_reference || "");
    const cutoff = settings ? Number(settings.cancel_cutoff_minutes || 0) : 0;
    body.appendChild(el("p", "bkp-cancel-line", cutoff
      ? "Need to change it? You can cancel or rearrange free of charge until " + cutoffWords(cutoff) + " using the link in your confirmation email."
      : "Need to change it? You can cancel or rearrange using the link in your confirmation email."));
    if (state.note) row("Your note", state.note);
    card.appendChild(body);
    main.appendChild(card);
    const acts = el("div", "bkp-nav");
    const ics = btn("btn", "Add to calendar", () => {
      if (!demo && b.manage_url) { window.location.href = b.manage_url.replace(/\/?$/, "") + "/appointment.ics"; return; }
      const icsText = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Zintria//Appointments//EN", "BEGIN:VEVENT",
        "UID:" + b.id, "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
        "DTSTART:" + String(b.starts_at).replace(/[-:]/g, "").slice(0, 15),
        "DTEND:" + String(b.ends_at).replace(/[-:]/g, "").slice(0, 15),
        "SUMMARY:" + (svc ? svc.name : "Appointment") + " — " + businessName, "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([icsText], { type: "text/calendar" }));
      a.download = "appointment.ics"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
    acts.append(
      ics,
      btn("btn", "Book another appointment", () => { Object.assign(state, { step: 1, service_id: null, staff_id: "first_available", date: null, slot: null, confirmed: null }); render(); }),
      btn("btn btn-quiet", "Done", () => { Object.assign(state, { step: 1, service_id: null, slot: null, confirmed: null, name: "", email: "", phone: "", note: "" }); clearJourney(); if (opts.onClose) opts.onClose(); else render(); }),
    );
    if (demo) acts.appendChild(btn("btn btn-quiet", "Manage this booking (demo)", () => { state.manage = b; state.confirmed = null; renderManage(); }));
    main.appendChild(acts);
  }
  // ---------------- Manage (DESIGN §2.10)
  function renderManage() {
    const main = renderShell();
    const m = state.manage;
    if (!m) { renderManageDead(); return; }
    const h = el("h2", "bkp-h2", "Your appointment"); h.tabIndex = -1; main.appendChild(h);
    const card = el("section", "card bkp-card");
    const body = el("div", "card-body");
    const row = (label, value) => { if (!value) return; const r = el("div", "settings-row bkp-review-row"); const c = el("div"); c.append(el("b", null, label), el("small", null, value)); r.appendChild(c); body.appendChild(r); };
    const svcName = m.service_name || (demo ? ((serviceById(data, m.service_id) || {}).name || "") : "");
    const staffName = m.staff_name || (demo ? ((staffById(data, m.staff_id) || {}).display_name || "") : "");
    row("Service", svcName);
    row("With", staffName);
    row("When", m.starts_at ? fmtDayFull(isoDate(new Date(m.starts_at))) + ", " + fmtTime(m.starts_at) + " – " + fmtTime(m.ends_at) : "");
    row("Status", m.status || "");
    card.appendChild(body);
    main.appendChild(card);
    const terminal = ["completed", "no_show", "cancelled"].includes(m.status);
    const past = m.starts_at && Date.parse(m.starts_at) < Date.now();
    if (terminal || past) { main.appendChild(el("p", "helper-text", "This appointment has finished — there is nothing to change.")); return; }
    const acts = el("div", "bkp-nav");
    acts.append(
      btn("btn btn-primary", "Rearrange", () => {
        state.editingBooking = m;
        state.service_id = m.service_id; state.staff_id = m.staff_id; state.slot = null; state.date = null; state.step = 3;
        state.name = m.client_name || state.name; state.email = m.client_email || state.email;
        render();
      }),
      btn("btn btn-danger", "Cancel this appointment", () => renderManageCancel(main, m)),
    );
    main.appendChild(acts);
  }
  function renderManageCancel(main, m) {
    main.textContent = "";
    const h = el("h2", "bkp-h2", "Cancel this appointment"); h.tabIndex = -1; main.appendChild(h);
    const cutoff = settings ? Number(settings.cancel_cutoff_minutes || 0) : (m.cancel_cutoff_minutes || 0);
    const inside = m.can_change === false;
    const svcName = m.service_name || (demo ? ((serviceById(data, m.service_id) || {}).name || "") : "");
    const staffName = m.staff_name || (demo ? ((staffById(data, m.staff_id) || {}).display_name || "") : "");
    main.appendChild(el("p", null, "Cancel " + (svcName || "your appointment") + " on " + fmtDayFull(isoDate(new Date(m.starts_at))) + " at " + fmtTime(m.starts_at) + (staffName ? " with " + staffName : "") + "?"));
    if (inside) main.appendChild(el("p", "bkp-cancel-line", "It's now inside the cancellation window (" + cutoffWords(cutoff || 240) + "). You can still cancel here, but please contact " + businessName + " directly as well if you can."));
    const acts = el("div", "bkp-nav");
    acts.append(
      btn("btn btn-primary", "Keep my appointment", () => renderManage()),
      btn("btn btn-danger", "Yes, cancel it", async () => {
        try {
          if (demo) {
            const { cancelBooking } = await import("./bookings.js");
            const b = data.bookings.find((x) => x.id === m.id);
            if (b) { b.cancelled_by = "client"; await cancelBooking(data, b, {}); b.cancelled_by = "client"; const { saveDemoData } = await import("./bookings.js"); saveDemoData(); }
          } else {
            const r = await publicFetch(token, "/manage/" + encodeURIComponent(opts.manageToken) + "/cancel", { method: "POST", body: {} });
            if (!r.ok) throw new Error(errCode(r) === "too_late" ? "It's inside the cancellation window — please contact " + businessName + " directly to cancel." : "The cancellation could not be completed.");
          }
          main.textContent = "";
          const disc = el("div", "bkp-check-disc bkp-disc-plain", "—");
          main.append(disc, el("h2", "bkp-h2", "Appointment cancelled"));
          const p = el("p", "bkp-cancelled-line", "Cancelled: " + (svcName || "") + " · " + fmtDayFull(isoDate(new Date(m.starts_at))) + " " + fmtTime(m.starts_at));
          main.appendChild(p);
          main.appendChild(btn("btn btn-primary", "Book a new appointment", () => { state.manage = null; state.step = 1; render(); }));
        } catch (e) {
          const panel = el("div", "notice bkp-panel"); panel.setAttribute("role", "alert");
          panel.append(el("b", null, "That couldn't be done."), el("p", null, e.message || ""));
          main.prepend(panel);
        }
      }),
    );
    main.appendChild(acts);
  }
  function renderManageDead() {
    const main = page.querySelector(".bkp-main") || renderShell();
    main.textContent = "";
    const panel = el("div", "notice bkp-panel");
    panel.append(el("b", null, "This link doesn't work any more."), el("p", null, "Your appointment details are in your confirmation email, or contact " + (businessName || "the business") + " directly."));
    main.appendChild(panel);
  }

  function render() {
    const main = renderShell();
    if (state.confirmed) { renderConfirmed(main); return; }
    summaryBar(main);
    progress(main);
    if (state.step === 1) renderService(main);
    else if (state.step === 2) renderPerson(main);
    else if (state.step === 3) renderTime(main);
    else if (state.step === 4) renderDetails(main);
    else if (state.step === 5) renderReview(main);
  }
  if (!state.service_id && state.step > 1 && !state.editingBooking) state.step = 1;
  render();
}

// Auto-boot on the server-served page (SPEC §9.3): /book/{token} and
// /book/{token}/manage/{manage_token}. In the app shell this never matches.
(function autoBoot() {
  try {
    const m = /^\/book\/([^/]+)(?:\/manage\/([^/]+))?\/?$/.exec(window.location.pathname);
    if (!m || document.getElementById("shell-main")) return;
    document.title = "Book an appointment";
    // SEAM FIX ROUND 2: the server shell's static fallback (header,
    // service list / manage summary, footer — DESIGN §8's no-JS
    // fallback) must not sit ABOVE the mounted app once JS is running;
    // the re-test found it duplicated the header on the live page.
    // With JS alive the app renders everything itself, so the static
    // shell pieces are removed before mounting. No-JS visitors keep
    // the fallback untouched (this code never runs for them).
    document.querySelectorAll("body > .bkp-header, body > .bkp-main, body > .bkp-footer, body > .bkp-demo")
      .forEach((n) => n.remove());
    mountPublicPage(document.body, { token: decodeURIComponent(m[1]), manageToken: m[2] ? decodeURIComponent(m[2]) : null });
  } catch { /* not the public page */ }
})();
