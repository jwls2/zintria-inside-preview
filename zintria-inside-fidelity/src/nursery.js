// nursery.js — the ONE nursery implementation (Phase 2 Wave 4; spec:
// research/wave4-spec-2026-12-19.md). It replaces the live patch files
// zd2-nb1/nb3/nb4/nu10/cv5/ck1/p1photos/rl1/rl5/s46-rl4 + childcards.js —
// none of their code is copied; the behaviour is rebuilt once here on
// the foundations, against the spec's endpoint truth.
//
// F-2 discipline (§4): every attendance figure on every surface below
// comes from the backend's ONE attendance_summary payload — as shipped
// inside GET /nursery/register (summary), GET /nursery/ratios (the same
// summary) or GET /nursery/summary (totals, built server-side from it).
// This file never derives a present/absent/in figure from register
// rows, from the child list, or from any other payload, and it contains
// no ratio table and no age arithmetic: need/have/short, the age-band
// counts and the rule text render exactly as the server sends them.
// Roll (child records) and present (register) are kept apart: the roll
// renders only under the word "Children".
//
// Foundations discipline: every call through api.js; shared state only
// via state.js; no timers; role switches reach this module only through
// the roleApplied subscription (mark stale, re-derive on next arrival);
// server refusals verbatim in the view's status line; a queued write is
// never reported as saved. Visibility is the server's job (role
// filtering is server-side, §1.7) — this file contains no role-table of
// its own and paints what the payloads carry.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
import { onNavigate, currentSection, goBack } from "./router.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";



// ------------------------------------------------------------ small helpers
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
function errorStatus(err, fallback) {
  if (err && err.queued) return err.message;
  if (err && err.serverText) return err.serverText;
  return fallback;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
function field(labelText, input) {
  const lab = el("label", "nu-field");
  lab.appendChild(el("span", "nu-field-label", labelText));
  lab.appendChild(input);
  return lab;
}
function textInput(cls, value) {
  const i = el("input", cls);
  i.type = "text";
  if (value != null) i.value = String(value);
  return i;
}
function dateInput(cls, value) {
  const i = el("input", cls);
  i.type = "date";
  if (value) i.value = String(value).slice(0, 10);
  return i;
}
function todayISO() { return new Date().toISOString().slice(0, 10); }
function wbtn(cls, label, fn) {
  const b = btn(cls, label);
  b.addEventListener("click", async () => {
    if (b.disabled) return;
    b.disabled = true;
    try { await fn(); } finally { b.disabled = false; }
  });
  return b;
}
function twoStep(b, armedLabel, action) {
  b.addEventListener("click", async () => {
    if (b.disabled) return;
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = armedLabel; return; }
    b.disabled = true;
    try { await action(); } finally { b.disabled = false; }
  });
  return b;
}
// TRC-101 (§5): every phone this module renders is a tel: anchor — the
// href is the record's own number with everything except digits and +
// stripped; the visible text is the number exactly as recorded.
function telLink(phone) {
  const a = el("a", "nu-tel", String(phone));
  a.href = "tel:" + String(phone).replace(/[^\d+]/g, "");
  return a;
}
function phoneSpan(phone) {
  // A phone value renders ONLY as a tel: anchor (never bare text).
  return phone ? telLink(phone) : el("span", "nu-none", "");
}
const EYFS_LABELS = Object.freeze({
  cl: "Communication and language", pd: "Physical development",
  psed: "Personal, social and emotional development", lit: "Literacy",
  maths: "Mathematics", utw: "Understanding the world",
  ead: "Expressive arts and design",
});
function areaLabel(code) { return EYFS_LABELS[code] || code || ""; }
const LOG_LABELS = Object.freeze({ mood: "Mood", sleep: "Sleep", nappy: "Nappy", food: "Food", bottle: "Bottle", absence: "Absence" });

// The session's role key as the shell holds it (viewed role wins, as
// everywhere in the build). Used ONLY to choose which role render of
// this section to paint (parent / kitchen / team) — never to filter
// data: the server filters every payload (§1.7).
function sessionRoleKey() {
  const s = getState();
  const raw = String(s.viewedRole || s.realRole || "staff");
  if (raw === "cook" || raw === "chef") return "kitchen";
  return raw;
}

// ------------------------------------------------------------ generic kind form + list
// One CRUD pattern for every records kind this module paints (§6
// conventions): Add/Change forms from a field list, two-step Remove via
// the kind route, every write re-reads its list, refusals verbatim.
function buildFieldInput(f, item) {
  let input;
  if (f.type === "select") {
    input = el("select", "nu-in");
    for (const [v, lab] of f.options) {
      const o = el("option", null, lab);
      o.value = v;
      input.appendChild(o);
    }
    if (item && item[f.key] != null) input.value = String(item[f.key]);
  } else if (f.type === "checkbox") {
    input = el("input", "nu-in-check");
    input.type = "checkbox";
    if (item) input.checked = !!item[f.key];
  } else if (f.type === "textarea") {
    input = el("textarea", "nu-in");
    if (item && item[f.key] != null) input.value = String(item[f.key]);
  } else {
    input = el("input", "nu-in");
    input.type = f.type === "date" ? "date" : (f.type === "time" ? "time" : "text");
    if (item && item[f.key] != null) input.value = f.type === "date" ? String(item[f.key]).slice(0, 10) : String(item[f.key]);
  }
  input.dataset.fieldKey = f.key;
  return input;
}
function readFieldValue(f, input) {
  if (f.type === "checkbox") return input.checked;
  return input.value.trim();
}

// Opens a kind form in formSlot. cfg: {kind, fields, childPicker,
// preset, onSaved}. item == null -> POST (new), else PATCH.
function openKindForm(ctx, cfg, item, formSlot, status, onSaved) {
  formSlot.textContent = "";
  const form = el("form", "nu-form");
  const inputs = new Map();
  let childSel = null;
  if (cfg.childPicker) {
    childSel = el("select", "nu-in nu-in-child");
    childSel.setAttribute("aria-label", "Child");
    for (const c of ctx.children) {
      const o = el("option", null, c.child_name + (c.room ? " — " + c.room : "") + (c.born_on ? " — " + String(c.born_on).slice(0, 10) : ""));
      o.value = c.id;
      childSel.appendChild(o);
    }
    if (item) {
      const match = ctx.children.find((c) => (item.child_id && String(c.id) === String(item.child_id)) || c.child_name === item.child_name);
      if (match) childSel.value = match.id;
    } else if (cfg.preset && cfg.preset.child_id) childSel.value = cfg.preset.child_id;
    form.appendChild(field("Child", childSel));
  }
  for (const f of cfg.fields) {
    const input = buildFieldInput(f, item || cfg.preset || null);
    inputs.set(f.key, { f, input });
    form.appendChild(field(f.label, input));
  }
  const fstatus = el("p", "nu-status"); fstatus.setAttribute("role", "status");
  const save = btn("primary", "Save");
  save.type = "submit";
  form.append(save, btn("nu-act", "Cancel", () => { formSlot.textContent = ""; if (onSaved) onSaved(false); }), fstatus);
  let saving = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;
    const body = {};
    if (childSel) {
      const c = ctx.children.find((x) => String(x.id) === String(childSel.value));
      if (!c) { fstatus.textContent = "Choose the child."; return; }
      body.child_name = c.child_name;
      body.child_id = c.id;
    }
    if (cfg.preset) for (const k of Object.keys(cfg.preset)) if (!(k in body)) body[k] = cfg.preset[k];
    for (const { f, input } of inputs.values()) {
      const v = readFieldValue(f, input);
      if (f.type === "checkbox" || v !== "") body[f.key] = v;
    }
    saving = true;
    save.disabled = true;
    try {
      if (item && item.id) await req("/records/" + cfg.kind + "/" + encodeURIComponent(item.id), { method: "PATCH", body });
      else await req("/records/" + cfg.kind, { method: "POST", body });
      formSlot.textContent = "";
      if (status) status.textContent = "";
      if (onSaved) onSaved(true);
    } catch (err) { fstatus.textContent = errorStatus(err, FALLBACK_MSG); }
    finally { saving = false; save.disabled = false; }
  });
  formSlot.appendChild(form);
  return form;
}

// A self-contained kind box: heading, list, Add, per-row Change +
// two-step Remove. cfg adds: title, empty, rowNodes(item)->[nodes],
// filter(items)->items.
function kindBox(ctx, cfg) {
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", cfg.title));
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  box.append(listEl, formSlot, status);
  let items = [];
  async function load() {
    try {
      const j = await req("/records/" + cfg.kind);
      items = itemsOf(j);
      paint();
    } catch (err) {
      listEl.textContent = "";
      listEl.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
      listEl.appendChild(btn("nu-act", "Try again", load));
    }
  }
  function paint() {
    listEl.textContent = "";
    formSlot.textContent = "";
    const rows = cfg.filter ? cfg.filter(items) : items;
    if (!rows.length) listEl.appendChild(el("p", "nu-empty", cfg.empty));
    for (const it of rows) {
      const row = el("div", "nu-row");
      row.dataset.recordId = it.id || "";
      for (const n of cfg.rowNodes(it)) row.appendChild(n);
      const acts = el("span", "nu-actions");
      acts.appendChild(btn("nu-act", "Change", () => openKindForm(ctx, cfg, it, formSlot, status, (saved) => { if (saved) load(); else paint(); })));
      const rm = btn("nu-act", "Remove");
      twoStep(rm, "Press again to remove", async () => {
        try { await req("/records/" + cfg.kind + "/" + encodeURIComponent(it.id), { method: "DELETE" }); load(); }
        catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
      });
      acts.appendChild(rm);
      if (cfg.extraActions) for (const b of cfg.extraActions(it, load)) acts.appendChild(b);
      row.appendChild(acts);
      listEl.appendChild(row);
    }
    formSlot.appendChild(btn("nu-act", cfg.addLabel || "Add", () => openKindForm(ctx, cfg, null, formSlot, status, (saved) => { if (saved) load(); else paint(); })));
  }
  return { box, load, repaint: paint, getItems: () => items };
}
function line(text) { return el("span", "nu-line", text); }
function lineOf(...parts) { return line(parts.filter((p) => p !== "" && p != null).join(" — ")); }

// ------------------------------------------------------------ the child form (§6.3.1)
const CHILD_FIELDS = Object.freeze([
  { key: "child_name", label: "Name" },
  { key: "born_on", label: "Date of birth", type: "date" },
  { key: "room", label: "Room" },
  { key: "key_person", label: "Key person" },
  { key: "contact_name", label: "Contact name" },
  { key: "contact_phone", label: "Contact phone" },
  { key: "allergies", label: "Allergies" },
  { key: "dietary", label: "Dietary needs" },
  { key: "immunisation", label: "Immunisations", type: "select", options: [["", ""], ["yes", "Yes"], ["no", "No"], ["partial", "Partial"]] },
  { key: "preferred_name", label: "Preferred name" },
  { key: "address", label: "Address" },
  { key: "start_on", label: "Started", type: "date" },
  { key: "sessions", label: "Sessions" },
  { key: "gp_details", label: "GP" },
  { key: "medical_notes", label: "Medical notes" },
  { key: "funding_type", label: "Funding", type: "select", options: [["", ""], ["none", "None"], ["universal_15", "Universal 15"], ["extended_30", "Extended 30"], ["two_year", "Two year"], ["tax_free", "Tax free"], ["other", "Other"]] },
  { key: "funding_hours", label: "Funded hours" },
  { key: "funding_code", label: "Funding code" },
  { key: "custody_arrangements", label: "Custody" },
  { key: "collection_notes", label: "Who may collect" },
  { key: "sen_summary", label: "SEN summary" },
  { key: "backup_key_person", label: "Backup key person" },
  { key: "notes", label: "Notes" },
]);
// The child form, shared by Children (Add), the child card (Change) and
// the waiting list's Add to Children (pre-filled) — one implementation.
function openChildForm(ctx, child, formSlot, status, onSaved, preset) {
  openKindForm(ctx, { kind: "child", fields: CHILD_FIELDS, preset }, child, formSlot, status, onSaved);
}

// ------------------------------------------------------------ V2 Children
function viewChildren(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Children"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  const search = textInput("nu-in nu-search");
  search.setAttribute("aria-label", "Search");
  search.placeholder = "Search";
  body.appendChild(field("Search", search));
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  body.append(listEl, formSlot);
  function paint() {
    listEl.textContent = "";
    const q = search.value.trim().toLowerCase();
    const rows = q ? ctx.children.filter((c) => String(c.child_name || "").toLowerCase().includes(q)) : ctx.children;
    if (!ctx.children.length) listEl.appendChild(el("p", "nu-empty", "No children on the register yet."));
    else if (!rows.length) listEl.appendChild(el("p", "nu-empty", "No children match that name."));
    for (const c of rows) {
      const row = btn("nu-rowbtn", "", () => openChildCard(ctx, c));
      row.appendChild(el("span", "nu-line", c.child_name || ""));
      if (c.room) row.appendChild(el("span", "nu-dim", c.room));
      if (c.key_person) row.appendChild(el("span", "nu-dim", c.key_person));
      listEl.appendChild(row);
    }
    formSlot.textContent = "";
    formSlot.appendChild(btn("nu-act", "Add a child", () => openChildForm(ctx, null, formSlot, status, async (saved) => { if (saved) { await loadChildren(ctx); paint(); } else paint(); })));
    if (ctx.childPreset) {
      const preset = ctx.childPreset;
      ctx.childPreset = null;
      openChildForm(ctx, null, formSlot, status, async (saved) => { if (saved) { await loadChildren(ctx); paint(); } else paint(); }, preset);
    }
  }
  search.addEventListener("input", paint);
  paint();
}
async function loadChildren(ctx) {
  const j = await req("/records/child");
  ctx.children = itemsOf(j);
}

// ------------------------------------------------------------ V3 Child card (§1.4 assembly)
function openChildCard(ctx, child) {
  ctx.view = "childcard";
  ctx.cardChild = child;
  paintSection(ctx);
}

async function viewChildCard(ctx, body) {
  const child = ctx.cardChild;
  if (!child) { ctx.view = "children"; paintSection(ctx); return; }
  const head = el("div", "nu-cardhead");
  head.appendChild(btn("nu-act", "Back", () => { ctx.view = "children"; paintSection(ctx); }));
  head.appendChild(el("h1", "nu-h", (child.child_name || "") + (child.room ? " — " + child.room : "")));
  body.appendChild(head);
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  // One fetch set per arrival (§1.4): the named reads the assembly is
  // built from. Each box paints only what its own payload carries.
  let guardians = [], emergencies = [], consents = [], meds = [], daylogs = [], register = null, absence = null, photoStatus = null;
  try {
    const [g, e, c, m, d, r, a, p] = await Promise.all([
      req("/records/guardian"), req("/emergency-contacts?child=" + encodeURIComponent(child.child_name || "")),
      req("/records/consent"), req("/records/medication"), req("/records/daylog"),
      req("/nursery/register"), req("/absence"), req("/children/" + encodeURIComponent(child.id) + "/photo/status"),
    ]);
    guardians = itemsOf(g); emergencies = itemsOf(e); consents = itemsOf(c); meds = itemsOf(m);
    daylogs = itemsOf(d); register = r; absence = a; photoStatus = p;
  } catch (err) {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  const mine = (rows) => rows.filter((x) => (x.child_id && String(x.child_id) === String(child.id)) || x.child_name === child.child_name);
  // Markers (nu10, §6.3.2): derived from the assembly payloads only.
  const markers = el("div", "nu-markers");
  if (child.allergies || child.dietary) markers.appendChild(el("span", "nu-marker", "Allergy / dietary"));
  if (mine(meds).length) markers.appendChild(el("span", "nu-marker", "Medication"));
  if (photoStatus && !photoStatus.consent) markers.appendChild(el("span", "nu-marker", "No photo consent"));
  if (child.safeguarding_flag) markers.appendChild(el("span", "nu-marker", "Safeguarding"));
  if (markers.childNodes.length) body.appendChild(markers);
  body.appendChild(photoSlot(ctx, child, photoStatus, status));
  // 1. Personal details
  const personal = el("div", "nu-box");
  personal.appendChild(el("h2", "nu-h", "Personal details"));
  const detailKeys = [["born_on", "Date of birth"], ["key_person", "Key person"], ["preferred_name", "Preferred name"], ["address", "Address"], ["start_on", "Started"], ["sessions", "Sessions"], ["allergies", "Allergies"], ["dietary", "Dietary needs"], ["immunisation", "Immunisations"], ["gp_details", "GP"], ["medical_notes", "Medical notes"], ["funding_type", "Funding"], ["funding_hours", "Funded hours"], ["funding_code", "Funding code"], ["custody_arrangements", "Custody"], ["collection_notes", "Who may collect"], ["sen_summary", "SEN summary"], ["backup_key_person", "Backup key person"]];
  for (const [k, lab] of detailKeys) if (child[k]) personal.appendChild(el("p", "nu-line", lab + ": " + child[k]));
  const pForm = el("div", "nu-formslot");
  personal.appendChild(btn("nu-act", "Change", () => openChildForm(ctx, child, pForm, status, async (saved) => { if (saved) { await loadChildren(ctx); ctx.cardChild = ctx.children.find((c) => String(c.id) === String(child.id)) || child; paintSection(ctx); } })));
  personal.appendChild(pForm);
  body.appendChild(personal);
  // Safeguarding box: only when the payload carries those fields (§1.4).
  if ("safeguarding_flag" in child || "notes" in child) {
    const sg = el("div", "nu-box");
    sg.appendChild(el("h2", "nu-h", "Safeguarding"));
    if (child.safeguarding_flag) sg.appendChild(el("p", "nu-line", "Flagged"));
    if (child.notes) sg.appendChild(el("p", "nu-line", child.notes));
    body.appendChild(sg);
  }
  // 2. Who to ring (TRC-102 + TRC-101)
  body.appendChild(ringBox(ctx, child, mine(guardians), emergencies, status));
  // 3. Consents
  body.appendChild(consentBox(ctx, child, mine(consents), status));
  // 4. Medicines
  const medCfg = {
    kind: "medication", title: "Medicines", empty: "No medication records.",
    fields: [
      { key: "medicine", label: "Medicine" }, { key: "dose", label: "Dose" },
      { key: "given_at", label: "Given at" }, { key: "given_by", label: "Given by" },
      { key: "reason", label: "Reason" }, { key: "expires_on", label: "Expires", type: "date" },
    ],
    childPicker: false, preset: { child_name: child.child_name, child_id: child.id },
    filter: (rows) => rows.filter((x) => (x.child_id && String(x.child_id) === String(child.id)) || x.child_name === child.child_name),
    rowNodes: (it) => [lineOf(it.medicine, it.dose, it.given_at)],
  };
  const medBox = kindBox(ctx, medCfg);
  body.appendChild(medBox.box);
  medBox.load();
  // 5. Today
  const todayBox = el("div", "nu-box");
  todayBox.appendChild(el("h2", "nu-h", "Today"));
  const t = todayISO();
  const todays = mine(daylogs).filter((x) => String(x.log_on || "").slice(0, 10) === t);
  if (!todays.length) todayBox.appendChild(el("p", "nu-empty", "Nothing logged yet today."));
  for (const d of todays) todayBox.appendChild(el("p", "nu-line", (LOG_LABELS[d.log_type] || d.log_type || "") + (d.value ? " — " + d.value : "") + (d.notes ? " — " + d.notes : "")));
  const latest = register && register.summary && Array.isArray(register.summary.latest)
    ? register.summary.latest.find((x) => x.person_name === child.child_name) : null;
  if (latest) todayBox.appendChild(el("p", "nu-line", "Register: " + (latest.status || "")));
  body.appendChild(todayBox);
  // 6. Absence quick log (§6.3.4)
  body.appendChild(absenceBox(ctx, child, absence, status));
  // 7. Progress report
  body.appendChild(reportBox(ctx, child, status));
}

// Photo slot (§6.3.3): PH1 status decides what is offered; consent false
// offers nothing and states the fact. One PUT route adds or replaces.
function photoSlot(ctx, child, st, status) {
  const box = el("div", "nu-box nu-photo");
  box.appendChild(el("h2", "nu-h", "Photo"));
  if (!st) { box.appendChild(el("p", "nu-empty", "Nursery could not load. Try again.")); return box; }
  if (st.demo) {
    box.appendChild(el("p", "nu-line", "Demo photo"));
    return box;
  }
  if (!st.consent) {
    box.appendChild(el("p", "nu-line", "No photo consent on file."));
    return box;
  }
  const imgSlot = el("div", "nu-photo-img");
  box.appendChild(imgSlot);
  if (st.has_photo) {
    (async () => {
      try {
        const r = await apiFetch(tenantBase() + "/children/" + encodeURIComponent(child.id) + "/photo", { headers: { ...authHeaders() } });
        if (r.ok) {
          const blob = await r.blob();
          const img = el("img", "nu-photo-el");
          img.alt = child.child_name || "";
          img.src = URL.createObjectURL(blob);
          imgSlot.appendChild(img);
        }
      } catch { /* the slot stays empty; the controls below still work */ }
    })();
  }
  const file = el("input", "nu-in-file");
  file.type = "file";
  file.accept = "image/jpeg,image/png,image/webp";
  file.setAttribute("aria-label", st.has_photo ? "Replace" : "Add photo");
  const upload = async () => {
    const f = file.files && file.files[0];
    if (!f) { status.textContent = "Choose a photo first."; return; }
    try {
      const buf = await f.arrayBuffer();
      const r = await apiFetch(tenantBase() + "/children/" + encodeURIComponent(child.id) + "/photo", {
        method: "PUT", headers: { ...authHeaders(), "Content-Type": f.type || "image/jpeg" }, body: buf,
      });
      let data = null;
      try { data = await r.json(); } catch { /* bytes reply */ }
      if (!r.ok) throw Object.assign(new Error(serverMsg(data, FALLBACK_MSG)), { serverText: serverMsg(data, "") });
      paintSection(ctx);
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  };
  box.appendChild(file);
  box.appendChild(wbtn("primary", st.has_photo ? "Replace" : "Add photo", upload));
  if (st.has_photo) {
    const rm = btn("nu-act", "Remove");
    twoStep(rm, "Press again to remove", async () => {
      try { await req("/children/" + encodeURIComponent(child.id) + "/photo", { method: "DELETE" }); paintSection(ctx); }
      catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
    });
    box.appendChild(rm);
  }
  return box;
}

// Who to ring (§6.3 box 2): guardians (kind routes, Remove exists),
// the register contact (child record fields), emergency contacts
// (E2/E3 — Change only; NO Remove exists, §1.6, and none is offered).
function ringBox(ctx, child, guardians, emergencies, status) {
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", "Who to ring"));
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  box.append(listEl, formSlot);
  for (const g of guardians) {
    const row = el("div", "nu-row");
    row.dataset.recordId = g.id || "";
    row.appendChild(lineOf(g.full_name, g.relationship));
    row.appendChild(phoneSpan(g.phone));
    const acts = el("span", "nu-actions");
    acts.appendChild(btn("nu-act", "Change", () => openKindForm(ctx, {
      kind: "guardian",
      fields: [
        { key: "full_name", label: "Name" }, { key: "relationship", label: "Relationship" },
        { key: "phone", label: "Phone" }, { key: "email", label: "Email" },
        { key: "can_collect", label: "Can collect", type: "checkbox" },
        { key: "is_main", label: "Main contact", type: "checkbox" },
      ],
      preset: { child_name: child.child_name, child_id: child.id },
    }, g, formSlot, status, (saved) => { if (saved) paintSection(ctx); })));
    const rm = btn("nu-act", "Remove");
    twoStep(rm, "Press again to remove", async () => {
      try { await req("/records/guardian/" + encodeURIComponent(g.id), { method: "DELETE" }); paintSection(ctx); }
      catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
    });
    acts.appendChild(rm);
    row.appendChild(acts);
    listEl.appendChild(row);
  }
  if (child.contact_name || child.contact_phone) {
    const row = el("div", "nu-row nu-register-contact");
    row.appendChild(el("span", "nu-line", "Contact on the register"));
    if (child.contact_name) row.appendChild(line(child.contact_name));
    row.appendChild(phoneSpan(child.contact_phone));
    listEl.appendChild(row);
  }
  if (emergencies.length) {
    listEl.appendChild(el("h3", "nu-h3", "Emergency contacts"));
    for (const ec of emergencies) {
      const row = el("div", "nu-row nu-emergency");
      row.dataset.recordId = ec.id || "";
      row.appendChild(lineOf(ec.contact_name, ec.relationship));
      row.appendChild(phoneSpan(ec.phone));
      const acts = el("span", "nu-actions");
      acts.appendChild(btn("nu-act", "Change", () => openEmergencyForm(ctx, child, ec, formSlot, status)));
      row.appendChild(acts);
      listEl.appendChild(row);
    }
  }
  const acts = el("div", "nu-actions");
  acts.appendChild(btn("nu-act", "Add or change who to ring", () => openKindForm(ctx, {
    kind: "guardian",
    fields: [
      { key: "full_name", label: "Name" }, { key: "relationship", label: "Relationship" },
      { key: "phone", label: "Phone" }, { key: "email", label: "Email" },
      { key: "can_collect", label: "Can collect", type: "checkbox" },
      { key: "is_main", label: "Main contact", type: "checkbox" },
    ],
    preset: { child_name: child.child_name, child_id: child.id },
  }, null, formSlot, status, (saved) => { if (saved) paintSection(ctx); })));
  acts.appendChild(btn("nu-act", "Add emergency contact", () => openEmergencyForm(ctx, child, null, formSlot, status)));
  box.appendChild(acts);
  return box;
}
function openEmergencyForm(ctx, child, ec, formSlot, status) {
  formSlot.textContent = "";
  const form = el("form", "nu-form");
  const name = textInput("nu-in", ec && ec.contact_name);
  const rel = textInput("nu-in", ec && ec.relationship);
  const phone = textInput("nu-in", ec && ec.phone);
  form.append(field("Name", name), field("Relationship", rel), field("Phone", phone));
  const fstatus = el("p", "nu-status"); fstatus.setAttribute("role", "status");
  const save = btn("primary", "Save");
  save.type = "submit";
  form.append(save, btn("nu-act", "Cancel", () => { formSlot.textContent = ""; }), fstatus);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = { child_name: child.child_name, contact_name: name.value.trim(), phone: phone.value.trim(), relationship: rel.value.trim() };
    try {
      if (ec && ec.id) await req("/emergency-contacts/" + encodeURIComponent(ec.id), { method: "PATCH", body });
      else await req("/emergency-contacts", { method: "POST", body });
      paintSection(ctx);
    } catch (err) { fstatus.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  formSlot.appendChild(form);
}

function consentBox(ctx, child, consents, status) {
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", "Consents"));
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  box.append(listEl, formSlot);
  if (!consents.length) listEl.appendChild(el("p", "nu-empty", "No consents yet."));
  const cfg = {
    kind: "consent",
    fields: [
      { key: "guardian_name", label: "Parent or carer" },
      { key: "consent_type", label: "Type", type: "select", options: [["photos", "Photos"], ["trips", "Trips"], ["medication", "Medication"], ["sun_cream", "Sun cream"], ["other", "Other"]] },
      { key: "given", label: "Given", type: "checkbox" },
      { key: "given_on", label: "Given on", type: "date" },
      { key: "renew_on", label: "Renew on", type: "date" },
    ],
    preset: { child_name: child.child_name, child_id: child.id },
  };
  for (const c of consents) {
    const row = el("div", "nu-row");
    row.dataset.recordId = c.id || "";
    row.appendChild(lineOf(c.consent_type, c.given ? "Given" : "Not given", c.given_on, c.renew_on));
    const acts = el("span", "nu-actions");
    acts.appendChild(btn("nu-act", "Change", () => openKindForm(ctx, cfg, c, formSlot, status, (saved) => { if (saved) paintSection(ctx); })));
    const rm = btn("nu-act", "Remove");
    twoStep(rm, "Press again to remove", async () => {
      try { await req("/records/consent/" + encodeURIComponent(c.id), { method: "DELETE" }); paintSection(ctx); }
      catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
    });
    acts.appendChild(rm);
    row.appendChild(acts);
    listEl.appendChild(row);
  }
  box.appendChild(btn("nu-act", "Add", () => openKindForm(ctx, cfg, null, formSlot, status, (saved) => { if (saved) paintSection(ctx); })));
  return box;
}

// Absence quick log (§6.3.4, TRC-066/067): the /absence write first
// (subject "child"); the register-as-absent write is a separate,
// labelled second act, offered only after the first succeeds.
function absenceBox(ctx, child, absence, status) {
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", "Absence"));
  const mine = itemsOf(absence).filter((x) => x.subject === "child" && x.person_name === child.child_name);
  for (const a of mine) box.appendChild(el("p", "nu-line", (a.kind_label || a.kind || "") + " — " + (a.starts_on || "") + " to " + (a.ends_on || "") + " — " + (a.status_label || a.status || "")));
  const from = dateInput("nu-in-from", todayISO());
  const to = dateInput("nu-in-to", todayISO());
  box.append(field("From", from), field("To", to));
  const out = el("p", "nu-status"); out.setAttribute("role", "status");
  const second = el("div", "nu-actions");
  const acts = el("div", "nu-actions");
  for (const [kind, label] of [["sick", "Sick"], ["holiday", "Holiday"], ["unauthorised", "Unauthorised"]]) {
    acts.appendChild(wbtn("nu-act", label, async () => {
      second.textContent = "";
      try {
        const res = await req("/absence", { method: "POST", body: { person_name: child.child_name, subject: "child", kind, starts_on: from.value, ends_on: to.value || from.value } });
        out.textContent = (res && res.status) ? "Recorded." : "";
        status.textContent = "";
        second.appendChild(wbtn("primary", "Add to today's register as absent", async () => {
          try {
            await req("/records/attendance", { method: "POST", body: { person_kind: "child", person_name: child.child_name, att_on: todayISO(), room: child.room || "", status: "absent", absence_reason: label } });
            second.textContent = "";
            out.textContent = "Added to today's register as absent.";
          } catch (err) { out.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
      } catch (err) { out.textContent = errorStatus(err, FALLBACK_MSG); }
    }));
  }
  box.append(acts, second, out);
  return box;
}

function reportBox(ctx, child, status) {
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", "Progress report"));
  const start = dateInput("nu-in-start", "");
  const end = dateInput("nu-in-end", todayISO());
  box.append(field("From", start), field("To", end));
  const out = el("div", "nu-report");
  box.appendChild(wbtn("primary", "Make report", async () => {
    out.textContent = "";
    try {
      const j = await req("/nursery/report?child=" + encodeURIComponent(child.child_name) + "&start=" + encodeURIComponent(start.value || "") + "&end=" + encodeURIComponent(end.value || ""));
      if (j && j.title) out.appendChild(el("h3", "nu-h3", j.title));
      for (const l of (j && j.lines) || []) out.appendChild(el("p", "nu-line", typeof l === "string" ? l : (l.text || l.title || JSON.stringify(l))));
      if (j && Array.isArray(j.sections)) for (const s of j.sections) {
        out.appendChild(el("h3", "nu-h3", s.title || s.heading || ""));
        for (const l of s.lines || []) out.appendChild(el("p", "nu-line", typeof l === "string" ? l : (l.text || JSON.stringify(l))));
      }
      if (!out.childNodes.length) out.appendChild(el("p", "nu-empty", "Nothing in this period yet."));
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  }));
  box.appendChild(out);
  return box;
}

// ------------------------------------------------------------ V1 Nursery dashboard
async function viewDashboard(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Nursery dashboard"));
  let summary, ratios, setting;
  try {
    const [n3, n1, n2] = await Promise.all([req("/nursery/summary"), req("/nursery/register"), req("/nursery/ratios")]);
    summary = n3; ratios = n2;
    setting = n1;
  } catch (err) {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  const s = (setting && setting.summary) || {};
  const totals = (summary && summary.totals) || {};
  const lists = (summary && summary.lists) || {};
  const listSlot = el("div", "nu-list");
  const showList = (rows) => {
    listSlot.textContent = "";
    for (const r of rows || []) listSlot.appendChild(el("p", "nu-line", r.person_name || r.child_name || r.name || r.title || ""));
    if (!(rows || []).length) listSlot.appendChild(el("p", "nu-empty", "None."));
  };
  const today = el("div", "nu-box");
  today.appendChild(el("h2", "nu-h", "Today"));
  const fig = (label, value, rows) => {
    const b = btn("nu-fig", label + ": " + (value != null ? value : 0), () => showList(rows));
    today.appendChild(b);
  };
  fig("Children in", s.children_in, lists.in);
  fig("Gone home", s.children_out, lists.gone_home);
  fig("Absent", s.children_absent, lists.absent);
  fig("Staff signed in", s.staff_in, lists.staff_signed_in);
  today.appendChild(el("p", "nu-line", "Rooms open: " + (s.rooms_open != null ? s.rooms_open : 0)));
  today.appendChild(el("p", "nu-line", "Children: " + (s.children_on_roll != null ? s.children_on_roll : (totals.children != null ? totals.children : 0))));
  if (!s.children_in && !s.children_absent && !s.children_out) {
    today.appendChild(el("p", "nu-empty", (s.children_on_roll || totals.children) ? "No children signed in yet." : "No children on the register yet."));
  }
  today.appendChild(listSlot);
  body.appendChild(today);
  const rBox = el("div", "nu-box");
  rBox.appendChild(el("h2", "nu-h", "Ratios"));
  const set = (ratios && ratios.setting) || {};
  rBox.appendChild(el("p", "nu-line", "Need " + (set.need != null ? set.need : 0) + " · Have " + (set.have != null ? set.have : 0) + " · Short " + (set.short != null ? set.short : 0)));
  for (const room of (ratios && ratios.rooms) || []) {
    // §5 NEW (stage N2): a short room line is the record behind the flag —
    // clicking it switches to V5 (Rooms and ratios) whole. No per-room
    // filter exists server-side, so V5 whole is the honest destination
    // (DNP-2). Text, figure source (the N2 payload) and order unchanged.
    if (room.short > 0) rBox.appendChild(btn("nu-line nu-shortline", (room.room || "") + " — Short", () => { ctx.view = "rooms"; paintSection(ctx); }));
  }
  body.appendChild(rBox);
  const alerts = el("div", "nu-box");
  alerts.appendChild(el("h2", "nu-h", "Alerts"));
  const aSlot = el("div", "nu-list");
  const showAList = (rows) => {
    aSlot.textContent = "";
    for (const r of rows || []) aSlot.appendChild(el("p", "nu-line", r.person_name || r.child_name || r.name || r.title || ""));
    if (!(rows || []).length) aSlot.appendChild(el("p", "nu-empty", "None."));
  };
  const afig = (label, value, rows) => {
    const b = btn("nu-fig", label + ": " + (value != null ? value : 0), () => showAList(rows));
    alerts.appendChild(b);
  };
  afig("Accidents", totals.accidents, lists.accidents);
  afig("Medicine", totals.medicine, lists.medicine);
  afig("Observations", totals.observations, lists.observations);
  alerts.appendChild(aSlot);
  body.appendChild(alerts);
}

// ------------------------------------------------------------ V4 Register
async function viewRegister(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Register"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  const day = dateInput("nu-in-day", ctx.regDay || todayISO());
  body.appendChild(field("Day", day));
  const slot = el("div", "nu-reg");
  body.appendChild(slot);
  day.addEventListener("change", () => { ctx.regDay = day.value; load(); });
  async function load() {
    slot.textContent = "";
    let n1;
    try {
      n1 = await req("/nursery/register?on=" + encodeURIComponent(day.value || todayISO()));
      try { await loadChildren(ctx); } catch { /* offers are best-effort */ }
      if (!ctx.staff.length) { try { const sj = await req("/records/staff"); ctx.staff = itemsOf(sj); } catch { /* best-effort */ } }
    } catch (err) {
      if (err && err.status === 403) { slot.appendChild(el("p", "nu-empty", errorStatus(err, "Nursery could not load. Try again."))); return; }
      slot.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
      slot.appendChild(btn("nu-act", "Try again", load));
      return;
    }
    const s = n1.summary || {};
    slot.appendChild(el("p", "nu-line",
      "Children in " + (s.children_in || 0) + " · Gone home " + (s.children_out || 0) + " · Absent " + (s.children_absent || 0) +
      " · Staff in " + (s.staff_in || 0) + " · Staff out " + (s.staff_out || 0) + " · Rooms open " + (s.rooms_open || 0)));
    const rows = n1.items || [];
    if (!rows.length) {
      slot.appendChild(el("p", "nu-empty", ctx.children.length ? "Nobody signed in yet." : "No children on the register yet."));
    }
    const byPerson = new Map();
    for (const r of rows) byPerson.set(r.person_kind + ":" + r.person_name, r);
    for (const r of rows) slot.appendChild(regRow(ctx, r, day.value, status, load));
    // People with no row today are offered from the child/staff lists.
    const offers = el("div", "nu-offers");
    const offer = (kind, name, room) => {
      if (byPerson.has(kind + ":" + name)) return;
      const row = el("div", "nu-row");
      row.appendChild(lineOf(name, room));
      row.appendChild(wbtn("nu-act", "Sign in", async () => {
        try {
          await req("/records/attendance", { method: "POST", body: { person_kind: kind, person_name: name, att_on: day.value || todayISO(), room: room || "", status: "in" } });
          load();
        } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
      }));
      offers.appendChild(row);
    };
    for (const c of ctx.children) offer("child", c.child_name, c.room);
    for (const p of ctx.staff) offer("staff", p.full_name, p.room);
    if (offers.childNodes.length) slot.appendChild(offers);
  }
  load();
}
function regRow(ctx, r, day, status, reload) {
  const row = el("div", "nu-row nu-reg-row");
  row.dataset.recordId = r.id || "";
  row.appendChild(lineOf(r.person_name, r.room, r.status));
  if (r.signed_in_at) row.appendChild(el("span", "nu-dim", "In " + r.signed_in_at));
  if (r.signed_out_at) row.appendChild(el("span", "nu-dim", "Out " + r.signed_out_at));
  if (r.collected_by) row.appendChild(el("span", "nu-dim", "Collected by " + r.collected_by));
  if (r.absence_reason) row.appendChild(el("span", "nu-dim", r.absence_reason));
  const acts = el("span", "nu-actions");
  const write = async (patch) => {
    try {
      if (r.id) await req("/records/attendance/" + encodeURIComponent(r.id), { method: "PATCH", body: patch });
      else await req("/records/attendance", { method: "POST", body: { person_kind: r.person_kind, person_name: r.person_name, att_on: day || todayISO(), room: r.room || "", ...patch } });
      reload();
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  };
  if (r.status !== "in") acts.appendChild(wbtn("nu-act", "Sign in", () => write({ status: "in" })));
  if (r.status === "in") acts.appendChild(wbtn("nu-act", "Sign out", () => write({ status: "out" })));
  if (r.status !== "absent") {
    const reason = textInput("nu-in-reason", r.absence_reason || "");
    reason.setAttribute("aria-label", "Absence reason");
    acts.appendChild(reason);
    acts.appendChild(wbtn("nu-act", "Absent", () => write({ status: "absent", absence_reason: reason.value.trim() })));
  }
  if (r.id) {
    const collected = textInput("nu-in-collected", r.collected_by || "");
    collected.setAttribute("aria-label", "Collected by");
    acts.appendChild(collected);
    acts.appendChild(wbtn("nu-act", "Change", () => write({ collected_by: collected.value.trim() })));
    const rm = btn("nu-act", "Remove");
    twoStep(rm, "Press again to remove", async () => {
      try { await req("/records/attendance/" + encodeURIComponent(r.id), { method: "DELETE" }); reload(); }
      catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
    });
    acts.appendChild(rm);
  }
  row.appendChild(acts);
  return row;
}

// ------------------------------------------------------------ V5 Rooms and ratios
async function viewRooms(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Rooms and ratios"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  let n2, rules;
  try {
    [n2, rules] = await Promise.all([req("/nursery/ratios"), req("/rota-planner/rules")]);
  } catch (err) {
    if (err && err.status === 403) { body.appendChild(el("p", "nu-empty", errorStatus(err, "Nursery could not load. Try again."))); return; }
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  const roomLine = (room) => {
    const row = el("div", "nu-row");
    row.appendChild(line(
      (room.room || "") + ": Under 2 " + (room.under2 || 0) + " · Age 2 " + (room.two || 0) + " · 3 and over " + (room.three_plus || 0) +
      " · Staff " + ((room.staff || []).length) + " · Qualified " + (room.qualified || 0) +
      " · Need " + (room.need || 0) + " · Have " + (room.have || 0) + " · Short by " + (room.short || 0)));
    if (room.short > 0) row.appendChild(el("span", "nu-short", "Short"));
    return row;
  };
  for (const room of n2.rooms || []) body.appendChild(roomLine(room));
  if (n2.setting) body.appendChild(roomLine(n2.setting));
  if (n2.rule) body.appendChild(el("p", "nu-rule", n2.rule));
  // Room ratios (RT6): the values from GET rules, saved via PUT.
  const box = el("div", "nu-box");
  box.appendChild(el("h2", "nu-h", "Room ratios"));
  const current = new Map();
  for (const r of (rules && rules.room_ratios) || []) current.set(r.room, r.children_per_staff);
  const roomNames = new Set([...((n2.rooms || []).map((r) => r.room)), ...current.keys()].filter(Boolean));
  const inputs = new Map();
  for (const name of roomNames) {
    const inp = el("input", "nu-in-ratio");
    inp.type = "number";
    inp.min = "0.5"; inp.max = "50"; inp.step = "0.5";
    if (current.has(name)) inp.value = String(current.get(name));
    inp.setAttribute("aria-label", name);
    inputs.set(name, inp);
    box.appendChild(field(name, inp));
  }
  if (!roomNames.size) box.appendChild(el("p", "nu-empty", "No rooms yet."));
  const acts = el("div", "nu-actions");
  acts.appendChild(wbtn("primary", "Save", async () => {
    const ratios = {};
    for (const [name, inp] of inputs) ratios[name] = inp.value.trim() === "" ? "" : Number(inp.value);
    try {
      await req("/rota-planner/room-ratios", { method: "PUT", body: { ratios } });
      paintSection(ctx);
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  }));
  acts.appendChild(btn("nu-act", "Cancel", () => paintSection(ctx)));
  box.appendChild(acts);
  body.appendChild(box);
}

// ------------------------------------------------------------ V6 Observations
async function viewObservations(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Observations"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  body.append(listEl, formSlot);
  let items = [];
  async function load() {
    try {
      const j = await req("/records/observation");
      items = itemsOf(j);
      paint();
    } catch {
      listEl.textContent = "";
      listEl.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
      listEl.appendChild(btn("nu-act", "Try again", load));
    }
  }
  function paint() {
    listEl.textContent = "";
    formSlot.textContent = "";
    if (!items.length) listEl.appendChild(el("p", "nu-empty", "No observations yet."));
    for (const it of items) {
      const row = el("div", "nu-row");
      row.dataset.recordId = it.id || "";
      row.appendChild(lineOf(it.child_name, it.observed_on, areaLabel(it.area), it.progress, it.observation));
      if (it.next_steps) row.appendChild(el("span", "nu-dim", it.next_steps));
      if (it.source === "gia_draft") row.appendChild(el("span", "nu-marker", "Gia draft"));
      const acts = el("span", "nu-actions");
      acts.appendChild(btn("nu-act", "Change", () => obsForm(it)));
      const rm = btn("nu-act", "Remove");
      twoStep(rm, "Press again to remove", async () => {
        try { await req("/records/observation/" + encodeURIComponent(it.id), { method: "DELETE" }); load(); }
        catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
      });
      acts.appendChild(rm);
      row.appendChild(acts);
      listEl.appendChild(row);
    }
    formSlot.appendChild(btn("nu-act", "Add observation", () => obsForm(null)));
  }
  function obsForm(item) {
    formSlot.textContent = "";
    const form = el("form", "nu-form");
    const childSel = el("select", "nu-in nu-in-child");
    childSel.setAttribute("aria-label", "Child");
    for (const c of ctx.children) {
      const o = el("option", null, c.child_name + (c.room ? " — " + c.room : "") + (c.born_on ? " — " + String(c.born_on).slice(0, 10) : ""));
      o.value = c.id;
      childSel.appendChild(o);
    }
    if (item) {
      const match = ctx.children.find((c) => (item.child_id && String(c.id) === String(item.child_id)) || c.child_name === item.child_name);
      if (match) childSel.value = match.id;
    }
    form.appendChild(field("Child", childSel));
    const date = dateInput("nu-in-date", (item && item.observed_on) || todayISO());
    form.appendChild(field("Date", date));
    let area = (item && item.area) || "cl";
    const areaWrap = el("div", "nu-areas");
    areaWrap.appendChild(el("span", "nu-field-label", "Area"));
    for (const code of Object.keys(EYFS_LABELS)) {
      const b = btn("nu-area" + (area === code ? " is-on" : ""), EYFS_LABELS[code], () => {
        area = code;
        areaWrap.querySelectorAll(".nu-area").forEach((x) => x.classList.toggle("is-on", x.dataset.area === code));
      });
      b.dataset.area = code;
      areaWrap.appendChild(b);
    }
    form.appendChild(areaWrap);
    const progress = el("select", "nu-in-progress");
    for (const [v, lab] of [["not_yet", "Not yet"], ["emerging", "Emerging"], ["developing", "Developing"], ["secure", "Secure"]]) {
      const o = el("option", null, lab); o.value = v; progress.appendChild(o);
    }
    if (item && item.progress) progress.value = item.progress;
    form.appendChild(field("Progress", progress));
    const what = el("textarea", "nu-in-what");
    if (item) what.value = item.observation || "";
    form.appendChild(field("What they did", what));
    const next = textInput("nu-in-next", item && item.next_steps);
    form.appendChild(field("Next step", next));
    const note = textInput("nu-in-note");
    form.appendChild(field("Note for Gia", note));
    const fstatus = el("p", "nu-status"); fstatus.setAttribute("role", "status");
    const acts = el("div", "nu-actions");
    acts.appendChild(wbtn("nu-act", "Draft with Gia", async () => {
      try {
        const j = await req("/nursery/observation-draft", { method: "POST", body: { note: note.value.trim(), age_band: "birth_to_three" } });
        if (j && j.ok === false) { fstatus.textContent = j.message || ""; return; }
        const d = (j && j.draft) || {};
        if (d.area && EYFS_LABELS[d.area]) { area = d.area; areaWrap.querySelectorAll(".nu-area").forEach((x) => x.classList.toggle("is-on", x.dataset.area === area)); }
        if (d.progress) progress.value = d.progress;
        if (d.observation) what.value = d.observation;
        if (d.next_steps) next.value = d.next_steps;
        form.dataset.giaDraft = "1";
      } catch (err) { fstatus.textContent = errorStatus(err, FALLBACK_MSG); }
    }));
    const save = btn("primary", "Save");
    save.type = "submit";
    acts.append(save, btn("nu-act", "Cancel", () => { formSlot.textContent = ""; paint(); }));
    form.append(acts, fstatus);
    let saving = false;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (saving) return;
      const c = ctx.children.find((x) => String(x.id) === String(childSel.value));
      if (!c) { fstatus.textContent = "Choose the child."; return; }
      const body = { child_name: c.child_name, child_id: c.id, observed_on: date.value, area, progress: progress.value, observation: what.value.trim(), next_steps: next.value.trim() };
      if (form.dataset.giaDraft === "1") body.source = "gia_draft";
      saving = true;
      save.disabled = true;
      try {
        if (item && item.id) await req("/records/observation/" + encodeURIComponent(item.id), { method: "PATCH", body });
        else await req("/records/observation", { method: "POST", body });
        load();
      } catch (err) { fstatus.textContent = errorStatus(err, FALLBACK_MSG); }
      finally { saving = false; save.disabled = false; }
    });
    formSlot.appendChild(form);
  }
  load();
}

// ------------------------------------------------------------ V7 Learning journals
async function viewJournals(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Learning journals"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  const listEl = el("div", "nu-list");
  const formSlot = el("div", "nu-formslot");
  const trackEl = el("div", "nu-box");
  body.append(listEl, formSlot, trackEl);
  let journals = [], observations = [];
  const cfg = {
    kind: "journal", childPicker: true,
    fields: [
      { key: "entry_on", label: "Date", type: "date" },
      { key: "title", label: "Title" },
      { key: "entry", label: "Entry", type: "textarea" },
      { key: "area", label: "Area", type: "select", options: [["", ""], ...Object.entries(EYFS_LABELS)] },
      { key: "share_with_parent", label: "Share with parent", type: "checkbox" },
    ],
  };
  async function load() {
    try {
      // One arrival fetch set: the two kinds exactly once each; the
      // tracking box groups THESE payloads (§6.7) — no second read.
      const [jj, oo] = await Promise.all([req("/records/journal"), req("/records/observation")]);
      journals = itemsOf(jj); observations = itemsOf(oo);
      paint();
    } catch {
      listEl.textContent = "";
      listEl.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
      listEl.appendChild(btn("nu-act", "Try again", load));
    }
  }
  function paint() {
    listEl.textContent = "";
    formSlot.textContent = "";
    if (!journals.length) listEl.appendChild(el("p", "nu-empty", "No journal entries yet."));
    for (const it of journals) {
      const row = el("div", "nu-row");
      row.dataset.recordId = it.id || "";
      row.appendChild(lineOf(it.child_name, it.entry_on, it.title, it.entry, areaLabel(it.area)));
      const acts = el("span", "nu-actions");
      acts.appendChild(btn("nu-act", "Change", () => openKindForm(ctx, cfg, it, formSlot, status, (saved) => { if (saved) load(); else paint(); })));
      const rm = btn("nu-act", "Remove");
      twoStep(rm, "Press again to remove", async () => {
        try { await req("/records/journal/" + encodeURIComponent(it.id), { method: "DELETE" }); load(); }
        catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
      });
      acts.appendChild(rm);
      row.appendChild(acts);
      listEl.appendChild(row);
    }
    formSlot.appendChild(btn("nu-act", "Add", () => openKindForm(ctx, cfg, null, formSlot, status, (saved) => { if (saved) load(); else paint(); })));
    // EYFS tracking: a second render of the same two payloads, grouped
    // by area as sent.
    trackEl.textContent = "";
    trackEl.appendChild(el("h2", "nu-h", "EYFS tracking"));
    const groups = new Map();
    const add = (area, text) => {
      const k = area || "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(text);
    };
    for (const o of observations) add(o.area, (o.child_name || "") + " — " + (o.observation || ""));
    for (const j of journals) add(j.area, (j.child_name || "") + " — " + (j.title || j.entry || ""));
    if (!groups.size) trackEl.appendChild(el("p", "nu-empty", "No journal entries yet."));
    for (const [area, lines] of groups) {
      trackEl.appendChild(el("h3", "nu-h3", areaLabel(area) || "No area"));
      for (const t of lines) trackEl.appendChild(el("p", "nu-line", t));
    }
  }
  load();
}

// ------------------------------------------------------------ V8 Daily care
async function viewDailyCare(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Daily care"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  const day = dateInput("nu-in-day", todayISO());
  body.appendChild(field("Day", day));
  const cfg = {
    kind: "daylog", title: "Daily care", empty: "Nothing logged yet today.",
    childPicker: true,
    fields: [
      { key: "log_on", label: "Date", type: "date" },
      { key: "log_type", label: "Type", type: "select", options: Object.entries(LOG_LABELS) },
      { key: "value", label: "Detail" },
      { key: "notes", label: "Notes" },
    ],
    rowNodes: (it) => [lineOf(it.child_name, LOG_LABELS[it.log_type] || it.log_type, it.value, it.notes)],
  };
  // The kind list is fetched whole on arrival and filtered by log_on
  // in the payload — the records list has no date parameter (§6.8).
  cfg.filter = (rows) => rows.filter((x) => String(x.log_on || "").slice(0, 10) === (day.value || todayISO()));
  const kb = kindBox(ctx, cfg);
  kb.box.querySelector("h2").remove();
  body.appendChild(kb.box);
  // Day change re-filters the SAME fetched payload — no new dispatch.
  day.addEventListener("change", () => kb.repaint());
  kb.load();
}

// ------------------------------------------------------------ V9 Health and safety
function viewHealth(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Health and safety"));
  const boxes = [
    {
      kind: "accident", title: "Accidents and incidents", empty: "No accidents recorded.", childPicker: true,
      fields: [
        { key: "happened_at", label: "When" }, { key: "place", label: "Place" }, { key: "body_part", label: "Body part" },
        { key: "what_happened", label: "What happened", type: "textarea" }, { key: "action_taken", label: "Action taken", type: "textarea" },
        { key: "staff_name", label: "Staff" }, { key: "witness_name", label: "Witness" },
        { key: "head_injury", label: "Head injury", type: "checkbox" },
        { key: "parent_told", label: "Parent told", type: "checkbox" },
        { key: "ofsted_reportable", label: "Ofsted reportable", type: "checkbox" },
        { key: "notes", label: "Notes", type: "textarea" },
      ],
      rowNodes: (it) => {
        const nodes = [lineOf(it.child_name, it.happened_at, it.what_happened, it.action_taken)];
        if (it.notes) nodes.push(el("span", "nu-dim nu-notes", it.notes));
        return nodes;
      },
    },
    {
      kind: "medication", title: "Medication", empty: "No medication records.", childPicker: true,
      fields: [
        { key: "medicine", label: "Medicine" }, { key: "dose", label: "Dose" }, { key: "given_at", label: "Given at" },
        { key: "given_by", label: "Given by" }, { key: "reason", label: "Reason" }, { key: "expires_on", label: "Expires", type: "date" },
      ],
      rowNodes: (it) => [lineOf(it.child_name, it.medicine, it.dose, it.given_at)],
    },
    {
      kind: "risk", title: "Risk assessments", empty: "No risk assessments yet.",
      fields: [
        { key: "title", label: "Title" }, { key: "place", label: "Place" },
        { key: "hazards", label: "Hazards", type: "textarea" }, { key: "controls", label: "Controls", type: "textarea" },
        { key: "assessed_on", label: "Assessed on", type: "date" }, { key: "review_on", label: "Review on", type: "date" },
      ],
      rowNodes: (it) => [lineOf(it.title, it.place, it.assessed_on)],
    },
    {
      kind: "firedrill", title: "Fire drills", empty: "No fire drills yet.",
      fields: [
        { key: "drill_on", label: "Date", type: "date" }, { key: "led_by", label: "Led by" },
        { key: "evac_time", label: "Evacuation time" }, { key: "assembly_point", label: "Assembly point" },
        { key: "issues", label: "Issues" }, { key: "next_due_on", label: "Next due", type: "date" },
      ],
      rowNodes: (it) => [lineOf(it.drill_on, it.led_by, it.evac_time)],
    },
    {
      kind: "cleantask", title: "Cleaning and food safety", empty: "No checks yet.",
      fields: [
        { key: "task", label: "Task" }, { key: "area", label: "Area" },
        { key: "check_type", label: "Type", type: "select", options: [["cleaning", "Cleaning"], ["fridge_temp", "Fridge temperature"], ["food_safety", "Food safety"], ["allergen", "Allergen"], ["other", "Other"]] },
        { key: "frequency", label: "Frequency", type: "select", options: [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] },
      ],
      rowNodes: (it) => [lineOf(it.task, it.area, it.check_type)],
    },
  ];
  ctx.healthBoxes = boxes.map((cfg) => {
    const kb = kindBox(ctx, cfg);
    body.appendChild(kb.box);
    kb.load();
    return kb;
  });
}

// ------------------------------------------------------------ V10 Meals
const DAY_KEYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
async function viewMeals(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Meals"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  let plans = [];
  try {
    const j = await req("/records/meal");
    plans = itemsOf(j);
    if (!ctx.children.length) { try { await loadChildren(ctx); } catch { /* allergen list is best-effort */ } }
  } catch {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  // A plan keyed by an ISO date (the lh demo dataset's meal row is keyed by
  // its date) belongs to that date's weekday box — same records path, no
  // demo special case.
  const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const dayKeyOf = (p) => {
    const k = String((p && p.day_key) || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return WEEKDAY_KEYS[new Date(k + "T12:00:00").getDay()] || k;
    return k;
  };
  const byDay = new Map(plans.map((p) => [dayKeyOf(p), p]));
  for (const [key, label] of DAY_KEYS) {
    const box = el("div", "nu-box nu-day");
    box.dataset.day = key;
    box.appendChild(el("h2", "nu-h", label));
    const plan = byDay.get(key);
    const formSlot = el("div", "nu-formslot");
    if (plan) {
      if (plan.breakfast) box.appendChild(el("p", "nu-line", "Breakfast: " + plan.breakfast));
      if (plan.lunch) box.appendChild(el("p", "nu-line", "Lunch: " + plan.lunch));
      if (plan.snacks) box.appendChild(el("p", "nu-line", "Snacks: " + plan.snacks));
      if (plan.notes) box.appendChild(el("p", "nu-line", "Notes: " + plan.notes));
    }
    const cfg = {
      kind: "meal",
      fields: [
        { key: "breakfast", label: "Breakfast" }, { key: "lunch", label: "Lunch" },
        { key: "snacks", label: "Snacks" }, { key: "notes", label: "Notes" },
      ],
      preset: { day_key: key },
    };
    const acts = el("div", "nu-actions");
    acts.appendChild(btn("nu-act", plan ? "Change" : "Add", () => openKindForm(ctx, cfg, plan || null, formSlot, status, (saved) => { if (saved) paintSection(ctx); })));
    if (plan) {
      const rm = btn("nu-act", "Remove");
      twoStep(rm, "Press again to remove", async () => {
        try { await req("/records/meal/" + encodeURIComponent(plan.id), { method: "DELETE" }); paintSection(ctx); }
        catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove"; }
      });
      acts.appendChild(rm);
    }
    box.append(acts, formSlot);
    body.appendChild(box);
  }
  // Allergens: a projection of the child payload — no separate endpoint.
  const alg = el("div", "nu-box nu-allergens");
  alg.appendChild(el("h2", "nu-h", "Allergies and dietary needs"));
  const withNeeds = ctx.children.filter((c) => c.allergies || c.dietary);
  if (!withNeeds.length) alg.appendChild(el("p", "nu-empty", "No allergies or dietary needs recorded."));
  for (const c of withNeeds) {
    const row = el("div", "nu-row");
    row.appendChild(lineOf(c.child_name, c.allergies, c.dietary));
    alg.appendChild(row);
  }
  body.appendChild(alg);
  // P2-5 (spec item 12 remainder): the old any-flag Meals "Example" menu
  // special case is DELETED — it rendered a hard-coded menu for ANY
  // zintria_try_demo value. Meal content now lives in the lh dataset only
  // (demo-data.js, served as /records/meal through the api.js demo read
  // step) and paints above through the normal records path, inside lh only.
}

// ------------------------------------------------------------ V11 Training and DBS
async function viewTraining(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Training and DBS"));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  body.appendChild(status);
  let staff = [];
  try {
    const j = await req("/records/staff");
    staff = itemsOf(j);
    ctx.staff = staff;
  } catch {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  const grid = el("div", "nu-box");
  grid.appendChild(el("h2", "nu-h", "Staff"));
  const today = todayISO();
  for (const p of staff) {
    const row = el("div", "nu-row nu-dbs-row");
    row.dataset.recordId = p.id || "";
    row.appendChild(lineOf(p.full_name, p.dbs_checked_on ? "DBS checked " + String(p.dbs_checked_on).slice(0, 10) : "", p.dbs_number ? "DBS " + p.dbs_number : "", p.dbs_renew_on ? "Renews " + String(p.dbs_renew_on).slice(0, 10) : ""));
    if (p.dbs_renew_on && String(p.dbs_renew_on).slice(0, 10) < today) row.appendChild(el("span", "nu-short", "Due"));
    const formSlot = el("div", "nu-formslot");
    const acts = el("span", "nu-actions");
    acts.appendChild(btn("nu-act", "Change", () => {
      formSlot.textContent = "";
      const form = el("form", "nu-form");
      const checked = dateInput("nu-in-dbs-checked", p.dbs_checked_on);
      const number = textInput("nu-in-dbs-number", p.dbs_number);
      const renew = dateInput("nu-in-dbs-renew", p.dbs_renew_on);
      form.append(field("DBS checked", checked), field("DBS number", number), field("DBS renews", renew));
      const fstatus = el("p", "nu-status"); fstatus.setAttribute("role", "status");
      const save = btn("primary", "Save");
      save.type = "submit";
      form.append(save, btn("nu-act", "Cancel", () => { formSlot.textContent = ""; }), fstatus);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          // DBS lives on the staff record (Wave 3 S1) — the PATCH goes
          // to the staff record, never to the training kind (§6.13).
          await req("/records/staff/" + encodeURIComponent(p.id), { method: "PATCH", body: { dbs_checked_on: checked.value || null, dbs_number: number.value.trim(), dbs_renew_on: renew.value || null } });
          paintSection(ctx);
        } catch (err) { fstatus.textContent = errorStatus(err, FALLBACK_MSG); }
      });
      formSlot.appendChild(form);
    }));
    row.append(acts, formSlot);
    grid.appendChild(row);
  }
  if (!staff.length) grid.appendChild(el("p", "nu-empty", "No staff records yet."));
  body.appendChild(grid);
  const tCfg = {
    kind: "training", title: "Training", empty: "No training records.",
    fields: [
      { key: "person_name", label: "Person" }, { key: "course", label: "Course" },
      { key: "course_type", label: "Type", type: "select", options: [["safeguarding", "Safeguarding"], ["first_aid", "First aid"], ["food_hygiene", "Food hygiene"], ["fire", "Fire"], ["sen", "SEN"], ["induction", "Induction"], ["other", "Other"]] },
      { key: "done_on", label: "Done", type: "date" }, { key: "expires_on", label: "Expires", type: "date" },
      { key: "certificate_ref", label: "Certificate" },
    ],
    rowNodes: (it) => {
      const nodes = [lineOf(it.person_name, it.course, it.done_on, it.expires_on)];
      if (it.expires_on && String(it.expires_on).slice(0, 10) < todayISO()) nodes.push(el("span", "nu-short", "Due"));
      return nodes;
    },
  };
  const kb = kindBox(ctx, tCfg);
  body.appendChild(kb.box);
  kb.load();
}

// ------------------------------------------------------------ V12 Waiting list
function viewWaiting(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Waiting list"));
  const wCfg = {
    kind: "waitlist", title: "Waiting list", empty: "No one on the waiting list.",
    fields: [
      { key: "child_name", label: "Child" }, { key: "born_on", label: "Date of birth", type: "date" },
      { key: "parent_name", label: "Parent" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" },
      { key: "wanted_start", label: "Wanted start", type: "date" }, { key: "sessions", label: "Sessions" }, { key: "room", label: "Room" },
    ],
    rowNodes: (it) => {
      const nodes = [lineOf(it.child_name, it.parent_name, it.wanted_start)];
      if (it.phone) nodes.push(phoneSpan(it.phone));
      return nodes;
    },
    extraActions: (it) => [btn("nu-act", "Add to Children", () => {
      // The conversion is the child form pre-filled from the entry
      // (nb4's mapping); saving it is a separate act from removing
      // the waiting entry, which stays until its own Remove (§6.12).
      // The preset is consumed by the Children view when it paints —
      // the view loads its list first, so the form opens on arrival.
      ctx.childPreset = {
        child_name: it.child_name || "", born_on: it.born_on || "", room: it.room || "",
        contact_name: it.parent_name || "", contact_phone: it.phone || "", sessions: it.sessions || "",
        start_on: it.wanted_start || "",
      };
      ctx.view = "children";
      paintSection(ctx);
    })],
  };
  const kb = kindBox(ctx, wCfg);
  kb.box.querySelector("h2").remove();
  body.appendChild(kb.box);
  kb.load();
  const sCfg = {
    kind: "settling", title: "Settling-in", empty: "No settling-in sessions yet.",
    fields: [
      { key: "child_name", label: "Child" }, { key: "session_on", label: "Date", type: "date" },
      { key: "key_person", label: "Key person" }, { key: "how_it_went", label: "How it went" }, { key: "next_step", label: "Next step" },
    ],
    rowNodes: (it) => [lineOf(it.child_name, it.session_on, it.how_it_went)],
  };
  const sb = kindBox(ctx, sCfg);
  body.appendChild(sb.box);
  sb.load();
}

// ------------------------------------------------------------ Parent view (§6.10)
// A role render of this section, not a separate page: the server has
// already filtered every payload to the parent's own linked children.
// Parents write nothing — no write control is painted here at all.
async function viewParent(ctx, body) {
  let children, daylogs, meds, accidents, journals, updates, newsletters;
  try {
    const [c, d, m, a, j, u, n] = await Promise.all([
      req("/records/child"), req("/records/daylog"), req("/records/medication"),
      req("/records/accident"), req("/records/journal"), req("/records/parentupdate"), req("/records/newsletter"),
    ]);
    children = itemsOf(c); daylogs = itemsOf(d); meds = itemsOf(m); accidents = itemsOf(a);
    journals = itemsOf(j); updates = itemsOf(u); newsletters = itemsOf(n);
  } catch {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  ctx.children = children;
  if (!children.length) {
    body.appendChild(el("p", "nu-empty", "No children linked yet."));
    return;
  }
  const t = todayISO();
  for (const child of children) {
    const box = el("div", "nu-box");
    box.appendChild(el("h2", "nu-h", (child.child_name || "") + (child.room ? " — " + child.room : "")));
    const mine = (rows) => rows.filter((x) => (x.child_id && String(x.child_id) === String(child.id)) || x.child_name === child.child_name);
    for (const d of mine(daylogs).filter((x) => String(x.log_on || "").slice(0, 10) === t)) {
      box.appendChild(el("p", "nu-line", (LOG_LABELS[d.log_type] || d.log_type || "") + (d.value ? " — " + d.value : "")));
    }
    for (const m of mine(meds)) box.appendChild(el("p", "nu-line", "Medication — " + (m.medicine || "")));
    for (const a of mine(accidents)) box.appendChild(el("p", "nu-line", "Accident — " + (a.what_happened || "")));
    for (const j of mine(journals).filter((x) => x.share_with_parent)) {
      box.appendChild(el("p", "nu-line", (j.title || "Journal") + (j.entry ? " — " + j.entry : "")));
    }
    body.appendChild(box);
  }
  if (updates.length || newsletters.length) {
    const box = el("div", "nu-box");
    box.appendChild(el("h2", "nu-h", "Updates"));
    for (const u of updates) box.appendChild(el("p", "nu-line", (u.title || "") + (u.body ? " — " + u.body : "")));
    for (const n of newsletters) box.appendChild(el("p", "nu-line", (n.title || "") + (n.body ? " — " + n.body : "")));
    body.appendChild(box);
  }
}

// ------------------------------------------------------------ Kitchen view (§6.11)
async function viewKitchenToday(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Today's children"));
  let children, attendance;
  try {
    const [c, a] = await Promise.all([req("/records/child"), req("/records/attendance")]);
    children = itemsOf(c); attendance = itemsOf(a);
  } catch {
    body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
    body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
    return;
  }
  ctx.children = children;
  const t = todayISO();
  // The kitchen count is a list length of its OWN projected payload
  // (N1/N2 refuse kitchen server-side) — labelled as what it is, never
  // as an attendance_summary figure (§6.11).
  const inToday = attendance.filter((x) => x.person_kind === "child" && x.status === "in" && String(x.att_on || "").slice(0, 10) === t);
  body.appendChild(el("p", "nu-line", "Children in today: " + inToday.length));
  const byName = new Map(children.map((c) => [c.child_name, c]));
  for (const r of inToday) {
    const c = byName.get(r.person_name) || {};
    const row = el("div", "nu-row");
    // R-N4-1(b) (coordinator ruling, N4 spec §5 — named M-1 exception):
    // the allergy/dietary portion of this row carries the #f3e7ca
    // emphasis (.nu-allergy) so the kitchen sees it first. The line's
    // overall text content and joined order (name — room — allergies
    // — dietary) are exactly what lineOf produced before; only the
    // allergy/dietary tail is wrapped in its own span. No other view
    // is touched.
    const lineEl = el("span", "nu-line");
    const head = [r.person_name, r.room || c.room].filter((p) => p !== "" && p != null).join(" — ");
    const tail = [c.allergies, c.dietary].filter((p) => p !== "" && p != null).join(" — ");
    if (head) lineEl.appendChild(document.createTextNode(head));
    if (tail) {
      if (head) lineEl.appendChild(document.createTextNode(" — "));
      lineEl.appendChild(el("span", "nu-allergy", tail));
    }
    row.appendChild(lineEl);
    body.appendChild(row);
  }
}
function viewKitchenCleaning(ctx, body) {
  body.appendChild(el("h1", "nu-h", "Cleaning and food safety"));
  const kb = kindBox(ctx, {
    kind: "cleantask", title: "Cleaning and food safety", empty: "No checks yet.",
    fields: [
      { key: "task", label: "Task" }, { key: "area", label: "Area" },
      { key: "check_type", label: "Type", type: "select", options: [["cleaning", "Cleaning"], ["fridge_temp", "Fridge temperature"], ["food_safety", "Food safety"], ["allergen", "Allergen"], ["other", "Other"]] },
      { key: "frequency", label: "Frequency", type: "select", options: [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] },
    ],
    rowNodes: (it) => [lineOf(it.task, it.area, it.check_type)],
  });
  kb.box.querySelector("h2").remove();
  body.appendChild(kb.box);
  kb.load();
}

// ------------------------------------------------------------ the section shell
const TEAM_VIEWS = Object.freeze([
  ["dashboard", "Nursery dashboard"], ["children", "Children"], ["register", "Register"],
  ["rooms", "Rooms and ratios"], ["observations", "Observations"], ["journals", "Learning journals"],
  ["dailycare", "Daily care"], ["health", "Health and safety"], ["meals", "Meals"],
  ["training", "Training and DBS"], ["waiting", "Waiting list"],
]);
const KITCHEN_VIEWS = Object.freeze([
  ["meals", "Meals"], ["kitchen-today", "Today's children"], ["cleaning", "Cleaning and food safety"],
]);
function viewsFor(ctx) {
  if (ctx.mode === "kitchen") return KITCHEN_VIEWS;
  return TEAM_VIEWS;
}
function paintSection(ctx) {
  const root = ctx.root;
  root.textContent = "";
  root.appendChild(el("h1", "nu-section-h", "Nursery"));
  if (ctx.mode === "parent") {
    const body = el("div", "nu-body");
    root.appendChild(body);
    viewParent(ctx, body);
    return;
  }
  const views = viewsFor(ctx);
  if (ctx.view !== "childcard" && !views.some((v) => v[0] === ctx.view)) ctx.view = views[0][0];
  // The child card is a detail view OF Children (§3.1): while it is open
  // the switcher marks Children current, exactly as if the Children view
  // were showing (§8.1 rule 5 — no detail-view exception; skeptic
  // correction 3, Wave 4). Navigating to another view moves the marking.
  const markedView = ctx.view === "childcard" ? "children" : ctx.view;
  const switcher = el("div", "nu-switcher");
  for (const [key, label] of views) {
    const b = btn("nu-view" + (markedView === key ? " is-on" : ""), label, () => {
      if (ctx.view !== key) { ctx.view = key; paintSection(ctx); }
    });
    if (markedView === key) b.setAttribute("aria-current", "page");
    b.dataset.view = key;
    switcher.appendChild(b);
  }
  root.appendChild(switcher);
  const body = el("div", "nu-body");
  root.appendChild(body);
  const go = async () => {
    // Views that pick children by ID need the child list on arrival.
    if (["observations", "journals", "dailycare", "health"].includes(ctx.view) && !ctx.children.length) {
      try { await loadChildren(ctx); } catch { /* the view paints its own failure */ }
    }
    if (ctx.view === "children") {
      try { await loadChildren(ctx); } catch {
        body.appendChild(el("h1", "nu-h", "Children"));
        body.appendChild(el("p", "nu-empty", "Nursery could not load. Try again."));
        body.appendChild(btn("nu-act", "Try again", () => paintSection(ctx)));
        return;
      }
    }
    if (ctx.mode === "kitchen") {
      if (ctx.view === "meals") return viewMeals(ctx, body);
      if (ctx.view === "kitchen-today") return viewKitchenToday(ctx, body);
      return viewKitchenCleaning(ctx, body);
    }
    switch (ctx.view) {
      case "dashboard": return viewDashboard(ctx, body);
      case "children": return viewChildren(ctx, body);
      case "childcard": return viewChildCard(ctx, body);
      case "register": return viewRegister(ctx, body);
      case "rooms": return viewRooms(ctx, body);
      case "observations": return viewObservations(ctx, body);
      case "journals": return viewJournals(ctx, body);
      case "dailycare": return viewDailyCare(ctx, body);
      case "health": return viewHealth(ctx, body);
      case "meals": return viewMeals(ctx, body);
      case "training": return viewTraining(ctx, body);
      case "waiting": return viewWaiting(ctx, body);
    }
  };
  go();
}

export function mountNursery(root) {
  root.textContent = "";
  root.classList.add("nursery");
  const ctx = {
    root, view: "dashboard", mode: "team",
    children: [], staff: [], cardChild: null, regDay: null,
    stale: true, onSection: true,
  };
  ctx.mode = sessionRoleKey() === "parent" ? "parent" : (sessionRoleKey() === "kitchen" ? "kitchen" : "team");
  subscribe((key) => { if (key === "roleApplied") { ctx.stale = true; } });
  onNavigate(() => {
    const here = currentSection() === "children";
    if (here && !ctx.onSection) {
      ctx.stale = false;
      consumeDirty("children");
      ctx.mode = sessionRoleKey() === "parent" ? "parent" : (sessionRoleKey() === "kitchen" ? "kitchen" : "team");
      paintSection(ctx);
    }
    ctx.onSection = here;
  });
  paintSection(ctx);
  return ctx;
}

// ------------------------------------------------------------ V13 Records tools (zs46, §3.2)
// ---- Trade records structure (theirs renderRecords L773) ----
function tradePackLabel() {
  const demo = activeDemo();
  const pack = demo ? demo.pack : getState().pack;
  return { nursery: "Childcare Nursery", childcare: "Childcare Nursery", restaurant: "Hospitality", construction: "Building Trades", retail: "Retail", estate: "Estate Agency & Lettings" }[pack] || "General Office";
}
function tradePackType(pack) {
  return {
    "Estate Agency & Lettings": "Properties and applicants",
    "Childcare Nursery": "Children, rooms and attendance",
    "Building Trades": "Jobs and compliance",
    "Hospitality": "Bookings and service records",
    "Retail": "Products and stock",
  }[pack] || "Clients and projects";
}
async function paintTradeRecords(ctx, body) {
  const pack = tradePackLabel();
  const banner = el("div", "notice");
  banner.style.marginBottom = "14px";
  const b = el("b", null, pack + " pack active.");
  banner.append(b, document.createTextNode(" This sample workspace is currently showing: " + tradePackType(pack) + ". You can change the pack in Settings."));
  body.appendChild(banner);
  if (!ctx.records.length) {
    try {
      const j = await req("/records/trade");
      ctx.records = itemsOf(j).map((it) => ({
        id: it.id, kind: it.kind || it.label || tradePackType(pack),
        name: it.name || it.title || "Record", detail: it.detail || "",
        status: it.status || it.when || "",
      }));
    } catch { ctx.records = []; }
  }
  const grid = el("div", "grid grid-3 b3-record-grid");
  if (!ctx.records.length) grid.appendChild(el("p", "nu-empty", "No trade records yet. Add the first record with the button above."));
  for (const r of ctx.records) {
    const card = el("section", "card record-card");
    card.appendChild(el("div", "record-kind", r.kind || ""));
    card.appendChild(el("h3", null, r.name || "Record"));
    card.appendChild(el("p", null, r.detail || ""));
    const row = el("div", "approval-row");
    const pillWrap = el("small");
    pillWrap.appendChild(el("span", "status", r.status || "Active"));
    row.appendChild(pillWrap);
    const acts = el("span");
    acts.append(
      btn("btn btn-sm", "Open", () => openRecordForm(ctx, r)),
      btn("btn btn-sm btn-danger", "Delete", async (ev) => {
        const delBtn = ev.currentTarget;
        if (delBtn.dataset.sure !== "1") { delBtn.dataset.sure = "1"; delBtn.textContent = "Press again to delete"; return; }
        try {
          if (!activeDemo()) await req("/records/trade/" + encodeURIComponent(r.id), { method: "DELETE" });
          ctx.records = ctx.records.filter((x) => x.id !== r.id);
          if (ctx.recStatus) ctx.recStatus.textContent = "Trade record deleted" + (activeDemo() ? " from the local demo workspace." : ".");
          paintTools(ctx, ctx.root.querySelector(".nu-body"));
        } catch (err) { if (ctx.recStatus) ctx.recStatus.textContent = errorStatus(err, FALLBACK_MSG); }
      }),
    );
    row.appendChild(acts);
    card.appendChild(row);
    grid.appendChild(card);
  }
  body.appendChild(grid);
}
function openRecordForm(ctx, r) {
  const bodyEl = el("div");
  const form = el("form", "form-grid");
  const mkF = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const kindIn = textInput("b3-input", r ? r.kind : "");
  const nameIn = textInput("b3-input", r ? r.name : "");
  const detailIn = textInput("b3-input", r ? r.detail : "");
  const statusIn = textInput("b3-input", r ? r.status : "");
  form.append(mkF("Kind", kindIn), mkF("Name", nameIn), mkF("Detail", detailIn, true), mkF("Status", statusIn));
  const status = el("p", "nu-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", r ? "Save record" : "Add record"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!nameIn.value.trim()) { status.textContent = "Give the record a name first."; return; }
    const rec = { id: r ? r.id : "rec-local-" + Date.now(), kind: kindIn.value.trim(), name: nameIn.value.trim(), detail: detailIn.value.trim(), status: statusIn.value.trim() || "Active" };
    try {
      if (!activeDemo()) {
        if (r) await req("/records/trade/" + encodeURIComponent(r.id), { method: "PATCH", body: rec });
        else await req("/records/trade", { method: "POST", body: rec });
      }
      if (r) ctx.records = ctx.records.map((x) => (x.id === r.id ? rec : x));
      else ctx.records = [rec, ...ctx.records];
      if (ctx.recStatus) ctx.recStatus.textContent = (r ? "Record saved." : "Record added.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paintTools(ctx, ctx.root.querySelector(".nu-body"));
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  bodyEl.append(form, status);
  showFormModal(r ? "Edit trade record" : "Add trade record", bodyEl);
}

export function mountRecordsTools(root) {
  root.textContent = "";
  root.classList.add("nursery-tools");
  const ctx = { root, children: [], records: [], stale: true, onSection: true };
  const headRow = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.appendChild(el("div", "page-eyebrow", workspaceEyebrow()));
  headCopy.appendChild(el("h1", null, "Trade records"));
  headCopy.appendChild(el("p", "w6-sub", "The " + tradePackLabel() + " pack changes the records and language shown here. The core workspace stays the same."));
  headRow.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ Add record", () => openRecordForm(ctx, null)));
  headRow.appendChild(headActs);
  root.appendChild(headRow);
  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);
  ctx.recStatus = el("p", "nu-status"); ctx.recStatus.setAttribute("role", "status");
  root.appendChild(ctx.recStatus);
  const body = el("div", "nu-body");
  root.appendChild(body);
  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "zs46";
    if (here && !ctx.onSection) { ctx.stale = false; consumeDirty("zs46"); paintTools(ctx, body); }
    ctx.onSection = here;
  });
  paintTools(ctx, body);
  return ctx;
}

async function paintTools(ctx, body) {
  body.textContent = "";
  // P2-3 (spec item 4): inside the rt/cn demos, Records tools paints THAT
  // demo's trade content (Bookings / Sites) from its own dataset — served
  // through the pipeline as /records/trade — and none of the nursery boxes
  // below, so nursery parent-link content in the construction demo is
  // impossible (closes F-G2G4-4 for this surface). Outside a demo, and in
  // lh (whose Records tools ARE the nursery tools, fed by the lh dataset
  // through the same pipeline), the boxes below paint as before.
  const demo = activeDemo();
  // GAP-CLOSING B3 (23 Dec 2026): theirs' Trade records structure
  // (renderRecords, app.js L773) now wraps the pack content on every
  // workspace: the pack banner, then the record cards with Open/Delete.
  // The rt/cn demo-trade box that stood here is DELETED (replaced by the
  // banner + cards). Nursery boxes below stay nursery-only.
  await paintTradeRecords(ctx, body);
  if (demo && demo.code !== "lh") return;
  try { await loadChildren(ctx); } catch { ctx.children = []; }
  // FIDELITY REBUILD (leak-diagnosis 1b): the nursery boxes below paint ONLY
  // inside the nursery demo workspace or a nursery/childcare pack. Every other
  // workspace gets the Trade records structure (theirs, renderRecords) — no
  // nursery fall-through. Trade-records data beyond /records/trade is a NAMED GAP.
  {
    const s = getState();
    const nurseryOk = s.pack === "nursery" || s.pack === "childcare" || (demo && demo.code === "lh");
    if (!nurseryOk) return; // generic structure painted above; nothing pack-specific to add
  }
  /* RECORDS FIX 23 Dec 2026 (confirmed fault #6): the six nursery
     boxes that stood here (Parent links, Unresolved child links,
     People who have left, Retention review, Duplicates, Import) are
     REMOVED from the Trade records page — the comparison build's
     Records page is the pack banner + record cards only, simple and
     readable. Their painter functions are deleted below with them
     (replace-don't-layer; no remnants). */
  return;
}
