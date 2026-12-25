// bookings.js — Appointment Booking System, owner surfaces (SPEC §§6.1, 7, 9.1–9.2;
// DESIGN §§3–4). NEW file (SPEC §14: new files first).
//
// Contents: the shared helpers + slot engine (the JS twin of SPEC §7 used by
// the demo branch and by manual-entry clash pre-checks; the server engine is
// authoritative in a live workspace), the data layer (live API per SPEC §6.1;
// demo = session-local store seeded from demo-data.js, SPEC §12), the owner
// Day/Week views mounted inside Calendar by gap-pages.js's minimal hook, the
// booking detail modal and the manual-entry / rearrange form (DESIGN §3.4–3.5).
//
// No polling anywhere: data loads on mount and on explicit user actions only
// (DESIGN decision 10). No slot hold: a chosen slot is re-validated at save /
// confirm time and a clash is a designed, recoverable error (DESIGN decision 3).

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";

// ------------------------------------------------------------ small helpers
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
export function btn(cls, label, onClick) {
  const b = el("button", cls, label);
  b.type = "button";
  if (typeof label === "string" && label.startsWith("＋")) b.classList.add("btn-plus");
  if (onClick) b.addEventListener("click", onClick);
  return b;
}
export function toast(message, isError) {
  let host = document.querySelector(".b2-toast-root");
  if (!host) { host = el("div", "b2-toast-root"); host.setAttribute("role", "status"); host.setAttribute("aria-live", "polite"); document.body.appendChild(host); }
  const t = el("div", "b2-toast" + (isError ? " error" : ""), message);
  host.appendChild(t);
  setTimeout(() => { t.remove(); }, 4200);
}
export function tenantBase() { return "/tenants/" + (getState().tenantId || "demo"); }
export async function apiJson(path, opts = {}) {
  try {
    const r = await apiFetch(tenantBase() + path, { headers: { ...authHeaders(), ...(opts.body ? { "Content-Type": "application/json" } : {}) }, ...opts });
    const j = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, body: j };
  } catch { return { ok: false, status: 0, body: null }; }
}
export function itemsOf(j) {
  if (!j) return [];
  if (Array.isArray(j)) return j;
  return j.items || j.results || j.records || [];
}

// ------------------------------------------------------------ dates / times
// All internal timestamps are ISO strings; demo data uses naive local ISO
// (no zone suffix) so Date.parse reads them in the browser's local zone,
// which is the workspace zone for the demo. Live data carries UTC ISO and
// is converted by the same Date machinery.
export function isoDate(d) {
  const x = new Date(d);
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}
export function todayStr() { return isoDate(new Date()); }
export function addDaysStr(s, n) { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); }
export function weekdayOf(s) { return (new Date(s + "T12:00:00").getDay() + 6) % 7; } // 0 = Monday
export function hmToMin(hm) { const [h, m] = String(hm || "00:00").split(":").map(Number); return (h || 0) * 60 + (m || 0); }
export function minToHm(min) { return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); }
export function localIso(dateStr, hm) { return dateStr + "T" + hm + ":00"; }
export function minsOfDay(iso) { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); }
export function fmtTime(iso) { const d = new Date(iso); return isNaN(d) ? "" : String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
export function fmtDayFull(s) {
  const d = new Date(s + "T12:00:00");
  return isNaN(d) ? s : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
export function fmtDayShort(s) {
  const d = new Date(s + "T12:00:00");
  return isNaN(d) ? s : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
export function durationWords(min) {
  min = Number(min) || 0;
  if (min < 60) return min + " minutes";
  const h = Math.floor(min / 60), m = min % 60;
  return h + (h === 1 ? " hour" : " hours") + (m ? " " + m + " minutes" : "");
}
export function gapWords(min) {
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return h + " hr" + (m ? " " + m + " min" : "");
}
export function priceText(pence) {
  if (pence == null) return "";
  return "£" + (Number(pence) / 100).toLocaleString("en-GB", { minimumFractionDigits: Number(pence) % 100 ? 2 : 0, maximumFractionDigits: 2 });
}
export function cutoffWords(min) {
  min = Number(min) || 0;
  if (!min) return "";
  if (min % 1440 === 0) return (min / 1440) + (min === 1440 ? " day" : " days") + " before your appointment";
  if (min % 60 === 0) return (min / 60) + (min === 60 ? " hour" : " hours") + " before your appointment";
  return min + " minutes before your appointment";
}

// ------------------------------------------------------------ statuses (DESIGN §4)
export const STATUS_META = {
  booked: { word: "Booked", cls: "pending", border: "#f3e7ca" },
  confirmed: { word: "Confirmed", cls: "draft", border: "#cbd2dc" },
  arrived: { word: "Arrived", cls: "arrived", border: "#fffaf0" },
  completed: { word: "Completed", cls: "", border: "#b9d5c6" },
  no_show: { word: "No-show", cls: "blocked", border: "#e4a8aa" },
  cancelled: { word: "Cancelled", cls: "cancelled", border: "#464d58" },
};
export function statusPill(status) {
  const m = STATUS_META[status] || STATUS_META.booked;
  return el("span", "status" + (m.cls ? " " + m.cls : ""), m.word);
}
export const ACTIVE_STATUSES = ["booked", "confirmed", "arrived"];

// ------------------------------------------------------------ demo store (SPEC §12)
// Demo writes live in a session-local mutable copy of the dataset's
// appointments block (demoResolve receives no method/body — SPEC §2.8/§12).
const demoKey = () => "zintria_demo_appts_" + (activeDemo() ? activeDemo().code : "none");
let demoCache = null;
export function isDemoMode() { return !!activeDemo(); }

export async function loadData() {
  if (isDemoMode()) {
    if (demoCache) return demoCache;
    try {
      const raw = sessionStorage.getItem(demoKey());
      if (raw) { demoCache = JSON.parse(raw); return demoCache; }
    } catch { /* fall through to seed */ }
    const r = await apiJson("/appointments/data");
    const block = (r.body && r.body.appointments) || null;
    const ctx = (r.body && r.body.context) || { appointment_shaped: !!block, enabled: !!(block && block.settings && block.settings.enabled), trade: null, public_url: null, business_name: "" };
    demoCache = {
      mode: "demo", ctx,
      business_name: (r.body && r.body.business_name) || ctx.business_name || "",
      settings: block ? block.settings : null,
      services: block ? block.services : [],
      staff: block ? block.staff : [],
      hours: block ? block.hours : [],
      service_staff: block ? block.service_staff : [],
      bookings: block ? block.bookings : [],
      leave: (r.body && r.body.leave) || [],
    };
    saveDemoData();
    return demoCache;
  }
  // Live: assemble from the SPEC §6.1 endpoints.
  const ctxR = await apiJson("/appointments/context");
  const ctx = ctxR.body || { appointment_shaped: false, enabled: false };
  const data = { mode: "live", ctx, business_name: ctx.business_name || "", settings: ctx.settings || null, services: [], staff: [], hours: [], service_staff: [], bookings: [], leave: [] };
  if (!ctx.appointment_shaped) return data;
  const [setR, svcR, stfR, bkR] = await Promise.all([
    apiJson("/appointments/settings"), apiJson("/appointments/services"),
    apiJson("/appointments/staff"), apiJson("/appointments/bookings?from=" + addDaysStr(todayStr(), -31) + "&to=" + addDaysStr(todayStr(), 370)),
  ]);
  if (setR.body) data.settings = setR.body.settings || setR.body;
  data.services = itemsOf(svcR.body);
  data.staff = itemsOf(stfR.body);
  data.bookings = itemsOf(bkR.body);
  for (const s of data.staff) {
    const h = await apiJson("/appointments/staff/" + encodeURIComponent(s.id) + "/hours");
    for (const row of itemsOf(h.body)) data.hours.push({ ...row, staff_id: row.staff_id || s.id });
    if (Array.isArray(h.body && h.body.service_staff)) data.service_staff.push(...h.body.service_staff);
  }
  // service_staff may ride on the services response; normalise both shapes.
  for (const svc of data.services) {
    if (Array.isArray(svc.staff_ids)) for (const sid of svc.staff_ids) data.service_staff.push({ service_id: svc.id, staff_id: sid });
  }
  return data;
}
export function saveDemoData() {
  if (!demoCache) return;
  try { sessionStorage.setItem(demoKey(), JSON.stringify(demoCache)); } catch { /* session only */ }
}
export async function apptContext() {
  const d = await loadData();
  return d.ctx;
}
export function invalidateData() { demoCache = null; }

// ------------------------------------------------------------ lookups
export function serviceById(data, id) { return data.services.find((s) => s.id === id) || null; }
export function staffById(data, id) { return data.staff.find((s) => s.id === id) || null; }
export function staffForService(data, serviceId) {
  const ids = data.service_staff.filter((x) => x.service_id === serviceId).map((x) => x.staff_id);
  return data.staff.filter((s) => ids.includes(s.id) && s.active !== false);
}
export function servicesForStaff(data, staffId) {
  const ids = data.service_staff.filter((x) => x.staff_id === staffId).map((x) => x.service_id);
  return data.services.filter((s) => ids.includes(s.id) && s.active !== false);
}

// ------------------------------------------------------------ slot engine (SPEC §7 twin)
// Busy facts for one staff member on one local date. Returns classified
// intervals so the owner view can distinguish gap / break / buffer / taken /
// not-working / leave from the same facts (SPEC §9.2).
export function dayFacts(data, staffId, dateStr) {
  const staff = staffById(data, staffId);
  const wd = weekdayOf(dateStr);
  const work = data.hours.filter((h) => h.staff_id === staffId && h.kind === "work" && Number(h.weekday) === wd)
    .map((h) => ({ start: hmToMin(h.starts_local), end: hmToMin(h.ends_local) }));
  const breaks = data.hours.filter((h) => h.staff_id === staffId && h.kind === "break" && Number(h.weekday) === wd)
    .map((h) => ({ start: hmToMin(h.starts_local), end: hmToMin(h.ends_local) }));
  let leave = null;
  if (staff) {
    const name = String(staff.display_name || "").trim().toLowerCase();
    for (const lv of data.leave || []) {
      if (String(lv.person_name || "").trim().toLowerCase() !== name) continue;
      if (!["approved", "recorded"].includes(lv.status || "recorded")) continue;
      const from = lv.starts_on || lv.start_on, to = lv.ends_on || lv.end_on;
      if (from && to && dateStr >= from && dateStr <= to) { leave = { kind: lv.kind || "leave", ends_on: to }; break; }
    }
  }
  const bookings = data.bookings.filter((b) => b.staff_id === staffId && isoDate(new Date(b.starts_at)) === dateStr && b.status !== "cancelled")
    .map((b) => ({ booking: b, start: minsOfDay(b.starts_at), end: minsOfDay(b.ends_at), bufferEnd: minsOfDay(b.buffer_ends_at || b.ends_at) }));
  const day_state = leave ? "leave" : (!work.length ? "not_working" : "working");
  return { staff, work, breaks, leave, bookings, day_state };
}
function busyIntervals(facts, includeTerminal) {
  const out = [];
  for (const br of facts.breaks) out.push({ start: br.start, end: br.end, kind: "break" });
  for (const bk of facts.bookings) {
    if (!includeTerminal && !ACTIVE_STATUSES.includes(bk.booking.status)) continue;
    out.push({ start: bk.start, end: bk.bufferEnd, kind: "booking", booking: bk.booking });
  }
  return out;
}
function overlaps(aStart, aEnd, bStart, bEnd) { return aStart < bEnd && bStart < aEnd; }

// free_starts: SPEC §7 steps 1–6. staffSel = a staff id or "first_available".
// Returns [{staff_id, starts_at (local ISO), time "HH:MM"}] — for
// first_available the starts are unioned (one entry per start, first staff
// in id order who can take it — the deterministic resolution of §5.3 step 3).
export function freeStarts(data, serviceId, staffSel, dateStr, opts = {}) {
  const svc = serviceById(data, serviceId);
  const settings = data.settings || {};
  if (!svc || svc.active === false) return [];
  if (opts.publicRoute && svc.bookable_online === false) return [];
  const today = todayStr();
  if (dateStr < today) return [];
  if (dateStr > addDaysStr(today, Number(settings.booking_window_days || 60))) return [];
  const span = Number(svc.duration_minutes || 0) + Number(svc.buffer_minutes || 0);
  if (!span) return [];
  const step = settings.slot_step_minutes ? Number(settings.slot_step_minutes) : span;
  const candidates = staffSel === "first_available"
    ? staffForService(data, serviceId).filter((s) => !opts.publicRoute || s.bookable_online !== false)
    : staffForService(data, serviceId).filter((s) => s.id === staffSel);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const minNotice = opts.ignoreNotice ? 0 : Number(settings.min_notice_minutes || 0);
  const byStart = new Map();
  for (const person of [...candidates].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const facts = dayFacts(data, person.id, dateStr);
    if (facts.day_state !== "working") continue;
    const busy = busyIntervals(facts, false).filter((iv) => !(opts.ignoreBookingId && iv.booking && iv.booking.id === opts.ignoreBookingId));
    for (const block of facts.work) {
      for (let start = block.start; start + span <= block.end; start += step) {
        const end = start + span;
        if (dateStr === today && start < nowMin + minNotice) continue;
        if (busy.some((iv) => overlaps(start, end, iv.start, iv.end))) continue;
        const key = start;
        if (!byStart.has(key)) byStart.set(key, { staff_id: person.id, starts_at: localIso(dateStr, minToHm(start)), time: minToHm(start) });
      }
    }
  }
  return [...byStart.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}
// Day state for the public day strip (SPEC §6.2 days): available /
// fully_booked / not_working (leave reads as not_working to clients, §7 step 2).
export function publicDayState(data, serviceId, staffSel, dateStr) {
  const settings = data.settings || {};
  if (dateStr < todayStr() || dateStr > addDaysStr(todayStr(), Number(settings.booking_window_days || 60))) return "not_working";
  if (freeStarts(data, serviceId, staffSel, dateStr, { publicRoute: true }).length) return "available";
  const candidates = staffSel === "first_available" ? staffForService(data, serviceId) : staffForService(data, serviceId).filter((s) => s.id === staffSel);
  const anyWorking = candidates.some((p) => dayFacts(data, p.id, dateStr).work.length && !dayFacts(data, p.id, dateStr).leave);
  return anyWorking ? "fully_booked" : "not_working";
}
// Gaps inside one person's day (owner view, DESIGN §3.3): free segments of
// the working window after breaks/bookings/buffers are removed.
export function gapsFor(data, staffId, dateStr) {
  const facts = dayFacts(data, staffId, dateStr);
  if (facts.day_state !== "working") return [];
  const busy = busyIntervals(facts, false).sort((a, b) => a.start - b.start);
  const gaps = [];
  for (const block of facts.work) {
    let cur = block.start;
    for (const iv of busy) {
      if (iv.end <= block.start || iv.start >= block.end) continue;
      if (iv.start > cur) gaps.push({ start: cur, end: Math.min(iv.start, block.end) });
      cur = Math.max(cur, iv.end);
    }
    if (cur < block.end) gaps.push({ start: cur, end: block.end });
  }
  return gaps.filter((g) => g.end > g.start);
}
export function shortestSpan(data, staffId) {
  const svcs = servicesForStaff(data, staffId).filter((s) => s.active !== false);
  if (!svcs.length) return 0;
  return Math.min(...svcs.map((s) => Number(s.duration_minutes || 0) + Number(s.buffer_minutes || 0)));
}

// ------------------------------------------------------------ writes
// createBooking runs the FULL §7 re-validation in demo mode (the demo must
// refuse a double-booking too, SPEC §12); in live mode the server does it
// and this surfaces its typed errors. Returns {booking} or throws {code,message}.
export async function createBooking(data, payload) {
  if (data.mode === "demo") {
    const svc = serviceById(data, payload.service_id);
    if (!svc) throw { code: "service_inactive", message: "That service is not available." };
    const dateStr = String(payload.starts_at).slice(0, 10);
    const free = freeStarts(data, payload.service_id, payload.staff_id || "first_available", dateStr, { publicRoute: payload.source === "public" });
    const want = free.find((f) => f.starts_at.slice(0, 16) === String(payload.starts_at).slice(0, 16) && (payload.staff_id === "first_available" || !payload.staff_id || f.staff_id === payload.staff_id));
    if (!want) throw { code: "slot_taken", message: "That time has just been taken." };
    const startMs = Date.parse(payload.starts_at);
    const booking = {
      id: "appt-" + Math.random().toString(36).slice(2, 10),
      service_id: svc.id, staff_id: want.staff_id,
      client_name: payload.client_name, client_email: payload.client_email || "", client_phone: payload.client_phone || "",
      party_size: payload.party_size || null, notes: payload.notes || "",
      starts_at: payload.starts_at,
      ends_at: new Date(startMs + Number(svc.duration_minutes) * 60000).toISOString().slice(0, 19),
      buffer_ends_at: new Date(startMs + (Number(svc.duration_minutes) + Number(svc.buffer_minutes)) * 60000).toISOString().slice(0, 19),
      status: data.settings && data.settings.auto_confirm === false ? "booked" : "confirmed",
      source: payload.source || "manual", cancelled_by: null, cancelled_at: null, cancel_reason: "",
      created_at: new Date().toISOString(), confirmation_sent_at: payload.client_email ? new Date().toISOString() : null,
      reminder_sent_at: null,
    };
    // ends_at as local ISO: rebuild from local parts so minsOfDay lines up.
    booking.ends_at = localIso(dateStr, minToHm(hmToMin(String(payload.starts_at).slice(11, 16)) + Number(svc.duration_minutes)));
    booking.buffer_ends_at = localIso(dateStr, minToHm(hmToMin(String(payload.starts_at).slice(11, 16)) + Number(svc.duration_minutes) + Number(svc.buffer_minutes)));
    data.bookings.push(booking);
    saveDemoData();
    return booking;
  }
  const r = await apiJson("/appointments/bookings", {
    method: "POST",
    headers: { "Idempotency-Key": payload.idempotency_key || "" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw { code: (r.body && r.body.detail && r.body.detail.code) || (r.body && r.body.code) || "error", message: (r.body && r.body.detail && r.body.detail.message) || "The booking could not be saved." };
  invalidateData();
  return r.body;
}
export async function setBookingStatus(data, booking, status) {
  if (data.mode === "demo") { booking.status = status; booking["status_at_" + status] = new Date().toISOString(); saveDemoData(); return booking; }
  const r = await apiJson("/appointments/bookings/" + encodeURIComponent(booking.id) + "/status", { method: "POST", body: JSON.stringify({ status }) });
  if (!r.ok) throw { code: "error", message: "That change could not be saved." };
  invalidateData();
  return r.body;
}
export async function cancelBooking(data, booking, { reason = "", notify = true } = {}) {
  if (data.mode === "demo") {
    booking.status = "cancelled"; booking.cancelled_by = "business"; booking.cancelled_at = new Date().toISOString(); booking.cancel_reason = reason;
    saveDemoData(); return booking;
  }
  const r = await apiJson("/appointments/bookings/" + encodeURIComponent(booking.id) + "/cancel", { method: "POST", body: JSON.stringify({ reason, notify_client: notify }) });
  if (!r.ok) throw { code: "error", message: "The booking could not be cancelled." };
  invalidateData();
  return r.body;
}
export async function rearrangeBooking(data, booking, newStartIso, opts = {}) {
  if (data.mode === "demo") {
    const dateStr = String(newStartIso).slice(0, 10);
    const free = freeStarts(data, opts.service_id || booking.service_id, opts.staff_id || booking.staff_id, dateStr, { ignoreBookingId: booking.id, ignoreNotice: true });
    const want = free.find((f) => f.starts_at.slice(0, 16) === String(newStartIso).slice(0, 16));
    if (!want) throw { code: "slot_taken", message: "That time clashes with another booking." };
    const svc = serviceById(data, opts.service_id || booking.service_id);
    const startMin = hmToMin(String(newStartIso).slice(11, 16));
    booking.starts_at = newStartIso;
    booking.ends_at = localIso(dateStr, minToHm(startMin + Number(svc.duration_minutes)));
    booking.buffer_ends_at = localIso(dateStr, minToHm(startMin + Number(svc.duration_minutes) + Number(svc.buffer_minutes)));
    if (opts.service_id) booking.service_id = opts.service_id;
    if (opts.staff_id) booking.staff_id = opts.staff_id;
    booking.reminder_sent_at = null;
    saveDemoData(); return booking;
  }
  const r = await apiJson("/appointments/bookings/" + encodeURIComponent(booking.id) + "/rearrange", { method: "POST", body: JSON.stringify({ starts_at: newStartIso, service_id: opts.service_id, staff_id: opts.staff_id, allow_outside_hours: !!opts.allowOutsideHours }) });
  if (!r.ok) throw { code: (r.body && r.body.detail && r.body.detail.code) || "error", message: (r.body && r.body.detail && r.body.detail.message) || "The booking could not be rearranged." };
  invalidateData();
  return r.body;
}

// ------------------------------------------------------------ booking detail (DESIGN §3.4)
function historyLine(b) {
  const parts = [];
  if (b.created_at) parts.push("Booked " + fmtDayShort(isoDate(new Date(b.created_at))) + " " + fmtTime(b.created_at));
  if (b.status === "cancelled" && b.cancelled_at) parts.push("Cancelled " + fmtDayShort(isoDate(new Date(b.cancelled_at))) + " " + fmtTime(b.cancelled_at) + (b.cancelled_by ? " by " + (b.cancelled_by === "client" ? "the client" : "the business") : ""));
  return parts.join(" · ");
}
export function openBookingDetail(data, booking, onChange) {
  const svc = serviceById(data, booking.service_id);
  const person = staffById(data, booking.staff_id);
  const body = el("div");
  const head = el("div", "bk-detail-head");
  head.appendChild(el("b", null, (svc ? svc.name : "Booking") + " — " + booking.client_name));
  head.appendChild(statusPill(booking.status));
  body.appendChild(head);
  const facts = [
    ["When", fmtDayFull(isoDate(new Date(booking.starts_at))) + ", " + fmtTime(booking.starts_at) + " – " + fmtTime(booking.ends_at) + (svc && svc.buffer_minutes ? " (+" + svc.buffer_minutes + " min buffer)" : "")],
    ["With", person ? person.display_name : ""],
    ["Booked via", booking.source === "public" ? "Public page" : booking.source === "gia" ? "Gia — prepared" : "Added by staff"],
  ];
  if (booking.party_size) facts.push(["Party size", String(booking.party_size)]);
  if (svc && svc.price_pence != null) facts.push(["Price", priceText(svc.price_pence) + " · Pay at appointment"]);
  if (booking.client_email) facts.push(["Client email", booking.client_email]);
  if (booking.client_phone) facts.push(["Client phone", booking.client_phone]);
  if (booking.notes) facts.push(["Note from client", booking.notes]);
  if (booking.client_email && !booking.confirmation_sent_at && ACTIVE_STATUSES.includes(booking.status)) facts.push(["Email", "Confirmation email not sent"]);
  for (const [k, v] of facts) {
    if (!v) continue;
    const row = el("div", "settings-row");
    const copy = el("div"); copy.appendChild(el("b", null, k));
    const val = el("small", null, v);
    if (k === "Client email") { const a = el("a", null, v); a.href = "mailto:" + v; copy.appendChild(a); }
    else if (k === "Client phone") { const a = el("a", null, v); a.href = "tel:" + v; copy.appendChild(a); }
    else copy.appendChild(val);
    row.appendChild(copy);
    body.appendChild(row);
  }
  const hist = historyLine(booking);
  if (hist) body.appendChild(el("p", "helper-text", hist));
  const err = el("div");
  body.appendChild(err);
  const acts = el("div", "b2-modal-actions bk-actions");
  const act = async (fn, msg) => { try { await fn(); closeFormModal(); toast(msg); if (onChange) onChange(); return true; } catch (e) { err.textContent = ""; err.appendChild(el("div", "notice", (e && e.message) || "That could not be done.")); return false; } };
  const st = booking.status;
  if (st === "booked") acts.appendChild(btn("btn btn-sm btn-primary", "Confirm", () => act(() => setBookingStatus(data, booking, "confirmed"), "Booking confirmed.")));
  if (st === "booked" || st === "confirmed") acts.appendChild(btn("btn btn-sm", "Mark arrived", () => act(() => setBookingStatus(data, booking, "arrived"), "Marked as arrived.")));
  if (st === "arrived" || (st === "confirmed" && Date.now() >= Date.parse(booking.ends_at))) acts.appendChild(btn("btn btn-sm", "Complete", () => act(() => setBookingStatus(data, booking, "completed"), "Marked as completed.")));
  if ((st === "booked" || st === "confirmed") && Date.now() >= Date.parse(booking.starts_at)) {
    // Phase 16 fix round, F3 extension (found by the mandated
    // native-dialog grep over the build lineage): the no-show gate was
    // a native window.confirm. It now uses this lineage's own in-page
    // two-step pattern (dataset.sure arming, as in finance.js's
    // twoStepDelete): first click arms the button with the warning,
    // second click acts; leaving it armed does nothing.
    const noShow = btn("btn btn-sm btn-danger", "No-show", async () => {
      if (noShow.dataset.sure !== "1") { noShow.dataset.sure = "1"; noShow.textContent = "Press again — record " + booking.client_name + " as a no-show (cannot be undone)"; return; }
      noShow.dataset.sure = "";
      await act(() => setBookingStatus(data, booking, "no_show"), "Recorded as a no-show.");
      // Every disarm path (failure, and completion — where the modal
      // has closed over this now-detached button) restores the
      // original label alongside dataset.sure, as finance.js's
      // twoStepDelete does in its catch. Previously a failed act()
      // left the armed label over the disarmed state.
      noShow.dataset.sure = ""; noShow.textContent = "No-show";
    });
    acts.appendChild(noShow);
  }
  if (ACTIVE_STATUSES.includes(st)) {
    acts.appendChild(btn("btn btn-sm", "Rearrange", () => { closeFormModal(); openBookingForm(data, { booking, onSaved: onChange }); }));
    acts.appendChild(btn("btn btn-sm btn-danger", "Cancel booking", () => {
      body.querySelectorAll(".bk-cancel-confirm").forEach((n) => n.remove());
      const box = el("div", "bk-cancel-confirm");
      box.appendChild(el("p", null, "Cancel this booking? The time becomes bookable again straight away."));
      const label = el("label", "bk-check");
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!booking.client_email;
      label.append(cb, document.createTextNode(" Email the client about this cancellation"));
      if (booking.client_email) box.appendChild(label);
      const row = el("div", "bk-actions");
      row.append(
        btn("btn btn-sm", "Keep booking", () => box.remove()),
        btn("btn btn-sm btn-danger", "Yes, cancel it", () => act(() => cancelBooking(data, booking, { notify: cb.checked }), "Booking cancelled — the slot is free again.")),
      );
      box.appendChild(row);
      body.appendChild(box);
    }));
  }
  acts.appendChild(btn("btn btn-sm", "Close", () => closeFormModal()));
  body.appendChild(acts);
  showFormModal((svc ? svc.name : "Booking") + " — " + booking.client_name, body);
}

// ------------------------------------------------------------ manual entry / rearrange (DESIGN §3.5)
export function openBookingForm(data, { booking = null, prefill = {}, onSaved = null } = {}) {
  const isRearrange = !!booking;
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, input, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    const l = el("label", null, label); l.htmlFor = input.id || "";
    f.append(l, input);
    return f;
  };
  const inp = (type, value, ph) => { const i = document.createElement("input"); i.type = type; i.value = value || ""; if (ph) i.placeholder = ph; i.id = "bk-f-" + Math.random().toString(36).slice(2, 7); return i; };
  const nameI = inp("text", booking ? booking.client_name : (prefill.client_name || ""), "Client name");
  nameI.autocomplete = "name";
  const svcS = document.createElement("select"); svcS.id = "bk-f-svc";
  for (const s of data.services.filter((x) => x.active !== false)) { const o = document.createElement("option"); o.value = s.id; o.textContent = s.name + " · " + durationWords(s.duration_minutes); svcS.appendChild(o); }
  svcS.value = (booking && booking.service_id) || prefill.service_id || (svcS.options[0] && svcS.options[0].value) || "";
  const staffS = document.createElement("select"); staffS.id = "bk-f-staff";
  const fillStaff = () => {
    staffS.textContent = "";
    const list = staffForService(data, svcS.value);
    if (!isRearrange) { const o = document.createElement("option"); o.value = "first_available"; o.textContent = "First available"; staffS.appendChild(o); }
    for (const p of list) { const o = document.createElement("option"); o.value = p.id; o.textContent = p.display_name; staffS.appendChild(o); }
    staffS.value = (booking && booking.staff_id) || prefill.staff_id || staffS.value || "first_available";
  };
  fillStaff();
  svcS.addEventListener("change", fillStaff);
  const startDate = booking ? isoDate(new Date(booking.starts_at)) : (prefill.date || todayStr());
  const dateI = inp("date", startDate);
  const timeI = inp("time", booking ? fmtTime(booking.starts_at) : (prefill.time || "09:00"));
  const emailI = inp("email", booking ? booking.client_email : "", "For confirmation and reminder emails");
  emailI.autocomplete = "email";
  const phoneI = inp("tel", booking ? booking.client_phone : "");
  phoneI.autocomplete = "tel";
  const noteI = document.createElement("textarea"); noteI.rows = 2; noteI.id = "bk-f-note"; noteI.value = booking ? (booking.notes || "") : "";
  const summary = el("p", "helper-text");
  const updateSummary = () => {
    const svc = serviceById(data, svcS.value);
    if (!svc || !timeI.value) { summary.textContent = ""; return; }
    const endMin = hmToMin(timeI.value) + Number(svc.duration_minutes);
    summary.textContent = svc.name + " · " + durationWords(svc.duration_minutes) + " · ends " + minToHm(endMin) + (svc.buffer_minutes ? " + " + svc.buffer_minutes + " min buffer" : "")
      + (isRearrange ? " · was " + fmtDayShort(isoDate(new Date(booking.starts_at))) + " " + fmtTime(booking.starts_at) : "");
  };
  [svcS, timeI].forEach((n) => n.addEventListener("change", updateSummary));
  timeI.addEventListener("input", updateSummary);
  updateSummary();
  form.append(
    mkField("Client name (required)", nameI, true),
    mkField("Service (required)", svcS), mkField("With (required)", staffS),
    mkField("Date (required)", dateI), mkField("Start time (required)", timeI),
    mkField("Client email", emailI), mkField("Client phone", phoneI),
    mkField("Note", noteI, true),
  );
  body.appendChild(form);
  body.appendChild(summary);
  const errHost = el("div");
  body.appendChild(errHost);
  const acts = el("div", "b2-modal-actions bk-actions");
  acts.append(
    btn("btn", "Cancel", () => closeFormModal()),
    btn("btn btn-primary", isRearrange ? "Save new time" : "Save booking", async () => {
      errHost.textContent = "";
      const name = nameI.value.trim();
      if (!isRearrange && !name) { errHost.appendChild(el("div", "notice", "Enter the client's name.")); nameI.focus(); return; }
      if (!dateI.value || !timeI.value) { errHost.appendChild(el("div", "notice", "Choose a date and a start time.")); return; }
      const startsAt = localIso(dateI.value, timeI.value);
      // Visible clash protection (DESIGN §3.5): hard clash = inline error,
      // no "Book anyway"; outside working hours = warning WITH Book anyway.
      const svc = serviceById(data, svcS.value);
      const staffSel = staffS.value;
      const checkClash = () => {
        const span = Number(svc.duration_minutes) + Number(svc.buffer_minutes);
        const startMin = hmToMin(timeI.value), endMin = startMin + span;
        const targets = staffSel === "first_available" ? staffForService(data, svcS.value) : [staffById(data, staffSel)].filter(Boolean);
        let clash = null, anyWorking = false;
        for (const p of targets) {
          const facts = dayFacts(data, p.id, dateI.value);
          const inWork = facts.work.some((w) => startMin >= w.start && endMin <= w.end);
          if (inWork && !facts.leave) anyWorking = true;
          for (const bk of facts.bookings) {
            if (isRearrange && bk.booking.id === booking.id) continue;
            if (!ACTIVE_STATUSES.includes(bk.booking.status)) continue;
            if (overlaps(startMin, endMin, bk.start, bk.bufferEnd)) clash = bk.booking;
          }
          for (const br of facts.breaks) if (overlaps(startMin, endMin, br.start, br.end)) clash = clash || { client_name: "a break", starts_at: localIso(dateI.value, minToHm(br.start)), service_id: svcS.value };
        }
        return { clash, outsideHours: !anyWorking };
      };
      const { clash, outsideHours } = data.mode === "demo" || true ? checkClash() : { clash: null, outsideHours: false };
      const doSave = async (allowOutside) => {
        try {
          if (isRearrange) {
            await rearrangeBooking(data, booking, startsAt, { service_id: svcS.value, staff_id: staffSel === "first_available" ? booking.staff_id : staffSel, allowOutsideHours: allowOutside });
            toast("Booking rearranged.");
          } else {
            await createBooking(data, {
              service_id: svcS.value, staff_id: staffSel, starts_at: startsAt,
              client_name: name, client_email: emailI.value.trim(), client_phone: phoneI.value.trim(),
              notes: noteI.value.trim(), source: "manual",
              idempotency_key: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "bk-" + Date.now(),
            });
            toast("Booking added.");
          }
          closeFormModal();
          if (onSaved) onSaved();
        } catch (e) {
          errHost.textContent = "";
          const panel = el("div", "notice");
          panel.appendChild(el("b", null, (e && e.code) === "slot_taken" ? "That time clashes." : "The booking could not be saved."));
          panel.appendChild(el("p", null, (e && e.message) || ""));
          const row = el("div", "bk-actions");
          row.appendChild(btn("btn btn-sm", "Choose another time", () => { timeI.focus(); }));
          panel.appendChild(row);
          errHost.appendChild(panel);
        }
      };
      if (clash && data.mode === "demo") {
        const panel = el("div", "notice");
        const cs = serviceById(data, clash.service_id);
        panel.appendChild(el("b", null, "That time clashes with " + (clash.client_name || "another booking") + (cs ? " (" + cs.name + ", " + fmtTime(clash.starts_at) + ")" : "") + "."));
        const row = el("div", "bk-actions");
        row.append(
          btn("btn btn-sm", "See that booking", () => { if (clash.id) { closeFormModal(); const fresh = data.bookings.find((b) => b.id === clash.id); if (fresh) openBookingDetail(data, fresh, onSaved); } }),
          btn("btn btn-sm", "Choose another time", () => timeI.focus()),
        );
        panel.appendChild(row);
        errHost.appendChild(panel);
        return;
      }
      if (outsideHours && data.mode === "demo" && !window.__bkOutsideOk) {
        const panel = el("div", "notice");
        panel.appendChild(el("b", null, "Outside working hours for the chosen person."));
        panel.appendChild(el("p", null, "The owner can open early or stay late for a client — but another client's booking can never be overridden."));
        const row = el("div", "bk-actions");
        row.append(
          btn("btn btn-sm", "Go back", () => { panel.remove(); }),
          btn("btn btn-sm btn-primary", "Book anyway", () => { window.__bkOutsideOk = true; doSave(true); }),
        );
        panel.appendChild(row);
        errHost.appendChild(panel);
        return;
      }
      window.__bkOutsideOk = false;
      doSave(false);
    }),
  );
  body.appendChild(acts);
  showFormModal(isRearrange ? "Rearrange booking" : "Add booking", body);
}

// ------------------------------------------------------------ owner Day / Week views (DESIGN §3.2–3.3, §3.6)
const ROW30 = 48; // --bk-row-30
function blockEl(data, b, dayStartMin) {
  const svc = serviceById(data, b.service_id);
  const top = (minsOfDay(b.starts_at) - dayStartMin) * (ROW30 / 30);
  const durMin = Math.max(15, (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000 || 30);
  const h = durMin * (ROW30 / 30);
  const wrap = el("div");
  wrap.style.position = "absolute"; wrap.style.top = top + "px"; wrap.style.left = "3px"; wrap.style.right = "3px";
  const blk = el("button", "bk-block bk-st-" + b.status);
  blk.type = "button";
  blk.style.height = Math.max(24, h - 2) + "px";
  blk.style.borderLeftColor = (STATUS_META[b.status] || {}).border || "#cbd2dc";
  if (b.status === "cancelled") blk.style.borderLeftStyle = "dashed";
  const label = fmtTime(b.starts_at) + " – " + fmtTime(b.ends_at);
  blk.setAttribute("aria-label", label + ", " + b.client_name + ", " + (svc ? svc.name : "") + ", " + ((STATUS_META[b.status] || {}).word || b.status));
  blk.appendChild(el("span", "bk-block-time", label));
  blk.appendChild(el("span", "bk-block-client", b.client_name));
  if (h >= 72) blk.appendChild(el("span", "bk-block-service", svc ? svc.name : ""));
  if (h >= 90) blk.appendChild(statusPill(b.status));
  blk.addEventListener("click", () => openBookingDetail(data, b, () => renderInto(wrap._bkHost, wrap._bkState)));
  wrap.appendChild(blk);
  const bufMin = svc ? Number(svc.buffer_minutes || 0) : 0;
  const actualBuf = Math.round(((Date.parse(b.buffer_ends_at || b.ends_at) - Date.parse(b.ends_at)) / 60000) || 0);
  if (actualBuf > 0 && b.status !== "cancelled") {
    const buf = el("div", "bk-block-buffer");
    buf.style.height = Math.max(6, actualBuf * (ROW30 / 30) - 1) + "px";
    buf.title = "Buffer · " + actualBuf + " min";
    wrap.appendChild(buf);
  }
  return wrap;
}
let viewState = { view: "day", date: null, staffFilter: null };
function renderInto(host, state) {
  if (host) { host._bkState = state; mountBookings(host, state); }
}
export async function mountBookings(container, opts = {}) {
  const data = await loadData();
  const state = { view: opts.view || viewState.view || "day", date: opts.date || viewState.date || todayStr(), staffFilter: opts.staffFilter != null ? opts.staffFilter : viewState.staffFilter };
  viewState = state;
  container._bkState = state;
  container.textContent = "";
  container.classList.add("bk-root");
  const rerender = () => mountBookings(container, state);
  // Legend (DESIGN §3.6): always present in Day/Week.
  const legend = el("div", "helper-text bk-legend");
  legend.appendChild(document.createTextNode("Statuses: "));
  for (const k of Object.keys(STATUS_META)) { legend.appendChild(statusPill(k)); legend.appendChild(document.createTextNode(" ")); }
  const brk = el("span", "bk-swatch-break", "▨"); legend.append(brk, document.createTextNode(" Break / blocked · "));
  const buf = el("span", "bk-swatch-buffer", "▨"); legend.append(buf, document.createTextNode(" Buffer"));
  // Date navigator
  const nav = el("div", "toolbar bk-nav");
  const stepDays = state.view === "week" ? 7 : 1;
  nav.append(
    btn("btn btn-sm", "‹", () => { state.date = addDaysStr(state.date, -stepDays); rerender(); }),
    btn("btn btn-sm", "Today", () => { state.date = todayStr(); rerender(); }),
    btn("btn btn-sm", "›", () => { state.date = addDaysStr(state.date, stepDays); rerender(); }),
    el("span", "bk-range", state.view === "week" ? fmtDayShort(state.date) + " – " + fmtDayShort(addDaysStr(state.date, 6)) : fmtDayFull(state.date)),
  );
  container.append(nav, legend);
  // Whole-business empty strip (DESIGN §3.6)
  const todays = data.bookings.filter((b) => isoDate(new Date(b.starts_at)) === state.date && b.status !== "cancelled");
  const anyWorking = data.staff.some((s) => dayFacts(data, s.id, state.date).day_state === "working");
  if (!anyWorking) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No one is working today"), el("p", null, "Working hours live in Settings → Bookings → Staff availability."));
    const link = btn("btn btn-sm", "Check availability settings", () => { window.location.hash = "#ws-settings"; });
    empty.appendChild(link);
    container.appendChild(empty);
    return;
  }
  if (state.view === "day" && !todays.length) {
    const strip = el("div", "empty-state bk-empty-strip");
    strip.appendChild(el("b", null, "No bookings today yet."));
    strip.appendChild(el("p", null, "Share your booking link so clients can book themselves in."));
    if (data.ctx && data.ctx.public_url) {
      strip.appendChild(btn("btn btn-sm btn-primary", "Copy booking link", async () => {
        try { await navigator.clipboard.writeText(data.ctx.public_url); toast("Booking link copied."); }
        catch { toast("Copy failed — the link is in Settings → Bookings.", true); }
      }));
    }
    container.appendChild(strip);
  }
  if (state.view === "day") renderDay(container, data, state, rerender);
  else renderWeek(container, data, state, rerender);
}
function dayGridFor(data, dateStr, staffList, onGap, hostEl) {
  const grid = el("div", "bk-daygrid");
  let minStart = 24 * 60, maxEnd = 0;
  for (const s of staffList) {
    for (const w of dayFacts(data, s.id, dateStr).work) { minStart = Math.min(minStart, w.start); maxEnd = Math.max(maxEnd, w.end); }
  }
  if (maxEnd <= minStart) { minStart = 9 * 60; maxEnd = 17 * 60; }
  minStart = Math.floor(minStart / 30) * 30; maxEnd = Math.ceil(maxEnd / 30) * 30;
  const rows = (maxEnd - minStart) / 30;
  const axis = el("div", "bk-axis");
  axis.style.height = rows * ROW30 + "px";
  for (let i = 0; i < rows; i++) {
    const t = el("div", "bk-axis-time", minToHm(minStart + i * 30));
    t.style.top = i * ROW30 + "px";
    axis.appendChild(t);
  }
  grid.appendChild(axis);
  const isToday = dateStr === todayStr();
  for (const person of staffList) {
    const facts = dayFacts(data, person.id, dateStr);
    const col = el("div", "bk-col");
    const head = el("div", "bk-col-head");
    head.appendChild(el("div", "card-title", person.display_name));
    head.appendChild(el("div", "card-subtitle", facts.day_state === "leave" ? "On leave" + (facts.leave && facts.leave.ends_on ? " — back after " + fmtDayShort(facts.leave.ends_on) : "")
      : facts.day_state === "not_working" ? "Not working today"
      : facts.work.map((w) => minToHm(w.start) + "–" + minToHm(w.end)).join(" · ")));
    col.appendChild(head);
    const bodyEl = el("div", "bk-col-body");
    bodyEl.style.height = rows * ROW30 + "px";
    if (facts.day_state !== "working") {
      bodyEl.appendChild(el("div", "bk-col-off", facts.day_state === "leave" ? "On leave" : "Not working today"));
    } else {
      for (const br of facts.breaks) {
        const bEl = el("div", "bk-block-break", "Break");
        bEl.style.top = (br.start - minStart) * (ROW30 / 30) + "px";
        bEl.style.height = Math.max(12, (br.end - br.start) * (ROW30 / 30)) + "px";
        bodyEl.appendChild(bEl);
      }
      const shortest = shortestSpan(data, person.id);
      for (const g of gapsFor(data, person.id, dateStr)) {
        if (g.end - g.start < 30 || (shortest && g.end - g.start < shortest)) continue;
        const gap = btn("bk-gap", "Gap · " + gapWords(g.end - g.start), () => onGap(person, dateStr, minToHm(g.start)));
        gap.style.top = (g.start - minStart) * (ROW30 / 30) + "px";
        gap.style.height = (g.end - g.start) * (ROW30 / 30) + "px";
        gap.setAttribute("aria-label", "Book into the gap starting " + minToHm(g.start) + " with " + person.display_name);
        bodyEl.appendChild(gap);
      }
      for (const bk of facts.bookings) {
        const wrap = blockEl(data, bk.booking, minStart);
        wrap._bkHost = hostEl || grid;
        wrap._bkState = viewState;
        bodyEl.appendChild(wrap);
      }
      if (isToday) {
        const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
        if (nowMin >= minStart && nowMin <= maxEnd) {
          const line = el("div", "bk-nowline"); line.style.top = (nowMin - minStart) * (ROW30 / 30) + "px";
          const lab = el("span", "bk-nowlabel", "Now"); line.appendChild(lab);
          bodyEl.appendChild(line);
        }
      }
    }
    col.appendChild(bodyEl);
    grid.appendChild(col);
  }
  return grid;
}
function renderDay(container, data, state, rerender) {
  const staffList = data.staff.filter((s) => s.active !== false);
  const isPhone = typeof window !== "undefined" && window.innerWidth <= 700;
  let shown = staffList;
  if (isPhone) {
    const chips = el("div", "filter-row bk-staff-chips");
    const current = state.staffFilter || (staffList[0] && staffList[0].id);
    for (const s of staffList) {
      const c = btn("chip" + (s.id === current ? " active" : ""), s.display_name, () => { state.staffFilter = s.id; rerender(); });
      chips.appendChild(c);
    }
    container.appendChild(chips);
    shown = staffList.filter((s) => s.id === current);
  }
  container.appendChild(dayGridFor(data, state.date, shown, (person, date, time) => openBookingForm(data, { prefill: { staff_id: person.id, date, time }, onSaved: rerender }), container));
}
function renderWeek(container, data, state, rerender) {
  const staffList = data.staff.filter((s) => s.active !== false);
  const monday = addDaysStr(state.date, -weekdayOf(state.date));
  const chips = el("div", "filter-row bk-staff-chips");
  const current = state.staffFilter || "all";
  chips.appendChild(btn("chip" + (current === "all" ? " active" : ""), "All staff", () => { state.staffFilter = "all"; rerender(); }));
  for (const s of staffList) chips.appendChild(btn("chip" + (current === s.id ? " active" : ""), s.display_name, () => { state.staffFilter = s.id; rerender(); }));
  container.appendChild(chips);
  const people = current === "all" ? staffList : staffList.filter((s) => s.id === current);
  for (const person of people) {
    if (current === "all") container.appendChild(el("h3", "card-title bk-week-name", person.display_name));
    const week = el("div", "bk-week");
    for (let d = 0; d < 7; d++) {
      const dateStr = addDaysStr(monday, d);
      const dayBox = el("div", "bk-week-day");
      dayBox.appendChild(el("div", "bk-week-day-head", fmtDayShort(dateStr)));
      const facts = dayFacts(data, person.id, dateStr);
      if (facts.day_state !== "working") dayBox.appendChild(el("p", "helper-text", facts.day_state === "leave" ? "On leave" : "Not working"));
      for (const bk of facts.bookings) {
        const svc = serviceById(data, bk.booking.service_id);
        const item = btn("bk-week-item bk-st-" + bk.booking.status, fmtTime(bk.booking.starts_at) + " " + bk.booking.client_name + (current === "all" ? "" : " · " + (svc ? svc.name : "")), () => openBookingDetail(data, bk.booking, rerender));
        item.style.borderLeftColor = (STATUS_META[bk.booking.status] || {}).border || "#cbd2dc";
        item.setAttribute("aria-label", fmtTime(bk.booking.starts_at) + ", " + bk.booking.client_name + ", " + (svc ? svc.name : "") + ", " + ((STATUS_META[bk.booking.status] || {}).word || ""));
        dayBox.appendChild(item);
      }
      if (facts.day_state === "working" && current !== "all") {
        const shortest = shortestSpan(data, person.id);
        for (const g of gapsFor(data, person.id, dateStr)) {
          if (g.end - g.start < 30 || (shortest && g.end - g.start < shortest)) continue;
          dayBox.appendChild(btn("bk-gap bk-gap-week", "Gap · " + gapWords(g.end - g.start) + " from " + minToHm(g.start), () => openBookingForm(data, { prefill: { staff_id: person.id, date: dateStr, time: minToHm(g.start) }, onSaved: rerender })));
        }
      }
      week.appendChild(dayBox);
    }
    container.appendChild(week);
  }
}
