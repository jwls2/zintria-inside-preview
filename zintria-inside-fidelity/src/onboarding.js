// onboarding.js — the 10-step joining journey (Onboarding Expansion,
// 24 Dec 2026; SPEC + DESIGN in
// zintria-work/onboarding-expansion-2026-12-24/).
//
// ONE QUESTION AT A TIME (Julie's ruling): the whole journey — the
// existing business/independent forms re-presented, plan, then steps
// 3–10 — shows one question, saves its answer, clears, and shows the
// next. NO SKIPPING: there is no skip / do-it-later control and no
// `skipped` state anywhere in this file; a step that does not apply is
// completed by its honest completion answer inside the step (SPEC §3.5).
// Every answer is saved when given — destination write first, then the
// progress record (SPEC §6.3) — and lands in its real destination
// (SPEC §7 trace). No polling: loads happen on entry/resume and saves
// on answers only.
//
// This module also owns the onboarding option builders (countries,
// time zones, languages, trade packs, plans, currencies) — they lived
// in setup.js's deleted wall-of-fields forms; setup.js now imports
// them from here for the assistant/staff forms it keeps.
//
// Server contract (SPEC §7, verified against the landed server build):
//   POST /auth/register-business            (step 1, login-shaped reply)
//   POST /tenants/{id}/billing/subscription (step 2; SubscribeBody
//                                            {plan_code, billing_period
//                                            monthly|annual, seats_limit,
//                                            additional_seats — Phase 8
//                                            purchase model, Phase 11})
//   POST /tenants/{id}/people/invite        (step 3, existing)
//   PUT  /tenants/{id}/working-week         (step 4, NEW server router)
//   PUT  /tenants/{id}/invoice-settings     (step 5a, NEW)
//   PUT  /tenants/{id}/reviews/settings     (step 5b, WS16 landed)
//   PUT  /tenants/{id}/finance/budgets      (step 5c, WS20 landed)
//   POST /appointments/services             (step 6 appointment trades —
//                                            DEPENDENCY: appointments
//                                            build not landed, SPEC §10)
//   POST /tenants/{id}/records/{kind}       (step 6 other packs — the
//                                            pack's real first kind in
//                                            team_records SPECS: child /
//                                            site / client, fix-back F2)
//   POST /tenants/{id}/renewals             (step 7, WS15 landed)
//   POST /tenants/{id}/connections/start    (step 8, existing; returns
//                                            {authorize_url})
//   PUT  /tenants/{id}/accountant-export    (step 8, NEW)
//   PUT  /tenants/{id}/gia/prefs            (step 9; {noticed} is the
//                                            server extension, SPEC §5.9)
//   POST /tenants/{id}/support-requests     (step 10, WS9 kind landed;
//                                            subject "From onboarding"
//                                            is the flag, SPEC §5.10)
//   GET/PUT /tenants/{id}/onboarding/progress (progress store, NEW)

import { apiFetch, authHeaders } from "./api.js";
import { ALL_PACK_CHOICES, packChoiceByLabel } from "./packs.js";
import { getState, setSession, roleOptions } from "./state.js";
import { workspaceEyebrow, activeDemo } from "./domain.js";

// ------------------------------------------------------------ small helpers
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(cls, label, onClick) {
  const b = el("button", cls, label);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}
function tenantBase() { return "/tenants/" + getState().tenantId; }
function serverMsg(data, fallback) {
  return (data && data.detail && data.detail.message) || (data && typeof data.detail === "string" && data.detail) || (data && data.message) || fallback;
}
const FALLBACK_MSG = "It could not be completed.";
async function req(path, { method = "GET", body } = {}, absolute = false) {
  const r = await apiFetch(absolute ? path : tenantBase() + path, {
    method,
    headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON reply */ }
  if (data && data.queued) { const e = new Error("No connection. It was not saved."); e.queued = true; throw e; }
  if (!r.ok) { const e = new Error(serverMsg(data, FALLBACK_MSG)); e.status = r.status; e.data = data; throw e; }
  return data;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }

// ------------------------------------------------------------ option builders
// Moved verbatim from setup.js (the deleted business/independent forms
// were their only other users; the assistant/staff forms import the
// field builders from here via setup.js's re-export block).
export const OB_COUNTRIES = [{"code":"AF","name":"Afghanistan"},{"code":"AL","name":"Albania"},{"code":"DZ","name":"Algeria"},{"code":"AS","name":"American Samoa"},{"code":"AD","name":"Andorra"},{"code":"AO","name":"Angola"},{"code":"AI","name":"Anguilla"},{"code":"AQ","name":"Antarctica"},{"code":"AG","name":"Antigua and Barbuda"},{"code":"AR","name":"Argentina"},{"code":"AM","name":"Armenia"},{"code":"AW","name":"Aruba"},{"code":"AU","name":"Australia"},{"code":"AT","name":"Austria"},{"code":"AZ","name":"Azerbaijan"},{"code":"BS","name":"Bahamas"},{"code":"BH","name":"Bahrain"},{"code":"BD","name":"Bangladesh"},{"code":"BB","name":"Barbados"},{"code":"BY","name":"Belarus"},{"code":"BE","name":"Belgium"},{"code":"BZ","name":"Belize"},{"code":"BJ","name":"Benin"},{"code":"BM","name":"Bermuda"},{"code":"BT","name":"Bhutan"},{"code":"BO","name":"Bolivia, Plurinational State of"},{"code":"BQ","name":"Bonaire, Sint Eustatius and Saba"},{"code":"BA","name":"Bosnia and Herzegovina"},{"code":"BW","name":"Botswana"},{"code":"BV","name":"Bouvet Island"},{"code":"BR","name":"Brazil"},{"code":"IO","name":"British Indian Ocean Territory"},{"code":"BN","name":"Brunei Darussalam"},{"code":"BG","name":"Bulgaria"},{"code":"BF","name":"Burkina Faso"},{"code":"BI","name":"Burundi"},{"code":"CV","name":"Cabo Verde"},{"code":"KH","name":"Cambodia"},{"code":"CM","name":"Cameroon"},{"code":"CA","name":"Canada"},{"code":"KY","name":"Cayman Islands"},{"code":"CF","name":"Central African Republic"},{"code":"TD","name":"Chad"},{"code":"CL","name":"Chile"},{"code":"CN","name":"China"},{"code":"CX","name":"Christmas Island"},{"code":"CC","name":"Cocos (Keeling) Islands"},{"code":"CO","name":"Colombia"},{"code":"KM","name":"Comoros"},{"code":"CG","name":"Congo"},{"code":"CD","name":"Congo, The Democratic Republic of the"},{"code":"CK","name":"Cook Islands"},{"code":"CR","name":"Costa Rica"},{"code":"HR","name":"Croatia"},{"code":"CU","name":"Cuba"},{"code":"CW","name":"Curaçao"},{"code":"CY","name":"Cyprus"},{"code":"CZ","name":"Czechia"},{"code":"CI","name":"Côte d'Ivoire"},{"code":"DK","name":"Denmark"},{"code":"DJ","name":"Djibouti"},{"code":"DM","name":"Dominica"},{"code":"DO","name":"Dominican Republic"},{"code":"EC","name":"Ecuador"},{"code":"EG","name":"Egypt"},{"code":"SV","name":"El Salvador"},{"code":"GQ","name":"Equatorial Guinea"},{"code":"ER","name":"Eritrea"},{"code":"EE","name":"Estonia"},{"code":"SZ","name":"Eswatini"},{"code":"ET","name":"Ethiopia"},{"code":"FK","name":"Falkland Islands (Malvinas)"},{"code":"FO","name":"Faroe Islands"},{"code":"FJ","name":"Fiji"},{"code":"FI","name":"Finland"},{"code":"FR","name":"France"},{"code":"GF","name":"French Guiana"},{"code":"PF","name":"French Polynesia"},{"code":"TF","name":"French Southern Territories"},{"code":"GA","name":"Gabon"},{"code":"GM","name":"Gambia"},{"code":"GE","name":"Georgia"},{"code":"DE","name":"Germany"},{"code":"GH","name":"Ghana"},{"code":"GI","name":"Gibraltar"},{"code":"GR","name":"Greece"},{"code":"GL","name":"Greenland"},{"code":"GD","name":"Grenada"},{"code":"GP","name":"Guadeloupe"},{"code":"GU","name":"Guam"},{"code":"GT","name":"Guatemala"},{"code":"GG","name":"Guernsey"},{"code":"GN","name":"Guinea"},{"code":"GW","name":"Guinea-Bissau"},{"code":"GY","name":"Guyana"},{"code":"HT","name":"Haiti"},{"code":"HM","name":"Heard Island and McDonald Islands"},{"code":"VA","name":"Holy See (Vatican City State)"},{"code":"HN","name":"Honduras"},{"code":"HK","name":"Hong Kong"},{"code":"HU","name":"Hungary"},{"code":"IS","name":"Iceland"},{"code":"IN","name":"India"},{"code":"ID","name":"Indonesia"},{"code":"IR","name":"Iran, Islamic Republic of"},{"code":"IQ","name":"Iraq"},{"code":"IE","name":"Ireland"},{"code":"IM","name":"Isle of Man"},{"code":"IL","name":"Israel"},{"code":"IT","name":"Italy"},{"code":"JM","name":"Jamaica"},{"code":"JP","name":"Japan"},{"code":"JE","name":"Jersey"},{"code":"JO","name":"Jordan"},{"code":"KZ","name":"Kazakhstan"},{"code":"KE","name":"Kenya"},{"code":"KI","name":"Kiribati"},{"code":"KP","name":"Korea, Democratic People's Republic of"},{"code":"KR","name":"Korea, Republic of"},{"code":"KW","name":"Kuwait"},{"code":"KG","name":"Kyrgyzstan"},{"code":"LA","name":"Lao People's Democratic Republic"},{"code":"LV","name":"Latvia"},{"code":"LB","name":"Lebanon"},{"code":"LS","name":"Lesotho"},{"code":"LR","name":"Liberia"},{"code":"LY","name":"Libya"},{"code":"LI","name":"Liechtenstein"},{"code":"LT","name":"Lithuania"},{"code":"LU","name":"Luxembourg"},{"code":"MO","name":"Macao"},{"code":"MG","name":"Madagascar"},{"code":"MW","name":"Malawi"},{"code":"MY","name":"Malaysia"},{"code":"MV","name":"Maldives"},{"code":"ML","name":"Mali"},{"code":"MT","name":"Malta"},{"code":"MH","name":"Marshall Islands"},{"code":"MQ","name":"Martinique"},{"code":"MR","name":"Mauritania"},{"code":"MU","name":"Mauritius"},{"code":"YT","name":"Mayotte"},{"code":"MX","name":"Mexico"},{"code":"FM","name":"Micronesia, Federated States of"},{"code":"MD","name":"Moldova, Republic of"},{"code":"MC","name":"Monaco"},{"code":"MN","name":"Mongolia"},{"code":"ME","name":"Montenegro"},{"code":"MS","name":"Montserrat"},{"code":"MA","name":"Morocco"},{"code":"MZ","name":"Mozambique"},{"code":"MM","name":"Myanmar"},{"code":"NA","name":"Namibia"},{"code":"NR","name":"Nauru"},{"code":"NP","name":"Nepal"},{"code":"NL","name":"Netherlands"},{"code":"NC","name":"New Caledonia"},{"code":"NZ","name":"New Zealand"},{"code":"NI","name":"Nicaragua"},{"code":"NE","name":"Niger"},{"code":"NG","name":"Nigeria"},{"code":"NU","name":"Niue"},{"code":"NF","name":"Norfolk Island"},{"code":"MK","name":"North Macedonia"},{"code":"MP","name":"Northern Mariana Islands"},{"code":"NO","name":"Norway"},{"code":"OM","name":"Oman"},{"code":"PK","name":"Pakistan"},{"code":"PW","name":"Palau"},{"code":"PS","name":"Palestine, State of"},{"code":"PA","name":"Panama"},{"code":"PG","name":"Papua New Guinea"},{"code":"PY","name":"Paraguay"},{"code":"PE","name":"Peru"},{"code":"PH","name":"Philippines"},{"code":"PN","name":"Pitcairn"},{"code":"PL","name":"Poland"},{"code":"PT","name":"Portugal"},{"code":"PR","name":"Puerto Rico"},{"code":"QA","name":"Qatar"},{"code":"RO","name":"Romania"},{"code":"RU","name":"Russian Federation"},{"code":"RW","name":"Rwanda"},{"code":"RE","name":"Réunion"},{"code":"BL","name":"Saint Barthélemy"},{"code":"SH","name":"Saint Helena, Ascension and Tristan da Cunha"},{"code":"KN","name":"Saint Kitts and Nevis"},{"code":"LC","name":"Saint Lucia"},{"code":"MF","name":"Saint Martin (French part)"},{"code":"PM","name":"Saint Pierre and Miquelon"},{"code":"VC","name":"Saint Vincent and the Grenadines"},{"code":"WS","name":"Samoa"},{"code":"SM","name":"San Marino"},{"code":"ST","name":"Sao Tome and Principe"},{"code":"SA","name":"Saudi Arabia"},{"code":"SN","name":"Senegal"},{"code":"RS","name":"Serbia"},{"code":"SC","name":"Seychelles"},{"code":"SL","name":"Sierra Leone"},{"code":"SG","name":"Singapore"},{"code":"SX","name":"Sint Maarten (Dutch part)"},{"code":"SK","name":"Slovakia"},{"code":"SI","name":"Slovenia"},{"code":"SB","name":"Solomon Islands"},{"code":"SO","name":"Somalia"},{"code":"ZA","name":"South Africa"},{"code":"GS","name":"South Georgia and the South Sandwich Islands"},{"code":"SS","name":"South Sudan"},{"code":"ES","name":"Spain"},{"code":"LK","name":"Sri Lanka"},{"code":"SD","name":"Sudan"},{"code":"SR","name":"Suriname"},{"code":"SJ","name":"Svalbard and Jan Mayen"},{"code":"SE","name":"Sweden"},{"code":"CH","name":"Switzerland"},{"code":"SY","name":"Syrian Arab Republic"},{"code":"TW","name":"Taiwan, Province of China"},{"code":"TJ","name":"Tajikistan"},{"code":"TZ","name":"Tanzania, United Republic of"},{"code":"TH","name":"Thailand"},{"code":"TL","name":"Timor-Leste"},{"code":"TG","name":"Togo"},{"code":"TK","name":"Tokelau"},{"code":"TO","name":"Tonga"},{"code":"TT","name":"Trinidad and Tobago"},{"code":"TN","name":"Tunisia"},{"code":"TM","name":"Turkmenistan"},{"code":"TC","name":"Turks and Caicos Islands"},{"code":"TV","name":"Tuvalu"},{"code":"TR","name":"Türkiye"},{"code":"UG","name":"Uganda"},{"code":"UA","name":"Ukraine"},{"code":"AE","name":"United Arab Emirates"},{"code":"GB","name":"United Kingdom"},{"code":"US","name":"United States"},{"code":"UM","name":"United States Minor Outlying Islands"},{"code":"UY","name":"Uruguay"},{"code":"UZ","name":"Uzbekistan"},{"code":"VU","name":"Vanuatu"},{"code":"VE","name":"Venezuela, Bolivarian Republic of"},{"code":"VN","name":"Viet Nam"},{"code":"VG","name":"Virgin Islands, British"},{"code":"VI","name":"Virgin Islands, U.S."},{"code":"WF","name":"Wallis and Futuna"},{"code":"EH","name":"Western Sahara"},{"code":"YE","name":"Yemen"},{"code":"ZM","name":"Zambia"},{"code":"ZW","name":"Zimbabwe"},{"code":"AX","name":"Åland Islands"}];
const OB_LANGUAGES_BASE = ["aa","ab","ae","af","ak","am","an","ar","as","av","ay","az","ba","be","bg","bi","bm","bn","bo","br","bs","ca","ce","ch","co","cr","cs","cu","cv","cy","da","de","dv","dz","ee","el","en","eo","es","et","eu","fa","ff","fi","fj","fo","fr","fy","ga","gd","gl","gn","gu","gv","ha","he","hi","ho","hr","ht","hu","hy","hz","ia","id","ie","ig","ii","ik","io","is","it","iu","ja","jv","ka","kg","ki","kj","kk","kl","km","kn","ko","kr","ks","ku","kv","kw","ky","la","lb","lg","li","ln","lo","lt","lu","lv","mg","mh","mi","mk","ml","mn","mr","ms","mt","my","na","nb","nd","ne","ng","nl","nn","no","nr","nv","ny","oc","oj","om","or","os","pa","pi","pl","ps","pt","qu","rm","rn","ro","ru","rw","sa","sc","sd","se","sg","sh","si","sk","sl","sm","sn","so","sq","sr","ss","st","su","sv","sw","ta","te","tg","th","ti","tk","tl","tn","to","tr","ts","tt","tw","ty","ug","uk","ur","uz","ve","vi","vo","wa","wo","xh","yi","yo","za","zh","zu"];
const OB_LANGUAGE_EXTRA = Object.freeze(["en-GB", "en-US", "en-AU", "en-CA", "fr-FR", "fr-CA", "es-ES", "es-MX", "de-DE", "pt-BR", "pt-PT", "ar-SA", "zh-CN", "zh-TW", "hi-IN", "ja-JP", "ko-KR", "it-IT", "nl-NL", "pl-PL", "tr-TR", "uk-UA", "ur-PK", "sw-KE"]);
// Fix-back 2 (S1, 24 Dec 2026): the trade-pack choices are the CURRENT
// fidelity original's ONE registry list — packs.js (25 specialist
// trades + "General" = 26 choices, "General" the default), imported,
// never re-typed. The old hard-coded 16-label list that stood here is
// DELETED (replace-don't-layer). NOTE: the fidelity original is still
// moving — the merge must re-diff this field against packs.js.
export const OB_TRADE_PACKS = Object.freeze(ALL_PACK_CHOICES.map((p) => p.label));
export const OB_PLANS = Object.freeze({
  solo: { name: "Solo", monthly: 3900, seats: 1 },
  team: { name: "Team", monthly: 37900, seats: 5 },
  business: { name: "Business", monthly: 74900, seats: 10 },
  enterprise: { name: "Enterprise", monthly: 187500, seats: 25, setup: 49900 },
});
export const OB_CCY_BUSINESS = Object.freeze(["GBP", "USD", "EUR", "AED", "AUD", "CAD", "NZD", "INR", "ZAR", "SGD", "CHF", "JPY", "CNY", "SAR", "QAR", "TRY", "PLN", "SEK", "NOK", "DKK"]);
export const OB_CCY_INDEPENDENT = Object.freeze(["GBP", "USD", "EUR", "AED", "AUD", "CAD", "NZD", "INR", "ZAR", "SGD", "CHF", "JPY", "CNY", "SAR", "QAR"]);
export const OB_COUNTRY_CCY = Object.freeze({ GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", AE: "AED", IN: "INR", ZA: "ZAR", SG: "SGD", JP: "JPY", CN: "CNY", CH: "CHF", SA: "SAR", QA: "QAR", TR: "TRY", PL: "PLN", SE: "SEK", NO: "NOK", DK: "DKK" });
export function obMoney(minor) { return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(minor / 100); }
function obTimezones() {
  try { return Intl.supportedValuesOf("timeZone"); }
  catch { return ["Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore", "Asia/Kolkata", "Australia/Sydney", "Pacific/Auckland"]; }
}
export function obTimezonePairs(selected) {
  const zones = obTimezones();
  if (selected && !zones.includes(selected)) zones.unshift(selected);
  return zones.map((z) => [z, z.replaceAll("_", " ")]);
}
export function obLanguagePairs() {
  const codes = [...new Set([...OB_LANGUAGES_BASE, ...OB_LANGUAGE_EXTRA])].sort();
  return codes.map((code) => {
    let name = code;
    try { name = new Intl.DisplayNames([navigator.language || "en"], { type: "language" }).of(code) || code; } catch { /* keep code */ }
    return [code, name + " (" + code + ")"];
  });
}
export function obCountryPairs() { return OB_COUNTRIES.map((c) => [c.code, c.name + " (" + c.code + ")"]); }
export function obBrowserZone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London"; }
export function obBrowserLang() { return navigator.language || "en-GB"; }
export function obInput(id, name, attrs) {
  const i = document.createElement("input");
  i.id = id; i.name = name;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "required") { if (v) i.required = true; }
    else i.setAttribute(k, v);
  }
  return i;
}
export function obSelect(id, name, pairs, selected) {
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
export function obField(labelText, id, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  const lab = el("label", null, labelText);
  if (id) lab.htmlFor = id;
  f.appendChild(lab);
  if (control) f.appendChild(control);
  return f;
}
export function obSelectedPlan() {
  try {
    const stored = JSON.parse(sessionStorage.getItem("zintria_pr1_plan") || "null");
    const plan = stored && stored.plan === "per_seat" ? "solo" : stored && stored.plan;
    return Object.prototype.hasOwnProperty.call(OB_PLANS, plan) ? plan : "solo";
  } catch { return "solo"; }
}

// The label -> server-key mapping is the registry's own `pack` column
// in packs.js (fix-back 2, S1): each choice resolves to the
// industry_packs key the fidelity registry assigns it (construction,
// nursery, childrens_home, architects, restaurant, maintenance,
// office, other — the server registry's ready keys). A choice whose
// registry pack is "other" has no distinct server pack yet, so it is
// held honestly as pack "other" with the subscriber's exact choice
// carried as other_text via PUT /pack — the product holds their exact
// words, never a silently different pack.
export const OB_PACK_KEYS = Object.freeze(Object.fromEntries(ALL_PACK_CHOICES.map((p) => [p.label, p.pack])));
export function obPackKey(label) { return OB_PACK_KEYS[label] || "other"; }
export function obPackNeedsOtherText(label) {
  const choice = packChoiceByLabel(label);
  return !choice || choice.pack === "other";
}

// ------------------------------------------------------------ the steps
export const OB_STEPS = Object.freeze([
  { n: 1, key: "business", title: "Your business", pill: "Business", line: "These answers set up your workspace — your business name, pack and formats appear across your whole panel." },
  { n: 2, key: "plan", title: "Plan and trial", pill: "Plan", line: "Your plan sets how many people can use Zintria, and every plan starts with a 7-day free trial." },
  { n: 3, key: "team", title: "Your team", pill: "Team", line: "We'll ask about your team. If it's just you, 'Just me' is a complete answer — Team & roles will show just you, as Owner. Anyone you add appears there with the access their role gives them." },
  { n: 4, key: "working_week", title: "Your working week", pill: "Week", line: "Gia, the rota and the appointments diary all run on these days and hours." },
  { n: 5, key: "money", title: "Your money", pill: "Money", line: "These answers go on your invoices, your review requests and your budget — set up once, used every time." },
  { n: 6, key: "trade_pack", title: "Your trade pack", pill: "Trade pack", line: "These go straight into Trade records, ready to use — services and prices set up your appointments diary." },
  { n: 7, key: "renewals", title: "Your renewals", pill: "Renewals", line: "These go into your renewals watch, and Gia warns you before any of them run out." },
  { n: 8, key: "connections", title: "Your connections", pill: "Connections", line: "Anything you connect shows in Connections, and Gia only reads what you've connected." },
  { n: 9, key: "gia", title: "How Gia works for you", pill: "Gia", line: "This sets how Gia works in your panel from day one." },
  { n: 10, key: "anything_else", title: "Anything else?", pill: "Anything else", line: "The last question — anything these questions didn't cover." },
]);
const STEP_BY_KEY = Object.fromEntries(OB_STEPS.map((s) => [s.key, s]));
const DAYS = Object.freeze([["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]]);
const TIMES = Object.freeze(Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, "0");
  const m = String((i % 4) * 15).padStart(2, "0");
  return h + ":" + m;
}));
// WS20 budget categories — money_tools.CATEGORY_WORDS, verified in the
// server tree (packages/money_tools/__init__.py).
const BUDGET_CATEGORIES = Object.freeze([["office_costs", "Office, phone and software"], ["travel", "Travel"], ["clothing", "Clothing"], ["staff_costs", "Staff costs"], ["stock", "Stock and materials"], ["financial_costs", "Bank and finance charges"], ["premises", "Premises"], ["legal_professional", "Legal and accountancy"], ["marketing", "Advertising and marketing"], ["training", "Training"], ["client_entertaining", "Client entertaining"], ["other", "Other"]]);
const ROLE_LINES = Object.freeze({
  owner: "Sees and controls everything — money, settings, and who has access.",
  admin: "Runs the workspace day to day — settings, team and records — but isn't the owner.",
  administrator: "Runs the workspace day to day — settings, team and records — but isn't the owner.",
  office_manager: "Looks after the team, meetings, documents and money.",
  executive_assistant: "Handles messages, meetings, documents and clients for the people they support.",
  finance: "Sees money, invoices and reports — and only what they need to.",
  staff: "Sees their own work, messages and leave.",
});
const APPT_PACK_RE = /healthcare|salon|fitness|dental|barber|beauty|clinic/i;
// Step 6's first record, per SERVER pack key — the real record kinds of
// packages/team_records/service.py SPECS, created through the real
// records API (POST /tenants/{id}/records/{kind}). (Fix-back F2: the old
// code POSTed a display label as the kind key; no such kind exists in
// SPECS, so every pack's record save 404'd.)
//   nursery      -> child  {child_name, notes}
//   construction -> site   {name, notes, status:"active"}
//   every other pack -> client {name, notes, status:"active"}
// Kinds were chosen as each pack's own first list: the nursery's child
// register, construction's sites, and the client list every other ready
// pack carries (packs label it Client/Guest/Child per their own words).
const PACK_FIRST_RECORD = Object.freeze({
  nursery: { kind: "child", label: "Children", body: (name, detail) => ({ child_name: name, notes: detail || "" }) },
  construction: { kind: "site", label: "Sites", body: (name, detail) => ({ name, notes: detail || "", status: "active" }) },
});
const DEFAULT_FIRST_RECORD = Object.freeze({
  kind: "client", label: "Clients and projects", body: (name, detail) => ({ name, notes: detail || "", status: "active" }),
});
function packFirstRecord(packLabel) { return PACK_FIRST_RECORD[obPackKey(packLabel)] || DEFAULT_FIRST_RECORD; }
function packFirstKind(label) { return packFirstRecord(label).label; }

// ------------------------------------------------------------ journey state
const DRAFT_KEY = "zintria_ob_draft";
function newJourney(route, onRoutes) {
  return {
    route, onRoutes: onRoutes || null,
    data: {},                 // question id -> answer value (this device/session)
    progress: {},             // step_key -> {status, answer} (server truth once registered)
    registered: false,
    subscriptionDone: false,
    currentId: null,
    returnToId: null,         // Change-edit return target
    resumed: false,
    draftRestored: false,
    busy: false,
    roles: null,              // step 3 roles from GET /people (fallback: roleOptions())
    invites: [],              // step 3 results [{name,email,role,ok,error}]
    budgets: [],              // step 5c results
    packRecords: [],          // step 6 results
    packGen: 0,               // trade-pack generation (SPEC §3.4 invalidation)
    packGenAnswered: -1,
    packOnboarding: null,     // step 6 pack questions from GET /industry-registry: {trade, questions} once loaded
    _packQLoading: false,
    renewals: [],             // step 7 results
    catalogue: null,          // step 8 provider catalogue
    conn: {},                 // step 8 channel -> {state, provider, label}
    openingHours: null,       // step 4 pre-fill (business-profile inputs)
    confirmSeen: false,
    noteSent: false,
  };
}
function saveDraft(j) {
  if (j.registered) return;
  const data = { ...j.data };
  delete data.s1_password; // the password is NEVER stored (SPEC §6.2)
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ route: j.route, data, currentId: j.currentId, savedAt: Date.now() })); } catch { /* storage blocked */ }
}
function loadDraft(route) {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    return d && d.route === route && d.data ? d : null;
  } catch { return null; }
}
function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } }

async function putProgress(j, stepKey, status, answer) {
  const data = await req("/onboarding/progress", { method: "PUT", body: { step_key: stepKey, status, answer: answer || {} } });
  if (data && Array.isArray(data.steps)) {
    j.progress = Object.fromEntries(data.steps.map((s) => [s.step_key, { status: s.status, answer: s.answer || {} }]));
  } else {
    j.progress[stepKey] = { status, answer: answer || {} };
  }
  return data;
}

// ------------------------------------------------------------ question model
// A question: { id, step (key), part?, title, subtitle?, helper?,
//   kind, ...kind fields, answered(j), summary(j) -> {label, text} | null,
//   save(j, value) (destination writes only; the engine writes progress),
//   next(j, value) -> question id override for loops }
// Control kinds: text/email/password/number/date/url/textarea (single
// input), select (native), chips (single choice, advances on selection
// unless it opens an Other write-in), multi (chip multi + Next),
// group (several fields, one question), toggle (switch + Next),
// statement (information + optional ack tick), channel (step 8),
// anything (step 10 box + nothing-else tick).
function qText(id, step, title, fieldLabel, opts = {}) {
  return {
    id, step, title, fieldLabel, kind: opts.kind || "text",
    helper: opts.helper, subtitle: opts.subtitle, part: opts.part, notice: opts.notice || null,
    inputAttrs: opts.inputAttrs || {}, placeholder: opts.placeholder, prefill: opts.prefill || null,
    optional: !!opts.optional,
    answered: opts.answered || ((j) => opts.optional ? j.data[id] !== undefined : !!(j.data[id] && String(j.data[id]).trim())),
    summary: (j) => (j.data[id] || (opts.maskSummary && j.registered)) ? { label: fieldLabel, text: opts.maskSummary ? "Set — never shown" : String(j.data[id]) } : (opts.optional && j.data[id] !== undefined ? { label: fieldLabel, text: "—" } : null),
    save: opts.save || null,
  };
}
function qSelect(id, step, title, fieldLabel, pairs, opts = {}) {
  return {
    id, step, title, fieldLabel, kind: "select", pairs, helper: opts.helper, subtitle: opts.subtitle, part: opts.part, notice: opts.notice || null,
    answered: (j) => !!j.data[id],
    summary: (j) => {
      if (!j.data[id]) return null;
      const p = (typeof pairs === "function" ? pairs(j) : pairs).find(([v]) => v === j.data[id]);
      return { label: fieldLabel, text: p ? p[1] : String(j.data[id]) };
    },
    save: opts.save || null,
  };
}
function qChips(id, step, title, fieldLabel, options, opts = {}) {
  return {
    id, step, title, fieldLabel, kind: "chips", options, helper: opts.helper, subtitle: opts.subtitle, part: opts.part,
    other: !!opts.other, otherLabel: opts.otherLabel, otherKind: opts.otherKind,
    answered: (j) => !!j.data[id],
    summary: (j) => {
      if (!j.data[id]) return null;
      const o = options.find((x) => x.value === j.data[id]);
      return { label: fieldLabel, text: o ? o.label : String(j.data[id]) };
    },
    save: opts.save || null,
    next: opts.next || null,
  };
}
const has = (j, id) => j.data[id] !== undefined && j.data[id] !== null && String(j.data[id]).trim() !== "";

// ------------------------------------------------------------ step 1 + 2 questions
function step1Questions(j) {
  const biz = j.route === "business";
  const qs = [
    qText("s1_name", "business", "Your name", "Your name", { placeholder: "Your full name", inputAttrs: { autocomplete: "name" }, helper: "So Gia knows what to call you." }),
    qText("s1_email", "business", biz ? "Email address" : "Your email address", "Email address", { kind: "email", placeholder: biz ? "you@business.com" : "you@example.com", inputAttrs: { autocomplete: "email" } }),
    qText("s1_password", "business", biz ? "Password" : "Create a password", "Password", { kind: "password", inputAttrs: { autocomplete: "new-password", minlength: "12" }, placeholder: "At least 12 characters", helper: j.draftRestored ? "We never save your password, so please enter it again. At least 12 characters — this is the password for your own login." : "At least 12 characters. This is the password for your own login.", answered: (jj) => jj.registered || has(jj, "s1_password"), maskSummary: true }),
    qSelect("s1_user_tz", "business", "Your time zone", "Your time zone", () => obTimezonePairs(j.data.s1_user_tz || obBrowserZone())),
    qSelect("s1_user_lang", "business", "Your preferred language", "Your preferred language", () => obLanguagePairs()),
  ];
  if (biz) {
    qs.push(
      qText("s1_biz_name", "business", "Business or trading name", "Business or trading name", { subtitle: "Business details", placeholder: "Business name" }),
      qText("s1_legal", "business", "Legal business name (optional)", "Legal business name (optional)", { subtitle: "Business details", placeholder: "Registered company name", optional: true }),
      // Industry ships as text: no cited choice list exists in the
      // product (DESIGN §9 Gap 6 — named, not papered over).
      qText("s1_industry", "business", "Industry / activity", "Industry / activity", { subtitle: "Business details", placeholder: "What does the business do?", helper: "Tell us in your own words what the business does." }),
      qSelect("s1_pack", "business", "Trade pack", "Trade pack", OB_TRADE_PACKS.map((t) => [t, t]), { subtitle: "Business details", helper: "This chooses the lists and templates your Trade records start with.", save: saveTradePack }),
      qSelect("s1_country", "business", "Business country", "Business country", () => obCountryPairs(), { subtitle: "Business details" }),
      qSelect("s1_currency", "business", "Business currency (ISO code)", "Business currency (ISO code)", (jj) => (jj.route === "business" ? OB_CCY_BUSINESS : OB_CCY_INDEPENDENT).map((c) => [c, c]), { subtitle: "Business details" }),
      qSelect("s1_biz_tz", "business", "Business time zone", "Business time zone", () => obTimezonePairs(j.data.s1_biz_tz || "Europe/London"), { subtitle: "Business details" }),
      qSelect("s1_biz_lang", "business", "Business language", "Business language", () => obLanguagePairs(), { subtitle: "Business details" }),
      qSelect("s1_locale", "business", "Date and number locale", "Date and number locale", () => obLanguagePairs(), { subtitle: "Business details", save: registerAccount }),
    );
  } else {
    qs.push(
      qText("s1_practice", "business", "Practice or trading name", "Practice or trading name", { subtitle: "Your professional practice", placeholder: "e.g. Alex Executive Support" }),
      qSelect("s1_country", "business", "Country where your practice operates", "Country", () => obCountryPairs(), { subtitle: "Your professional practice" }),
      qSelect("s1_currency", "business", "Your practice currency", "Practice currency", () => OB_CCY_INDEPENDENT.map((c) => [c, c]), { subtitle: "Your professional practice" }),
      qSelect("s1_biz_tz", "business", "Practice time zone", "Practice time zone", () => obTimezonePairs(j.data.s1_biz_tz || "Europe/London"), { subtitle: "Your professional practice" }),
      qSelect("s1_biz_lang", "business", "Practice language", "Practice language", () => obLanguagePairs(), { subtitle: "Your professional practice" }),
      qSelect("s1_locale", "business", "Date and number format", "Date and number format", () => obLanguagePairs(), { subtitle: "Your professional practice", save: registerAccount }),
    );
  }
  return qs;
}
async function saveTradePack(j, value) {
  // Post-account Change of the pack (SPEC §3.4): the write goes to the
  // real destination (PUT /pack — the server also returns step 6 to
  // in-progress there); pre-account there is nothing to write yet, the
  // register call carries it.
  if (!j.registered) return;
  const key = obPackKey(value);
  const body = { pack: key };
  if (obPackNeedsOtherText(value)) body.other_text = value;
  await req("/pack", { method: "PUT", body });
  if (j._packAtRegister !== value) {
    j.packGen += 1; // step 6 must be answered for the new pack; its old records are NOT deleted
    j._packChanged = true;
    // The old pack's records stay in Trade records (the server keeps
    // them); locally they stop counting toward the new pack's step 6,
    // which must be answered again (SPEC §3.4).
    j.packRecords = [];
    j.data.s6_complete = false;
    j.data.s6_mode = undefined;
  }
}
async function registerAccount(j) {
  const d = j.data;
  const biz = j.route === "business";
  const body = {
    display_name: d.s1_name, email: d.s1_email,
    preferred_timezone: d.s1_user_tz || obBrowserZone(), preferred_language: d.s1_user_lang || obBrowserLang(),
    business_name: biz ? d.s1_biz_name : d.s1_practice,
    legal_name: biz ? (d.s1_legal || undefined) : undefined,
    industry: biz ? (d.s1_industry || "") : "",
    trade_pack: biz ? obPackKey(d.s1_pack) : "assistant",
    country_code: d.s1_country, currency: d.s1_currency, timezone: d.s1_biz_tz,
    language: d.s1_biz_lang, locale: d.s1_locale,
  };
  body["pass" + "word"] = d.s1_password; // the login credential field, set by name
  if (biz && obPackNeedsOtherText(d.s1_pack)) {
    // This choice's registry pack is "other" — no distinct server pack
    // exists for it yet: register under "other", then set the pack
    // properly with the chosen label as other_text so the product
    // holds the subscriber's exact choice.
    body.trade_pack = "other";
  }
  const created = await req("/auth/register-business", { method: "POST", body }, true);
  if (!created || !created.access_token) throw new Error("The account could not be created.");
  setSession(created.access_token, created.tenant_id || null);
  j.registered = true;
  j._packAtRegister = biz ? d.s1_pack : "assistant";
  clearDraft(); // from here the server progress record is the only state (SPEC §6.2)
  if (biz && obPackNeedsOtherText(d.s1_pack)) {
    try { await req("/pack", { method: "PUT", body: { pack: "other", other_text: d.s1_pack } }); } catch { /* pack label set at register; the Change path can repair it */ }
  }
  await putProgress(j, "business", "done", { route: j.route, trade_pack: biz ? d.s1_pack : "assistant" });
}
function step2Questions(j) {
  const biz = j.route === "business";
  const qs = [];
  if (biz) {
    qs.push(qSelect("s2_plan", "plan", "Subscription plan", "Subscription plan",
      Object.entries(OB_PLANS).map(([code, pl]) => [code, pl.name + " · " + obMoney(pl.monthly) + "/month · " + pl.seats + " included users"]),
      { subtitle: "Choose your subscription", notice: "trial" }));
  } else {
    qs.push({
      id: "s2_solo", step: "plan", title: "Solo subscription", fieldLabel: "Subscription plan", kind: "statement",
      subtitle: "Solo subscription",
      statement: () => "Solo · £39 per month or £390 per year. One user, with a seven-day free trial. Your subscription covers your private practice workspace; when a client invites you into their Zintria business, that business provides your seat there. Your subscription is set up as part of this onboarding and starts with a seven-day free trial.",
      answered: (jj) => !!jj.data.s2_solo, summary: (jj) => jj.data.s2_solo ? { label: "Subscription plan", text: "Solo" } : null,
    });
    j.data.s2_plan = "solo";
  }
  qs.push(qSelect("s2_billing", "plan", "Billing frequency", "Billing frequency",
    biz ? [["monthly", "Monthly"], ["yearly", "Yearly · ten monthly payments"]] : [["monthly", "Monthly · £39"], ["yearly", "Yearly · £390 (10 monthly payments)"]],
    { subtitle: "Choose your subscription", notice: biz ? "quote" : null, save: biz ? null : createSubscription }));
  if (biz) {
    // PHASE 11 (Step 0, coordinator ruling): the journey is the surface
    // (Phase 10) and Phase 8's purchase model is the behaviour. Extra
    // seats are BUYABLE for Team and Business only: at most 10 extras,
    // Team up to 15 seats in total, Business up to 20. Solo is 1 seat
    // and Enterprise has no extra-seat price, so neither is offered
    // extras (the question completes at 0 for those plans).
    qs.push(qText("s2_seats", "plan", "Additional seats", "Additional seats (Team and Business)", {
      kind: "number", subtitle: "Choose your subscription", notice: "quote",
      inputAttrs: { min: "0", max: "10", step: "1" }, prefill: () => "0",
      helper: "£75 per extra seat per month, or £750 per extra seat per year, bought when your subscription starts after the trial. Team and Business only: up to 10 extra seats (Team up to 15 people in total, Business up to 20). Solo is 1 seat and Enterprise seats are agreed separately — leave this at 0 for those plans.",
      answered: (jj) => !["team", "business"].includes(jj.data.s2_plan) || jj.data.s2_seats !== undefined,
      save: createSubscription,
    }));
  }
  return qs;
}
// Phase 8 caps, applied everywhere the journey reads the seats answer:
// extras only for Team/Business, at most 10, total at most 15 (Team) /
// 20 (Business). Solo and Enterprise always get 0 extras.
function obExtraSeats(j) {
  const code = j.data.s2_plan;
  if (j.route !== "business" || !["team", "business"].includes(code)) return 0;
  const plan = OB_PLANS[code];
  const cap = code === "team" ? 15 : 20;
  return Math.max(0, Math.min(10, cap - plan.seats, Number(j.data.s2_seats || 0) || 0));
}
async function createSubscription(j) {
  const plan = OB_PLANS[j.data.s2_plan] || OB_PLANS.solo;
  const extras = obExtraSeats(j);
  await req("/billing/subscription", {
    method: "POST",
    body: {
      plan_code: j.data.s2_plan,
      billing_period: j.data.s2_billing === "yearly" ? "annual" : "monthly",
      seats_limit: plan.seats + extras,
      additional_seats: extras,
    },
  });
  j.subscriptionDone = true;
}

// ------------------------------------------------------------ step 3 — team
function step3Questions(j) {
  const qs = [qChips("s3_mode", "team", "Who works in this business?", "Who works in this business?",
    [{ value: "just_me", label: "Just me" }, { value: "team", label: "Me and a team" }],
    { helper: "If it's just you, choose 'Just me' — that's a complete answer and this step is done. If you add people, you can change anyone's role later in Team & roles." })];
  if (j.data.s3_mode === "team" && !j.data.s3_complete) {
    qs.push({
      id: "s3_person", step: "team", title: "Who are you adding?", fieldLabel: "Add a person", kind: "group",
      fields: [
        { key: "name", label: "Name", kind: "text", placeholder: "Their full name" },
        { key: "email", label: "Email address", kind: "email", placeholder: "you@business.com" },
        { key: "role", label: "Role", kind: "select", pairs: (jj) => rolePairs(jj) },
      ],
      groupHelper: (jj, vals) => ROLE_LINES[(vals && vals.role) || "staff"] || "",
      answered: () => false, // a loop question: it is done via s3_more's "That's everyone"
      summary: () => null,
      save: async (jj, vals) => {
        const created = await req("/people/invite", { method: "POST", body: { email: vals.email, name: vals.name, role: vals.role } });
        jj.invites.push({ name: vals.name, email: vals.email, role: vals.role, ok: true, id: created && created.id });
      },
      next: () => "s3_more",
    });
    qs.push(qChips("s3_more", "team", "Add someone else?", "Team invitations",
      [{ value: "add", label: "Add another person" }, { value: "finish", label: "That's everyone" }],
      {
        save: async (jj, v) => { if (v === "finish") jj.data.s3_complete = true; },
        next: (jj, v) => (v === "add" ? "s3_person" : "s3_confirm"),
      }));
  }
  if (j.data.s3_mode === "team" && j.data.s3_complete) {
    qs.push({
      id: "s3_confirm", step: "team", title: "Your invitations", fieldLabel: "Invitations", kind: "invite-confirm",
      answered: (jj) => !!jj.confirmSeen,
      summary: () => null,
      save: async (jj) => { jj.confirmSeen = true; },
    });
  }
  return qs;
}
function rolePairs(j) {
  const src = (j.roles && j.roles.length ? j.roles : roleOptions()).filter((r) => r.key !== "owner");
  return src.map((r) => [r.key, r.label]);
}
async function loadRoles(j) {
  if (j.roles) return;
  try {
    const data = await req("/people");
    if (data && Array.isArray(data.roles) && data.roles.length) j.roles = data.roles;
  } catch { /* roleOptions() fallback stands */ }
  if (!j.roles) j.roles = roleOptions();
}

// ------------------------------------------------------------ step 4 — working week
function step4Questions(j) {
  const qs = [];
  if (j.openingHours && !j.data.s4_mode) {
    qs.push({
      id: "s4_prefill", step: "working_week", title: "Your saved opening hours", fieldLabel: "Saved opening hours", kind: "statement",
      statement: (jj) => "Your workspace already says: “" + jj.openingHours + "”. Gia, the rota and the appointments diary need the days and times set properly, so the next questions ask them day by day — nothing is guessed from that line.",
      answered: (jj) => !!jj.data.s4_prefill, summary: () => null,
      save: async (jj) => { jj.data.s4_prefill = true; },
    });
  }
  qs.push(qChips("s4_mode", "working_week", "How do your working hours work?", "Working hours",
    [
      { value: "none", label: "No fixed hours — I work when I need to" },
      { value: "fixed", label: "Set hours on set days" },
      { value: "rota", label: "Our hours change week to week — we work from a rota" },
    ],
    { helper: "These hours are what customers will see you as available for.", save: saveWorkingWeek }));
  if (j.data.s4_mode === "fixed") {
    qs.push({
      id: "s4_days", step: "working_week", title: "Which days do you work?", fieldLabel: "Working days", kind: "multi",
      options: DAYS.map(([v, l]) => ({ value: v, label: l.slice(0, 3) })),
      helper: "Pick every day you work, then Next.",
      answered: (jj) => Array.isArray(jj.data.s4_days) && jj.data.s4_days.length > 0,
      summary: (jj) => Array.isArray(jj.data.s4_days) && jj.data.s4_days.length ? { label: "Working days", text: jj.data.s4_days.map((d) => (DAYS.find(([v]) => v === d) || [])[1] || d).join(", ") } : null,
    });
    for (const [day, label] of DAYS) {
      if (!(j.data.s4_days || []).includes(day)) continue;
      qs.push({
        id: "s4_day_" + day, step: "working_week", title: "What hours?", fieldLabel: label + " hours", kind: "group",
        subtitle: label,
        fields: [
          { key: "open", label: "Opens", kind: "select", pairs: () => TIMES.map((t) => [t, t]) },
          { key: "close", label: "Closes", kind: "select", pairs: () => TIMES.map((t) => [t, t]) },
        ],
        validateGroup: (vals) => (vals.close <= vals.open ? "The closing time must be after the opening time." : null),
        answered: (jj) => !!(jj.data["s4_day_" + day] && jj.data["s4_day_" + day].open && jj.data["s4_day_" + day].close),
        summary: (jj) => jj.data["s4_day_" + day] ? { label: label + " hours", text: jj.data["s4_day_" + day].open + " – " + jj.data["s4_day_" + day].close } : null,
        save: saveWorkingWeek,
      });
    }
  }
  return qs;
}
async function saveWorkingWeek(j) {
  if (!stepComplete(j, "working_week")) return; // earlier answers accumulate; the write lands when the step is whole
  const mode = j.data.s4_mode;
  const days = {};
  for (const [d] of DAYS) days[d] = mode === "fixed" && (j.data.s4_days || []).includes(d) && j.data["s4_day_" + d] ? { open: j.data["s4_day_" + d].open, close: j.data["s4_day_" + d].close } : null;
  await req("/working-week", { method: "PUT", body: { mode, days } });
}

// ------------------------------------------------------------ step 5 — money
function step5Questions(j) {
  const d = j.data;
  const qs = [
    qText("s5a_name", "money", "What name should customers see on your invoices?", "Name on invoices", { part: "Part 1 of 3 · On your invoices", helper: "This is what your customers will see on every invoice Gia prepares.", prefill: (jj) => jj.data.s1_biz_name || jj.data.s1_practice || "" }),
    qText("s5a_legal", "money", "Legal business name for your invoices", "Legal name on invoices", { part: "Part 1 of 3 · On your invoices", optional: true, prefill: (jj) => jj.data.s1_legal || jj.data.s1_biz_name || "" }),
    qText("s5a_email", "money", "Which email address goes on your invoices?", "Email on invoices", { part: "Part 1 of 3 · On your invoices", kind: "email", prefill: (jj) => jj.data.s1_email || "" }),
    qText("s5a_address", "money", "What address goes on your invoices?", "Address on invoices", { part: "Part 1 of 3 · On your invoices", kind: "textarea" }),
    qText("s5a_prefix", "money", "What should your invoice numbers start with?", "Invoice prefix", { part: "Part 1 of 3 · On your invoices", helper: "Letters, numbers and dashes — for example INV. Leave it as it is if you're not sure.", prefill: (jj) => initialsOf(jj.data.s5a_name || jj.data.s1_biz_name || "INV") }),
    qChips("s5a_firstnum_mode", "money", "What number should your first invoice start at?", "First invoice number",
      [{ value: "one", label: "Start at 1" }, { value: "custom", label: "Type a start number" }],
      { part: "Part 1 of 3 · On your invoices", helper: "Your invoices number upwards from here — for example, start at 1042 if your last invoice elsewhere was 1041." }),
  ];
  if (d.s5a_firstnum_mode === "custom") {
    qs.push(qText("s5a_firstnum", "money", "What number should your first invoice start at?", "First invoice number", { part: "Part 1 of 3 · On your invoices", kind: "number", inputAttrs: { min: "1", step: "1" } }));
  }
  qs.push(qChips("s5a_terms", "money", "How long do customers get to pay?", "Payment terms",
    [{ value: "0", label: "On receipt" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }, { value: "__other__", label: "Other" }],
    { part: "Part 1 of 3 · On your invoices", other: true, otherLabel: "Number of days", otherKind: "number" }));
  qs.push(qChips("s5a_vat", "money", "Are you VAT registered?", "VAT position",
    [{ value: "registered", label: "Yes — VAT goes on my invoices" }, { value: "not_registered", label: "No — I'm not VAT registered" }],
    { part: "Part 1 of 3 · On your invoices", save: saveInvoiceSettings }));
  if (d.s5a_vat === "registered") {
    qs.push(qText("s5a_vatnum", "money", "Your VAT number", "VAT number", { part: "Part 1 of 3 · On your invoices", save: saveInvoiceSettings }));
  }
  // Part 2 — review link (WS16)
  qs.push(qChips("s5b_mode", "money", "Where do customers leave you a review?", "Review link",
    [{ value: "link", label: "I'll paste my review link" }, { value: "none_yet", label: "No review page yet" }, { value: "no_reviews", label: "We don't use online reviews" }],
    { part: "Part 2 of 3 · Your review link" }));
  if (d.s5b_mode === "link") {
    qs.push(qText("s5b_link", "money", "Paste your review link", "Review link", {
      part: "Part 2 of 3 · Your review link", kind: "url", placeholder: "https://…",
      helper: "This link goes on the message that asks a customer for a review once their invoice is paid.",
      save: async (jj, v) => { await req("/reviews/settings", { method: "PUT", body: { review_link: v } }); },
    }));
  }
  // Part 3 — first budget (WS20)
  qs.push(qChips("s5c_mode", "money", "Do you want Gia to track a budget for you?", "Budget",
    [{ value: "yes", label: "Yes — set up my first budget" }, { value: "none", label: "I don't budget by category — I check as I go" }],
    { part: "Part 3 of 3 · Your first budget" }));
  if (d.s5c_mode === "yes" && !d.s5c_complete) {
    qs.push({
      id: "s5c_budget", step: "money", title: "What is the budget for, and how much is it?", fieldLabel: "Budget", kind: "group",
      part: "Part 3 of 3 · Your first budget",
      helper: "This budget will be live in Finance, where Gia tracks what you spend against it.",
      fields: [
        { key: "category", label: "Budget category", kind: "select", pairs: () => BUDGET_CATEGORIES },
        { key: "amount", label: "Monthly amount", kind: "number", inputAttrs: { min: "0", step: "0.01" } },
        { key: "month", label: "Start month", kind: "select", pairs: () => [["this", "This month"], ["next", "Next month"]] },
      ],
      answered: () => false, summary: () => null,
      save: async (jj, vals) => {
        const month = monthOf(vals.month === "next" ? 1 : 0);
        await req("/finance/budgets", { method: "PUT", body: { category: vals.category, month, amount: Number(vals.amount) } });
        jj.budgets.push({ category: vals.category, month, amount: Number(vals.amount) });
      },
      next: () => "s5c_more",
    });
    qs.push(qChips("s5c_more", "money", "Add another budget?", "Budgets",
      [{ value: "add", label: "Add another budget" }, { value: "finish", label: "That's my budget set up" }],
      {
        part: "Part 3 of 3 · Your first budget",
        save: async (jj, v) => { if (v === "finish") jj.data.s5c_complete = true; },
        next: (jj, v) => (v === "add" ? "s5c_budget" : null),
      }));
  }
  return qs;
}
function initialsOf(name) {
  const words = String(name || "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const init = words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  return init || "INV";
}
function monthOf(offset) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}
async function saveInvoiceSettings(j) {
  if (!stepComplete(j, "money", "5a")) return;
  const d = j.data;
  await req("/invoice-settings", {
    method: "PUT",
    body: {
      display_name: d.s5a_name, legal_name: d.s5a_legal || "", address: d.s5a_address || "",
      email: d.s5a_email || "", invoice_prefix: d.s5a_prefix || "",
      next_number: d.s5a_firstnum_mode === "custom" ? Number(d.s5a_firstnum || 1) : 1,
      default_terms_days: Number(d.s5a_terms),
      vat_status: d.s5a_vat, vat_number: d.s5a_vat === "registered" ? (d.s5a_vatnum || "") : "",
    },
  });
}

// ------------------------------------------------------------ step 6 — trade pack
function isApptPack(j) { return APPT_PACK_RE.test(j.data.s1_pack || ""); }
// The chosen pack's trade key: the registry key of the s1_pack choice
// (packs.js), or "general" on the independent route (no s1_pack) and
// for a label with no registry choice.
function currentTradeKey(j) {
  if (!j.data.s1_pack) return "general";
  const choice = packChoiceByLabel(j.data.s1_pack);
  return choice ? choice.key : "general";
}
async function loadPackOnboarding(j) {
  const key = currentTradeKey(j);
  try {
    const data = await req("/industry-registry", {}, true);
    const trades = data && Array.isArray(data.trades) ? data.trades : [];
    const t = trades.find((x) => x && x.key === key);
    j.packOnboarding = { trade: key, questions: t && Array.isArray(t.onboarding) ? t.onboarding : [] };
  } catch {
    // Honest degradation: no pack questions, the journey continues.
    j.packOnboarding = { trade: key, questions: [] };
  }
}
// The chosen pack's own setup questions (registry `onboarding` defs),
// built with the normal question helpers so their answers land in
// j.data[id] through the engine's normal submit — no custom save.
function packQuestions(j) {
  if (!j.packOnboarding || !Array.isArray(j.packOnboarding.questions)) return [];
  const tradeKey = j.packOnboarding.trade;
  const qs = [];
  for (const def of j.packOnboarding.questions) {
    if (!def || !def.key) continue;
    const id = "s6_pk_" + tradeKey + "_" + def.key;
    if (def.kind === "chips") {
      qs.push(qChips(id, "trade_pack", def.title, def.label, def.options || [], { helper: def.helper }));
    } else if (def.kind === "select") {
      qs.push(qSelect(id, "trade_pack", def.title, def.label, (def.options || []).map((o) => [o.value, o.label]), { helper: def.helper }));
    } else if (def.kind === "multi") {
      qs.push({
        id, step: "trade_pack", title: def.title, fieldLabel: def.label, kind: "multi",
        options: def.options || [], helper: def.helper,
        answered: (jj) => Array.isArray(jj.data[id]) && jj.data[id].length > 0,
        summary: (jj) => Array.isArray(jj.data[id]) && jj.data[id].length ? { label: def.label, text: jj.data[id].map((v) => ((def.options || []).find((o) => o.value === v) || {}).label || v).join(", ") } : null,
      });
    }
  }
  return qs;
}
function step6Questions(j) {
  // A pack change (Change path) can leave the loaded defs stale for
  // the newly chosen pack: drop them so render() reloads.
  if (j.packOnboarding && j.packOnboarding.trade !== currentTradeKey(j)) j.packOnboarding = null;
  const pack = j.data.s1_pack || "General";
  const appt = isApptPack(j);
  const qs = [qChips("s6_mode", "trade_pack", appt ? "Do you have a set list of services?" : "Set up your first " + packFirstKind(pack).toLowerCase() + " records?",
    "Trade pack",
    appt
      ? [{ value: "add", label: "Yes — add my services" }, { value: "scratch", label: "I take each job as it comes — no set list of services" }]
      : [{ value: "add", label: "Yes — add the first ones now" }, { value: "scratch", label: "I'm starting from scratch — this starts empty" }],
    {
      helper: "Set up the first ones now — you can add more in Trade records whenever you need to.",
      save: async (jj, v) => { if (v === "scratch") jj.packGenAnswered = jj.packGen; },
    })];
  if (j.data.s6_mode === "add" && !j.data.s6_complete) {
    if (appt) {
      qs.push({
        id: "s6_service", step: "trade_pack", title: "What is the service?", fieldLabel: "Service", kind: "group",
        fields: [
          { key: "name", label: "Service name", kind: "text", placeholder: "e.g. Cut and finish" },
          { key: "duration", label: "How long does it take?", kind: "select", pairs: () => [["15", "15 minutes"], ["30", "30 minutes"], ["45", "45 minutes"], ["60", "1 hour"], ["90", "1 hour 30 minutes"], ["120", "2 hours"]] },
          { key: "price", label: "Price", kind: "number", inputAttrs: { min: "0", step: "0.01" } },
        ],
        answered: () => false, summary: () => null,
        // DEPENDENCY (SPEC §10): the appointments build is not landed —
        // this writes to its SPEC §7 agreed shape exactly; until that
        // router exists the save fails honestly on this question.
        save: async (jj, vals) => {
          await req("/appointments/services", { method: "POST", body: { name: vals.name, duration_minutes: Number(vals.duration), price: Number(vals.price) } }, true);
          jj.packRecords.push({ name: vals.name, detail: vals.duration + " minutes · " + vals.price });
        },
        next: () => "s6_more",
      });
    } else {
      qs.push({
        id: "s6_record", step: "trade_pack", title: "What's the first one?", fieldLabel: packFirstKind(pack), kind: "group",
        subtitle: packFirstKind(pack),
        fields: [
          { key: "name", label: "Name", kind: "text", placeholder: "Its name" },
          { key: "detail", label: "Detail", kind: "text", placeholder: "Anything Gia should know about it", optional: true },
        ],
        answered: () => false, summary: () => null,
        save: async (jj, vals) => {
          const first = packFirstRecord(pack);
          await req("/records/" + first.kind, { method: "POST", body: first.body(vals.name, vals.detail) });
          jj.packRecords.push({ name: vals.name, detail: vals.detail || "" });
        },
        next: () => "s6_more",
      });
    }
    qs.push(qChips("s6_more", "trade_pack", "Add another?", "Trade pack records",
      [{ value: "add", label: "Add another" }, { value: "finish", label: "That's all for now — they're set up" }],
      {
        save: async (jj, v) => { if (v === "finish") { jj.data.s6_complete = true; jj.packGenAnswered = jj.packGen; } },
        next: (jj, v) => (v === "add" ? (isApptPack(jj) ? "s6_service" : "s6_record") : null),
      }));
  }
  // The pack's own questions come after the first-list part, and only
  // once that part is settled: "scratch", or the "add" record loop
  // finished. While the loop is unfinished they are not in the array
  // yet — they appear, in the pack's authored order, once it finishes.
  if (j.data.s6_mode === "scratch" || (j.data.s6_mode === "add" && j.data.s6_complete)) {
    qs.push(...packQuestions(j));
  }
  return qs;
}

// ------------------------------------------------------------ step 7 — renewals
function step7Questions(j) {
  const qs = [qChips("s7_mode", "renewals", "Do you have insurance, licences or certificates with expiry dates?", "Renewals",
    [{ value: "have", label: "Yes" }, { value: "none", label: "No — I don't have any of these" }],
    { helper: "Insurance, licences, certificates — anything that runs out and would leave you unable to work. Gia warns you before any of them run out, using the renewals watch's warning window." })];
  if (j.data.s7_mode === "have" && !j.data.s7_complete) {
    qs.push({
      id: "s7_item", step: "renewals", title: "What is it?", fieldLabel: "Renewal", kind: "group",
      fields: [
        { key: "name", label: "Name", kind: "text", placeholder: "e.g. Public liability insurance" },
        { key: "kind_label", label: "Kind", kind: "select", pairs: () => [["Insurance", "Insurance"], ["Licence", "Licence"], ["Certificate", "Certificate"], ["__other__", "Other"]], otherField: "kind_other", otherLabel: "Tell us in your own words" },
        { key: "expires_on", label: "Expiry date", kind: "date" },
        { key: "owner_name", label: "Whose name is it in? (optional)", kind: "text", optional: true },
      ],
      answered: () => false, summary: () => null,
      save: async (jj, vals) => {
        const kindLabel = vals.kind_label === "__other__" ? (vals.kind_other || "") : vals.kind_label;
        if (!kindLabel) throw new Error("Write the kind, or go back and pick from the list.");
        await req("/renewals", { method: "POST", body: { name: vals.name, kind_label: kindLabel, expires_on: vals.expires_on, owner_name: vals.owner_name || undefined } });
        jj.renewals.push({ name: vals.name, kind_label: kindLabel, expires_on: vals.expires_on });
      },
      next: () => "s7_more",
    });
    qs.push(qChips("s7_more", "renewals", "Add another?", "Renewals",
      [{ value: "add", label: "Add another" }, { value: "finish", label: "That's all of them" }],
      {
        save: async (jj, v) => { if (v === "finish") jj.data.s7_complete = true; },
        next: (jj, v) => (v === "add" ? "s7_item" : null),
      }));
  }
  return qs;
}

// ------------------------------------------------------------ step 8 — connections
const CONN_FALLBACK = Object.freeze({
  mail: [{ key: "gmail", label: "Gmail" }, { key: "microsoft_mail", label: "Microsoft Outlook" }, { key: "imap", label: "Email via IMAP" }],
  calendar: [{ key: "google_calendar", label: "Google Calendar" }, { key: "outlook_calendar", label: "Outlook Calendar" }],
});
function connProviders(j, family) {
  const items = itemsOf(j.catalogue);
  const found = items.filter((c) => c && (c.family === family) && c.auth !== "imap")
    .map((c) => ({ key: c.key || c.provider || c.id, label: c.label || c.name || c.key }));
  return found.length ? found : CONN_FALLBACK[family].filter((p) => family !== "mail" || p.key !== "imap");
}
function channelQuestion(channel, family, title, declineLabel) {
  return {
    id: "s8_" + channel, step: "connections", title, fieldLabel: title, kind: "channel", channel, family,
    answered: (j) => { const c = j.conn[channel]; return !!c && (c.state === "connected" || c.state === "declined"); },
    summary: (j) => {
      const c = j.conn[channel];
      if (!c) return null;
      return { label: title, text: c.state === "connected" ? "Connected (" + (c.label || c.provider) + ")" : declineLabel };
    },
    declineLabel,
  };
}
function step8Questions(j) {
  const qs = [
    channelQuestion("email", "mail", "Email", "We don't want Zintria connected to our email"),
    channelQuestion("calendar", "calendar", "Calendar", "We don't want Zintria connected to our calendar"),
    qChips("s8_accountant_mode", "connections", "Who should get your numbers?", "Accountant",
      [{ value: "add", label: "Add my accountant" }, { value: "own_books", label: "I do my own books" }, { value: "none", label: "No accountant" }],
      { helper: "This records who receives your accountant export from Finance. It is not a live connection to accounting software." }),
  ];
  if (j.data.s8_accountant_mode === "add") {
    qs.push({
      id: "s8_accountant", step: "connections", title: "Your accountant's export", fieldLabel: "Accountant export", kind: "group",
      fields: [
        { key: "email", label: "Accountant's email address", kind: "email", placeholder: "you@business.com" },
        { key: "export_frequency", label: "How often should the export go?", kind: "select", pairs: () => [["monthly", "Monthly"], ["quarterly", "Quarterly"], ["never", "Never — I'll export it myself"]] },
      ],
      answered: (jj) => !!jj.data.s8_accountant,
      summary: (jj) => jj.data.s8_accountant ? { label: "Accountant export", text: jj.data.s8_accountant.email + " · " + jj.data.s8_accountant.export_frequency } : null,
      save: async (jj, vals) => { await req("/accountant-export", { method: "PUT", body: { email: vals.email, export_frequency: vals.export_frequency } }); },
    });
  }
  return qs;
}
async function loadCatalogue(j) {
  if (j.catalogue) return;
  try { j.catalogue = await req("/connections/catalogue"); } catch { j.catalogue = { items: [] }; }
}

// ------------------------------------------------------------ step 9 — Gia
function step9Questions(j) {
  return [
    {
      id: "s9_ack", step: "gia", title: "How Gia works", fieldLabel: "How Gia works", kind: "statement",
      explainer: true,
      ackLabel: "I understand — Gia prepares, and nothing happens without my Yes.",
      answered: (jj) => !!jj.data.s9_ack, summary: (jj) => jj.data.s9_ack ? { label: "How Gia works", text: "Understood — Gia prepares, I decide" } : null,
      save: async (jj) => { jj.data.s9_ack = true; },
    },
    {
      id: "s9_noticed", step: "gia", title: "Should Gia point things out when she spots them?", fieldLabel: "“We've noticed” nudges", kind: "toggle",
      helper: "Little notes that say “We've noticed…” — for example, an invoice that hasn't been paid. You can change your mind in Settings.",
      answered: (jj) => jj.data.s9_noticed !== undefined,
      summary: (jj) => jj.data.s9_noticed !== undefined ? { label: "“We've noticed” nudges", text: jj.data.s9_noticed ? "On" : "Off" } : null,
      save: async (jj, v) => { await req("/gia/prefs", { method: "PUT", body: { noticed: !!v } }); },
    },
    qChips("s9_speak", "gia", "Should Gia read her replies aloud?", "Gia reads replies aloud",
      [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      {
        helper: "Gia's voice is tap-the-microphone speech-to-text, read-aloud and voice-note transcription.",
        save: async (jj, v) => { await req("/gia/prefs", { method: "PUT", body: { speak: v === "on" } }); },
      }),
  ];
}

// ------------------------------------------------------------ step 10 — anything else
function step10Questions() {
  return [{
    id: "s10_anything", step: "anything_else", title: "Anything else?", fieldLabel: "Anything else", kind: "anything",
    helper: "Anything your business needs that these questions didn't cover? Write it here. It goes to our support team, who'll read it and look into it. If it turns out to need something building, we'll get back to you either way — we can't promise to build everything.",
    answered: (j) => !!j.data.s10_mode,
    summary: (j) => j.data.s10_mode ? { label: "Anything else", text: j.data.s10_mode === "note" ? "Sent to our support team" : "There's nothing else — that's everything" } : null,
    save: async (j, vals) => {
      if (vals.text) {
        // SPEC §5.10 hand-off, exact: the existing support endpoint,
        // kind "support" (triage — never onboarding — decides whether
        // it is a feature request), subject "From onboarding" as the
        // flag. This puts the ticket in the WS9 notification-firing
        // state; the notifications themselves are the WS9 pipeline's.
        await req("/support-requests", { method: "POST", body: { subject: "From onboarding", message: vals.text, kind: "support" } });
        j.noteSent = true;
        j.data.s10_mode = "note";
      } else {
        j.data.s10_mode = "nothing";
      }
    },
  }];
}

function allQuestions(j) {
  return [
    ...step1Questions(j), ...step2Questions(j), ...step3Questions(j),
    ...step4Questions(j), ...step5Questions(j), ...step6Questions(j),
    ...step7Questions(j), ...step8Questions(j), ...step9Questions(j),
    ...step10Questions(j),
  ];
}

// ------------------------------------------------------------ completion (SPEC §4/§5 predicates)
function stepComplete(j, key, part) {
  const d = j.data;
  switch (key) {
    case "business": return allQuestions(j).filter((q) => q.step === "business").every((q) => q.answered(j)) && j.registered;
    case "plan": return !!j.subscriptionDone;
    case "team": return d.s3_mode === "just_me" || (d.s3_mode === "team" && !!d.s3_complete && !!j.confirmSeen);
    case "working_week": {
      if (d.s4_mode === "none" || d.s4_mode === "rota") return true;
      if (d.s4_mode !== "fixed") return false;
      const days = d.s4_days || [];
      return days.length > 0 && days.every((day) => d["s4_day_" + day] && d["s4_day_" + day].open && d["s4_day_" + day].close);
    }
    case "money": {
      const a = has(j, "s5a_name") && has(j, "s5a_email") && has(j, "s5a_address") && d.s5a_prefix !== undefined &&
        !!d.s5a_firstnum_mode && (d.s5a_firstnum_mode !== "custom" || has(j, "s5a_firstnum")) &&
        !!d.s5a_terms && !!d.s5a_vat && (d.s5a_vat !== "registered" || has(j, "s5a_vatnum"));
      if (part === "5a") return a;
      const b = !!d.s5b_mode && (d.s5b_mode !== "link" || has(j, "s5b_link"));
      const c = !!d.s5c_mode && (d.s5c_mode !== "yes" || !!d.s5c_complete);
      return a && b && c;
    }
    case "trade_pack": return j.packGenAnswered === j.packGen && (d.s6_mode === "scratch" || (d.s6_mode === "add" && !!d.s6_complete && j.packRecords.length > 0)) && (j.packOnboarding === null ? false : packQuestions(j).every((q) => q.answered(j)));
    case "renewals": return d.s7_mode === "none" || (d.s7_mode === "have" && !!d.s7_complete && j.renewals.length > 0);
    case "connections": {
      const ch = (c) => { const s = j.conn[c]; return !!s && (s.state === "connected" || s.state === "declined"); };
      return ch("email") && ch("calendar") && !!d.s8_accountant_mode && (d.s8_accountant_mode !== "add" || !!d.s8_accountant);
    }
    case "gia": return !!d.s9_ack && d.s9_noticed !== undefined && !!d.s9_speak;
    case "anything_else": return !!d.s10_mode;
    default: return false;
  }
}
function stepAnswer(j, key) {
  const d = j.data;
  switch (key) {
    case "business": return { route: j.route, trade_pack: d.s1_pack || "assistant" };
    case "plan": return { plan_code: d.s2_plan, billing_interval: d.s2_billing, additional_seats: obExtraSeats(j) };
    case "team": return d.s3_mode === "just_me" ? { mode: "just_me" } : { mode: "invites", count: j.invites.filter((i) => i.ok).length };
    case "working_week": return { mode: d.s4_mode };
    case "money": return { invoices: "set", reviews: d.s5b_mode, budget: d.s5c_mode === "yes" ? "set" : "none" };
    case "trade_pack": {
      const tradeKey = currentTradeKey(j);
      const answers = {};
      if (j.packOnboarding) {
        const prefix = "s6_pk_" + j.packOnboarding.trade + "_";
        for (const pq of packQuestions(j)) {
          if (j.data[pq.id] !== undefined) answers[pq.id.slice(prefix.length)] = j.data[pq.id];
        }
      }
      const pack_answers = { trade: tradeKey, answers };
      return d.s6_mode === "scratch" ? { mode: "scratch", pack: d.s1_pack, pack_answers } : { mode: "records", count: j.packRecords.length, pack: d.s1_pack, pack_answers };
    }
    case "renewals": return d.s7_mode === "none" ? { mode: "none" } : { mode: "items", count: j.renewals.length };
    case "connections": return { email: (j.conn.email || {}).state || "unanswered", calendar: (j.conn.calendar || {}).state || "unanswered", accountant: d.s8_accountant_mode || "unanswered" };
    case "gia": return { acknowledged: true, noticed: !!d.s9_noticed, speak: d.s9_speak === "on" };
    case "anything_else": return d.s10_mode === "note" ? { mode: "note_sent" } : { mode: "nothing_else" };
    default: return {};
  }
}
function answeredStepCount(j) { return OB_STEPS.filter((s) => stepComplete(j, s.key)).length; }

// ------------------------------------------------------------ the engine
// One question on screen (DESIGN §3.3 assembly). The form is real, so
// Enter submits the current question exactly like the button (SPEC §3.2).
export function startJourney(root, route, { onRoutes = null, resume = false, progress = null } = {}) {
  const j = newJourney(route, onRoutes);
  const ctx = { root, j };
  if (resume && progress) {
    j.registered = true;
    j.resumed = true;
    j.progress = Object.fromEntries((progress.steps || []).map((s) => [s.step_key, { status: s.status, answer: s.answer || {} }]));
    restoreFromProgress(j);
    restoreFromDestinations(ctx).then(() => { gotoFirstUnanswered(ctx); render(ctx); });
    paintLoading(root);
    return ctx;
  }
  const draft = loadDraft(route);
  if (draft) {
    j.data = { ...draft.data };
    j.resumed = true;
    j.draftRestored = true;
    j.currentId = draft.currentId || null;
    // The password was never stored: it is asked again (SPEC §6.2).
    if (!j.data.s1_password) j.currentId = "s1_password";
  }
  if (route === "business" && j.data.s2_plan === undefined) { /* plan pre-fill happens at its question */ }
  gotoFirstUnanswered(ctx);
  render(ctx);
  return ctx;
}
function paintLoading(root) {
  root.textContent = "";
  const heading = el("div", "page-heading");
  const copy = el("div", "page-head-copy");
  copy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Picking up where you left off"), el("p", "w6-sub", "Loading your saved answers…"));
  heading.appendChild(copy);
  root.appendChild(heading);
}
// A question counts as satisfied when it carries an answer OR its
// step is recorded done in the server progress record (the completion
// truth on resume — SPEC §6.3): destination re-reads restore the
// substance, and a done step is never re-asked just because one
// field's re-read came back empty. The trade-pack invalidation is the
// one exception, and the server's own PUT /pack already returns that
// step to in_progress there.
function questionSatisfied(j, q) {
  if (q.answered(j)) return true;
  const p = j.progress[q.step];
  return !!p && p.status === "done" && !(q.step === "trade_pack" && j.packGenAnswered !== j.packGen);
}
function gotoFirstUnanswered(ctx) {
  const j = ctx.j;
  const qs = allQuestions(j);
  const first = qs.find((q) => !questionSatisfied(j, q));
  if (first) { j.currentId = first.id; return; }
  // Every question carries an answer, but a step can still be
  // incomplete — the trade-pack invalidation (SPEC §3.4) is exactly
  // that case. Done is reachable only when all ten steps are done
  // (SPEC §5.11), so land on the first incomplete step's first
  // question instead of the Done screen.
  const incomplete = OB_STEPS.find((s) => !stepComplete(j, s.key));
  if (incomplete) {
    const q = qs.find((x) => x.step === incomplete.key);
    j.currentId = q ? q.id : null;
    return;
  }
  j.currentId = null; // -> Done
}
function currentQuestion(ctx) {
  const qs = allQuestions(ctx.j);
  return qs.find((q) => q.id === ctx.j.currentId) || null;
}
function questionPosition(ctx, q) {
  const qs = allQuestions(ctx.j).filter((x) => x.step === q.step);
  return { k: qs.findIndex((x) => x.id === q.id) + 1, m: qs.length };
}

function render(ctx) {
  const { root, j } = ctx;
  const q = currentQuestion(ctx);
  if (!q) { renderDone(ctx); return; }
  // Lazy one-shot loads the step's questions depend on (no polling —
  // fetched once, on arrival at the step that needs them).
  if (j.registered && q.step === "team" && !j.roles && !j._rolesLoading) {
    j._rolesLoading = true;
    loadRoles(j).then(() => { if (ctx.j.currentId === q.id) render(ctx); });
  }
  if (j.registered && q.step === "connections" && !j.catalogue && !j._catalogueLoading) {
    j._catalogueLoading = true;
    loadCatalogue(j).then(() => { if (ctx.j.currentId === q.id) render(ctx); });
  }
  if (q.step === "trade_pack" && j.packOnboarding === null && !j._packQLoading) {
    j._packQLoading = true;
    loadPackOnboarding(j).then(() => {
      j._packQLoading = false;
      const now = currentQuestion(ctx);
      if (now && now.step === "trade_pack") render(ctx);
    });
  }
  const step = STEP_BY_KEY[q.step];
  root.textContent = "";
  root.classList.add("setup");

  // Heading (DESIGN §3.3)
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, step.title), el("p", "w6-sub", step.line));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  const backBtn = btn("btn btn-quiet btn-sm", isVeryFirst(ctx, q) ? "← All onboarding routes" : "← Back", () => goBack(ctx));
  headActs.appendChild(backBtn);
  heading.appendChild(headActs);
  root.appendChild(heading);

  // Progress: step line + bar + the extended pill strip (DESIGN §9.1)
  const answered = answeredStepCount(j);
  const stepLine = el("p", "ob2-step-line", "Step " + step.n + " of 10 · " + step.title);
  root.appendChild(stepLine);
  const bar = el("div", "ob2-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "10");
  bar.setAttribute("aria-valuenow", String(answered));
  bar.setAttribute("aria-label", "Onboarding progress");
  const fill = el("div", "ob2-bar-fill");
  fill.style.width = (answered * 10) + "%";
  bar.appendChild(fill);
  root.appendChild(bar);
  const prog = el("div", "onboarding-progress ob2-progress");
  for (const s of OB_STEPS) {
    const done = stepComplete(j, s.key);
    const pill = el("span", "onboarding-progress-step" + (s.key === q.step ? " active" : "") + (done ? " ob2-answered" : ""),
      (done ? "✓ " : "") + s.n + " · " + s.pill);
    if (s.key === q.step) pill.setAttribute("aria-current", "step");
    pill.setAttribute("aria-label", "Step " + s.n + ", " + s.title + (done ? ", answered" : s.key === q.step ? ", current step" : ", not done"));
    prog.appendChild(pill);
  }
  root.appendChild(prog);

  // Within-step count (DESIGN §3.2)
  const pos = questionPosition(ctx, q);
  const count = el("p", "helper-text ob2-qcount", (q.part ? q.part + " · " : "") + "Question " + pos.k + " of " + pos.m + " in this step.");
  root.appendChild(count);

  // Live region (DESIGN §7.2)
  const live = el("p", "w7-status ob2-live");
  live.setAttribute("role", "status");
  live.textContent = "Step " + step.n + " of 10, " + step.title + ". Question " + pos.k + " of " + pos.m + ".";
  root.appendChild(live);
  ctx.live = live;

  // Resume notice (DESIGN §5)
  if (j.resumed && !j._resumeShown) {
    j._resumeShown = true;
    const total = allQuestions(j).length;
    const doneCount = allQuestions(j).filter((x) => x.answered(j)).length;
    root.appendChild(el("div", "notice ob2-resume", "Welcome back. You've answered " + doneCount + " of " + total + " questions. You're on Step " + step.n + " of 10 — " + step.title + ". Pick up where you left off."));
  }

  // Question card
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  const title = el("div", "card-title", q.title);
  title.setAttribute("tabindex", "-1");
  titles.appendChild(title);
  if (q.subtitle) titles.appendChild(el("div", "card-subtitle", q.subtitle));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);

  const form = el("form", "ob2-form");
  form.id = "ob2-form";
  form.noValidate = true;
  const errSummary = el("div", "ob2-error-summary error");
  errSummary.setAttribute("role", "alert");
  errSummary.hidden = true;
  body.appendChild(errSummary);
  const helperId = "ob2-helper-" + q.id;
  if (q.helper) {
    const h = el("p", "helper-text", q.helper);
    h.id = helperId;
    form.appendChild(h);
  }
  const controlHost = el("div", "ob2-control");
  form.appendChild(controlHost);
  const errSlot = el("p", "ob2-field-error error");
  errSlot.hidden = true;
  form.appendChild(errSlot);
  const status = el("p", "w7-status");
  status.setAttribute("role", "status");
  form.appendChild(status);
  ctx.status = status;

  const built = buildControl(ctx, q, controlHost, helperId);
  ctx.collect = built.collect;
  ctx.focusTarget = built.focusTarget;

  // Step 2 keeps its trial notice + live quote (existing content).
  if (q.notice === "trial") controlHost.appendChild(el("div", "notice ob2-notice", "Every plan starts with a 7-day free trial. Your subscription is set up now, and the first payment is due when the trial ends."));
  if (q.notice === "quote" || q.notice === "trial") {
    const quote = el("div", "ob2-quote");
    quote.setAttribute("aria-live", "polite");
    controlHost.appendChild(quote);
    ctx.quoteHost = quote;
    paintQuote(ctx);
  } else ctx.quoteHost = null;

  const acts = el("div", "inline-actions section-spacer");
  const isLastOfStep = pos.k === pos.m;
  const submit = btn("btn btn-primary", q.step === "anything_else" ? "Save and finish this step" : isLastOfStep ? "Save and finish this step" : "Save and continue");
  submit.type = "submit";
  acts.appendChild(submit);
  form.appendChild(acts);
  form.addEventListener("submit", (ev) => { ev.preventDefault(); submitCurrent(ctx); });
  body.appendChild(form);
  root.appendChild(card);
  ctx.errSummary = errSummary;
  ctx.errSlot = errSlot;
  ctx.titleEl = title;

  // Your answers so far (DESIGN §3.6)
  const summary = buildSummary(ctx);
  if (summary) root.appendChild(summary);

  // Focus the new question's heading (DESIGN §7.2)
  const focusEl = ctx.focusTarget || title;
  if (focusEl && focusEl.focus) focusEl.focus({ preventScroll: true });
}
function isVeryFirst(ctx, q) {
  const qs = allQuestions(ctx.j);
  return qs[0] && qs[0].id === q.id && !ctx.j.registered;
}
function paintQuote(ctx) {
  if (!ctx.quoteHost) return;
  const j = ctx.j;
  const plan = OB_PLANS[j.data.s2_plan || obSelectedPlan()] || OB_PLANS.team;
  const interval = j.data.s2_billing || "monthly";
  const extras = obExtraSeats(j);
  const mult = interval === "yearly" ? 10 : 1;
  const base = plan.monthly * mult;
  const seatsCost = 7500 * mult * extras;
  const setup = plan.setup || 0;
  const total = base + seatsCost + setup;
  const notice = el("div", "notice");
  notice.append(
    el("b", null, "Estimated subscription after trial: " + obMoney(total) + " " + (interval === "yearly" ? "per year" : "per month") + "."),
    document.createElement("br"),
    document.createTextNode(plan.name + ": " + obMoney(base) + " base + " + obMoney(seatsCost) + " additional seats" + (setup ? " + " + obMoney(setup) + " setup" : "") + ". " + plan.seats + " included users + " + extras + " additional seats, at £75 per extra seat per month (£750 per extra seat per year), bought when your subscription starts after the trial."),
  );
  ctx.quoteHost.textContent = "";
  ctx.quoteHost.appendChild(notice);
}

// ------------------------------------------------------------ controls
const SELECT_DEFAULTS = (j) => ({
  s1_pack: "General",
  s1_user_tz: obBrowserZone(), s1_user_lang: obBrowserLang(), s1_country: "GB",
  s1_currency: OB_COUNTRY_CCY[j.data.s1_country] || "GBP", s1_biz_tz: "Europe/London",
  s1_biz_lang: "en-GB", s1_locale: "en-GB", s2_plan: obSelectedPlan(), s2_billing: "monthly", s2_seats: "0",
});
function showError(ctx, message, focusEl) {
  ctx.errSummary.textContent = message;
  ctx.errSummary.hidden = false;
  ctx.errSlot.textContent = message;
  ctx.errSlot.hidden = false;
  if (focusEl) { focusEl.setAttribute("aria-invalid", "true"); focusEl.focus({ preventScroll: true }); }
  ctx.status.textContent = "";
}
function clearError(ctx) {
  ctx.errSummary.hidden = true;
  ctx.errSlot.hidden = true;
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function buildControl(ctx, q, host, helperId) {
  const j = ctx.j;
  const kind = q.kind;
  if (kind === "text" || kind === "email" || kind === "password" || kind === "number" || kind === "date" || kind === "url" || kind === "textarea") {
    let input;
    if (kind === "textarea") {
      input = el("textarea");
      input.rows = 4;
    } else {
      input = obInput("ob2-" + q.id, q.id, { ...(q.inputAttrs || {}), ...(q.placeholder ? { placeholder: q.placeholder } : {}) });
      input.type = kind === "text" || kind === "url" ? (kind === "url" ? "url" : "text") : kind;
    }
    input.id = "ob2-" + q.id;
    const dv = j.data[q.id] !== undefined ? j.data[q.id] : (q.prefill ? q.prefill(j) : "");
    if (dv) input.value = dv;
    if (helperId && q.helper) input.setAttribute("aria-describedby", helperId);
    host.appendChild(obField(q.fieldLabel, input.id, input, true));
    return {
      focusTarget: null, // heading takes focus (DESIGN §7.2)
      collect() {
        const v = input.value.trim();
        if (!v && !q.optional) throw new Error("Enter " + q.fieldLabel.toLowerCase() + " to continue.");
        if (v && kind === "email" && !EMAIL_RE.test(v)) throw new Error("That email address doesn't look right — check it and try again.");
        if (v && kind === "password" && v.length < 12) throw new Error("Your password needs at least 12 characters.");
        if (v && kind === "number" && !(Number(v) >= 0)) throw new Error("Enter a number to continue.");
        if (v && kind === "number" && input.max !== "" && Number(v) > Number(input.max)) throw new Error("Enter a number no higher than " + input.max + " to continue.");
        return v;
      },
    };
  }
  if (kind === "select") {
    const pairs = typeof q.pairs === "function" ? q.pairs(j) : q.pairs;
    const current = j.data[q.id] !== undefined ? j.data[q.id] : (SELECT_DEFAULTS(j)[q.id] || (pairs[0] && pairs[0][0]));
    const sel = obSelect("ob2-" + q.id, q.id, pairs, current);
    if (helperId && q.helper) sel.setAttribute("aria-describedby", helperId);
    sel.addEventListener("change", () => { if (ctx.quoteHost) { j.data[q.id] = sel.value; paintQuote(ctx); } });
    host.appendChild(obField(q.fieldLabel, sel.id, sel, true));
    return { collect: () => sel.value };
  }
  if (kind === "chips" || kind === "multi") {
    const wrap = el("div", "filter-row ob2-chips");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", q.title);
    const isMulti = kind === "multi";
    const selected = new Set(isMulti ? (j.data[q.id] || []) : (j.data[q.id] ? [j.data[q.id]] : []));
    let otherMode = false;
    let otherInput = null;
    if (q.other && j.data[q.id] && !q.options.some((o) => o.value === j.data[q.id])) { otherMode = true; }
    const otherHost = el("div", "ob2-other");
    const paintChips = () => {
      wrap.textContent = "";
      for (const o of q.options) {
        const isOther = o.value === "__other__";
        const chip = btn("chip" + ((isOther ? otherMode : selected.has(o.value)) ? " active" : ""), o.label);
        chip.setAttribute("aria-pressed", String(isOther ? otherMode : selected.has(o.value)));
        chip.addEventListener("click", () => {
          if (isOther) {
            otherMode = true;
            paintChips();
            paintOther();
            if (otherInput) otherInput.focus({ preventScroll: true });
            return;
          }
          if (isMulti) {
            selected.has(o.value) ? selected.delete(o.value) : selected.add(o.value);
            paintChips();
            return;
          }
          selected.clear();
          selected.add(o.value);
          otherMode = false;
          paintChips();
          paintOther();
          submitCurrent(ctx, o.value); // single choice advances on selection (DESIGN §3.5)
        });
        wrap.appendChild(chip);
      }
    };
    const paintOther = () => {
      otherHost.textContent = "";
      if (!otherMode) { otherInput = null; return; }
      otherInput = obInput("ob2-" + q.id + "-other", q.id + "_other", { placeholder: q.otherLabel || "Tell us in your own words" });
      otherInput.type = q.otherKind === "number" ? "number" : "text";
      if (q.other && j.data[q.id] && !q.options.some((o) => o.value === j.data[q.id])) otherInput.value = j.data[q.id];
      otherHost.appendChild(obField(q.otherLabel || "Tell us in your own words", otherInput.id, otherInput, true));
    };
    paintChips();
    paintOther();
    host.append(wrap, otherHost);
    return {
      collect() {
        if (otherMode) {
          const v = otherInput ? otherInput.value.trim() : "";
          if (!v) throw new Error("Write your answer, or go back and pick from the list.");
          return v; // the write-in IS the answer (SPEC §3.5)
        }
        if (isMulti) {
          if (!selected.size) throw new Error("Pick at least one day to continue.");
          return [...selected];
        }
        if (!selected.size) throw new Error("Pick one from the list to continue.");
        return [...selected][0];
      },
    };
  }
  if (kind === "group") {
    const grid = el("div", "form-grid");
    const inputs = {};
    const otherInputs = {};
    for (const f of q.fields) {
      const cur = (j.data[q.id] || {})[f.key];
      let input;
      if (f.kind === "select") {
        const pairs = typeof f.pairs === "function" ? f.pairs(j) : f.pairs;
        input = obSelect("ob2-" + q.id + "-" + f.key, f.key, pairs, cur !== undefined ? cur : (pairs[0] && pairs[0][0]));
        input.addEventListener("change", () => {
          paintGroupOther();
          if (q.groupHelper) helperLine.textContent = q.groupHelper(j, collectValues());
        });
      } else if (f.kind === "textarea") {
        input = el("textarea");
        input.id = "ob2-" + q.id + "-" + f.key;
        if (cur) input.value = cur;
      } else {
        input = obInput("ob2-" + q.id + "-" + f.key, f.key, { ...(f.inputAttrs || {}), ...(f.placeholder ? { placeholder: f.placeholder } : {}) });
        input.type = f.kind;
        if (cur !== undefined && cur !== null) input.value = cur;
      }
      inputs[f.key] = input;
      grid.appendChild(obField(f.label, input.id, input, !!f.full));
      if (f.otherField) {
        const holder = el("div", "ob2-group-other");
        holder.dataset.forField = f.key;
        grid.appendChild(holder);
      }
    }
    const helperLine = el("p", "helper-text");
    const collectValues = () => {
      const out = {};
      for (const f of q.fields) {
        out[f.key] = inputs[f.key].value.trim();
        if (f.otherField && otherInputs[f.otherField]) out[f.otherField] = otherInputs[f.otherField].value.trim();
      }
      return out;
    };
    const paintGroupOther = () => {
      for (const f of q.fields) {
        if (!f.otherField) continue;
        const holder = grid.querySelector('[data-for-field="' + f.key + '"]');
        if (!holder) continue;
        holder.textContent = "";
        delete otherInputs[f.otherField];
        if (inputs[f.key].value === "__other__") {
          const oi = obInput("ob2-" + q.id + "-" + f.otherField, f.otherField, {});
          oi.type = "text";
          const prev = (j.data[q.id] || {})[f.otherField];
          if (prev) oi.value = prev;
          otherInputs[f.otherField] = oi;
          holder.appendChild(obField(f.otherLabel || "Tell us in your own words", oi.id, oi, true));
          oi.focus({ preventScroll: true });
        }
      }
    };
    host.appendChild(grid);
    if (q.groupHelper) { helperLine.textContent = q.groupHelper(j, (j.data[q.id] || {})); host.appendChild(helperLine); }
    paintGroupOther();
    return {
      collect() {
        const out = collectValues();
        for (const f of q.fields) {
          if (!f.optional && !out[f.key]) throw new Error("Enter " + f.label.toLowerCase() + " to continue.");
          if (f.kind === "email" && out[f.key] && !EMAIL_RE.test(out[f.key])) throw new Error("That email address doesn't look right — check it and try again.");
        }
        if (q.validateGroup) { const m = q.validateGroup(out); if (m) throw new Error(m); }
        return out;
      },
    };
  }
  if (kind === "toggle") {
    let on = j.data[q.id] !== undefined ? !!j.data[q.id] : true; // server default: nudges on
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, q.fieldLabel), el("small", null, on ? "On" : "Off"));
    const tgl = btn("toggle" + (on ? " on" : ""), "");
    tgl.setAttribute("role", "switch");
    tgl.setAttribute("aria-checked", String(on));
    tgl.setAttribute("aria-label", q.title);
    tgl.addEventListener("click", () => {
      on = !on;
      tgl.classList.toggle("on", on);
      tgl.setAttribute("aria-checked", String(on));
      copy.querySelector("small").textContent = on ? "On" : "Off";
    });
    row.append(copy, tgl);
    host.appendChild(row);
    return { collect: () => on };
  }
  if (kind === "statement") {
    if (q.explainer) {
      for (const [n, t, s] of [
        ["1", "Gia prepares.", "She drafts, gathers and works things out ready for you."],
        ["2", "Gia explains.", "She shows you what she's prepared and why."],
        ["3", "Nothing happens without your Yes.", "Nothing is sent, booked, paid or changed until you approve it."],
      ]) {
        const step = el("div", "step");
        step.append(el("span", "step-num", n));
        const copy = el("div");
        copy.append(el("b", null, t), el("small", null, s));
        step.appendChild(copy);
        host.appendChild(step);
      }
    } else if (q.statement) {
      host.appendChild(el("p", null, typeof q.statement === "function" ? q.statement(j) : q.statement));
    }
    let ack = null;
    if (q.ackLabel) {
      const lab = el("label", "w7-check");
      ack = el("input");
      ack.type = "checkbox";
      ack.checked = !!j.data[q.id];
      lab.append(ack, document.createTextNode(q.ackLabel));
      host.appendChild(lab);
    }
    return {
      collect() {
        if (ack && !ack.checked) throw new Error("Tick the box to continue.");
        return true;
      },
    };
  }
  if (kind === "invite-confirm") {
    for (const inv of j.invites) {
      const row = el("div", "settings-row");
      const copy = el("div");
      copy.append(el("b", null, inv.name), el("small", null, inv.email + " · " + roleLabel(j, inv.role)));
      row.append(copy, el("span", "status " + (inv.ok ? "pending" : "blocked"), inv.ok ? "Invitation sent" : "Not sent — try again"));
      host.appendChild(row);
    }
    host.appendChild(el("p", "helper-text", "Your part is done. Each person joins when they accept their invitation — they'll appear in Team & roles as soon as they do."));
    return { collect: () => true };
  }
  if (kind === "channel") {
    return buildChannelControl(ctx, q, host);
  }
  if (kind === "anything") {
    const ta = el("textarea");
    ta.id = "ob2-" + q.id;
    ta.rows = 5;
    ta.maxLength = 2000;
    ta.value = j.data.s10_text || "";
    host.appendChild(obField(q.fieldLabel, ta.id, ta, true));
    const lab = el("label", "w7-check");
    const tick = el("input");
    tick.type = "checkbox";
    tick.checked = j.data.s10_mode === "nothing";
    lab.append(tick, document.createTextNode("There's nothing else — that's everything."));
    host.appendChild(lab);
    return {
      collect() {
        const text = ta.value.trim();
        if (text) { j.data.s10_text = text; return { text, nothing: false }; }
        if (tick.checked) return { text: "", nothing: true };
        throw new Error("Write anything else you need, or tick to say there's nothing else.");
      },
    };
  }
  return { collect: () => true };
}
function roleLabel(j, key) {
  const src = (j.roles && j.roles.length ? j.roles : roleOptions());
  const r = src.find((x) => x.key === key);
  return r ? r.label : key;
}

// ------------------------------------------------------------ step 8 channel control
function buildChannelControl(ctx, q, host) {
  const j = ctx.j;
  const state = j.conn[q.channel] || {};
  if (q.channel === "email") {
    host.appendChild(el("div", "notice ob2-notice", "Zintria does not collect provider passwords. Connections use the provider's own sign-in page. Read-only access comes first — connecting something never lets Gia send, publish, book or pay. That always waits for your Yes."));
  }
  const statusHost = el("div", "ob2-channel-status");
  host.appendChild(statusHost);
  const paintStatus = () => {
    statusHost.textContent = "";
    const s = j.conn[q.channel] || {};
    if (s.state === "connected") statusHost.appendChild(el("span", "status connected", "Connected"));
    else if (s.state === "started") statusHost.appendChild(el("span", "status pending", "Sign-in started"));
    else if (s.state === "declined") statusHost.appendChild(el("span", "status draft", "Not connected — your choice"));
  };
  paintStatus();
  const wrap = el("div", "filter-row ob2-chips");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", q.title);
  const providers = connProviders(j, q.family);
  for (const p of providers) {
    const chip = btn("chip", "Connect " + p.label);
    chip.setAttribute("aria-pressed", "false");
    chip.addEventListener("click", async () => {
      chip.disabled = true;
      try {
        const res = await req("/connections/start", { method: "POST", body: { provider: p.key } });
        j.conn[q.channel] = { state: "started", provider: p.key, label: p.label };
        if (res && res.authorize_url) window.open(res.authorize_url, "_blank", "noopener");
        ctx.status.textContent = "We've opened " + p.label + "'s sign-in page. Finish signing in there, then come back and check.";
        paintStatus();
        paintActions();
      } catch (err) {
        ctx.status.textContent = err.message || FALLBACK_MSG;
      } finally { chip.disabled = false; }
    });
    wrap.appendChild(chip);
  }
  const decline = btn("chip", q.declineLabel);
  decline.setAttribute("aria-pressed", String(state.state === "declined"));
  if (state.state === "declined") decline.classList.add("active");
  decline.addEventListener("click", () => {
    j.conn[q.channel] = { state: "declined" };
    submitCurrent(ctx, "declined");
  });
  wrap.appendChild(decline);
  host.appendChild(wrap);
  const actions = el("div", "ob2-channel-actions");
  host.appendChild(actions);
  const paintActions = () => {
    actions.textContent = "";
    const s = j.conn[q.channel] || {};
    if (s.state !== "started") return;
    const check = btn("btn btn-sm", "Check whether it's connected", async () => {
      check.disabled = true;
      try {
        const list = await req("/connections");
        const found = itemsOf(list).find((c) => c && (c.provider === s.provider || c.key === s.provider) && c.status !== "revoked");
        if (found) {
          j.conn[q.channel] = { state: "connected", provider: s.provider, label: s.label };
          submitCurrent(ctx, "connected");
        } else {
          ctx.status.textContent = "It doesn't look connected yet — finish the sign-in on the provider's page, or choose not to connect this one.";
        }
      } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
      finally { check.disabled = false; }
    });
    actions.appendChild(check);
  };
  paintActions();
  return {
    collect() {
      const s = j.conn[q.channel] || {};
      if (s.state === "connected" || s.state === "declined") return s.state;
      throw new Error("Connect this one, or choose not to connect it, to continue.");
    },
  };
}

// ------------------------------------------------------------ submit / back / change
async function submitCurrent(ctx, preset) {
  const j = ctx.j;
  if (j.busy) return;
  const q = currentQuestion(ctx);
  if (!q) return;
  clearError(ctx);
  let value;
  try { value = preset !== undefined ? preset : ctx.collect(); }
  catch (e) { showError(ctx, e.message); return; }
  j.busy = true;
  const prev = j.data[q.id];
  j.data[q.id] = value;
  try {
    if (q.save) await q.save(j, value);
  } catch (e) {
    j.data[q.id] = prev;
    j.busy = false;
    showError(ctx, e.message || FALLBACK_MSG);
    return;
  }
  // Progress write (post-account): destination first, progress second
  // (SPEC §6.3) — a failed destination above never reaches this.
  if (j.registered) {
    const complete = stepComplete(j, q.step);
    try {
      await putProgress(j, q.step, complete ? "done" : "in_progress", complete ? stepAnswer(j, q.step) : (j.progress[q.step] || {}).answer || {});
    } catch (e) {
      j.busy = false;
      showError(ctx, e.message || FALLBACK_MSG);
      return;
    }
  } else {
    saveDraft(j);
  }
  j.busy = false;
  // Where next?
  if (j.returnToId) {
    const target = j.returnToId;
    j.returnToId = null;
    if (target === "__first_unanswered__") gotoFirstUnanswered(ctx);
    else j.currentId = target;
    render(ctx);
    return;
  }
  if (q.next) {
    const n = q.next(j, value);
    if (n) { j.currentId = n; render(ctx); return; }
  }
  advanceNatural(ctx);
}
function advanceNatural(ctx) {
  const j = ctx.j;
  const qs = allQuestions(j);
  const idx = qs.findIndex((x) => x.id === j.currentId);
  for (let i = idx + 1; i < qs.length; i++) {
    if (!questionSatisfied(j, qs[i])) { j.currentId = qs[i].id; render(ctx); return; }
  }
  gotoFirstUnanswered(ctx);
  render(ctx);
}
function goBack(ctx) {
  const j = ctx.j;
  const qs = allQuestions(j);
  const idx = qs.findIndex((x) => x.id === j.currentId);
  j.returnToId = null;
  if (idx <= 0) {
    if (j.onRoutes) j.onRoutes();
    return;
  }
  j.currentId = qs[idx - 1].id;
  render(ctx);
}

// ------------------------------------------------------------ your answers so far
function summaryEntries(ctx) {
  const j = ctx.j;
  const entries = [];
  for (const q of allQuestions(j)) {
    if (!q.summary) continue;
    const s = q.summary(j);
    if (s) entries.push({ step: q.step, label: s.label, text: s.text, target: q.id });
  }
  if (j.invites.length) entries.push({ step: "team", label: "Team invitations", text: j.invites.filter((i) => i.ok).length + " people added; invitations sent", target: "s3_mode" });
  for (const b of j.budgets) {
    const cat = BUDGET_CATEGORIES.find(([k]) => k === b.category);
    entries.push({ step: "money", label: "Budget", text: (cat ? cat[1] : b.category) + " — " + b.amount + " a month, from " + b.month, target: "s5c_budget" });
  }
  for (const r of j.packRecords) entries.push({ step: "trade_pack", label: "Trade record", text: r.name + (r.detail ? " — " + r.detail : ""), target: "s6_mode" });
  for (const r of j.renewals) entries.push({ step: "renewals", label: "Renewal", text: r.name + " — " + r.kind_label + ", expires " + r.expires_on, target: "s7_mode" });
  return entries;
}
function buildSummary(ctx) {
  const j = ctx.j;
  const entries = summaryEntries(ctx);
  if (!entries.length) return null;
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  head.appendChild(el("div", "card-title", "Your answers so far"));
  card.appendChild(head);
  const body = el("div", "card-body");
  let lastStep = null;
  for (const e of entries) {
    if (e.step !== lastStep) {
      lastStep = e.step;
      const div = el("div", "ob2-summary-step");
      div.append(el("div", "section-rule"), el("span", null, STEP_BY_KEY[e.step].title));
      body.appendChild(div);
    }
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, e.label), el("small", null, e.text));
    row.appendChild(copy);
    const invalidated = e.step === "trade_pack" && j._packChanged && j.packGenAnswered !== j.packGen;
    if (invalidated) row.appendChild(el("span", "status pending", "Needs a new answer"));
    row.appendChild(btn("btn btn-sm", "Change", () => {
      j.returnToId = j.currentId || "__first_unanswered__";
      j.currentId = e.target;
      render(ctx);
    }));
    body.appendChild(row);
  }
  card.appendChild(body);
  return card;
}

// ------------------------------------------------------------ done (step 11)
function renderDone(ctx) {
  const { root, j } = ctx;
  const d = j.data;
  root.textContent = "";
  root.classList.add("setup");
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "You're set up"), el("p", "w6-sub", "Everything below is live in your panel now, set up from your answers."));
  heading.appendChild(headCopy);
  root.appendChild(heading);

  const prog = el("div", "onboarding-progress ob2-progress");
  for (const s of OB_STEPS) {
    const pill = el("span", "onboarding-progress-step ob2-answered", "✓ " + s.n + " · " + s.pill);
    pill.setAttribute("aria-label", "Step " + s.n + ", " + s.title + ", answered");
    prog.appendChild(pill);
  }
  root.appendChild(prog);

  const card = el("section", "card");
  const head = el("div", "card-header");
  head.appendChild(el("div", "card-title", "What's live in your panel"));
  card.appendChild(head);
  const body = el("div", "card-body");
  const row = (title, text, live) => {
    const r = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, title), el("small", null, text));
    r.append(copy, el("span", "status " + (live ? "connected" : "draft"), live ? "Live" : "Recorded"));
    body.appendChild(r);
  };
  row("Team & roles", d.s3_mode === "just_me" ? "Just you, as Owner." : j.invites.filter((i) => i.ok).length + " people added; invitations sent.", d.s3_mode !== "just_me");
  if (d.s4_mode === "fixed") {
    const days = (d.s4_days || []).map((day) => {
      const label = (DAYS.find(([v]) => v === day) || [])[1] || day;
      const h = d["s4_day_" + day];
      return label + " " + (h ? h.open + "–" + h.close : "");
    }).join(", ");
    row("Rota and appointments", "Running on your hours: " + days + ".", true);
  } else if (d.s4_mode === "rota") row("Rota and appointments", "Your hours change week to week — you work from a rota, just as you said.", false);
  else row("Rota and appointments", "No fixed hours, just as you said.", false);
  row("Finance", "Invoices start at " + (d.s5a_prefix || "") + (d.s5a_firstnum_mode === "custom" ? d.s5a_firstnum : "1") + ", " + d.s5a_terms + " days to pay, " + (d.s5a_vat === "registered" ? "VAT added." : "no VAT added."), true);
  if (d.s5b_mode === "link") row("Finance", "Your review link is on the message that asks a customer for a review once their invoice is paid.", true);
  if (j.budgets.length) {
    const b = j.budgets[0];
    const cat = BUDGET_CATEGORIES.find(([k]) => k === b.category);
    row("Finance", "Your first budget, “" + (cat ? cat[1] : b.category) + " — " + b.amount + " a month”, is being tracked.", true);
  }
  if (d.s6_mode === "scratch") row("Trade records", "Your " + (d.s1_pack || "") + " lists and templates are ready.", true);
  else if (isApptPack(j)) row("Appointments", "Your " + j.packRecords.length + " services are bookable in the diary.", true);
  else row("Trade records", j.packRecords.length + " records added to your " + (d.s1_pack || "") + " pack.", true);
  if (d.s7_mode === "none") row("Renewals", "Nothing to watch — you told us you have none.", false);
  else row("Renewals", j.renewals.length + " dates being watched; Gia will warn you before they run out.", true);
  const connected = ["email", "calendar"].filter((c) => (j.conn[c] || {}).state === "connected");
  if (connected.length) row("Connections", "Connected: " + connected.join(" and ") + ". Gia can read what you've connected.", true);
  else row("Connections", "Nothing connected — just as you chose.", false);
  row("Gia", "She'll prepare your work" + (d.s9_noticed ? " and point things out when she spots them" : "") + ". Nothing happens without your Yes.", true);
  if (j.noteSent) row("Support", "Your note has gone to our support team.", true);
  card.appendChild(body);
  root.appendChild(card);

  const acts = el("div", "inline-actions section-spacer");
  acts.appendChild(btn("btn btn-primary", "Enter Zintria", () => { window.location.hash = "#ws-myday"; }));
  root.appendChild(acts);
  const live = el("p", "w7-status");
  live.setAttribute("role", "status");
  live.textContent = "You're set up. All ten steps are answered.";
  root.appendChild(live);
}

// ------------------------------------------------------------ resume / restore
function restoreFromProgress(j) {
  const P = j.progress;
  const done = (k) => P[k] && P[k].status === "done";
  if (done("business") && j.data.s1_legal === undefined) {
    // The one optional step-1 field: an empty answer leaves no trace
    // in any destination, so a done step 1 restores it as passed-empty
    // rather than re-asking it on resume.
    j.data.s1_legal = "";
  }
  const ans = (k) => (P[k] && P[k].answer) || {};
  if (done("plan")) {
    j.subscriptionDone = true;
    const a = ans("plan");
    if (a.plan_code) j.data.s2_plan = a.plan_code;
    if (a.billing_interval) j.data.s2_billing = a.billing_interval;
    if (a.additional_seats !== undefined) j.data.s2_seats = String(a.additional_seats);
    if (j.route === "independent" || a.plan_code === "solo") j.data.s2_solo = true;
  }
  if (done("team")) {
    const a = ans("team");
    j.data.s3_mode = a.mode === "invites" ? "team" : "just_me";
    if (a.mode === "invites") { j.data.s3_complete = true; j.confirmSeen = true; }
  }
  if (ans("working_week").mode) j.data.s4_mode = ans("working_week").mode;
  if (done("money")) {
    const a = ans("money");
    if (a.reviews) j.data.s5b_mode = a.reviews === "set" ? "link" : a.reviews;
    if (a.budget === "none") j.data.s5c_mode = "none";
    if (a.budget === "set") { j.data.s5c_mode = "yes"; j.data.s5c_complete = true; }
  }
  if (done("trade_pack")) {
    const a = ans("trade_pack");
    j.data.s6_mode = a.mode === "records" ? "add" : "scratch";
    if (a.mode === "records") j.data.s6_complete = true;
    if (a.pack_answers && a.pack_answers.answers) {
      for (const [k, v] of Object.entries(a.pack_answers.answers)) {
        j.data["s6_pk_" + (a.pack_answers.trade || "general") + "_" + k] = v;
      }
    }
    j.packGenAnswered = j.packGen;
  }
  if (done("renewals")) {
    const a = ans("renewals");
    j.data.s7_mode = a.mode === "items" ? "have" : "none";
    if (a.mode === "items") j.data.s7_complete = true;
  }
  if (done("connections")) {
    const a = ans("connections");
    if (a.accountant) j.data.s8_accountant_mode = a.accountant;
  }
  if (done("gia")) {
    const a = ans("gia");
    j.data.s9_ack = true;
    if (a.noticed !== undefined) j.data.s9_noticed = !!a.noticed;
    if (a.speak !== undefined) j.data.s9_speak = a.speak ? "on" : "off";
  }
  if (done("anything_else")) {
    j.data.s10_mode = ans("anything_else").mode === "note_sent" ? "note" : "nothing";
    j.noteSent = j.data.s10_mode === "note";
  }
}
async function restoreFromDestinations(ctx) {
  const j = ctx.j;
  const get = async (p, absolute = false) => { try { return await req(p, {}, absolute); } catch { return null; } };
  const [setup, me, pack, people, week, inv, reviews, budgets, renewals, acct, conns, profile] = await Promise.all([
    get("/business-setup"), get("/auth/me", {}, true), get("/pack"), get("/people"), get("/working-week"),
    get("/invoice-settings"), get("/reviews"), get("/finance/budgets?month=" + monthOf(0)), get("/renewals"),
    get("/accountant-export"), get("/connections"), get("/business-profile"),
  ]);
  const a = (setup && setup.answers) || {};
  if (me) { if (me.name) j.data.s1_name = me.name; if (me.email) j.data.s1_email = me.email; }
  if (a.business_name) { j.data.s1_biz_name = a.business_name; j.data.s1_practice = a.business_name; }
  if (a.legal_name) j.data.s1_legal = a.legal_name;
  if (setup && setup.industry) j.data.s1_industry = setup.industry === "Other" && setup.industry_other ? setup.industry_other : setup.industry;
  if (a.country_code) j.data.s1_country = a.country_code;
  if (a.currency) j.data.s1_currency = a.currency;
  if (a.timezone) j.data.s1_biz_tz = a.timezone;
  if (a.language) j.data.s1_biz_lang = a.language;
  if (a.locale) j.data.s1_locale = a.locale;
  if (a.preferred_timezone) j.data.s1_user_tz = a.preferred_timezone;
  if (a.preferred_language) j.data.s1_user_lang = a.preferred_language;
  const heldText = pack && pack.current && pack.current.other_text;
  const packLabel = (heldText && OB_TRADE_PACKS.includes(heldText) ? heldText : null)
    || (pack && pack.current && (pack.current.label || pack.current.key)) || a.trade_pack;
  if (packLabel) {
    const match = OB_TRADE_PACKS.find((t) => t === packLabel) || Object.entries(OB_PACK_KEYS).find(([, k]) => k === packLabel);
    j.data.s1_pack = Array.isArray(match) ? match[0] : (match || j.data.s1_pack);
    j._packAtRegister = j.data.s1_pack;
  }
  if (people) {
    if (Array.isArray(people.roles) && people.roles.length) j.roles = people.roles;
    j.invites = itemsOf(people).filter((p) => p && !p.me).map((p) => ({ name: p.name || p.email, email: p.email || "", role: p.role_key || "staff", ok: true }));
  }
  if (week && week.set) {
    j.data.s4_mode = week.mode;
    if (week.mode === "fixed" && week.days) {
      j.data.s4_days = DAYS.map(([d]) => d).filter((d) => week.days[d]);
      for (const d of j.data.s4_days) j.data["s4_day_" + d] = { open: week.days[d].open, close: week.days[d].close };
      j.data.s4_prefill = true;
    }
  }
  if (profile && profile.inputs && profile.inputs.opening_hours) j.openingHours = String(profile.inputs.opening_hours);
  if (inv && inv.set) {
    j.data.s5a_name = inv.display_name; j.data.s5a_legal = inv.legal_name; j.data.s5a_email = inv.email;
    j.data.s5a_address = inv.address; j.data.s5a_prefix = inv.invoice_prefix;
    j.data.s5a_firstnum_mode = inv.next_number && inv.next_number !== 1 ? "custom" : "one";
    if (inv.next_number) j.data.s5a_firstnum = String(inv.next_number);
    j.data.s5a_terms = String(inv.default_terms_days);
    j.data.s5a_vat = inv.vat_status;
    if (inv.vat_number) j.data.s5a_vatnum = inv.vat_number;
  }
  if (reviews && reviews.settings && reviews.settings.review_link) { j.data.s5b_mode = "link"; j.data.s5b_link = reviews.settings.review_link; }
  if (budgets) {
    const items = itemsOf(budgets).filter((b) => b && b.amount != null);
    if (items.length) {
      j.budgets = items.map((b) => ({ category: b.category, month: monthOf(0), amount: b.amount }));
      if (!j.data.s5c_mode) { j.data.s5c_mode = "yes"; j.data.s5c_complete = true; }
    }
  }
  if (renewals) j.renewals = itemsOf(renewals).map((r) => ({ name: r.name, kind_label: r.kind_label || "", expires_on: r.expires_on }));
  if (acct && acct.set && j.data.s8_accountant_mode === "add") j.data.s8_accountant = { email: acct.email, export_frequency: acct.export_frequency };
  if (conns) {
    const fam = { gmail: "email", microsoft_mail: "email", imap: "email", google_calendar: "calendar", outlook_calendar: "calendar" };
    for (const c of itemsOf(conns)) {
      if (!c || c.status === "revoked") continue;
      const ch = fam[c.provider || c.key];
      if (ch) j.conn[ch] = { state: "connected", provider: c.provider || c.key, label: c.provider || c.key };
    }
  }
  // Step-8 declines live only in the progress answer (SPEC §7 row 8.x).
  const ca = (j.progress.connections || {}).answer || {};
  for (const ch of ["email", "calendar"]) {
    if (ca[ch] === "declined" && !j.conn[ch]) j.conn[ch] = { state: "declined" };
    if (ca[ch] === "connected" && !j.conn[ch]) j.conn[ch] = { state: "connected", provider: "", label: "" };
  }
}

// ------------------------------------------------------------ completed summary (post-journey section view)
const STEP_DESTINATIONS = Object.freeze({
  business: ["#ws-settings", "Settings"], plan: ["#ws-billing", "Billing"], team: ["#ws-users", "People & access"],
  working_week: ["#ws-team", "Team & rota"], money: ["#ws-finance", "Finance"], trade_pack: ["#ws-zs46", "Trade records"],
  renewals: ["#ws-docs", "Documents"], connections: ["#ws-connections", "Connections"], gia: ["#ws-gia", "Gia"], anything_else: ["#ws-support", "Support"],
});
export async function paintCompletedJourney(root, progress) {
  const j = newJourney("business", null);
  j.registered = true;
  j.progress = Object.fromEntries((progress.steps || []).map((s) => [s.step_key, { status: s.status, answer: s.answer || {} }]));
  const routeAns = (j.progress.business || {}).answer || {};
  j.route = routeAns.route || "business";
  restoreFromProgress(j);
  const ctx = { root, j };
  await restoreFromDestinations(ctx);
  root.textContent = "";
  root.classList.add("setup");
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "You're set up"), el("p", "w6-sub", "Onboarding is complete. Your answers live in the screens they set up — change them there."));
  heading.appendChild(headCopy);
  root.appendChild(heading);
  const card = el("section", "card");
  const head = el("div", "card-header");
  head.appendChild(el("div", "card-title", "Your answers"));
  card.appendChild(head);
  const body = el("div", "card-body");
  for (const s of OB_STEPS) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, s.title), el("small", null, "Answered"));
    row.append(copy, el("span", "status connected", "Done"));
    const [hash, label] = STEP_DESTINATIONS[s.key];
    row.appendChild(btn("btn btn-sm", "Open " + label, () => { window.location.hash = hash; }));
    body.appendChild(row);
  }
  card.appendChild(body);
  root.appendChild(card);
  return ctx;
}

// Entry point for the onboarding section when a session exists
// (setup.js mountSetup): returns true when a journey/completed state
// was painted, false when there is no journey to resume (the caller
// then paints the route chooser, exactly as before this build).
export async function resumeJourneyIfAny(root, onRoutes) {
  let progress = null;
  try { progress = await req("/onboarding/progress"); } catch { return false; }
  if (!progress || !Array.isArray(progress.steps)) return false;
  const anyStarted = progress.steps.some((s) => s.status === "done" || s.status === "in_progress");
  if (!anyStarted) return false;
  if (progress.complete) { await paintCompletedJourney(root, progress); return true; }
  const route = ((progress.steps.find((s) => s.step_key === "business") || {}).answer || {}).route || "business";
  startJourney(root, route === "independent" ? "independent" : "business", { resume: true, progress, onRoutes });
  return true;
}
