// public.js — the public pages, Phase 2 Wave 7 (spec: research/wave7-spec-
// 2026-12-20.md §5). ONE implementation of the plan cards, shared by the
// pricing page and the sign-up plan picker (§5.3). Prices paint from the
// server catalogue carried by /billing/checkout-status (the same payload
// the server /pricing page renders from), falling back to domain.js —
// the ONE pricing source (§4.4) — when the API payload carries no plans;
// /billing/plans is never read.
// Fix programme B3 (21 Dec 2026, FIN-064…081): the plans-surface controls
// the Phase 3 census found ABSENT on this surface are restored here with
// the legacy /ui/ Plans behaviour (uib-1.js bindPricingCheckout, read as
// the behaviour reference): Subscribe / Start Solo / Start Team / Start
// Business wired to POST /tenants/{id}/billing/checkout-session, the
// Solo seat stepper (#seat-count, −/+), the Meeting-notes add-on
// checkbox, selectable plan cards, the "More than 5 people?" line and
// the glossary term buttons. The controls are ALWAYS present — while
// /billing/checkout-status reports paused:true they still render, and
// exercising one paints the server's honest refusal (503
// paid_signups_paused, exactly as FIN-099's Manage billing paints its
// 503): no fake success, no suppressed control. "Create an account"
// (FIN-078/079) keeps its config rule: it renders only when checkout is
// not paused — that PARTIAL is staging config, not a build absence.
// This module runs only on the static public pages (pricing.html,
// support.html, affiliates.html, offline.html) — the app shell never
// imports it.

import { apiFetch, authHeaders } from "./api.js";
import { getState, loadSession } from "./state.js";
import { PLANS, TRIAL_DAYS, YEARLY_MONTHS_CHARGED, formatMoney, yearlyPence } from "./domain.js";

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

export const TRIAL_LINE = "Every plan starts with a " + TRIAL_DAYS + "-day free trial.";
const ADDRESS_LINE = "Zintria · 26 Chorlton Street, Manchester M16 9HN";

// One card builder for every plan mount (§5.3). checkoutStatus is the P-A
// payload; when it is absent (page opened without the API) the cards still
// paint from domain.js and offer no checkout start.
// Wave 7 fix round correction 2 (D-2): a card carries NO description line
// restating its own figures (the old planLine sentences are gone), and the
// server's pause sentence is painted ONCE per card set by planCards below
// — never once per card.
// ------------------------------------------------------------ B3: catalogue + checkout wiring
// The server catalogue (checkout-status payload) is the price source for
// the interactive presentation: plan amounts, seat caps and the Meeting
// notes add-on price all read from it. domain.js is the fallback when the
// payload carries no plans (offline open / fixture), never a second
// hard-coded ladder.
function catalogPlan(checkoutStatus, plan) {
  // R5(ii): the catalogue's plans field is only trusted when it really is
  // an array — a malformed (non-array) plans value falls back to no row
  // (and therefore to domain.js figures) instead of throwing in render.
  const rows = checkoutStatus && Array.isArray(checkoutStatus.plans) ? checkoutStatus.plans : [];
  return rows.find((r) => r && r.code === plan.id) || null;
}
function catalogYearlyPlan(checkoutStatus, plan) {
  const rows = checkoutStatus && Array.isArray(checkoutStatus.yearly_plans) ? checkoutStatus.yearly_plans : [];
  return rows.find((r) => r && r.code === plan.id) || null;
}
function monthlyPenceFor(checkoutStatus, plan) {
  const row = catalogPlan(checkoutStatus, plan);
  return row && row.price_pence != null ? row.price_pence : plan.monthlyPence;
}
// R5(iii): the yearly figure is catalogue-first, per the FIN-103 ruling
// that the backend catalogue is the source of truth. The payload's own
// yearly_plans price wins; failing that, the yearly figure is derived
// from the catalogue MONTHLY price (× YEARLY_MONTHS_CHARGED, the same
// 10× rule the backend catalogue's yearly prices are built on).
// domain.js yearlyPence remains only as the no-catalogue fallback (page
// opened without the API / fixture), exactly as monthlyPenceFor falls
// back for the monthly figure — it is no longer a competing source when
// a catalogue is present.
function yearlyPenceFor(checkoutStatus, plan) {
  const row = catalogYearlyPlan(checkoutStatus, plan);
  if (row && row.price_pence != null) return row.price_pence;
  const monthlyRow = catalogPlan(checkoutStatus, plan);
  if (monthlyRow && monthlyRow.price_pence != null) return monthlyRow.price_pence * YEARLY_MONTHS_CHARGED;
  return yearlyPence(plan);
}
// R5(i): the ONE seat clamp (1–500), shared by the stepper, Subscribe,
// Start Solo and startCheckout itself — no caller reads a seat count
// with a bare parseInt any more.
function clampSeatCount(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > 500) return 500;
  return n;
}
// Extra seats (extra-seats build, 24 Dec 2026; Team added by Julie's
// ruling the same day): the catalogue payload is the authority — extra
// seats exist on a surface only when the payload's extra_seat_pence is
// non-null (the server presents it only when that plan's extra-seat
// price is actually configured), and the seat total may rise only to
// the payload's max_seats_with_extras. ONE implementation serves both
// plans that sell extras: Team (included 5, cap 15) and Business
// (included 10, cap 20).
function extraSeatPence(checkoutStatus, plan, period) {
  const row = catalogPlan(checkoutStatus, plan);
  if (!row) return null;
  // Period-aware (fix round 2, S8): the yearly unit price is ONLY the
  // payload's extra_seat_yearly_pence — never the monthly price x 10.
  // When the payload presents no yearly extra-seat price, yearly extras
  // do not exist on this surface and cannot be quoted or sold.
  return period === "yearly"
    ? (row.extra_seat_yearly_pence != null ? row.extra_seat_yearly_pence : null)
    : (row.extra_seat_pence != null ? row.extra_seat_pence : null);
}
function seatCapWithExtras(checkoutStatus, plan, period) {
  const row = catalogPlan(checkoutStatus, plan);
  const included = (row && row.max_seats) || plan.maxSeats;
  if (extraSeatPence(checkoutStatus, plan, period) == null) return included;
  return (row && row.max_seats_with_extras) || included;
}
// The onboarding record (extra-seats build, 24 Dec 2026): the business
// onboarding form records its plan + additional seats + billing interval
// in the zintria_pr1_plan sessionStorage record (setup.js paintQuote).
// This is the ONE reader of that record for checkout purposes.
function onboardingPlanRecord(planId) {
  try {
    const stored = JSON.parse(sessionStorage.getItem("zintria_pr1_plan") || "null");
    return stored && stored.plan === planId ? stored : null;
  } catch { /* storage blocked: no record */ return null; }
}
// The billing period the buyer chose in onboarding ("monthly"/"yearly"),
// or null when there is no onboarding record for this plan — checkout
// then omits billing_period and the server's monthly default applies.
function onboardingBillingPeriod(planId) {
  const stored = onboardingPlanRecord(planId);
  return stored && (stored.billing_interval === "monthly" || stored.billing_interval === "yearly")
    ? stored.billing_interval : null;
}
function seatTotalWithExtras(checkoutStatus, plan, requested, period, planId) {
  const row = catalogPlan(checkoutStatus, plan);
  const included = (row && row.max_seats) || plan.maxSeats;
  const cap = seatCapWithExtras(checkoutStatus, plan, period);
  if (requested == null) {
    // Onboarding join: when checkout is reached from onboarding with no
    // explicit seat count, the recorded extras are honoured as
    // included + additional — the number is consumed, never dropped.
    // (The buy box also passes null for its INITIAL paint, so the
    // stepper starts at this total; the buyer can still change it.)
    const stored = onboardingPlanRecord(planId);
    if (stored && Number.isFinite(Number(stored.additional_seats))) {
      requested = included + Math.max(0, Number(stored.additional_seats));
    }
  }
  const n = clampSeatCount(requested == null ? included : requested);
  return Math.min(Math.max(n, 1), cap);
}
function notesAddonPence(checkoutStatus) {
  const a = checkoutStatus && checkoutStatus.notes_addon;
  return a && a.price_pence != null ? a.price_pence : 995;
}
function notesAddonCode(checkoutStatus) {
  const a = checkoutStatus && checkoutStatus.notes_addon;
  return (a && a.code) || "meeting_notes";
}

// The one checkout attempt, shared by Subscribe / Start Solo / Start
// Team / Start Business (legacy startCheckout's contract): no session →
// the sign-in note; with a session → the real checkout-session POST; the
// server's refusal (paused / not configured / forbidden) is painted
// verbatim in the surface status line. A returned https url is followed.
// B3 residual R3 (21 Dec 2026): the attempt is BOUNDED. An AbortController
// aborts the POST after CHECKOUT_TIMEOUT_MS, so a request that never
// answers cannot leave "Opening checkout…" on screen forever; the abort
// lands in the same catch as any network failure and paints the same
// honest failure line. While an attempt is in flight the clicked button
// (opts.button, passed by every call site below) is disabled, so repeat
// clicks cannot stack further attempts, and it is always re-enabled when
// the attempt settles — success, refusal, failure or timeout alike.
export const CHECKOUT_TIMEOUT_MS = 15000;
let checkoutInFlight = false;
export async function startCheckout(planId, opts, say) {
  const plan = PLANS[planId];
  if (!plan) return;
  opts = opts || {};
  const button = opts.button || null;
  if (button && button.disabled) return; // an attempt from this button is already in flight
  if (checkoutInFlight) return; // one checkout attempt at a time, whichever button started it
  try { loadSession(); } catch { /* storage blocked: treated as signed out */ }
  const { token, tenantId } = getState();
  if (!token || !tenantId) { say("Sign in first, then press Subscribe."); return; }
  const checkoutPlan = planId === "solo" ? "per_seat" : planId;
  const body = {
    plan: checkoutPlan,
    // Team and Business (extra-seats build, 24 Dec 2026): the seat
    // stepper's chosen TOTAL (included + extras, clamped to the
    // catalogue's max_seats_with_extras) is sent, so the server's £75
    // extra-seat line item is reachable. Other plans send their cap.
    seats: planId === "solo" ? clampSeatCount(opts.seats)
      : (planId === "team" || planId === "business") ? seatTotalWithExtras(opts.checkoutStatus, plan, opts.seats, opts.billingPeriod, planId)
      : (catalogPlan(opts.checkoutStatus, plan) || plan).max_seats || plan.maxSeats,
    currency: "GBP",
    addons: planId === "solo" && opts.notes ? [notesAddonCode(opts.checkoutStatus)] : [],
    ...(opts.billingPeriod ? { billing_period: opts.billingPeriod } : {}),
  };
  say("Opening checkout…");
  checkoutInFlight = true;
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : CHECKOUT_TIMEOUT_MS;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null; // lint-ok: the R3 checkout bound — aborts one hung POST, never re-fires or repaints on a cycle
  if (button) button.disabled = true;
  try {
    const r = await apiFetch("/tenants/" + tenantId + "/billing/checkout-session", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const data = await r.json().catch(() => null);
    const detail = (data && (data.detail || data)) || {};
    if (r.ok && data && data.url && /^https:\/\//.test(data.url)) {
      say("Taking you to secure checkout…");
      window.location.assign(data.url);
      return;
    }
    if (r.status === 401) { say("Sign in first, then press Subscribe."); return; }
    if (r.status === 403) { say("Only the owner or an admin can subscribe for this company."); return; }
    say(detail.message || "Checkout could not be started. Please try again.");
  } catch {
    say("Checkout could not be started. Please try again.");
  } finally {
    if (timer) clearTimeout(timer);
    checkoutInFlight = false;
    if (button) button.disabled = false;
  }
}

// The Solo buy box (FIN-064/065/066/067/068/076): seat stepper with the
// legacy ids and aria labels, the Meeting-notes checkbox and Subscribe.
// The total line is recomputed from the catalogue on every change:
// seats × plan price (+ the add-on price when ticked) — nothing else.
function soloBuyBox(plan, checkoutStatus, say) {
  const wrap = el("div", "pub-buy");
  const unitPence = monthlyPenceFor(checkoutStatus, plan);
  const addonPence = notesAddonPence(checkoutStatus);
  const stepper = el("div", "pub-seat-stepper");
  stepper.setAttribute("role", "group");
  stepper.setAttribute("aria-label", "Number of seats");
  const minus = btn("pub-seat-step", "−");
  minus.id = "seat-minus"; minus.setAttribute("aria-label", "One fewer seat");
  const label = el("label", "pub-sr-only", "Seats");
  label.htmlFor = "seat-count";
  const input = el("input", "pub-seat-count");
  input.id = "seat-count"; input.type = "number"; input.inputMode = "numeric";
  input.min = "1"; input.max = "500"; input.step = "1"; input.value = "1";
  const plus = btn("pub-seat-step", "+");
  plus.id = "seat-plus"; plus.setAttribute("aria-label", "One more seat");
  const unit = el("span", "pub-seat-unit", "seat");
  unit.id = "seat-unit";
  stepper.append(minus, label, input, plus, unit);
  const addonLabel = el("label", "pub-addon-pick");
  addonLabel.dataset.addon = notesAddonCode(checkoutStatus);
  const box = el("input", "pub-addon-box");
  box.type = "checkbox"; box.name = "addon"; box.value = notesAddonCode(checkoutStatus);
  addonLabel.append(box, document.createTextNode(" Add Meeting notes (" + formatMoney(addonPence) + " a month)"));
  const total = el("p", "pub-solo-total");
  total.id = "pub-solo-total"; total.setAttribute("role", "status");
  const seats = () => clampSeatCount(input.value);
  const render = () => {
    const n = seats();
    input.value = String(n);
    minus.disabled = n <= 1; plus.disabled = n >= 500;
    unit.textContent = n === 1 ? "seat" : "seats";
    const totalPence = n * unitPence + (box.checked ? addonPence : 0);
    total.textContent = "Total: " + formatMoney(totalPence) + " a month for " + n + (n === 1 ? " seat" : " seats") + (box.checked ? ", including Meeting notes" : "") + ".";
  };
  minus.addEventListener("click", () => { input.value = String(seats() - 1); render(); });
  plus.addEventListener("click", () => { input.value = String(seats() + 1); render(); });
  input.addEventListener("change", render);
  input.addEventListener("input", render);
  box.addEventListener("change", render);
  const subscribe = btn("primary pub-card-action pub-subscribe", "Subscribe",
    () => startCheckout("solo", { seats: seats(), notes: box.checked, checkoutStatus, button: subscribe }, say));
  subscribe.id = "price-subscribe";
  wrap.append(stepper, addonLabel, total, subscribe);
  render();
  return wrap;
}

// The extra-seats buy box (extra-seats build, 24 Dec 2026; Team added
// by Julie's ruling the same day): ONE box for both plans that sell
// extras. When the catalogue payload presents extra seats
// (extra_seat_pence non-null), a seat stepper from the included seats
// (Team 5, Business 10) up to max_seats_with_extras (Team 15, Business
// 20), pricing the preview as base + £75 x (seats - included) with the
// extra-seat line shown as its OWN line before payment; the Start
// button sends the chosen total to checkout. When the payload presents
// no extra seats, there is no stepper and Start sends the included
// count — no dead control is ever painted. Element ids keep the
// plan prefix ("biz" for Business, "team" for Team).
function extraSeatsBuyBox(plan, checkoutStatus, say, planId) {
  const wrap = el("div", "pub-buy");
  const prefix = planId === "business" ? "biz" : "team";
  const row = catalogPlan(checkoutStatus, plan);
  const included = (row && row.max_seats) || plan.maxSeats;
  const monthlyExtraPence = extraSeatPence(checkoutStatus, plan, "monthly");
  const yearlyExtraPence = extraSeatPence(checkoutStatus, plan, "yearly");
  const anyExtras = monthlyExtraPence != null || yearlyExtraPence != null;
  // Onboarding join (fix round, 24 Dec 2026): a buyer arriving from
  // onboarding starts from THEIR recorded choice — the stepper's initial
  // value is the record's included + additional seats, and the billing
  // period starts from the record's billing_interval.
  // Period override (fix round 2, S5): the period is a starting point,
  // not a lock — when a record exists, a Monthly/Yearly toggle is painted
  // on the box and Start sends the period the buyer has chosen
  // on the box, which may differ from the record. With no record there
  // is no toggle and no billing_period is sent (server default), exactly
  // as before.
  let period = onboardingBillingPeriod(planId);
  const currentPeriod = () => period || "monthly";
  const extraUnitFor = (p) => (p === "yearly" ? yearlyExtraPence : monthlyExtraPence);
  const capFor = (p) => seatCapWithExtras(checkoutStatus, plan, p);
  const initialSeats = seatTotalWithExtras(checkoutStatus, plan, null, currentPeriod(), planId);
  let stepper = null, input = null, minus = null, plus = null, extraLine = null, total = null;
  let monthlyBtn = null, yearlyBtn = null;
  const seats = () => (input
    ? seatTotalWithExtras(checkoutStatus, plan, input.value, currentPeriod(), planId)
    : Math.min(initialSeats, capFor(currentPeriod())));
  const render = () => {
    if (monthlyBtn && yearlyBtn) {
      monthlyBtn.setAttribute("aria-pressed", currentPeriod() === "monthly" ? "true" : "false");
      yearlyBtn.setAttribute("aria-pressed", currentPeriod() === "yearly" ? "true" : "false");
    }
    if (!input) return;
    const p = currentPeriod();
    const cap = capFor(p);
    const extraUnitPence = extraUnitFor(p);
    const basePence = p === "yearly" ? yearlyPenceFor(checkoutStatus, plan) : monthlyPenceFor(checkoutStatus, plan);
    const periodLabel = p === "yearly" ? "a year" : "a month";
    const n = seats();
    input.max = String(cap);
    input.value = String(n);
    minus.disabled = n <= included; plus.disabled = n >= cap;
    const extras = n - included;
    if (extras > 0) {
      extraLine.textContent = "Extra seats: " + extras + " x " + formatMoney(extraUnitPence) + " = " + formatMoney(extras * extraUnitPence) + " " + periodLabel + ".";
    } else if (extraUnitPence == null && anyExtras) {
      // Payload-honest preview (fix round 2, S8): this period sells no
      // extra seats in this environment (the payload presents no
      // extra-seat price for it), so the box quotes none — it says
      // which billing the extras are on instead of pricing extras at a
      // derived figure checkout would refuse.
      extraLine.textContent = "Extra seats are on " + (p === "yearly" ? "monthly" : "yearly") + " billing.";
    } else {
      extraLine.textContent = "No extra seats — " + included + " people included.";
    }
    total.textContent = "Total: " + formatMoney(basePence + extras * (extraUnitPence || 0)) + " " + periodLabel + " for " + n + " seats.";
  };
  if (period) {
    const toggle = el("div", "pub-period-toggle");
    toggle.setAttribute("role", "group");
    toggle.setAttribute("aria-label", "Billing period");
    monthlyBtn = btn("pub-period-btn", "Monthly", () => { period = "monthly"; render(); });
    monthlyBtn.id = prefix + "-period-monthly";
    yearlyBtn = btn("pub-period-btn", "Yearly", () => { period = "yearly"; render(); });
    yearlyBtn.id = prefix + "-period-yearly";
    toggle.append(monthlyBtn, yearlyBtn);
    wrap.appendChild(toggle);
  }
  if (anyExtras) {
    stepper = el("div", "pub-seat-stepper");
    stepper.setAttribute("role", "group");
    stepper.setAttribute("aria-label", "Number of seats");
    minus = btn("pub-seat-step", "−");
    minus.id = prefix + "-seat-minus"; minus.setAttribute("aria-label", "One fewer seat");
    const label = el("label", "pub-sr-only", "Seats");
    label.htmlFor = prefix + "-seat-count";
    input = el("input", "pub-seat-count");
    input.id = prefix + "-seat-count"; input.type = "number"; input.inputMode = "numeric";
    input.min = String(included); input.max = String(capFor(currentPeriod())); input.step = "1"; input.value = String(initialSeats);
    plus = btn("pub-seat-step", "+");
    plus.id = prefix + "-seat-plus"; plus.setAttribute("aria-label", "One more seat");
    const unit = el("span", "pub-seat-unit", "seats in total");
    unit.id = prefix + "-seat-unit";
    stepper.append(minus, label, input, plus, unit);
    extraLine = el("p", "pub-biz-extra-line");
    extraLine.id = prefix + "-extra-line"; extraLine.setAttribute("role", "status");
    total = el("p", "pub-biz-total");
    total.id = prefix + "-total"; total.setAttribute("role", "status");
    minus.addEventListener("click", () => { input.value = String(seats() - 1); render(); });
    plus.addEventListener("click", () => { input.value = String(seats() + 1); render(); });
    input.addEventListener("change", render);
    input.addEventListener("input", render);
    wrap.append(stepper, extraLine, total);
  }
  render();
  const start = btn(
    planId === "business" ? "primary pub-card-action pub-start-business" : "primary pub-card-action pub-start-team",
    planId === "business" ? "Start Business" : "Start Team",
    () => startCheckout(planId, { seats: seats(), billingPeriod: period || undefined, checkoutStatus, button: start }, say));
  start.id = planId === "business" ? "price-subscribe-business" : "price-subscribe-team";
  wrap.appendChild(start);
  return wrap;
}

export function planCard(plan, checkoutStatus, { onPick, say, picker } = {}) {
  const card = el("div", "pub-card");
  card.dataset.plan = plan.id;
  card.appendChild(el("h3", "pub-card-h", plan.name));
  card.appendChild(el("p", "pub-card-monthly", formatMoney(monthlyPenceFor(checkoutStatus, plan)) + " a month"));
  card.appendChild(el("p", "pub-card-yearly", formatMoney(yearlyPenceFor(checkoutStatus, plan)) + " a year"));
  if (plan.setupPence) card.appendChild(el("p", "pub-card-setup", formatMoney(plan.setupPence) + " set-up fee"));
  card.appendChild(el("p", "pub-card-trial", TRIAL_DAYS + "-day free trial"));
  const paused = !checkoutStatus || checkoutStatus.paused || !checkoutStatus.enabled;
  const note = say || (() => {});
  if (plan.id === "enterprise") {
    const a = el("a", "pub-card-action pub-contact", "Contact us");
    a.href = "support.html";
    card.appendChild(a);
    const talk = el("a", "pub-talk", "Talk to us — support@zintria.co.uk");
    talk.href = "mailto:support@zintria.co.uk";
    card.appendChild(talk);
  } else {
    if (plan.id === "solo") card.appendChild(soloBuyBox(plan, checkoutStatus, note));
    if (plan.id === "solo") {
      // FIN-073: Start Solo — the sign-up surface's Solo start control
      // (legacy signup: Start Solo/Team pick the plan and start it);
      // present on both mounts of this one card implementation.
      const startSolo = btn("primary pub-card-action pub-start-solo", "Start Solo", () => {
        if (onPick) onPick("solo");
        const input = card.querySelector("#seat-count");
        const boxEl = card.querySelector('input[name="addon"]');
        startCheckout("solo", { seats: clampSeatCount(input ? input.value : 1), notes: !!(boxEl && boxEl.checked), checkoutStatus, button: startSolo }, note);
      });
      startSolo.id = "price-start-solo";
      card.appendChild(startSolo);
    }
    if (plan.id === "team") {
      card.appendChild(extraSeatsBuyBox(plan, checkoutStatus, note, "team"));
      const more = el("p", "pub-more");
      // Team sells its own extra seats now (Julie's ruling, 24 Dec
      // 2026): with Team extras configured in the payload, the card
      // says so and points onward only above Team's own cap (15);
      // without configuration it keeps pointing at Business.
      const teamRow = catalogPlan(checkoutStatus, plan);
      more.append(document.createTextNode(
        teamRow && teamRow.extra_seat_pence != null
          ? "Team includes 5 people, with extra seats up to " + (teamRow.max_seats_with_extras || 15) + ". More than that? Business includes 10, with extra seats up to 20."
          : "More than 5 people? Business includes 10, with extra seats up to 20."));
      card.appendChild(more);
    }
    if (plan.id === "business") {
      card.appendChild(extraSeatsBuyBox(plan, checkoutStatus, note, "business"));
    }
    // FIN-078/079 config rule: Create an account renders only when
    // checkout is not paused (the paused suppression is staging config).
    if (!paused) {
      card.appendChild(btn("primary pub-card-action", "Create an account", () => { if (onPick) onPick(plan.id); }));
    }
  }
  if (onPick && plan.id !== "enterprise") {
    card.appendChild(btn("pub-pick", "Choose " + plan.name, () => onPick(plan.id)));
  }
  // FIN-077: the card itself is selectable — click / Enter / Space picks
  // it (clicks on controls inside the card keep their own action).
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.setAttribute("aria-pressed", "false");
  const pick = () => { if (onPick) onPick(plan.id); };
  card.addEventListener("click", (e) => { if (!e.target.closest("button, a, input, label")) pick(); });
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === card) { e.preventDefault(); pick(); }
  });
  return card;
}

export function planCards(host, checkoutStatus, opts = {}) {
  host.textContent = "";
  // One status line for the whole surface: checkout outcomes (incl. the
  // server's paused refusal) and card picks are painted here.
  const status = el("p", "pub-buy-note");
  status.id = "price-buy-note";
  status.setAttribute("role", "status");
  const say = (t) => { status.textContent = t || ""; };
  const innerPick = opts.onPick;
  const onPick = (id) => {
    for (const c of host.querySelectorAll(".pub-card")) {
      const on = c.dataset.plan === id;
      c.classList.toggle("pub-card-chosen", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    }
    host.dataset.chosen = id;
    if (innerPick) innerPick(id);
  };
  for (const plan of Object.values(PLANS)) host.appendChild(planCard(plan, checkoutStatus, { onPick, say, picker: !!opts.picker }));
  host.appendChild(status);
  const paused = !checkoutStatus || checkoutStatus.paused || !checkoutStatus.enabled;
  if (paused && checkoutStatus && checkoutStatus.message) {
    // The pause sentence, painted exactly once for the whole set (D-2).
    host.appendChild(el("p", "pub-pause-msg", checkoutStatus.message));
  }
  // Payload-driven (extra-seats build, 24 Dec 2026): the £75 line is
  // painted ONLY when the catalogue payload presents a plan's extra
  // seats as buyable (extra_seat_pence non-null), at the payload's own
  // amount and seat range — never unconditionally from the domain.js
  // display constant. Covers Team and Business, the plans that sell
  // extras.
  for (const extraPlan of [PLANS.team, PLANS.business]) {
    const row = catalogPlan(checkoutStatus, extraPlan);
    if (row && row.extra_seat_pence != null) {
      const capNote = row.max_seats_with_extras ? " (seats " + (row.max_seats + 1) + "–" + row.max_seats_with_extras + ")" : "";
      host.appendChild(el("p", "pub-extra-seat", "Extra seats on " + extraPlan.name + ": " + formatMoney(row.extra_seat_pence) + " per person a month" + capNote + "."));
    }
  }
  host.appendChild(el("p", "pub-yearly-line", "Yearly billing is available on the plans marked yearly at checkout, at ten times the monthly price for twelve months."));
  host.appendChild(el("p", "pub-trial-line", TRIAL_LINE));
  return host;
}

// FIN-072: glossary term buttons — the legacy Plans page's .term pattern:
// a button naming the term, toggling its plain-English note.
const GLOSSARY = [
  ["automated tasks", "An automated task is a job Gia prepares for you, you approve, and the system then carries out — filing a document, sending a chase, processing an invoice, once you have approved it. Each plan includes a set number each month."],
  ["Meeting notes", "Meeting Notes: £9.95 a month. Currently available with Solo at checkout. It stays off until you add it. It does not join the call. You can paste the text onto the day for free instead."],
  ["Voice", "Tap the microphone to speak to Gia; tap Listen to hear her read a reply. Voice starts only when you tap — Zintria has no wake word and Gia does not listen in the background."],
  ["Automated tasks", "We warn you when you have used 80% of the included automated tasks. There is no charge for automated tasks and no maximum — passing the included number changes nothing, and your work carries on as normal."],
];
export function glossary(host) {
  const wrap = el("div", "pub-glossary");
  wrap.appendChild(el("h2", "pub-h2", "What the words mean"));
  for (const [term, noteText] of GLOSSARY) {
    const row = el("div", "pub-term-wrap");
    const b = btn("pub-term", term);
    b.setAttribute("aria-expanded", "false");
    const note = el("p", "pub-term-note", noteText);
    note.hidden = true;
    b.addEventListener("click", () => {
      const open = note.hidden;
      note.hidden = !open;
      b.setAttribute("aria-expanded", open ? "true" : "false");
    });
    row.append(b, note);
    wrap.appendChild(row);
  }
  host.appendChild(wrap);
  return wrap;
}

// The sign-up plan picker (§5.3): all four plans + the trial sentence.
export function signUpPicker(host, checkoutStatus) {
  const wrap = el("div", "pub-picker");
  // Item S (audit 44 drift 5): there is NO account-creation form in this
  // build (the #signup flow is owned by the separate onboarding-expansion
  // build), so this short privacy note sits on the closest signup surface
  // that exists here — the sign-up plan picker. Wording verified against
  // main.py auth_signup + sessions.register_account + legal_acceptance:
  // the details given at sign-up create the account and its workspace,
  // and who accepted which Terms and Privacy versions, and when, is
  // recorded. No retention period or sharing promise is stated — the
  // code supports neither claim.
  const privNote = el("p", "pub-picker-note priv-note", "When you sign up, the details you give create your account and workspace, and we record who accepted which versions of the Terms and Privacy policy, and when. See the ");
  const privLink = el("a", null, "Privacy policy"); privLink.href = "/ui/legal/privacy.html";
  privNote.appendChild(privLink);
  privNote.appendChild(document.createTextNode(" for how we handle your information."));
  wrap.appendChild(privNote);
  const chosen = el("p", "pub-picker-chosen");
  chosen.setAttribute("role", "status");
  planCards(wrap, checkoutStatus, { picker: true, onPick: (id) => { chosen.textContent = PLANS[id].name; wrap.dataset.chosen = id; } });
  wrap.appendChild(chosen);
  host.appendChild(wrap);
  return wrap;
}

function footer(host) {
  const f = el("footer", "pub-footer");
  // FIN-081: the five-link set the server /pricing footer carries —
  // Support / Privacy / Terms / About / Sign in — plus the clean set.
  const links = [["Support", "support.html"], ["Privacy", "/ui/legal/privacy.html"], ["Terms", "/ui/legal/terms.html"], ["About", "/ui/legal/about.html"], ["Sign in", "index.html#signin"], ["Cookies", "/ui/legal/cookies.html"], ["Accessibility", "/ui/legal/accessibility.html"], ["Status", "/status"], ["Affiliates", "/affiliates"], ["Pricing", "pricing.html"]];
  for (const [label, href] of links) {
    const a = el("a", "pub-foot-link", label);
    a.href = href; f.appendChild(a);
  }
  f.appendChild(el("p", "pub-address", ADDRESS_LINE));
  host.appendChild(f);
  return f;
}

async function checkoutStatus() {
  try {
    const r = await apiFetch("/billing/checkout-status", {});
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

// ------------------------------------------------------------ pricing page
async function pricingPage() {
  const host = document.getElementById("pub-pricing");
  if (!host) return;
  const status = await checkoutStatus();
  // ONE card set only (D-2): the sign-up picker is a separate component
  // (signUpPicker, §5.3) and is NOT mounted on this page — mounting it
  // here painted all four cards a second time on the same page.
  planCards(host, status);
  glossary(host);
  footer(document.body);
}

// ------------------------------------------------------------ public support page
async function supportPage() {
  const host = document.getElementById("pub-support");
  if (!host) return;
  host.appendChild(el("h1", "pub-h", "Support"));
  host.appendChild(el("p", "pub-line", "Email only: support@zintria.co.uk"));
  const mail = el("a", "pub-mail", "support@zintria.co.uk");
  mail.href = "mailto:support@zintria.co.uk";
  host.appendChild(mail);
  const input = el("input", "pub-help-search");
  input.type = "search"; input.setAttribute("aria-label", "Search help");
  const status = el("p", "pub-status"); status.setAttribute("role", "status");
  const list = el("ul", "pub-help-list");
  const view = el("div", "pub-help-article");
  const all = [];
  const render = (q) => {
    list.textContent = ""; view.textContent = "";
    const rows = q ? all.filter((a) => (a.title + " " + (a.body || "")).toLowerCase().includes(q.toLowerCase())) : all;
    // Grouped by the server's categories, as on the signed-in Support
    // screen (Wave 7 fix round, fidelity pass) — not one flat column.
    let lastCat = null;
    for (const a of rows) {
      if (a.category && a.category !== lastCat) {
        lastCat = a.category;
        const head = el("li", "pub-help-cat-li");
        head.appendChild(el("h3", "pub-help-cat", a.category));
        list.appendChild(head);
      }
      const li = el("li");
      li.appendChild(btn("pub-help-row", a.title, () => {
        view.textContent = "";
        view.appendChild(el("h2", "pub-help-h", a.title));
        view.appendChild(el("p", "pub-line", a.body || ""));
        view.appendChild(btn("pub-help-back", "Back to all help", () => { view.textContent = ""; }));
      }));
      list.appendChild(li);
    }
  };
  try {
    const r = await apiFetch("/help/articles", {});
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    for (const c of j.categories || []) for (const a of c.articles || []) all.push({ ...a, category: c.category || c.name || "" });
    render("");
  } catch {
    status.textContent = "Help could not load. Email support@zintria.co.uk for help.";
  }
  input.addEventListener("input", () => render(input.value.trim()));
  host.append(input, status, list, view);
  footer(document.body);
}

// ------------------------------------------------------------ affiliates page (link surface, §5.2)
function affiliatesPage() {
  const host = document.getElementById("pub-affiliates");
  if (!host) return;
  host.appendChild(el("h1", "pub-h", "Affiliates"));
  const a = el("a", "pub-affiliates-link", "Zintria Affiliate Programme");
  a.href = "/affiliates";
  host.appendChild(a);
  footer(document.body);
}

// ------------------------------------------------------------ offline page
function offlinePage() {
  const host = document.getElementById("pub-offline");
  if (!host) return;
  host.appendChild(el("h1", "pub-h", "You're offline"));
  host.appendChild(el("p", "pub-line", "Check your connection, then try again."));
  host.appendChild(btn("primary pub-retry", "Try again", () => window.location.reload()));
}

pricingPage();
supportPage();
affiliatesPage();
offlinePage();
