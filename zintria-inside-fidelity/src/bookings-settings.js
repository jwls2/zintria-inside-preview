// bookings-settings.js — the "Bookings" section inside Settings (SPEC §9.4;
// DESIGN §5). NEW file; setup.js carries only the minimal hook that mounts it.
// Order (DESIGN §5): setup notice · 1 Services · 2 Staff availability ·
// 3 Booking rules · 4 Your booking link. Every rules control saves on change;
// a failed save reverts the control (DESIGN §5.3). Demo mode mutates the
// bookings.js session-local store (SPEC §12); live mode uses SPEC §6.1.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { showFormModal, closeFormModal } from "./modal.js";
import {
  el, btn, toast, loadData, saveDemoData, invalidateData, apiJson, itemsOf,
  serviceById, staffById, durationWords, priceText, tenantBase,
} from "./bookings.js";
import { openDemoBookingPage } from "./bookings-public.js";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toggle(on, label, onFlip) {
  const t = btn("toggle" + (on ? " on" : ""), "");
  t.type = "button"; t.setAttribute("role", "switch"); t.setAttribute("aria-checked", String(!!on)); t.setAttribute("aria-label", label);
  t.addEventListener("click", async () => {
    const next = !t.classList.contains("on");
    t.classList.toggle("on", next); t.setAttribute("aria-checked", String(next));
    const ok = await onFlip(next);
    if (ok === false) { t.classList.toggle("on", !next); t.setAttribute("aria-checked", String(!next)); toast("That change could not be saved — it has been put back.", true); }
    else toast("Saved.");
  });
  return t;
}
function selectOf(options, value, onPick) {
  const s = document.createElement("select");
  for (const [v, label] of options) { const o = document.createElement("option"); o.value = String(v); o.textContent = label; s.appendChild(o); }
  s.value = String(value);
  s.addEventListener("change", async () => {
    const prev = s.dataset.prev || String(value);
    const ok = await onPick(s.value);
    if (ok === false) { s.value = prev; toast("That change could not be saved — it has been put back.", true); }
    else { s.dataset.prev = s.value; toast("Saved."); }
  });
  s.dataset.prev = String(value);
  return s;
}
function cardShell(title, sub, actionEl) {
  const c = el("section", "card");
  const head = el("div", "card-header");
  const hc = el("div");
  hc.appendChild(el("div", "card-title", title));
  if (sub) hc.appendChild(el("div", "card-subtitle", sub));
  head.appendChild(hc);
  if (actionEl) head.appendChild(actionEl);
  const body = el("div", "card-body");
  c.append(head, body);
  return { card: c, body };
}
function weekSummary(data, staffId) {
  const parts = [];
  for (let wd = 0; wd < 7; wd++) {
    const rows = data.hours.filter((h) => h.staff_id === staffId && h.kind === "work" && Number(h.weekday) === wd);
    if (rows.length) parts.push(DAY_SHORT[wd] + " " + rows.map((r) => r.starts_local + "–" + r.ends_local).join(", "));
  }
  return parts.length ? parts.join(" · ") : "";
}

export async function mountBookingSettings(container) {
  container.textContent = "";
  let data = await loadData();
  if (!data.ctx || !data.ctx.appointment_shaped) return; // invisible to non-appointment packs (SPEC §13.1)
  const rerender = async () => { invalidateData(); data = await loadData(); mountBookingSettingsInto(container, data, rerender); };
  mountBookingSettingsInto(container, data, rerender);
}

function mountBookingSettingsInto(container, data, rerender) {
  container.textContent = "";
  const wrap = el("div", "bk-settings");
  const settings = data.settings || (data.settings = { enabled: false, online_booking_enabled: false, auto_confirm: true, reminder_enabled: true, confirmation_email_enabled: true, phone_mode: "optional" });
  const demo = data.mode === "demo";
  const saveSettings = async (patch) => {
    Object.assign(settings, patch);
    if (demo) { saveDemoData(); return true; }
    const r = await apiJson("/appointments/settings", { method: "PUT", body: JSON.stringify(settings) });
    return r.ok;
  };
  // ---- setup completeness + master switch (SPEC §9.4/§9.5)
  const missing = [];
  const bookableServices = data.services.filter((s) => s.active !== false);
  if (!bookableServices.length) missing.push("at least one service");
  const assignedWithHours = bookableServices.some((svc) => data.service_staff.some((x) => x.service_id === svc.id && data.hours.some((h) => h.staff_id === x.staff_id && h.kind === "work")));
  if (bookableServices.length && !assignedWithHours) missing.push("a person bookable for a service, with their working hours set");
  const noticeHost = el("div");
  const paintNotice = () => {
    noticeHost.textContent = "";
    let text;
    if (!settings.enabled) text = "Bookings are switched off. Switch on to set up services, hours and your booking link.";
    else if (missing.length) text = "Your booking page is live when you have " + missing.join(" and ") + ". Still needed: " + missing.join(", ") + ".";
    else if (!settings.online_booking_enabled) text = "Setup complete — online booking is switched off (Booking rules).";
    else text = "Your booking page is live.";
    noticeHost.appendChild(el("div", "notice", text));
  };
  paintNotice();
  wrap.appendChild(noticeHost);
  const masterRow = el("div", "settings-row");
  const mc = el("div"); mc.append(el("b", null, "Booking system"), el("small", null, "The master switch for bookings in this workspace — diary, manual entry and Gia."));
  masterRow.append(mc, toggle(!!settings.enabled, "Booking system", async (next) => { const ok = await saveSettings({ enabled: next }); if (ok) paintNotice(); return ok; }));
  wrap.appendChild(masterRow);

  // ---- 1 Services (DESIGN §5.1)
  const svcCard = cardShell("Services", "Prices are shown to clients for information only — no payment is taken. Don't ask clients to put health information in booking notes.", btn("btn btn-primary btn-sm", "＋ Add service", () => openServiceEditor(data, null, rerender)));
  if (data.ctx && data.ctx.trade === "salon") {
    svcCard.body.appendChild(btn("btn btn-sm", "Import from price list", async () => {
      if (demo) { toast("The demo workspace has no price list to import."); return; }
      const r = await apiJson("/appointments/services/import-price-list", { method: "POST", body: JSON.stringify({}) });
      toast(r.ok ? "Services imported from the price list." : "There was no price list to import.", !r.ok);
      if (r.ok) rerender();
    }));
  }
  if (!data.services.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No services yet."), el("p", null, "Add the first service your clients can book."));
    svcCard.body.appendChild(empty);
  }
  for (const svc of data.services) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.appendChild(el("b", null, svc.name));
    copy.appendChild(el("small", null, durationWords(svc.duration_minutes) + (svc.buffer_minutes ? " · + " + svc.buffer_minutes + " min after" : "") + (svc.price_pence != null ? " · " + priceText(svc.price_pence) : "")));
    row.appendChild(copy);
    if (svc.active === false) row.appendChild(el("span", "status draft", "Inactive"));
    else if (svc.bookable_online === false) row.appendChild(el("span", "status draft", "Not shown online"));
    row.appendChild(toggle(svc.bookable_online !== false, "Bookable online — " + svc.name, async (next) => {
      svc.bookable_online = next;
      if (demo) { saveDemoData(); return true; }
      const r = await apiJson("/appointments/services/" + encodeURIComponent(svc.id), { method: "PATCH", body: JSON.stringify({ bookable_online: next }) });
      return r.ok;
    }));
    const acts = el("span", "inline-actions");
    // Phase 16 fix round, F3 extension (mandated native-dialog grep):
    // service Delete was gated by a native window.confirm. It now uses
    // this lineage's own in-page two-step pattern (dataset.sure
    // arming, as in finance.js's twoStepDelete): first click arms,
    // second click deletes; the future-bookings guard still runs
    // before arming, so a blocked service never arms.
    const delBtn = btn("btn btn-sm btn-danger", "Delete", () => {
      const future = data.bookings.filter((b) => b.service_id === svc.id && ["booked", "confirmed", "arrived"].includes(b.status) && Date.parse(b.starts_at) > Date.now()).length;
      if (future) { toast("This service has " + future + " future booking" + (future === 1 ? "" : "s") + " — make it not bookable online instead of deleting it.", true); return; }
      if (delBtn.dataset.sure !== "1") { delBtn.dataset.sure = "1"; delBtn.textContent = "Press again to delete " + svc.name + " — past bookings keep their history"; return; }
      delBtn.dataset.sure = "";
      (async () => {
        if (demo) { svc.active = false; saveDemoData(); }
        else { const r = await apiJson("/appointments/services/" + encodeURIComponent(svc.id), { method: "DELETE" }); if (!r.ok) { delBtn.dataset.sure = ""; delBtn.textContent = "Delete"; toast("The service could not be deleted.", true); return; } }
        delBtn.dataset.sure = ""; delBtn.textContent = "Delete";
        toast("Service deleted."); rerender();
      })();
    });
    acts.append(
      btn("btn btn-sm", "Edit", () => openServiceEditor(data, svc, rerender)),
      delBtn,
    );
    row.appendChild(acts);
    svcCard.body.appendChild(row);
  }
  wrap.appendChild(svcCard.card);

  // ---- 2 Staff availability (DESIGN §5.2)
  const staffCard = cardShell("Staff availability", "People are made bookable in Team. Hours for bookable people live here. Areas are what clients book with at a restaurant.", btn("btn btn-primary btn-sm", "＋ Add person", () => openStaffAdd(data, rerender)));
  if (!data.staff.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No bookable people yet."), el("p", null, "Add a person, then set their working hours."));
    staffCard.body.appendChild(empty);
  }
  for (const person of data.staff.filter((s) => s.active !== false)) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.appendChild(el("b", null, person.display_name + (person.role ? " · " + person.role : "")));
    const sum = weekSummary(data, person.id);
    const sumEl = el("span", sum ? "bk-week-summary" : "error", sum || "No hours set — clients can't book with them");
    copy.appendChild(sumEl);
    if (person.rota_name_match === false) copy.appendChild(el("small", "error", "This name matches nobody on the rota/leave records — leave may not line up."));
    row.append(copy, btn("btn btn-sm", "Edit hours", () => openHoursEditor(data, person, rerender)));
    staffCard.body.appendChild(row);
  }
  wrap.appendChild(staffCard.card);

  // ---- 3 Booking rules (DESIGN §5.3 — exact order)
  const rules = cardShell("Booking rules", "");
  const ruleRow = (label, desc, control) => {
    const r = el("div", "settings-row");
    const c = el("div"); c.append(el("b", null, label), el("small", null, desc));
    r.append(c, control);
    rules.body.appendChild(r);
    return r;
  };
  ruleRow("Online booking", "Let clients book from your public booking page. Off = bookings can only be added by your team in the diary.",
    toggle(!!settings.online_booking_enabled, "Online booking", async (n) => { const ok = await saveSettings({ online_booking_enabled: n }); if (ok) paintNotice(); return ok; }));
  ruleRow("Confirmations", "Automatic = bookings land as Confirmed and the client is emailed at once. Manual = bookings land as Booked and the client is emailed when you confirm.",
    selectOf([["auto", "Confirm automatically"], ["manual", "Confirm each booking myself"]], settings.auto_confirm === false ? "manual" : "auto", async (v) => saveSettings({ auto_confirm: v === "auto" })));
  ruleRow("Minimum notice", "Clients can't book sooner than this before the appointment.",
    selectOf([[0, "Same day is fine"], [60, "1 hour"], [120, "2 hours"], [240, "4 hours"], [1440, "Next day only"], [2880, "48 hours"]], settings.min_notice_minutes != null ? settings.min_notice_minutes : 120, async (v) => saveSettings({ min_notice_minutes: Number(v) })));
  ruleRow("How far ahead", "Your booking page shows days up to this far ahead.",
    selectOf([[7, "1 week"], [14, "2 weeks"], [28, "4 weeks"], [56, "8 weeks"], [84, "12 weeks"]], settings.booking_window_days || 60, async (v) => saveSettings({ booking_window_days: Number(v) })));
  ruleRow("Slot spacing", "Match each service's length = times follow the service's duration and buffer. A fixed spacing offers starts on that grid.",
    selectOf([["null", "Match each service's length"], [15, "Every 15 minutes"], [30, "Every 30 minutes"], [60, "Every hour"]], settings.slot_step_minutes == null ? "null" : settings.slot_step_minutes, async (v) => saveSettings({ slot_step_minutes: v === "null" ? null : Number(v) })));
  ruleRow("Cancellation cut-off", "Shown to clients before they book and in their confirmation email. After this point the booking page asks them to contact you instead of cancelling online.",
    selectOf([[0, "Any time before the appointment"], [120, "2 hours before"], [240, "4 hours before"], [1440, "24 hours before"], [2880, "48 hours before"]], settings.cancel_cutoff_minutes != null ? settings.cancel_cutoff_minutes : 240, async (v) => saveSettings({ cancel_cutoff_minutes: Number(v) })));
  const reminderRow = el("div", "settings-row");
  const rc = el("div"); rc.append(el("b", null, "Reminder email"), el("small", null, "One reminder email. There's no text messaging in this version."));
  reminderRow.appendChild(rc);
  reminderRow.appendChild(toggle(settings.reminder_enabled !== false, "Reminder email", async (n) => saveSettings({ reminder_enabled: n })));
  reminderRow.appendChild(selectOf([["1440:minutes_before", "24 hours before"], ["morning_of", "Morning of the appointment"], ["120:minutes_before", "2 hours before"]],
    settings.reminder_mode === "morning_of" ? "morning_of" : String(settings.reminder_minutes_before || 1440) + ":minutes_before",
    async (v) => v === "morning_of" ? saveSettings({ reminder_mode: "morning_of" }) : saveSettings({ reminder_mode: "minutes_before", reminder_minutes_before: Number(v.split(":")[0]) })));
  rules.body.appendChild(reminderRow);
  // Confirmation emails: an honest "Not set up" instead of a pretend toggle (DESIGN §5.3 rule 8).
  const mailConfigured = demo || settings.confirmation_email_enabled !== false;
  if (mailConfigured) {
    ruleRow("Confirmation emails", "The instant email a client gets when a booking is confirmed.", toggle(true, "Confirmation emails", async () => true));
  } else {
    const r = el("div", "settings-row");
    const c = el("div"); c.append(el("b", null, "Confirmation emails"), el("small", null, "Email sending isn't configured for this workspace yet."));
    r.append(c, el("span", "status blocked", "Not set up"));
    rules.body.appendChild(r);
  }
  ruleRow("Phone number on the booking page", "Whether the public form asks clients for a phone number.",
    selectOf([["optional", "Optional for clients"], ["required", "Required"], ["hidden", "Don't ask"]], settings.phone_mode || "optional", async (v) => saveSettings({ phone_mode: v })));
  wrap.appendChild(rules.card);

  // ---- 4 Your booking link (DESIGN §5.4)
  const linkCard = cardShell("Your booking link", "");
  const url = data.ctx && data.ctx.public_url;
  if (url) {
    const input = document.createElement("input");
    input.type = "text"; input.readOnly = true; input.value = url; input.className = "bk-link-input";
    input.setAttribute("aria-label", "Your booking link");
    linkCard.body.appendChild(input);
    const acts = el("div", "bk-actions");
    acts.append(
      btn("btn btn-primary btn-sm", "Copy link", async () => { try { await navigator.clipboard.writeText(url); toast("Booking link copied."); } catch { input.select(); toast("Select the link and copy it.", true); } }),
      btn("btn btn-sm", "Open booking page", () => { if (demo) openDemoBookingPage(); else window.open(url, "_blank", "noopener"); }),
      btn("btn btn-sm btn-danger", "Get a new link", async (ev) => {
        // Phase 16 fix round, F3 extension (mandated native-dialog
        // grep): was a native window.confirm; now this lineage's own
        // in-page two-step pattern (dataset.sure arming, as in
        // finance.js's twoStepDelete) — first click arms with the
        // warning, second click rotates the link.
        const b = ev.currentTarget;
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again — shared links will stop working"; return; }
        b.dataset.sure = ""; b.textContent = "Get a new link";
        if (demo) { toast("The demo link does not change."); return; }
        const r = await apiJson("/appointments/settings/rotate-link", { method: "POST", body: JSON.stringify({}) });
        if (r.ok) { toast("New booking link created."); rerender(); } else toast("The link could not be changed.", true);
      }),
    );
    linkCard.body.appendChild(acts);
    linkCard.body.appendChild(el("p", "helper-text", "Put this link on your website, Google profile and social pages. It's the only link clients need."));
  } else {
    linkCard.body.appendChild(el("p", null, "Your booking link will appear here when the booking page is published."));
  }
  wrap.appendChild(linkCard.card);
  container.appendChild(wrap);
}

// ------------------------------------------------------------ service editor (DESIGN §5.1)
function openServiceEditor(data, svc, rerender) {
  const demo = data.mode === "demo";
  const body = el("div");
  const form = el("form", "form-grid");
  const mk = (label, input, full, helper) => {
    const f = el("div", "field" + (full ? " full" : ""));
    const l = el("label", null, label); if (input.id) l.htmlFor = input.id;
    f.appendChild(l); f.appendChild(input);
    if (helper) f.appendChild(el("p", "helper-text", helper));
    form.appendChild(f);
    return f;
  };
  const text = (v, ph) => { const i = document.createElement("input"); i.type = "text"; i.value = v || ""; if (ph) i.placeholder = ph; i.id = "bks-" + Math.random().toString(36).slice(2, 7); return i; };
  const num = (v) => { const i = document.createElement("input"); i.type = "number"; i.min = "0"; i.value = v == null ? "" : String(v); i.id = "bks-" + Math.random().toString(36).slice(2, 7); return i; };
  const nameI = text(svc && svc.name, "Service name");
  const descI = document.createElement("textarea"); descI.rows = 2; descI.id = "bks-desc"; descI.value = (svc && svc.description) || "";
  const durI = num(svc ? svc.duration_minutes : 60);
  const durWords = el("p", "helper-text", "");
  const paintWords = () => { durWords.textContent = durI.value ? "= " + durationWords(Number(durI.value)) : ""; };
  durI.addEventListener("input", paintWords); paintWords();
  const bufI = num(svc ? svc.buffer_minutes : 0);
  const priceI = num(svc && svc.price_pence != null ? svc.price_pence / 100 : "");
  priceI.step = "0.01";
  mk("Service name (required)", nameI, true);
  mk("Description", descI, true, "Shown on your booking page. Say who it's for and what happens.");
  const durField = mk("Duration in minutes (required)", durI, false);
  durField.appendChild(durWords);
  mk("Buffer time after (minutes)", bufI, false, "Time blocked after each appointment before the next can start. Clients don't see this.");
  mk("Price (£)", priceI, false, "Shown for information only. Zintria never takes payment for appointments — clients pay you at the appointment.");
  // Who can provide it (required) — the appt_service_staff assignment.
  const assignField = el("div", "field full");
  assignField.appendChild(el("label", null, "Who can provide it (required)"));
  const checks = [];
  for (const person of data.staff.filter((s) => s.active !== false)) {
    const lab = el("label", "bk-check");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = person.id;
    cb.checked = svc ? data.service_staff.some((x) => x.service_id === svc.id && x.staff_id === person.id) : false;
    lab.append(cb, document.createTextNode(" " + person.display_name));
    assignField.appendChild(lab);
    checks.push(cb);
  }
  if (!data.staff.length) assignField.appendChild(el("p", "error", "Add a bookable person first (Staff availability below) — a service nobody provides can't be booked."));
  form.appendChild(assignField);
  const onlineWrap = el("div", "field full");
  let online = svc ? svc.bookable_online !== false : true;
  const ot = toggle(online, "Bookable online", async (n) => { online = n; return true; });
  const oc = el("div"); oc.append(el("b", null, "Bookable online"), el("small", null, "Off = only you can book it, from the diary."));
  onlineWrap.append(oc, ot);
  form.appendChild(onlineWrap);
  body.appendChild(form);
  const err = el("div"); body.appendChild(err);
  const acts = el("div", "b2-modal-actions bk-actions");
  acts.append(
    btn("btn", "Cancel", () => closeFormModal()),
    btn("btn btn-primary", "Save service", async () => {
      err.textContent = "";
      const name = nameI.value.trim();
      if (!name) { err.appendChild(el("p", "error", "Give the service a name.")); nameI.focus(); return; }
      const duration = Number(durI.value);
      if (!duration || duration < 5) { err.appendChild(el("p", "error", "Enter a duration of at least 5 minutes.")); durI.focus(); return; }
      const chosen = checks.filter((c) => c.checked).map((c) => c.value);
      if (!chosen.length) { err.appendChild(el("p", "error", "Tick at least one person, or this service can't be booked.")); return; }
      const payload = {
        name, description: descI.value.trim(), duration_minutes: duration,
        buffer_minutes: Number(bufI.value) || 0,
        price_pence: priceI.value === "" ? null : Math.round(Number(priceI.value) * 100),
        bookable_online: online, active: true,
      };
      if (demo) {
        let row = svc;
        if (!row) { row = { id: "svc-" + Math.random().toString(36).slice(2, 9), ...payload }; data.services.push(row); }
        else Object.assign(row, payload);
        data.service_staff = data.service_staff.filter((x) => x.service_id !== row.id);
        for (const sid of chosen) data.service_staff.push({ service_id: row.id, staff_id: sid });
        saveDemoData();
      } else {
        const r = svc
          ? await apiJson("/appointments/services/" + encodeURIComponent(svc.id), { method: "PATCH", body: JSON.stringify({ ...payload, staff_ids: chosen }) })
          : await apiJson("/appointments/services", { method: "POST", body: JSON.stringify({ ...payload, staff_ids: chosen }) });
        if (!r.ok) { err.appendChild(el("p", "error", "The service could not be saved.")); return; }
      }
      closeFormModal(); toast("Service saved."); rerender();
    }),
  );
  body.appendChild(acts);
  showFormModal(svc ? "Edit service" : "Add service", body);
}

// ------------------------------------------------------------ staff add + hours editor (DESIGN §5.2)
function openStaffAdd(data, rerender) {
  const demo = data.mode === "demo";
  const body = el("div");
  const form = el("form", "form-grid");
  const nameI = document.createElement("input"); nameI.type = "text"; nameI.id = "bks-staff-name"; nameI.placeholder = "e.g. The restaurant, or a person's name";
  const roleI = document.createElement("input"); roleI.type = "text"; roleI.id = "bks-staff-role"; roleI.placeholder = "Role (optional)";
  const f1 = el("div", "field full"); f1.append(el("label", null, "Name (required)"), nameI);
  const f2 = el("div", "field full"); f2.append(el("label", null, "Role"), roleI);
  form.append(f1, f2);
  body.appendChild(form);
  body.appendChild(el("p", "helper-text", "This exact name is matched against the rota and leave records, so leave lines up automatically."));
  const acts = el("div", "b2-modal-actions bk-actions");
  acts.append(
    btn("btn", "Cancel", () => closeFormModal()),
    btn("btn btn-primary", "Add person", async () => {
      const name = nameI.value.trim();
      if (!name) { nameI.focus(); return; }
      if (demo) { data.staff.push({ id: "stf-" + Math.random().toString(36).slice(2, 9), display_name: name, role: roleI.value.trim(), bookable_online: true, active: true }); saveDemoData(); }
      else {
        const r = await apiJson("/appointments/staff", { method: "POST", body: JSON.stringify({ display_name: name, role: roleI.value.trim(), bookable_online: true }) });
        if (!r.ok) { toast("The person could not be added.", true); return; }
      }
      closeFormModal(); toast("Person added — now set their hours."); rerender();
    }),
  );
  body.appendChild(acts);
  showFormModal("Add bookable person", body);
}
function openHoursEditor(data, person, rerender) {
  const demo = data.mode === "demo";
  const body = el("div");
  const days = [];
  for (let wd = 0; wd < 7; wd++) {
    const work = data.hours.find((h) => h.staff_id === person.id && h.kind === "work" && Number(h.weekday) === wd);
    const breaks = data.hours.filter((h) => h.staff_id === person.id && h.kind === "break" && Number(h.weekday) === wd)
      .map((h) => ({ start: h.starts_local, end: h.ends_local }));
    days.push({ wd, on: !!work, start: work ? work.starts_local : "09:00", end: work ? work.ends_local : "17:00", breaks });
  }
  const host = el("div", "bk-hours");
  const paint = () => {
    host.textContent = "";
    days.forEach((d, idx) => {
      const block = el("div", "bk-day-edit");
      const head = el("div", "bk-day-edit-head");
      head.appendChild(el("b", null, DAY_NAMES[d.wd]));
      head.appendChild(toggle(d.on, DAY_NAMES[d.wd] + " working", async (n) => { d.on = n; paint(); return true; }));
      block.appendChild(head);
      if (d.on) {
        const row = el("div", "bk-time-row");
        const sI = document.createElement("input"); sI.type = "time"; sI.value = d.start; sI.setAttribute("aria-label", DAY_NAMES[d.wd] + " start");
        const eI = document.createElement("input"); eI.type = "time"; eI.value = d.end; eI.setAttribute("aria-label", DAY_NAMES[d.wd] + " finish");
        sI.addEventListener("change", () => { d.start = sI.value; });
        eI.addEventListener("change", () => { d.end = eI.value; });
        row.append(el("label", null, "Start"), sI, el("label", null, "Finish"), eI);
        block.appendChild(row);
        d.breaks.forEach((br, bi) => {
          const brow = el("div", "bk-time-row");
          const bs = document.createElement("input"); bs.type = "time"; bs.value = br.start; bs.setAttribute("aria-label", "Break start");
          const be = document.createElement("input"); be.type = "time"; be.value = br.end; be.setAttribute("aria-label", "Break finish");
          bs.addEventListener("change", () => { br.start = bs.value; });
          be.addEventListener("change", () => { br.end = be.value; });
          brow.append(el("label", null, "Break"), bs, el("label", null, "to"), be,
            btn("btn btn-sm btn-danger", "Remove break", () => { d.breaks.splice(bi, 1); paint(); }));
          block.appendChild(brow);
        });
        block.appendChild(btn("btn btn-sm", "Add break", () => { d.breaks.push({ start: "13:00", end: "14:00" }); paint(); }));
        if (idx > 0) block.appendChild(btn("btn btn-sm btn-quiet", "Copy from Monday", () => {
          const mon = days[0];
          d.on = mon.on; d.start = mon.start; d.end = mon.end; d.breaks = mon.breaks.map((b) => ({ ...b }));
          paint();
        }));
      } else block.appendChild(el("p", "helper-text", "Not working"));
      host.appendChild(block);
    });
  };
  paint();
  body.appendChild(host);
  body.appendChild(btn("btn btn-sm", "Copy Monday to weekdays", () => {
    const mon = days[0];
    for (let i = 1; i <= 4; i++) { days[i].on = mon.on; days[i].start = mon.start; days[i].end = mon.end; days[i].breaks = mon.breaks.map((b) => ({ ...b })); }
    paint();
  }));
  body.appendChild(el("p", "helper-text", "Leave and absences already recorded in Leave are respected automatically — clients are never offered times when this person is away. Blocks may not cross midnight."));
  const err = el("div"); body.appendChild(err);
  const acts = el("div", "b2-modal-actions bk-actions");
  acts.append(
    btn("btn", "Cancel", () => closeFormModal()),
    btn("btn btn-primary", "Save hours", async () => {
      err.textContent = "";
      for (const d of days) {
        if (!d.on) continue;
        if (!(d.end > d.start)) { err.appendChild(el("p", "error", DAY_NAMES[d.wd] + ": finish must be after start.")); return; }
        for (const br of d.breaks) {
          if (!(br.end > br.start) || br.start < d.start || br.end > d.end) { err.appendChild(el("p", "error", DAY_NAMES[d.wd] + ": breaks must sit inside the working hours.")); return; }
        }
      }
      const rows = [];
      for (const d of days) {
        if (!d.on) continue;
        rows.push({ staff_id: person.id, kind: "work", weekday: d.wd, starts_local: d.start, ends_local: d.end });
        for (const br of d.breaks) rows.push({ staff_id: person.id, kind: "break", weekday: d.wd, starts_local: br.start, ends_local: br.end });
      }
      if (demo) {
        data.hours = data.hours.filter((h) => h.staff_id !== person.id);
        data.hours.push(...rows);
        saveDemoData();
      } else {
        const r = await apiJson("/appointments/staff/" + encodeURIComponent(person.id) + "/hours", { method: "PUT", body: JSON.stringify({ hours: rows }) });
        if (!r.ok) { err.appendChild(el("p", "error", "The hours could not be saved.")); return; }
      }
      closeFormModal(); toast("Hours saved."); rerender();
    }),
  );
  body.appendChild(acts);
  const modal = showFormModal("Hours — " + person.display_name, body);
  if (modal) modal.classList.add("bk-modal-wide");
}
