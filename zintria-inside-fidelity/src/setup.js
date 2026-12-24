// setup.js — Settings + Onboarding & workspaces (GAP-CLOSING B3,
// 23 Dec 2026). Both surfaces rebuilt to the comparison build:
//   - Settings = renderSettings (theirs app.js L963): page head +
//     "Reset demo data" (demo), the Business profile form card and the
//     Product & privacy card (Security & sessions is API-mode-only in
//     theirs and is not painted in the local demo).
//   - Onboarding = renderOnboarding (theirs app.js L371-372): page head
//     "Get started with Zintria", the four route cards, and the
//     "One person. Several workspaces." explainer.
// REPLACED AND DELETED (replace-don't-layer): from Settings — Chasing
// late payments (buildChasing), Connections (buildConnectedRow),
// Notifications (buildNotifications), Signed-in devices (buildSessions),
// Two-step sign-in (buildTwoStep), Your plan / See pricing / Manage
// billing + Become an affiliate (buildPlan), Support sections
// (buildSupportLinks), and the read-only Your business / Country /
// Language / Work hours painters (buildBusiness / buildCountry /
// buildLanguage / buildWorkHours). From Onboarding — the whole setup
// wizard ("Who is this desk for?…" one-question flow: SETUP_QUESTIONS,
// paintQuestion, paintReview, setupPayload, answersFromState,
// activeQuestions and their helpers). KEPT, as ruled: the "Demo
// workspace" section with per-demo Delete (buildDemoDeleteException,
// fix-round F3) at the foot of Settings.

import { apiFetch, authHeaders } from "./api.js";
import { getState, setDemoDismissed, displayRoleKey } from "./state.js";
import { ALL_PACK_CHOICES, isKnownPackLabel } from "./packs.js";
import { cachedAppearance, setAppearance } from "./appearance.js";
import { activeDemo, exitDemoMode, workspaceEyebrow } from "./domain.js";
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
export const YEARLY_CHECKOUT_TIMEOUT_MS = 15000;
async function req(path, { method = "GET", body, timeoutMs } = {}) {
  const bounded = Number.isFinite(timeoutMs) && timeoutMs > 0 && typeof AbortController !== "undefined";
  const controller = bounded ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null; // lint-ok: the R8 yearly-checkout bound — aborts one hung POST, never re-fires or repaints on a cycle
  try {
    const r = await apiFetch(tenantBase() + path, {
      method,
      headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    });
    let data = null;
    try { data = await r.json(); } catch { /* non-JSON reply */ }
    if (!r.ok) { const e = new Error(serverMsg(data, "HTTP " + r.status)); e.status = r.status; e.data = data; throw e; }
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function statusLine(cls) {
  const p = el("p", cls || "w7-status");
  p.setAttribute("role", "status");
  return p;
}
function mkField(label, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  f.append(el("label", null, label), control);
  return f;
}
function textIn(value, placeholder) {
  const i = el("input"); i.type = "text";
  if (value != null) i.value = String(value);
  if (placeholder) i.placeholder = placeholder;
  return i;
}
function selectIn(options, current) {
  const s = el("select");
  for (const o of options) {
    const opt = el("option", null, o); opt.value = o;
    if (o === current) opt.selected = true;
    s.appendChild(opt);
  }
  return s;
}

// ============================================================ SETTINGS
// Item T (audit 45): the Settings picker reads the ONE canonical list
// in packs.js (25 trades + General). The old 7-label hard-coded list
// that stood here is DELETED.
const TRADE_PACKS = Object.freeze(ALL_PACK_CHOICES.map((p) => p.label));
const COUNTRIES = Object.freeze(["Afghanistan", "Albania", "Algeria", "American Samoa", "Andorra", "Angola", "Anguilla", "Antarctica", "Antigua and Barbuda", "Argentina", "Armenia", "Aruba", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bermuda", "Bhutan", "Bolivia, Plurinational State of", "Bonaire, Sint Eustatius and Saba", "Bosnia and Herzegovina", "Botswana", "Bouvet Island", "Brazil", "British Indian Ocean Territory", "Brunei Darussalam", "Bulgaria", "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Canada", "Cayman Islands", "Central African Republic", "Chad", "Chile", "China", "Christmas Island", "Cocos (Keeling) Islands", "Colombia", "Comoros", "Congo", "Congo, The Democratic Republic of the", "Cook Islands", "Costa Rica", "Croatia", "Cuba", "Curaçao", "Cyprus", "Czechia", "Côte d'Ivoire", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Falkland Islands (Malvinas)", "Faroe Islands", "Fiji", "Finland", "France", "French Guiana", "French Polynesia", "French Southern Territories", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Gibraltar", "Greece", "Greenland", "Grenada", "Guadeloupe", "Guam", "Guatemala", "Guernsey", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Heard Island and McDonald Islands", "Holy See (Vatican City State)", "Honduras", "Hong Kong", "Hungary", "Iceland", "India", "Indonesia", "Iran, Islamic Republic of", "Iraq", "Ireland", "Isle of Man", "Israel", "Italy", "Jamaica", "Japan", "Jersey", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Korea, Democratic People's Republic of", "Korea, Republic of", "Kuwait", "Kyrgyzstan", "Lao People's Democratic Republic", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Macao", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Martinique", "Mauritania", "Mauritius", "Mayotte", "Mexico", "Micronesia, Federated States of", "Moldova, Republic of", "Monaco", "Mongolia", "Montenegro", "Montserrat", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Caledonia", "New Zealand", "Nicaragua", "Niger", "Nigeria", "Niue", "Norfolk Island", "North Macedonia", "Northern Mariana Islands", "Norway", "Oman", "Pakistan", "Palau", "Palestine, State of", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Pitcairn", "Poland", "Portugal", "Puerto Rico", "Qatar", "Romania", "Russian Federation", "Rwanda", "Réunion", "Saint Barthélemy", "Saint Helena, Ascension and Tristan da Cunha", "Saint Kitts and Nevis", "Saint Lucia", "Saint Martin (French part)", "Saint Pierre and Miquelon", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Sint Maarten (Dutch part)", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Georgia and the South Sandwich Islands", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Svalbard and Jan Mayen", "Sweden", "Switzerland", "Syrian Arab Republic", "Taiwan, Province of China", "Tajikistan", "Tanzania, United Republic of", "Thailand", "Timor-Leste", "Togo", "Tokelau", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkmenistan", "Turks and Caicos Islands", "Tuvalu", "Türkiye", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "United States Minor Outlying Islands", "Uruguay", "Uzbekistan", "Vanuatu", "Venezuela, Bolivarian Republic of", "Viet Nam", "Virgin Islands, British", "Virgin Islands, U.S.", "Wallis and Futuna", "Western Sahara", "Yemen", "Zambia", "Zimbabwe", "Åland Islands"]);
const LANGUAGES = Object.freeze(["English (United Kingdom)", "English (United States)", "Spanish", "French", "German", "Italian", "Portuguese", "Dutch", "Swedish", "Norwegian", "Danish", "Finnish", "Polish", "Turkish", "Arabic", "Hindi", "Urdu", "Bengali", "Japanese", "Korean", "Chinese (Simplified)", "Thai", "Swahili"]);
const SETTINGS_KEY = "zintria_b3_settings";
const VISUAL_KEY = "zintria_b3_visual_insights";

function demoPackLabel() {
  const d = activeDemo();
  if (!d) return "General";
  return { nursery: "Nursery or childcare", restaurant: "Restaurant, café or catering", construction: "Construction" }[d.pack] || "General";
}
function savedSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; } catch { return {}; }
}

export function mountSettings(root) {
  root.textContent = "";
  root.classList.add("setup");
  const ctx = { root };
  const demo = activeDemo();

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(
    el("div", "page-eyebrow", workspaceEyebrow()),
    el("h1", null, "Settings"),
    el("p", "w6-sub", demo
      ? "Set your business identity and regional preferences. Changes update the demo workspace."
      : "Manage your business identity, security and regional settings."),
  );
  heading.appendChild(headCopy);
  if (demo) {
    const headActs = el("div", "heading-actions");
    headActs.appendChild(btn("btn", "Reset demo data", () => confirmResetDemo(ctx)));
    heading.appendChild(headActs);
  }
  root.appendChild(heading);
  ctx.status = statusLine("w7-status w7-top-status");
  root.appendChild(ctx.status);
  ctx.resetHost = el("div", "b3-reset-host");
  root.appendChild(ctx.resetHost);
  ctx.extraHost = el("div", "section-spacer");
  root.appendChild(ctx.extraHost);

  const grid = el("div", "grid grid-2");
  grid.appendChild(el("div", "b3-settings-loading", "Loading…"));
  root.appendChild(grid);
  ctx.grid = grid;
  loadSettings(ctx);
  return ctx;
}

async function loadSettings(ctx) {
  const demo = activeDemo();
  let profile = {};
  if (demo) {
    profile = {
      name: (activeDemo() && activeDemo().name) || "",
      trade: demoPackLabel(),
      country: "United Kingdom",
      language: "English (United Kingdom)",
      currency: "GBP",
      dateFormat: "DD/MM/YYYY",
      numberFormat: "1,234.56",
      ...savedSettings(),
    };
  } else {
    const get = async (p) => { try { return await req(p); } catch { return null; } };
    const [biz, pack] = await Promise.all([get("/business-profile"), get("/pack")]);
    const inputs = (biz && biz.inputs) || {};
    const applied = (biz && biz.applied_config) || {};
    profile = {
      name: inputs.business_name || "",
      trade: (pack && pack.current && (pack.current.label || pack.current.key)) || (applied.business_type && (applied.business_type.label || applied.business_type.key)) || "General",
      country: inputs.country || "United Kingdom",
      language: "English (United Kingdom)",
      currency: inputs.currency || "GBP",
      dateFormat: "DD/MM/YYYY",
      numberFormat: "1,234.56",
    };
    // Item T silent-reset fix: an unrecognised pack value is NEVER
    // quietly replaced with a default. profile.trade keeps the
    // server's value; buildProfileCard shows it as-is with a visible
    // error, and the save payload omits trade unless the user
    // actually changes the picker.
  }
  ctx.grid.textContent = "";
  ctx.grid.append(buildProfileCard(ctx, profile), buildProductCard(ctx));
  ctx.extraHost.textContent = "";
  ctx.extraHost.append(buildAppearanceCard(ctx), buildEnquiryCard(ctx));
  if (["owner", "ceo"].includes(displayRoleKey())) {
    ctx.extraHost.append(buildYourDataCard(ctx), buildOwnershipCard(ctx), buildSecurityCard(ctx));
  }
  // Ruled exception (fix-round F3): the Demo workspace section with the
  // per-demo Delete stays at the foot of Settings, behaviour unchanged.
  buildDemoDeleteException(ctx);
}

function buildProfileCard(ctx, profile) {
  const card = el("section", "card");
  const head = el("div", "card-header");
  head.appendChild(el("div", "card-title", "Business profile"));
  card.appendChild(head);
  const body = el("div", "card-body");
  const form = el("form", "form-grid");
  form.id = "settings-form";
  const nameIn = textIn(profile.name, "Business name");
  const tradeKnown = isKnownPackLabel(profile.trade);
  const tradeSel = selectIn(TRADE_PACKS, profile.trade);
  if (!tradeKnown) {
    // Item T: show the business's actual recorded value, never a
    // substituted default, with a visible error beside it.
    const opt = el("option", null, profile.trade); opt.value = profile.trade; opt.selected = true;
    tradeSel.appendChild(opt);
  }
  const countrySel = selectIn(COUNTRIES, COUNTRIES.includes(profile.country) ? profile.country : "United Kingdom");
  const langSel = selectIn(LANGUAGES, profile.language);
  const currSel = selectIn(["GBP", "EUR", "USD", "CAD", "AUD", "NZD", "ZAR", "AED", "INR", "JPY"], profile.currency);
  const dateSel = selectIn(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"], profile.dateFormat);
  const numSel = selectIn(["1,234.56", "1.234,56", "1 234,56"], profile.numberFormat);
  const tradeField = mkField("Trade pack", tradeSel);
  if (!tradeKnown) {
    const err = el("small", "helper-text settings-pack-error", "This business's recorded trade pack (“" + profile.trade + "”) isn't in the current list, so it is shown exactly as recorded and left unchanged when you save. Choose a pack from the list to change it.");
    err.setAttribute("role", "alert");
    tradeField.appendChild(err);
  }
  form.append(
    mkField("Business name", nameIn),
    tradeField,
    mkField("Country", countrySel),
    mkField("Language", langSel),
    mkField("Currency", currSel),
    mkField("Date format", dateSel),
    mkField("Number format", numSel),
  );
  const status = statusLine();
  const saveWrap = el("div", "field full");
  const save = btn("btn btn-primary", "Save business settings");
  save.type = "submit";
  saveWrap.appendChild(save);
  form.append(saveWrap);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const values = {
      name: nameIn.value.trim(), country: countrySel.value,
      language: langSel.value, currency: currSel.value, dateFormat: dateSel.value, numberFormat: numSel.value,
    };
    // Item T: trade is only sent when the user actually changed the
    // picker — saving Settings can never change the pack as a side
    // effect of an untouched (or unrecognised) value.
    if (tradeSel.value !== profile.trade) values.trade = tradeSel.value;
    try {
      if (activeDemo()) {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(values)); } catch { /* storage blocked */ }
        status.textContent = "Business settings saved. (Demo: saved in this browser only.)";
      } else {
        await req("/business-profile", { method: "PATCH", body: values });
        status.textContent = "Business settings saved.";
      }
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  body.append(form, status);
  card.appendChild(body);
  return card;
}

function buildProductCard(ctx) {
  const demo = activeDemo();
  const card = el("section", "card");
  const head = el("div", "card-header");
  head.appendChild(el("div", "card-title", "Product & privacy"));
  card.appendChild(head);
  const body = el("div", "card-body");
  const row = (title, sub, pillText, pillTone) => {
    const r = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, title), el("small", null, sub));
    r.append(copy, el("span", "status " + (pillTone || ""), pillText));
    return r;
  };
  body.append(
    row("Current mode", demo ? "Local demo · saved in this browser" : "Authenticated workspace · server-owned records", demo ? "Demo" : "Connected", demo ? "draft" : "connected"),
    row("Gia intelligence", demo ? "Local sample answers only; no live AI request" : "Uses the secure server only when the owner enables AI processing", demo ? "Demo only" : "Server connection", demo ? "blocked" : "connected"),
    row("External accounts", "Email, calendar and social providers require separate authorisation", "Not connected", "blocked"),
    row("Approval protection", "Approval records do not execute external actions", "On", ""),
  );
  const visRow = el("div", "settings-row");
  const visCopy = el("div");
  visCopy.append(el("b", null, "Visual summaries"), el("small", null, "Show charts on My Day, Finance and Reports"));
  visRow.appendChild(visCopy);
  let on = true;
  try { on = localStorage.getItem(VISUAL_KEY) !== "off"; } catch { /* default on */ }
  const toggle = btn("toggle" + (on ? " on" : ""), "");
  toggle.type = "button";
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(on));
  toggle.setAttribute("aria-label", "Visual summaries");
  toggle.addEventListener("click", () => {
    on = !on;
    toggle.classList.toggle("on", on);
    toggle.setAttribute("aria-checked", String(on));
    try { localStorage.setItem(VISUAL_KEY, on ? "on" : "off"); } catch { /* storage blocked */ }
    ctx.status.textContent = on ? "Visual summaries are on." : "Visual summaries are hidden.";
  });
  visRow.appendChild(toggle);
  body.appendChild(visRow);
  card.appendChild(body);
  return card;
}

function confirmResetDemo(ctx) {
  const body = el("div");
  body.appendChild(el("p", "helper-text", "Reset demo workspace — this replaces all local sample records with the original demo data in this browser."));
  const status = statusLine();
  const acts = el("div", "heading-actions");
  acts.append(
    btn("btn", "Cancel", () => closeFormModal()),
    btn("btn btn-danger", "Reset everything", () => {
      try {
        localStorage.removeItem(SETTINGS_KEY);
        localStorage.removeItem("zintria-support-demo-b3");
        sessionStorage.removeItem("zintria_demo_approval_decisions");
        sessionStorage.setItem("zintria_flash", "Demo workspace reset.");
      } catch { /* storage blocked */ }
      status.textContent = "Demo workspace reset.";
      setTimeout(() => window.location.reload(), 350);
    }),
  );
  body.append(acts, status);
  showFormModal("Reset demo workspace", body);
}


// ============================================================ FRONTEND BATCH (24 Dec 2026): items C, N, Q
function settingsCard(title, sub) {
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const hc = el("div");
  hc.appendChild(el("div", "card-title", title));
  if (sub) hc.appendChild(el("div", "card-subtitle", sub));
  head.appendChild(hc);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  return { card, body };
}
function batchStore(name, seed) {
  const d = activeDemo();
  const key = "zintria-batch-" + (d ? d.code : "live") + "-" + name;
  try { const raw = localStorage.getItem(key); if (raw != null) return JSON.parse(raw); } catch { /* seed */ }
  return seed;
}
function batchSave(name, v) {
  const d = activeDemo();
  const key = "zintria-batch-" + (d ? d.code : "live") + "-" + name;
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* session only */ }
}

// ---- Item Q: Appearance (per-user light mode, middle section only) ----
function buildAppearanceCard(ctx) {
  const { card, body } = settingsCard("Appearance", "Choose how the main part of the screen looks. The side panel stays as it is. This choice is yours alone — it doesn't change anyone else's screen.");
  const status = statusLine();
  let current = cachedAppearance();
  const row = el("div", "settings-row");
  const copy = el("div");
  copy.append(el("b", null, "Light mode"), el("small", null, "Off means the standard dark look. On switches the main content area to the light palette."));
  row.appendChild(copy);
  const toggle = btn("toggle" + (current === "light" ? " on" : ""), "");
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(current === "light"));
  toggle.setAttribute("aria-label", "Light mode");
  toggle.addEventListener("click", async () => {
    current = current === "light" ? "dark" : "light";
    toggle.classList.toggle("on", current === "light");
    toggle.setAttribute("aria-checked", String(current === "light"));
    const out = await setAppearance(current);
    status.textContent = current === "light" ? "Light mode is on." : "Light mode is off — the standard dark look is back."
      + (activeDemo() ? " (Demo: remembered in this browser for this demo.)" : out.saved === "server" ? " Saved to your account, so it follows you." : " Saved in this browser.");
  });
  row.appendChild(toggle);
  body.append(row, status);
  return card;
}

// ---- Item N: Enquiry settings (GET/PUT /enquiry/settings) ----
function buildEnquiryCard(ctx) {
  const { card, body } = settingsCard("Enquiry form", "Your public enquiry link. People who open it can send you an enquiry, which lands in your Inbox.");
  const status = statusLine();
  body.appendChild(el("p", "helper-text", "Loading…"));
  const demo = !!activeDemo();
  const render = (st) => {
    body.textContent = "";
    const linkText = st.link || (demo ? "(Sample link — the live link appears in a signed-in workspace.)" : "");
    const linkRow = el("div", "settings-row");
    const lc = el("div");
    lc.append(el("b", null, "Your enquiry link"), el("small", null, linkText || "No link yet — turn the form on or rotate the link to create one."));
    linkRow.appendChild(lc);
    body.appendChild(linkRow);
    const form = el("form", "form-grid");
    const enabledIn = el("input"); enabledIn.type = "checkbox"; enabledIn.checked = !!st.enabled;
    const enabledF = mkField("Enquiry form is on", enabledIn);
    const framingSel = selectIn(["general", "nursery"], st.framing || "general");
    form.append(enabledF, mkField("Framing", framingSel));
    const acts = el("div", "heading-actions");
    const save = btn("btn btn-primary", "Save enquiry settings"); save.type = "submit";
    const rotate = btn("btn", "Rotate link", async () => {
      try {
        if (demo) { const next = { ...st, token: "demo-sample-" + Date.now().toString(36) }; batchSave("enquiry", next); status.textContent = "Link rotated. (Demo: sample only.)"; render(next); return; }
        const out = await req("/enquiry/settings", { method: "PUT", body: { rotate: true } });
        status.textContent = "Link rotated. The old link no longer works.";
        render({ ...st, ...out, link: out.link || st.link });
      } catch (err) { status.textContent = err.message || "It could not be completed."; }
    });
    acts.append(rotate, save);
    form.append(acts);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        if (demo) { const next = { ...st, enabled: enabledIn.checked, framing: framingSel.value }; batchSave("enquiry", next); status.textContent = "Enquiry settings saved. (Demo: saved in this browser only.)"; return; }
        const out = await req("/enquiry/settings", { method: "PUT", body: { enabled: enabledIn.checked, framing: framingSel.value } });
        status.textContent = "Enquiry settings saved.";
        render({ ...st, ...out, link: (out && out.link) || st.link });
      } catch (err) { status.textContent = err.message || "It could not be completed."; }
    });
    body.append(form, status);
  };
  (async () => {
    try {
      const st = await req("/enquiry/settings");
      render(demo ? { ...st, ...batchStore("enquiry", {}) } : st);
    } catch (err) { body.textContent = ""; body.append(el("p", "helper-text", err.message || "Enquiry settings could not load."), status); }
  })();
  return card;
}

// ---- Item C1: Your data (export + erasure, owner only) ----
function buildYourDataCard(ctx) {
  const { card, body } = settingsCard("Your data", "Export everything in this workspace, or erase the business from Zintria. Erasure cannot be undone.");
  const status = statusLine();
  const demo = !!activeDemo();
  const expBtn = btn("btn", "Export everything", async () => {
    try {
      if (demo) {
        const payload = { sample: true, note: "SAMPLE export from the demo workspace — no real business data.", exported_at: new Date().toISOString(), workspace: (activeDemo() || {}).name || "Demo" };
        downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "zintria-demo-export.json");
        status.textContent = "Sample export downloaded (demo data only).";
        return;
      }
      const r = await apiFetch(tenantBase() + "/workspace/export", { headers: authHeaders() });
      if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(serverMsg(j, "The export could not be prepared.")); }
      downloadBlob(await r.blob(), "zintria-workspace-export.zip");
      status.textContent = "Export downloaded.";
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  const eraseBtn = btn("btn btn-danger", "Erase this business", () => openErasureFlow(ctx, status));
  const acts = el("div", "inline-actions");
  acts.append(expBtn, eraseBtn);
  body.append(acts, status);
  return card;
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function openErasureFlow(ctx, pageStatus) {
  const demo = !!activeDemo();
  const body = el("div");
  const status = statusLine();
  body.appendChild(el("p", "helper-text", "This erases the whole business workspace. It cannot be undone. Export everything first if you need a copy."));
  const startBtn = btn("btn btn-danger", "Start erasure");
  body.append(startBtn, status);
  startBtn.addEventListener("click", async () => {
    try {
      let out;
      if (demo) out = { confirm_code: "DEMO-CODE", business_name: (activeDemo() || {}).name || "Demo business", expires_in_minutes: 15 };
      else out = await req("/workspace/erasure/request", { method: "POST", body: {} });
      body.textContent = "";
      body.appendChild(el("p", "helper-text", "To confirm, type the business name exactly as shown — " + (out.business_name || "") + " — and enter this code: " + (out.confirm_code || "")));
      const block = out.legal_retention_warning || null;
      let ackIn = null;
      if (block) {
        body.appendChild(el("p", "helper-text settings-pack-error", block.warning || "Some records in this workspace are still inside their legal retention period."));
        ackIn = el("input"); ackIn.type = "checkbox";
        const ackF = mkField("I have exported the workspace and I understand these records may have to be kept by law", ackIn, true);
        body.appendChild(ackF);
      }
      const form = el("form", "form-grid");
      const nameIn = textIn("", out.business_name || "");
      const codeIn = textIn("", "Confirmation code");
      form.append(mkField("Business name, typed exactly", nameIn, true), mkField("Confirmation code", codeIn, true));
      const acts = el("div", "heading-actions");
      const confirm = btn("btn btn-danger", "Erase this business for good"); confirm.type = "submit";
      acts.append(btn("btn", "Cancel", () => closeFormModal()), confirm);
      form.append(acts);
      form.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        if (nameIn.value !== (out.business_name || "")) { status.textContent = "Type the business name exactly as shown to confirm."; return; }
        if (block && ackIn && !ackIn.checked) { status.textContent = "Tick the acknowledgement about the legally retained records first."; return; }
        try {
          if (demo) { closeFormModal(); pageStatus.textContent = "This is the demo — nothing has been erased."; return; }
          const payload = { confirm_code: codeIn.value.trim(), business_name: nameIn.value };
          if (block) payload.legal_retention_acknowledged = true;
          await req("/workspace/erasure/confirm", { method: "POST", body: payload });
          closeFormModal();
          pageStatus.textContent = "This business has been erased.";
        } catch (err) { status.textContent = err.message || "It could not be completed."; }
      });
      body.append(form, status);
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  showFormModal("Erase this business", body);
}

// ---- Item C2: Ownership (owner only) ----
function buildOwnershipCard(ctx) {
  const { card, body } = settingsCard("Ownership", "Hand this business to a new owner. Nothing moves until they accept from their own sign-in. Accepting moves billing responsibility too — the new owner confirms their payment route in Plans & billing.");
  const status = statusLine();
  const demo = !!activeDemo();
  const render = async () => {
    body.textContent = "";
    let data = { outgoing: [], incoming: [] };
    try { data = demo ? batchStore("transfers", { outgoing: [], incoming: [] }) : await req("/ownership/transfers"); } catch (err) { body.append(el("p", "helper-text", err.message || "Transfers could not load."), status); return; }
    const list = (rows, mine) => {
      for (const t of rows) {
        const row = el("div", "settings-row");
        const c = el("div");
        c.append(el("b", null, (t.to_name || t.to_email || "New owner")), el("small", null, "Waiting for them to accept · you become " + (t.previous_role || "admin") + " afterwards"));
        row.appendChild(c);
        if (mine) row.appendChild(btn("btn btn-sm btn-danger", "Cancel", async () => {
          try {
            if (demo) { const st = batchStore("transfers", { outgoing: [], incoming: [] }); st.outgoing = st.outgoing.filter((x) => String(x.id) !== String(t.id)); batchSave("transfers", st); }
            else await req("/ownership/transfers/" + encodeURIComponent(t.id) + "/cancel", { method: "POST", body: {} });
            status.textContent = "Transfer cancelled."; render();
          } catch (err) { status.textContent = err.message || "It could not be completed."; }
        }));
        body.appendChild(row);
      }
    };
    list(data.outgoing || [], true);
    for (const t of data.incoming || []) {
      const row = el("div", "settings-row");
      const c = el("div");
      c.append(el("b", null, "You've been offered ownership of this business"), el("small", null, "Accepting makes you the owner and moves billing responsibility to you — you'll confirm your payment route in Plans & billing."));
      row.appendChild(c);
      const acts = el("span", "inline-actions");
      if (demo) acts.appendChild(el("small", "helper-text", "Acceptance happens from the other person's own sign-in — in this demo the offer is shown for illustration."));
      else {
        acts.append(
          btn("btn btn-sm btn-primary", "Accept", async () => { try { await req("/ownership/transfers/" + encodeURIComponent(t.id) + "/accept", { method: "POST", body: {} }); status.textContent = "You are now the owner. Confirm your payment route in Plans & billing."; render(); } catch (err) { status.textContent = err.message || "It could not be completed."; } }),
          btn("btn btn-sm", "Decline", async () => { try { await req("/ownership/transfers/" + encodeURIComponent(t.id) + "/decline", { method: "POST", body: {} }); status.textContent = "Transfer declined."; render(); } catch (err) { status.textContent = err.message || "It could not be completed."; } }),
        );
      }
      row.appendChild(acts);
      body.appendChild(row);
    }
    if (!(data.outgoing || []).length && !(data.incoming || []).length) body.appendChild(el("p", "helper-text", "No transfers are waiting."));
    body.appendChild(btn("btn btn-primary", "Start a transfer", () => openTransferForm(ctx, status, render)));
    body.appendChild(status);
  };
  render();
  return card;
}
async function openTransferForm(ctx, status, render) {
  const demo = !!activeDemo();
  const body = el("div");
  const form = el("form", "form-grid");
  let members = [];
  try { const j = await req("/people"); members = (j && j.items) || []; } catch { try { const j2 = await req("/members"); members = (j2 && j2.items) || []; } catch { members = []; } }
  const memberSel = el("select");
  const none = el("option", null, "Choose a team member…"); none.value = ""; memberSel.appendChild(none);
  for (const m of members) { const o = el("option", null, (m.name || m.email || "Member")); o.value = m.id || ""; if (o.value) memberSel.appendChild(o); }
  const emailIn = textIn("", "Or an email address instead");
  emailIn.type = "email";
  const roleSel = selectIn(["admin", "manager", "staff", "leave"], "admin");
  form.append(mkField("Team member", memberSel, true), mkField("…or invite by email", emailIn, true), mkField("What happens to you afterwards", roleSel, true));
  form.appendChild(el("p", "helper-text", "“Leave” means you leave the business entirely once they accept. Nothing changes until they accept from their own sign-in."));
  const st = statusLine();
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Start transfer"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const payload = { previous_role: roleSel.value };
    if (memberSel.value) payload.member_id = memberSel.value;
    else if (emailIn.value.trim()) { payload.email = emailIn.value.trim(); payload.name = ""; }
    else { st.textContent = "Choose a team member or enter an email address."; return; }
    try {
      if (demo) {
        const stt = batchStore("transfers", { outgoing: [], incoming: [] });
        const target = members.find((m) => String(m.id) === String(memberSel.value));
        stt.outgoing = [...(stt.outgoing || []), { id: "demo-transfer-" + Date.now(), to_name: target ? target.name : "", to_email: payload.email || (target ? target.email : ""), previous_role: roleSel.value, status: "pending" }];
        batchSave("transfers", stt);
      } else await req("/ownership/transfer", { method: "POST", body: payload });
      closeFormModal();
      status.textContent = "Transfer started. It waits for the new owner to accept.";
      render();
    } catch (err) { st.textContent = err.message || "It could not be completed."; }
  });
  body.append(form, st);
  showFormModal("Transfer ownership", body);
}

// ---- Item C3: Security & sessions (owner only card; routes are self-service) ----
function buildSecurityCard(ctx) {
  const { card, body } = settingsCard("Security & sessions", "Change your password and see the sessions signed in to this workspace.");
  const status = statusLine();
  const demo = !!activeDemo();
  body.appendChild(el("p", "helper-text", "Changing your password signs out your other sessions in this workspace."));
  const form = el("form", "form-grid");
  const curIn = textIn("", "Current password"); curIn.type = "password";
  const newIn = textIn("", "New password"); newIn.type = "password";
  form.append(mkField("Current password", curIn), mkField("New password", newIn));
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Change password"); save.type = "submit";
  acts.append(save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (demo) { status.textContent = "This is the demo — the password form changes nothing here."; return; }
    try {
      const out = await req("/account/change-password", { method: "POST", body: { current_password: curIn.value, new_password: newIn.value } });
      status.textContent = "Password changed." + (out && out.other_sessions_signed_out ? " " + out.other_sessions_signed_out + " other session(s) were signed out." : " Your other sessions in this workspace were signed out.");
      curIn.value = ""; newIn.value = "";
      loadSessions();
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  body.append(form);
  const sessHost = el("div");
  body.append(sessHost, status);
  const loadSessions = async () => {
    sessHost.textContent = "";
    sessHost.appendChild(el("h3", null, "Sessions"));
    try {
      const j = await req("/account/sessions");
      const rows = (j && j.items) || [];
      if (!rows.length) sessHost.appendChild(el("p", "helper-text", "No sessions to show."));
      for (const srow of rows) {
        const row = el("div", "settings-row");
        const c = el("div");
        c.append(el("b", null, (srow.user_agent || "Session") + (srow.current ? " · this one" : "")), el("small", null, "Last seen " + String(srow.last_seen_at || srow.created_at || "").slice(0, 10)));
        row.appendChild(c);
        row.appendChild(btn("btn btn-sm btn-danger", "End", async () => {
          try {
            if (demo) { status.textContent = "This is the demo — no session was ended."; return; }
            const out = await req("/account/sessions/" + encodeURIComponent(srow.id), { method: "DELETE" });
            if (out && out.was_current) { try { const { signOut } = await import("./state.js"); signOut(); } catch { /* fall through */ } window.location.hash = "#signin"; window.location.reload(); return; }
            status.textContent = "Session ended.";
            loadSessions();
          } catch (err) { status.textContent = err.message || "It could not be completed."; }
        }));
        sessHost.appendChild(row);
      }
      if (demo) sessHost.appendChild(el("p", "helper-text", "Sample sessions — ending one in the demo changes nothing."));
    } catch (err) { sessHost.appendChild(el("p", "helper-text", err.message || "Sessions could not load.")); }
  };
  loadSessions();
  return card;
}

// ============================================================ ONBOARDING
const ROUTES = Object.freeze([
  { key: "business", icon: "◈", title: "I own or run a business", text: "Create your personal login, set up your business, choose the correct trade pack and start a seven-day trial.", action: "Set up my business", formTitle: "Set up your business", sub: "Your business gets its own workspace, settings, trade pack and subscription. Your login remains your personal identity." },
  { key: "independent", icon: "✧", title: "I work independently as an EA, VA or secretary", text: "Subscribe privately for your own professional practice. Your clients do not need Zintria accounts or invitations.", action: "Set up my private practice", formTitle: "Set up my private practice", sub: "A private practice workspace of your own. Your clients do not need Zintria accounts or invitations." },
  { key: "assistant", icon: "♙", title: "I assist one or more businesses", text: "Create one personal login and accept separate invitations from each boss, even when they work in different countries.", action: "Set up my assistant login", formTitle: "Set up my assistant login", sub: "One personal login; each business you assist keeps its own workspace, settings and permissions." },
  { key: "staff", icon: "＋", title: "I have a team invitation", text: "Join an existing Zintria workspace using a secure invitation link.", action: "Accept an invitation", formTitle: "Accept an invitation", sub: "Join an existing Zintria workspace using a secure invitation link." },
]);

export function mountSetup(root) {
  root.textContent = "";
  root.classList.add("setup");
  const ctx = { root };
  // F3: theirs derives onboardingMode at load from the ?invite= URL
  // parameter (app.js L156-157: INVITATION_TOKEN_FROM_URL ?
  // 'staff' : 'choose'), so an invite link lands directly on the
  // staff form, prefilled. Mirror: open the staff form instead of
  // the chooser when ?invite= is present.
  if (new URLSearchParams(window.location.search).get("invite")) { openStaffForm(ctx); return ctx; }
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(
    el("div", "page-eyebrow", workspaceEyebrow()),
    el("h1", null, "Get started with Zintria"),
    el("p", "w6-sub", "Choose the route that matches how you work. One person can belong to several businesses, and every business keeps its own settings."),
  );
  heading.appendChild(headCopy);
  root.appendChild(heading);

  const grid = el("div", "grid grid-3 onboarding-choices");
  for (const r of ROUTES) {
    const card = el("section", "card record-card b3-route-card");
    card.append(
      el("div", "record-kind", r.icon),
      el("h3", null, r.title),
      el("p", null, r.text),
      btn("btn btn-primary btn-sm", r.action, () => openRouteForm(ctx, r)),
    );
    grid.appendChild(card);
  }
  root.appendChild(grid);
  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);

  const explainer = el("section", "card section-spacer");
  const eHead = el("div", "card-header");
  const eTitles = el("div");
  eTitles.append(
    el("div", "card-title", "One person. Several workspaces. No crossed wires."),
    el("div", "card-subtitle", "Your personal language and time zone stay separate from each business’s country, currency, language and working hours."),
  );
  eHead.appendChild(eTitles);
  explainer.appendChild(eHead);
  const eBody = el("div", "card-body");
  const steps = el("div", "grid grid-3");
  for (const [n, t, s] of [
    ["1", "Your identity", "One login for you, with your own language, time zone and preferences."],
    ["2", "Each business", "Separate records, trade pack, currency, calendar, documents and Gia context."],
    ["3", "Your access", "Bosses assign the role and permissions for each individual workspace."],
  ]) {
    const step = el("div", "step");
    step.append(el("span", "step-num", n));
    const copy = el("div");
    copy.append(el("b", null, t), el("small", null, s));
    step.appendChild(copy);
    steps.appendChild(step);
  }
  eBody.appendChild(steps);
  explainer.appendChild(eBody);
  root.appendChild(explainer);

  const note = el("div", "notice section-spacer", "This is the guided onboarding preview. It does not create a live customer account until a secure Zintria API is deployed and connected.");
  root.appendChild(note);
  return ctx;
}

// ============================================================ ONBOARDING FORMS
// ONBOARDING FIX (24 Dec 2026): the generic openRouteForm stub (name +
// email for every route, plus a business-name/trade-pack pair or an
// invitation-link field) is DELETED and replaced by the reference
// build's four route-specific form screens (their app.js
// renderOnboarding, onboardingFormHead + onboardingPlanFields +
// showOnboardingQuote). Structure, grouping, ids, names, defaults and
// option builders follow theirs exactly. FIX ROUND 2 (24 Dec 2026,
// checker F1/F9): the primary button sits outside the <form> in an
// .inline-actions.section-spacer row as a plain type="button" (theirs
// uses a plain data-action button, never a form submit button, so
// Enter inside a field does nothing); its click handler gates on
// form.reportValidity() and on success opens theirs' "Onboarding
// preview complete" modal on the shared modal surface. The <form>
// itself never submits (its submit event is preventDefaulted). The
// old status-line submit outcome is DELETED. No API calls.
const OB_COUNTRIES = [{"code":"AF","name":"Afghanistan"},{"code":"AL","name":"Albania"},{"code":"DZ","name":"Algeria"},{"code":"AS","name":"American Samoa"},{"code":"AD","name":"Andorra"},{"code":"AO","name":"Angola"},{"code":"AI","name":"Anguilla"},{"code":"AQ","name":"Antarctica"},{"code":"AG","name":"Antigua and Barbuda"},{"code":"AR","name":"Argentina"},{"code":"AM","name":"Armenia"},{"code":"AW","name":"Aruba"},{"code":"AU","name":"Australia"},{"code":"AT","name":"Austria"},{"code":"AZ","name":"Azerbaijan"},{"code":"BS","name":"Bahamas"},{"code":"BH","name":"Bahrain"},{"code":"BD","name":"Bangladesh"},{"code":"BB","name":"Barbados"},{"code":"BY","name":"Belarus"},{"code":"BE","name":"Belgium"},{"code":"BZ","name":"Belize"},{"code":"BJ","name":"Benin"},{"code":"BM","name":"Bermuda"},{"code":"BT","name":"Bhutan"},{"code":"BO","name":"Bolivia, Plurinational State of"},{"code":"BQ","name":"Bonaire, Sint Eustatius and Saba"},{"code":"BA","name":"Bosnia and Herzegovina"},{"code":"BW","name":"Botswana"},{"code":"BV","name":"Bouvet Island"},{"code":"BR","name":"Brazil"},{"code":"IO","name":"British Indian Ocean Territory"},{"code":"BN","name":"Brunei Darussalam"},{"code":"BG","name":"Bulgaria"},{"code":"BF","name":"Burkina Faso"},{"code":"BI","name":"Burundi"},{"code":"CV","name":"Cabo Verde"},{"code":"KH","name":"Cambodia"},{"code":"CM","name":"Cameroon"},{"code":"CA","name":"Canada"},{"code":"KY","name":"Cayman Islands"},{"code":"CF","name":"Central African Republic"},{"code":"TD","name":"Chad"},{"code":"CL","name":"Chile"},{"code":"CN","name":"China"},{"code":"CX","name":"Christmas Island"},{"code":"CC","name":"Cocos (Keeling) Islands"},{"code":"CO","name":"Colombia"},{"code":"KM","name":"Comoros"},{"code":"CG","name":"Congo"},{"code":"CD","name":"Congo, The Democratic Republic of the"},{"code":"CK","name":"Cook Islands"},{"code":"CR","name":"Costa Rica"},{"code":"HR","name":"Croatia"},{"code":"CU","name":"Cuba"},{"code":"CW","name":"Curaçao"},{"code":"CY","name":"Cyprus"},{"code":"CZ","name":"Czechia"},{"code":"CI","name":"Côte d'Ivoire"},{"code":"DK","name":"Denmark"},{"code":"DJ","name":"Djibouti"},{"code":"DM","name":"Dominica"},{"code":"DO","name":"Dominican Republic"},{"code":"EC","name":"Ecuador"},{"code":"EG","name":"Egypt"},{"code":"SV","name":"El Salvador"},{"code":"GQ","name":"Equatorial Guinea"},{"code":"ER","name":"Eritrea"},{"code":"EE","name":"Estonia"},{"code":"SZ","name":"Eswatini"},{"code":"ET","name":"Ethiopia"},{"code":"FK","name":"Falkland Islands (Malvinas)"},{"code":"FO","name":"Faroe Islands"},{"code":"FJ","name":"Fiji"},{"code":"FI","name":"Finland"},{"code":"FR","name":"France"},{"code":"GF","name":"French Guiana"},{"code":"PF","name":"French Polynesia"},{"code":"TF","name":"French Southern Territories"},{"code":"GA","name":"Gabon"},{"code":"GM","name":"Gambia"},{"code":"GE","name":"Georgia"},{"code":"DE","name":"Germany"},{"code":"GH","name":"Ghana"},{"code":"GI","name":"Gibraltar"},{"code":"GR","name":"Greece"},{"code":"GL","name":"Greenland"},{"code":"GD","name":"Grenada"},{"code":"GP","name":"Guadeloupe"},{"code":"GU","name":"Guam"},{"code":"GT","name":"Guatemala"},{"code":"GG","name":"Guernsey"},{"code":"GN","name":"Guinea"},{"code":"GW","name":"Guinea-Bissau"},{"code":"GY","name":"Guyana"},{"code":"HT","name":"Haiti"},{"code":"HM","name":"Heard Island and McDonald Islands"},{"code":"VA","name":"Holy See (Vatican City State)"},{"code":"HN","name":"Honduras"},{"code":"HK","name":"Hong Kong"},{"code":"HU","name":"Hungary"},{"code":"IS","name":"Iceland"},{"code":"IN","name":"India"},{"code":"ID","name":"Indonesia"},{"code":"IR","name":"Iran, Islamic Republic of"},{"code":"IQ","name":"Iraq"},{"code":"IE","name":"Ireland"},{"code":"IM","name":"Isle of Man"},{"code":"IL","name":"Israel"},{"code":"IT","name":"Italy"},{"code":"JM","name":"Jamaica"},{"code":"JP","name":"Japan"},{"code":"JE","name":"Jersey"},{"code":"JO","name":"Jordan"},{"code":"KZ","name":"Kazakhstan"},{"code":"KE","name":"Kenya"},{"code":"KI","name":"Kiribati"},{"code":"KP","name":"Korea, Democratic People's Republic of"},{"code":"KR","name":"Korea, Republic of"},{"code":"KW","name":"Kuwait"},{"code":"KG","name":"Kyrgyzstan"},{"code":"LA","name":"Lao People's Democratic Republic"},{"code":"LV","name":"Latvia"},{"code":"LB","name":"Lebanon"},{"code":"LS","name":"Lesotho"},{"code":"LR","name":"Liberia"},{"code":"LY","name":"Libya"},{"code":"LI","name":"Liechtenstein"},{"code":"LT","name":"Lithuania"},{"code":"LU","name":"Luxembourg"},{"code":"MO","name":"Macao"},{"code":"MG","name":"Madagascar"},{"code":"MW","name":"Malawi"},{"code":"MY","name":"Malaysia"},{"code":"MV","name":"Maldives"},{"code":"ML","name":"Mali"},{"code":"MT","name":"Malta"},{"code":"MH","name":"Marshall Islands"},{"code":"MQ","name":"Martinique"},{"code":"MR","name":"Mauritania"},{"code":"MU","name":"Mauritius"},{"code":"YT","name":"Mayotte"},{"code":"MX","name":"Mexico"},{"code":"FM","name":"Micronesia, Federated States of"},{"code":"MD","name":"Moldova, Republic of"},{"code":"MC","name":"Monaco"},{"code":"MN","name":"Mongolia"},{"code":"ME","name":"Montenegro"},{"code":"MS","name":"Montserrat"},{"code":"MA","name":"Morocco"},{"code":"MZ","name":"Mozambique"},{"code":"MM","name":"Myanmar"},{"code":"NA","name":"Namibia"},{"code":"NR","name":"Nauru"},{"code":"NP","name":"Nepal"},{"code":"NL","name":"Netherlands"},{"code":"NC","name":"New Caledonia"},{"code":"NZ","name":"New Zealand"},{"code":"NI","name":"Nicaragua"},{"code":"NE","name":"Niger"},{"code":"NG","name":"Nigeria"},{"code":"NU","name":"Niue"},{"code":"NF","name":"Norfolk Island"},{"code":"MK","name":"North Macedonia"},{"code":"MP","name":"Northern Mariana Islands"},{"code":"NO","name":"Norway"},{"code":"OM","name":"Oman"},{"code":"PK","name":"Pakistan"},{"code":"PW","name":"Palau"},{"code":"PS","name":"Palestine, State of"},{"code":"PA","name":"Panama"},{"code":"PG","name":"Papua New Guinea"},{"code":"PY","name":"Paraguay"},{"code":"PE","name":"Peru"},{"code":"PH","name":"Philippines"},{"code":"PN","name":"Pitcairn"},{"code":"PL","name":"Poland"},{"code":"PT","name":"Portugal"},{"code":"PR","name":"Puerto Rico"},{"code":"QA","name":"Qatar"},{"code":"RO","name":"Romania"},{"code":"RU","name":"Russian Federation"},{"code":"RW","name":"Rwanda"},{"code":"RE","name":"Réunion"},{"code":"BL","name":"Saint Barthélemy"},{"code":"SH","name":"Saint Helena, Ascension and Tristan da Cunha"},{"code":"KN","name":"Saint Kitts and Nevis"},{"code":"LC","name":"Saint Lucia"},{"code":"MF","name":"Saint Martin (French part)"},{"code":"PM","name":"Saint Pierre and Miquelon"},{"code":"VC","name":"Saint Vincent and the Grenadines"},{"code":"WS","name":"Samoa"},{"code":"SM","name":"San Marino"},{"code":"ST","name":"Sao Tome and Principe"},{"code":"SA","name":"Saudi Arabia"},{"code":"SN","name":"Senegal"},{"code":"RS","name":"Serbia"},{"code":"SC","name":"Seychelles"},{"code":"SL","name":"Sierra Leone"},{"code":"SG","name":"Singapore"},{"code":"SX","name":"Sint Maarten (Dutch part)"},{"code":"SK","name":"Slovakia"},{"code":"SI","name":"Slovenia"},{"code":"SB","name":"Solomon Islands"},{"code":"SO","name":"Somalia"},{"code":"ZA","name":"South Africa"},{"code":"GS","name":"South Georgia and the South Sandwich Islands"},{"code":"SS","name":"South Sudan"},{"code":"ES","name":"Spain"},{"code":"LK","name":"Sri Lanka"},{"code":"SD","name":"Sudan"},{"code":"SR","name":"Suriname"},{"code":"SJ","name":"Svalbard and Jan Mayen"},{"code":"SE","name":"Sweden"},{"code":"CH","name":"Switzerland"},{"code":"SY","name":"Syrian Arab Republic"},{"code":"TW","name":"Taiwan, Province of China"},{"code":"TJ","name":"Tajikistan"},{"code":"TZ","name":"Tanzania, United Republic of"},{"code":"TH","name":"Thailand"},{"code":"TL","name":"Timor-Leste"},{"code":"TG","name":"Togo"},{"code":"TK","name":"Tokelau"},{"code":"TO","name":"Tonga"},{"code":"TT","name":"Trinidad and Tobago"},{"code":"TN","name":"Tunisia"},{"code":"TM","name":"Turkmenistan"},{"code":"TC","name":"Turks and Caicos Islands"},{"code":"TV","name":"Tuvalu"},{"code":"TR","name":"Türkiye"},{"code":"UG","name":"Uganda"},{"code":"UA","name":"Ukraine"},{"code":"AE","name":"United Arab Emirates"},{"code":"GB","name":"United Kingdom"},{"code":"US","name":"United States"},{"code":"UM","name":"United States Minor Outlying Islands"},{"code":"UY","name":"Uruguay"},{"code":"UZ","name":"Uzbekistan"},{"code":"VU","name":"Vanuatu"},{"code":"VE","name":"Venezuela, Bolivarian Republic of"},{"code":"VN","name":"Viet Nam"},{"code":"VG","name":"Virgin Islands, British"},{"code":"VI","name":"Virgin Islands, U.S."},{"code":"WF","name":"Wallis and Futuna"},{"code":"EH","name":"Western Sahara"},{"code":"YE","name":"Yemen"},{"code":"ZM","name":"Zambia"},{"code":"ZW","name":"Zimbabwe"},{"code":"AX","name":"Åland Islands"}];
const OB_LANGUAGES_BASE = ["aa","ab","ae","af","ak","am","an","ar","as","av","ay","az","ba","be","bg","bi","bm","bn","bo","br","bs","ca","ce","ch","co","cr","cs","cu","cv","cy","da","de","dv","dz","ee","el","en","eo","es","et","eu","fa","ff","fi","fj","fo","fr","fy","ga","gd","gl","gn","gu","gv","ha","he","hi","ho","hr","ht","hu","hy","hz","ia","id","ie","ig","ii","ik","io","is","it","iu","ja","jv","ka","kg","ki","kj","kk","kl","km","kn","ko","kr","ks","ku","kv","kw","ky","la","lb","lg","li","ln","lo","lt","lu","lv","mg","mh","mi","mk","ml","mn","mr","ms","mt","my","na","nb","nd","ne","ng","nl","nn","no","nr","nv","ny","oc","oj","om","or","os","pa","pi","pl","ps","pt","qu","rm","rn","ro","ru","rw","sa","sc","sd","se","sg","sh","si","sk","sl","sm","sn","so","sq","sr","ss","st","su","sv","sw","ta","te","tg","th","ti","tk","tl","tn","to","tr","ts","tt","tw","ty","ug","uk","ur","uz","ve","vi","vo","wa","wo","xh","yi","yo","za","zh","zu"];
const OB_LANGUAGE_EXTRA = Object.freeze(["en-GB", "en-US", "en-AU", "en-CA", "fr-FR", "fr-CA", "es-ES", "es-MX", "de-DE", "pt-BR", "pt-PT", "ar-SA", "zh-CN", "zh-TW", "hi-IN", "ja-JP", "ko-KR", "it-IT", "nl-NL", "pl-PL", "tr-TR", "uk-UA", "ur-PK", "sw-KE"]);
// Item T: the onboarding picker reads the same ONE list in packs.js.
// The old 16-label hard-coded list that stood here is DELETED. The
// control is a closed-by-default <select> — the list is never rendered
// down the page (Julie's presentation rule).
const OB_TRADE_PACKS = Object.freeze(ALL_PACK_CHOICES.map((p) => p.label));
const OB_PLANS = Object.freeze({
  solo: { name: "Solo", monthly: 3900, seats: 1 },
  team: { name: "Team", monthly: 37900, seats: 5 },
  business: { name: "Business", monthly: 74900, seats: 10 },
  enterprise: { name: "Enterprise", monthly: 187500, seats: 25, setup: 49900 },
});
const OB_CCY_BUSINESS = Object.freeze(["GBP", "USD", "EUR", "AED", "AUD", "CAD", "NZD", "INR", "ZAR", "SGD", "CHF", "JPY", "CNY", "SAR", "QAR", "TRY", "PLN", "SEK", "NOK", "DKK"]);
const OB_CCY_INDEPENDENT = Object.freeze(["GBP", "USD", "EUR", "AED", "AUD", "CAD", "NZD", "INR", "ZAR", "SGD", "CHF", "JPY", "CNY", "SAR", "QAR"]);
const OB_COUNTRY_CCY = Object.freeze({ GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", AE: "AED", IN: "INR", ZA: "ZAR", SG: "SGD", JP: "JPY", CN: "CNY", CH: "CHF", SA: "SAR", QA: "QAR", TR: "TRY", PL: "PLN", SE: "SEK", NO: "NOK", DK: "DKK" });
function obMoney(minor) { return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(minor / 100); }
function obTimezones() {
  try { return Intl.supportedValuesOf("timeZone"); }
  catch { return ["Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore", "Asia/Kolkata", "Australia/Sydney", "Pacific/Auckland"]; }
}
function obTimezonePairs(selected) {
  const zones = obTimezones();
  if (!zones.includes(selected)) zones.unshift(selected);
  return zones.map((z) => [z, z.replaceAll("_", " ")]);
}
function obLanguagePairs() {
  const codes = [...new Set([...OB_LANGUAGES_BASE, ...OB_LANGUAGE_EXTRA])].sort();
  return codes.map((code) => {
    let name = code;
    try { name = new Intl.DisplayNames([navigator.language || "en"], { type: "language" }).of(code) || code; } catch { /* keep code */ }
    return [code, name + " (" + code + ")"];
  });
}
function obCountryPairs() { return OB_COUNTRIES.map((c) => [c.code, c.name + " (" + c.code + ")"]); }
function obBrowserZone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London"; }
function obBrowserLang() { return navigator.language || "en-GB"; }

function obInput(id, name, attrs) {
  const i = document.createElement("input");
  i.id = id; i.name = name;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "required") { if (v) i.required = true; }
    else i.setAttribute(k, v);
  }
  return i;
}
function obSelect(id, name, pairs, selected) {
  const s = document.createElement("select");
  s.id = id; s.name = name;
  for (const [value, label] of pairs) {
    const o = el("option", null, label);
    o.value = value;
    if (value === selected) o.selected = true;
    s.appendChild(o);
  }
  return s;
}
function obField(labelText, id, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  const lab = el("label", null, labelText);
  if (id) lab.htmlFor = id;
  f.appendChild(lab);
  if (control) f.appendChild(control);
  return f;
}
function obSection(heading) {
  const f = el("div", "field full");
  f.append(el("div", "section-rule"), el("label", null, heading));
  return f;
}
function obCard(title, subtitle, extraCls) {
  const card = el("section", "card" + (extraCls ? " " + extraCls : ""));
  if (title) {
    const head = el("div", "card-header");
    const wrap = el("div");
    wrap.appendChild(el("div", "card-title", title));
    if (subtitle) wrap.appendChild(el("div", "card-subtitle", subtitle));
    head.appendChild(wrap);
    card.appendChild(head);
  }
  const body = el("div", "card-body");
  card.appendChild(body);
  return { card, body };
}
function obSettingsRow(title, sub, pillText, pillTone) {
  const r = el("div", "settings-row");
  const copy = el("div");
  copy.append(el("b", null, title), el("small", null, sub));
  r.append(copy, el("span", "status " + pillTone, pillText));
  return r;
}
// Dedicated form screen head: page heading (back button in the
// heading-actions slot, as theirs' pageHead) + the progress strip.
function obFormScreen(ctx, title, sub) {
  const root = ctx.root;
  root.textContent = "";
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(
    el("div", "page-eyebrow", workspaceEyebrow()),
    el("h1", null, title),
    el("p", "w6-sub", sub),
  );
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-quiet btn-sm", "← All onboarding routes", () => { mountSetup(root); }));
  heading.appendChild(headActs);
  root.appendChild(heading);
  const prog = el("div", "onboarding-progress");
  prog.append(
    el("span", "onboarding-progress-step active", "1 · Your account"),
    el("span", "onboarding-progress-step active", "2 · Your workspace"),
    el("span", "onboarding-progress-step", "3 · Connect tools later"),
  );
  root.appendChild(prog);
  // F8: theirs focuses their page-content container on every render
  // (host.focus({preventScroll:true})). Scoped to the onboarding
  // screens only: focus ours' screen container the same way.
  root.setAttribute("tabindex", "-1");
  root.focus({ preventScroll: true });
}
// Primary button outside the form (theirs' layout) as a plain
// type="button" — NOT a form submit button, so Enter inside a field
// does nothing (F9, matching theirs). Its click handler mirrors
// theirs' submitOnboarding: reportValidity() gates, then (no API
// base in this preview) theirs' preview-complete modal opens on the
// shared modal surface, presented as theirs' modal measures (the
// .ob-modal scope in styles.css). Both the "Return to Zintria"
// actions button and the "×" close the modal and stay on the form,
// contents retained (F1). The form itself never submits anywhere.
const OB_KIND_TEXT = Object.freeze({ business: "business setup", assistant: "assistant profile", independent: "invitation acceptance", staff: "invitation acceptance" });
function obFinishForm(body, form, submitLabel, kind) {
  const acts = el("div", "inline-actions section-spacer");
  const submit = btn("btn btn-primary", submitLabel, () => {
    if (!form.reportValidity()) return;
    const modalBody = el("div");
    modalBody.append(
      el("p", "helper-text", "Your " + OB_KIND_TEXT[kind] + " details have passed the form checks. This preview is not connected to a live Zintria server, so no customer account or subscription has been created."),
      el("div", "notice", "The production onboarding API and database must be hosted before this information can be saved securely."),
    );
    const modal = showFormModal("Onboarding preview complete", modalBody);
    modal.classList.add("ob-modal");
    const actions = el("div", "b2-modal-actions");
    actions.appendChild(btn("btn btn-primary", "Return to Zintria", () => closeFormModal()));
    modal.appendChild(actions);
  });
  acts.appendChild(submit);
  body.appendChild(acts);
  form.addEventListener("submit", (ev) => { ev.preventDefault(); });
}
function obPersonalFields({ emailLabel, passwordLabel, autocomplete }) {
  const ac = autocomplete ? { autocomplete: "name" } : {};
  const acE = autocomplete ? { autocomplete: "email" } : {};
  const acP = autocomplete ? { autocomplete: "new-password" } : {};
  return [
    obField("Your name", "ob-name", obInput("ob-name", "display_name", { required: true, placeholder: "Your full name", ...ac })),
    obField(emailLabel, "ob-email", obInput("ob-email", "email", { type: "email", required: true, placeholder: autocomplete && emailLabel === "Email address" ? "you@business.com" : "you@example.com", ...acE })),
    obField(passwordLabel, "ob-password", obInput("ob-password", "password", { type: "password", required: true, minlength: "12", placeholder: "At least 12 characters", ...acP })),
    obField("Your time zone", "ob-user-timezone", obSelect("ob-user-timezone", "preferred_timezone", obTimezonePairs(obBrowserZone()), obBrowserZone())),
    obField("Your preferred language", "ob-user-language", obSelect("ob-user-language", "preferred_language", obLanguagePairs(), obBrowserLang())),
  ];
}
function obCurrencyField(labelText, codes) {
  const input = obInput("ob-currency", "currency", { value: "GBP", required: true, minlength: "3", maxlength: "3", list: "ob-currency-codes" });
  const f = obField(labelText, "ob-currency", input);
  const dl = document.createElement("datalist");
  dl.id = "ob-currency-codes";
  for (const c of codes) { const o = el("option"); o.value = c; dl.appendChild(o); }
  f.appendChild(dl);
  return { field: f, input };
}
function obSelectedPlan() {
  try {
    const stored = JSON.parse(sessionStorage.getItem("zintria_pr1_plan") || "null");
    const plan = stored && stored.plan === "per_seat" ? "solo" : stored && stored.plan;
    return Object.prototype.hasOwnProperty.call(OB_PLANS, plan) ? plan : "solo";
  } catch { return "solo"; }
}

function openBusinessForm(ctx) {
  obFormScreen(ctx, "Set up your business", "Your business gets its own workspace, settings, trade pack and subscription. Your login remains your personal identity.");
  // F6: theirs' business sub renders on ONE line (their heading is
  // 85.8px tall; the other three routes' subs wrap to two lines on
  // both builds). Ours' self-hosted DM Sans is wider than the
  // reference's sandbox fallback font, so the same text wraps to two
  // lines and pushes the card +21.8px. Business-only wider measure
  // for the sub restores theirs' one-line heading geometry; the
  // other routes keep the shared 630px measure and do not move.
  ctx.root.querySelector(".w6-sub").classList.add("ob-sub-business");
  const { card, body } = obCard("Your personal login", "This identity belongs to you, not to the business.");
  const form = el("form", "form-grid");
  form.id = "onboarding-business-form";
  form.append(...obPersonalFields({ emailLabel: "Email address", passwordLabel: "Password", autocomplete: true }));
  form.appendChild(obSection("Business details"));
  const countrySel = obSelect("ob-country", "country_code", obCountryPairs(), "GB");
  const currency = obCurrencyField("Business currency (ISO code)", OB_CCY_BUSINESS);
  const planSel = obSelect("ob-plan", "plan_code",
    Object.entries(OB_PLANS).map(([code, pl]) => [code, pl.name + " · " + obMoney(pl.monthly) + "/month · " + pl.seats + " included users"]),
    obSelectedPlan());
  const billingSel = obSelect("ob-billing", "billing_interval", [["monthly", "Monthly"], ["yearly", "Yearly · ten monthly payments"]], "monthly");
  const seatsIn = obInput("ob-extra-seats", "additional_seats", { type: "number", min: "0", max: "500", value: "0" });
  const seatsField = obField("Additional seats", "ob-extra-seats", seatsIn);
  seatsField.appendChild(el("small", "helper-text", "£75 per additional person per month. During onboarding this is a quote only; no payment is taken."));
  const trialField = el("div", "field");
  trialField.append(el("label", null, "Trial"), el("div", "notice", "Every plan starts with a 7-day free trial. No payment is taken by this onboarding preview."));
  const quote = el("div", "field full");
  quote.id = "ob-quote";
  quote.setAttribute("aria-live", "polite");
  form.append(
    obField("Business or trading name", "ob-business", obInput("ob-business", "business_name", { required: true, placeholder: "Business name" })),
    obField("Legal business name (optional)", "ob-legal", obInput("ob-legal", "legal_name", { placeholder: "Registered company name" })),
    obField("Industry / activity", "ob-industry", obInput("ob-industry", "industry", { required: true, placeholder: "What does the business do?" })),
    obField("Trade pack", "ob-trade", obSelect("ob-trade", "trade_pack", OB_TRADE_PACKS.map((t) => [t, t]), "General")),
    obField("Business country", "ob-country", countrySel),
    currency.field,
    obField("Business time zone", "ob-biz-timezone", obSelect("ob-biz-timezone", "timezone", obTimezonePairs("Europe/London"), "Europe/London")),
    obField("Business language", "ob-biz-language", obSelect("ob-biz-language", "language", obLanguagePairs(), "en-GB")),
    obField("Date and number locale", "ob-locale", obSelect("ob-locale", "locale", obLanguagePairs(), "en-GB")),
    obSection("Choose your subscription"),
    obField("Subscription plan", "ob-plan", planSel),
    obField("Billing frequency", "ob-billing", billingSel),
    seatsField,
    trialField,
    quote,
  );
  const paintQuote = () => {
    const plan = OB_PLANS[planSel.value] || OB_PLANS.team;
    const interval = billingSel.value || "monthly";
    const extras = Math.max(0, Math.min(500, Number(seatsIn.value || 0)));
    const multiplier = interval === "yearly" ? 10 : 1;
    const base = plan.monthly * multiplier;
    const seatsCost = 7500 * multiplier * extras;
    const setup = plan.setup || 0;
    const total = base + seatsCost + setup;
    const notice = el("div", "notice");
    const b = el("b", null, "Estimated subscription after trial: " + obMoney(total) + " " + (interval === "yearly" ? "per year" : "per month") + ".");
    notice.append(
      b, document.createElement("br"),
      document.createTextNode(plan.name + ": " + obMoney(base) + " base + " + obMoney(seatsCost) + " additional seats" + (setup ? " + " + obMoney(setup) + " setup" : "") + ". " + plan.seats + " included users + " + extras + " additional seats. No payment will be taken here."),
    );
    quote.textContent = "";
    quote.appendChild(notice);
  };
  for (const c of [planSel, billingSel, seatsIn]) {
    c.addEventListener("input", paintQuote);
    c.addEventListener("change", paintQuote);
  }
  countrySel.addEventListener("change", () => {
    const ccy = OB_COUNTRY_CCY[countrySel.value];
    if (ccy) currency.input.value = ccy;
  });
  paintQuote();
  body.appendChild(form);
  obFinishForm(body, form, "Review business setup", "business");
  ctx.root.appendChild(card);
}

function openIndependentForm(ctx) {
  obFormScreen(ctx, "Set up your independent practice", "A private Zintria workspace for your own EA, virtual assistant or secretarial business. No client needs to subscribe or invite you.");
  const { card, body } = obCard("Your personal Zintria account", "You own this account and control your private practice workspace.");
  const form = el("form", "form-grid");
  form.id = "onboarding-independent-form";
  form.append(...obPersonalFields({ emailLabel: "Your email address", passwordLabel: "Create a password", autocomplete: true }));
  form.appendChild(obSection("Your professional practice"));
  const currency = obCurrencyField("Your practice currency", OB_CCY_INDEPENDENT);
  // F2: theirs uses ONE document-level change listener keyed on
  // #ob-country covering both forms; ours' independent form had no
  // country listener at all. Same 19-entry map as business.
  const indCountrySel = obSelect("ob-country", "country_code", obCountryPairs(), "GB");
  indCountrySel.addEventListener("change", () => {
    const ccy = OB_COUNTRY_CCY[indCountrySel.value];
    if (ccy) currency.input.value = ccy;
  });
  const soloSection = obSection("Solo subscription");
  const soloNotice = el("div", "notice");
  soloNotice.append(
    el("b", null, "Solo · £39 per month"),
    document.createTextNode(" or £390 per year. One user, with a seven-day free trial. Your subscription covers your private practice workspace; when a client invites you into their Zintria business, that business provides your seat there. No payment is taken during this setup preview."),
  );
  soloSection.appendChild(soloNotice);
  form.append(
    obField("Practice or trading name", "ob-practice", obInput("ob-practice", "practice_name", { required: true, placeholder: "e.g. Alex Executive Support" })),
    obField("Country where your practice operates", "ob-country", indCountrySel),
    currency.field,
    obField("Practice time zone", "ob-biz-timezone", obSelect("ob-biz-timezone", "timezone", obTimezonePairs("Europe/London"), "Europe/London")),
    obField("Practice language", "ob-biz-language", obSelect("ob-biz-language", "language", obLanguagePairs(), "en-GB")),
    obField("Date and number format", "ob-locale", obSelect("ob-locale", "locale", obLanguagePairs(), "en-GB")),
    soloSection,
    obField("Billing frequency", "ob-billing", obSelect("ob-billing", "billing_interval", [["monthly", "Monthly · £39"], ["yearly", "Yearly · £390 (10 monthly payments)"]], "monthly")),
  );
  body.appendChild(form);
  const priv = el("div", "notice section-spacer");
  priv.append(
    el("b", null, "Private use:"),
    document.createTextNode(" Zintria does not notify your clients or employers just because you create an account or use your own workspace. Only add or connect work information you are authorised to process. Connecting a company email or calendar may be visible to that company’s IT administrator, and Zintria will never hide or bypass those controls."),
  );
  body.appendChild(priv);
  obFinishForm(body, form, "Create my private practice", "independent");
  ctx.root.appendChild(card);
  const second = obCard("One assistant login, two ways to work", "Your private practice and each invited client business remain separate.", "section-spacer");
  second.body.append(
    obSettingsRow("My independent practice", "Your private workspace, client list, tasks, documents and subscription.", "Yours", "connected"),
    obSettingsRow("Client businesses", "Separate access only after the client owner invites you or grants authorised account access.", "Separate", "draft"),
  );
  ctx.root.appendChild(second.card);
}

function openAssistantForm(ctx) {
  obFormScreen(ctx, "Set up your assistant account", "You are the account holder. You do not need to create a pretend business or buy a separate subscription before your boss invites you.");
  const { card, body } = obCard("Your personal details", "Your language and time zone follow you between every boss’s workspace.");
  const form = el("form", "form-grid");
  form.id = "onboarding-assistant-form";
  form.append(...obPersonalFields({ emailLabel: "Your email address", passwordLabel: "Create a password", autocomplete: false }));
  form.appendChild(obField("Invitation token (optional)", "ob-invitation", obInput("ob-invitation", "invitation_token", { placeholder: "Paste an invitation token from your boss" })));
  body.appendChild(form);
  body.appendChild(el("div", "notice section-spacer", "Your bosses invite this same account into their workspaces. Each invitation grants a role for that business only. A UK boss and a US boss can have different currencies, languages, calendars and time zones."));
  obFinishForm(body, form, "Create my assistant account", "assistant");
  ctx.root.appendChild(card);
  const second = obCard("Example: your workspace switcher", "One login, separate businesses. These are illustrative examples, not real connected accounts.", "section-spacer");
  second.body.append(
    obSettingsRow("Executive Office · United Kingdom", "Europe/London · GBP · English (UK)", "Assistant", "draft"),
    obSettingsRow("Executive Office · United States", "America/New_York · USD · English (US)", "Assistant", "draft"),
    obSettingsRow("Executive Office · United Arab Emirates", "Asia/Dubai · AED · English", "Assistant", "draft"),
  );
  ctx.root.appendChild(second.card);
}

function openStaffForm(ctx) {
  obFormScreen(ctx, "Accept your team invitation", "Your employer has already created the business workspace. You only need your own personal login and the invitation link.");
  const { card, body } = obCard(null, null);
  const form = el("form", "form-grid");
  form.id = "onboarding-staff-form";
  // F3: theirs' prefills, mirrored exactly — the invitation token
  // from the ?invite= URL parameter (their INVITATION_TOKEN_FROM_URL,
  // app.js L156) and the API address seeded from sessionStorage
  // 'zintriaGiaApiBase' or window.ZINTRIA_API_BASE (empty otherwise).
  const inviteIn = obInput("ob-invitation", "invitation_token", { required: true, placeholder: "Paste the token from your invitation link" });
  inviteIn.value = new URLSearchParams(window.location.search).get("invite") || "";
  const apiIn = obInput("ob-api-base", "api_base", { type: "url", placeholder: "https://api.your-zintria-domain.co.uk" });
  try { apiIn.value = sessionStorage.getItem("zintriaGiaApiBase") || window.ZINTRIA_API_BASE || ""; } catch { apiIn.value = window.ZINTRIA_API_BASE || ""; }
  form.append(
    obField("Invitation token", "ob-invitation", inviteIn),
    obField("Zintria API address", "ob-api-base", apiIn),
    obField("Invited email address", "ob-email", obInput("ob-email", "email", { type: "email", required: true, placeholder: "The email the invitation was sent to" })),
    obField("Your name (new account only)", "ob-name", obInput("ob-name", "display_name", { placeholder: "Your full name" })),
    obField("Password (new account only)", "ob-password", obInput("ob-password", "password", { type: "password", minlength: "12", placeholder: "At least 12 characters" })),
  );
  body.appendChild(form);
  body.appendChild(el("p", "helper-text", "Already have a Zintria login? Use that same email and leave the name and password blank. An invitation only grants access to the named business."));
  obFinishForm(body, form, "Accept invitation", "staff");
  ctx.root.appendChild(card);
}

function openRouteForm(ctx, route) {
  if (route.key === "business") return openBusinessForm(ctx);
  if (route.key === "independent") return openIndependentForm(ctx);
  if (route.key === "assistant") return openAssistantForm(ctx);
  return openStaffForm(ctx);
}
function buildDemoDeleteException(ctx) {
  const demo = activeDemo();
  if (!demo) return;
  const sec = document.createElement("section");
  sec.className = "set-card";
  const h = document.createElement("h2"); h.textContent = "Demo workspace"; sec.appendChild(h);
  const p = document.createElement("p"); p.textContent = demo.name + " — " + demo.trade + " · Demo workspace"; sec.appendChild(p);
  const status = document.createElement("p"); status.setAttribute("role", "status"); sec.appendChild(status);
  const del = document.createElement("button"); del.type = "button"; del.className = "btn btn-danger"; del.textContent = "Delete " + demo.name;
  sec.appendChild(del);
  // FIX ROUND (tester F3): two-step confirm, and in DEMO mode the delete is
  // LOCAL (the demo-dismiss POST is refused for demo writes by design): the
  // dismissal is recorded in state/localStorage, demo mode exits, and the
  // user lands on My Day of their own workspace (or the sign-in gate when
  // there is no signed-in workspace). Failure is always shown, never silent.
  del.addEventListener("click", () => {
    del.disabled = true;
    status.textContent = "";
    const q = document.createElement("span"); q.textContent = "Delete " + demo.name + "? ";
    const confirm = document.createElement("button"); confirm.type = "button"; confirm.className = "btn btn-danger"; confirm.textContent = "Delete";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "btn"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { q.remove(); confirm.remove(); cancel.remove(); del.disabled = false; });
    confirm.addEventListener("click", async () => {
      confirm.disabled = true; cancel.disabled = true;
      const finishLocal = () => {
        setDemoDismissed([...(getState().demoDismissed || []), demo.code]);
        status.textContent = "Deleted. Taking you back to your own workspace…";
        // The reload below wipes this in-page line in ~350 ms — carry the
        // confirmation across it as a one-shot boot flash (app.js
        // takeBootFlash paints it on the landing screen / sign-in gate),
        // so the delete is never silent where the user actually lands.
        try { sessionStorage.setItem("zintria_flash", demo.name + " demo deleted. It has been removed on this device."); } catch { /* ignore */ }
        exitDemoMode();
        window.location.hash = "#ws-myday";
        setTimeout(() => window.location.reload(), 350);
      };
      if (activeDemo() && !getState().token) { finishLocal(); return; }
      try {
        const r = await apiFetch("/auth/demo-dismiss", { method: "POST", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ code: demo.code }) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json().catch(() => null);
        if (j && Array.isArray(j.demo_dismissed_companies)) setDemoDismissed(j.demo_dismissed_companies);
        finishLocal();
      } catch {
        // Signed-in demo session whose server record failed: still honour the
        // local delete in demo, and say so — never a silent no-op.
        status.textContent = "Deleted on this device. The server record could not be updated.";
        try { sessionStorage.setItem("zintria_flash", demo.name + " demo deleted on this device. The server record could not be updated."); } catch { /* ignore */ }
        setDemoDismissed([...(getState().demoDismissed || []), demo.code]);
        exitDemoMode();
        window.location.hash = "#ws-myday";
        setTimeout(() => window.location.reload(), 900);
      }
    });
    sec.append(q, confirm, cancel);
  });
  (ctx.root || document.getElementById("ws-settings"))?.appendChild(sec);
}
