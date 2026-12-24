// domain.js — business rules that must agree everywhere, each defined exactly once.
// Consolidation plan §3: pricing, date/number formatting, topic classification, pack definitions live here.
// Rulings: A16 (one pricing source), A17 (7-day trial), B22 (one gold), B11 (no duplicated helpers).

// ---- Pricing — the ONE source (ruling A16; approved by Julie 7 Dec 2026) ----
// Every screen that shows a price reads it from here. No other file may carry a price figure.
export const PLANS = Object.freeze({
  solo:       Object.freeze({ id: "solo",       name: "Solo",       monthlyPence: 3900,   maxSeats: 1,  setupPence: 0 }),
  team:       Object.freeze({ id: "team",       name: "Team",       monthlyPence: 37900,  maxSeats: 5,  setupPence: 0 }),
  business:   Object.freeze({ id: "business",   name: "Business",   monthlyPence: 74900,  maxSeats: 10, setupPence: 0 }),
  enterprise: Object.freeze({ id: "enterprise", name: "Enterprise", monthlyPence: 187500, maxSeats: 25, setupPence: 49900, minTermMonths: 12 }),
});
export const EXTRA_SEAT_PENCE_PER_MONTH = 7500;
export const YEARLY_MONTHS_CHARGED = 10; // yearly = 10 × monthly (A16)
export const TRIAL_DAYS = 7;             // A17 — for everyone, no promo variants

export function planById(id) {
  return PLANS[id] || null;
}
export function yearlyPence(plan) {
  return plan.monthlyPence * YEARLY_MONTHS_CHARGED;
}

// ---- Money formatting — one formatter ----
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
export function formatMoney(pence, { trimZeroPence = true } = {}) {
  if (pence === null || pence === undefined || Number.isNaN(pence)) return "";
  const v = pence / 100;
  if (trimZeroPence && Number.isInteger(v)) return "£" + v.toLocaleString("en-GB");
  return gbp.format(v);
}

// ---- Dates — one formatter (folds in zd2-hp1's plain-English dates) ----
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export function formatDatePlain(d) {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.getDate() + " " + MONTHS[dt.getMonth()] + " " + dt.getFullYear();
}
export function formatDateShort(d) {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.getDate() + " " + MONTHS[dt.getMonth()].slice(0, 3) + " " + dt.getFullYear();
}

// ---- Brand token — FULL-COLOUR FIX 23 Dec 2026: the comparison build's
// own final accent (#f3e7ca, their styles.css :root L1017). The old
// build's #E8D3A6 is deleted everywhere, this constant included. ----
export const GOLD = "#f3e7ca";

// ---- Demo catalogue — the ONE demo module (consolidation plan §4;
// Wave 7 fix round, Item F, per research/demo-list-delete-design-
// 2026-12-20.md §5.5). Names verified at build time against the
// showcase's own backend labels, as the design note's §1.7 requires:
// demo_prefs_api.py states "lh = Little Horizons, rt = The Local Table,
// cn = Hartley Builders" (nq a legacy alias for rt), and ob8_api.py's
// _DEMO_LABELS agrees (restaurant -> "The Local Table"). The legacy
// storage inventory's "North Quay" is a CLIENT inside the rt demo
// (North Quay Freight Co, packages/business_memory/north_quay.py), not
// the demo's display name — Julie's name is painted.
// Entry/exit ride the existing session key zintria_try_demo and the
// api.js step-10 write guard, exactly as My Day's demo desks do.
// DEMO MECHANISM (rewritten 21 Dec 2026, fix programme Group C — the old
// "flag over the user's own workspace" behaviour is DELETED, spec item 12):
// while the flag is set, api.js step 3b answers every tenant content read
// from the active demo's client-side seeded dataset in src/demo-data.js
// and dispatches nothing to the user's tenant; the step-10 write guard
// refuses every demo write. The per-demo Delete's backend piece (a
// per-user dismissal record: user_demo_dismissals + POST
// /auth/demo-dismiss + /auth/demo-restore, migration 177) is built; the
// panel Delete buttons themselves are shell work (app.js, phase 2).
export const DEMOS = Object.freeze([
  Object.freeze({ code: "lh", name: "Little Horizons", trade: "Nursery", pack: "nursery" }),
  Object.freeze({ code: "rt", name: "The Local Table", trade: "Restaurant", pack: "restaurant" }),
  Object.freeze({ code: "cn", name: "Hartley Builders", trade: "Construction", pack: "construction" }),
]);
// ---- Page eyebrow — the ONE source (round-12 fidelity fix) ----
// The reference's shared pageHead() prints `Zintria · <workspace name>`
// above every inner page's H1. The workspace name is the active demo's
// company (the same name Marketing's and Team's eyebrows already read),
// or, in a connected account, the shell's painted workspace name — the
// same fallback Team's eyebrow uses. Nothing is invented.
import { demoDataset } from "./demo-data.js";
export function workspaceEyebrow() {
  const demo = activeDemo();
  if (demo) {
    const ds = demoDataset(demo.code);
    return "Zintria · " + ((ds && ds.company) || demo.name);
  }
  try {
    const shell = document.getElementById("shell-ws-name");
    const painted = shell && shell.textContent.trim();
    if (painted && painted !== "Your workspace") return "Zintria · " + painted;
  } catch { /* no document (tests) */ }
  return "Zintria";
}
export function demoByCode(code) { return DEMOS.find((d) => d.code === code) || null; }
export function activeDemo() {
  try { return demoByCode(sessionStorage.getItem("zintria_try_demo")); } catch { return null; }
}
// Per-user dismissal (spec item 10, phase 2): the SERVER record is the truth
// (user_demo_dismissals via /auth/me, migration 177); state.js is its single
// writer and mirrors it in the localStorage cache named here. enterDemo is
// the defence-in-depth reader (design §5.4): a dismissed code is refused
// even if a stale paint or a programmatic call offers it.
export function demoDismissedCodes() {
  try {
    const v = JSON.parse(localStorage.getItem("zintria_demo_dismissed") || "[]");
    return Array.isArray(v) ? v.filter((c) => demoByCode(c)) : [];
  } catch { return []; }
}
function noteDemoModeChanged() {
  try { window.dispatchEvent(new CustomEvent("zintria:demo-mode")); } catch { /* no window (tests) */ }
}
export function enterDemo(code) {
  if (!demoByCode(code)) return false;
  if (demoDismissedCodes().includes(code)) return false; // dismissed for this user (§5.4)
  try {
    if (sessionStorage.getItem("zintria_try_demo")) return false; // leave the open demo first (§5.3)
    sessionStorage.setItem("zintria_try_demo", code);
  } catch { return false; }
  noteDemoModeChanged();
  return true;
}
export function exitDemoMode() {
  try { sessionStorage.removeItem("zintria_try_demo"); } catch { /* storage blocked */ }
  noteDemoModeChanged();
}

/**
 * Worked-example value model used by the public Zintria value presentation and
 * the Finance screen. These are estimates from the published EA task assumptions,
 * not measured activity telemetry or guaranteed financial returns.
 */


