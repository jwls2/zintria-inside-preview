// i18n.js — the saved app language, wired into the clean build (fix
// programme A15 / F-B1B3-2, 21 Dec 2026).
//
// Where the preference lives: the server stores the signed-in person's
// language per user (GET/PUT /tenants/{id}/me/language, available codes
// en/es/fr/de/pt/hi/ar) — Settings' "App language" select already reads
// and writes it (setup.js). The clean build never read it back at render
// time, so every string painted in English whatever was saved. This
// module is the missing consumer: at boot it reads the saved language
// and paints the shell and screens from it, on first paint and after
// every reload, and re-reads it when the user leaves Settings (the one
// place it can change) so an in-session switch repaints too.
//
// The translations are the product's OWN catalogues, served by the app
// itself — no parallel store is created here:
//   /ui/i18n/<code>.json  — the app-language catalogue, keyed by the
//                           English text (the primary source; it wins
//                           on any conflict).
//   /ui/i18n/screens.json — the screen-label catalogue (labels keyed by
//                           English, one value per language), used as
//                           the fallback layer for labels the app
//                           catalogue does not carry, and as the source
//                           of each language's text direction.
// Both are fetched through api.js, the one fetch pipeline, at the same
// versioned URLs the product already uses for them, so a redeployed
// catalogue is picked up exactly when the product's own pages pick it
// up — there is no second cache to fight. This module's own state is
// memory-only: the server preference is the single store, so a reload
// always re-derives from it and restoring English is just lang = "en"
// read back from the server.
//
// The paint mechanism follows the product's established one (its legacy
// translators): a DOM walk over text nodes and the placeholder / title
// / aria-label attributes, keyed by exact English text, with the
// English originals kept in WeakMaps so switching back to English
// restores every node exactly. A MutationObserver re-walks what screens
// paint later (screens mount once and load asynchronously). Two guards
// the product learned the hard way are kept: (1) the observer never
// treats this module's own writes as new source text (the painted
// WeakMap) — without it, restoring English loses the originals; and
// (2) form controls keep their own text: <select> subtrees are never
// walked (Settings' language options are named in English by design,
// §4.3), nor are script/style/textarea/contenteditable or [data-no-tr]
// subtrees. Strings with no catalogue entry stay in English — the
// catalogue's coverage is the honest scope of the translation.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";

const APP_CATALOGUE_V = "20261017-tr2";   // the product's own version tag for /ui/i18n/<code>.json
const SCREENS_V = "20261115-lang19";      // the product's own version tag for /ui/i18n/screens.json
const ATTRS = ["placeholder", "title", "aria-label"];
const SKIP = "script,style,textarea,select,[contenteditable],[data-no-tr]";

let lang = "en";
let dict = {};            // English text -> translation for `lang`
let dirs = {};            // code -> "ltr" | "rtl", from screens.json's language table
let available = [];       // codes the server offers (from GET /me/language)
let started = false;

export function getLang() { return lang; }
export function localeTag() { return lang === "en" ? "en-GB" : lang; }

// Renderer-level lookup: exact English key, surrounding whitespace kept.
// Unknown strings return unchanged (English is the fallback, never a
// bare key or a blank).
export function t(s) {
  if (lang === "en" || !s) return s;
  const key = String(s).trim();
  const hit = key && dict[key];
  return hit ? String(s).replace(key, hit) : s;
}

async function getJson(path) {
  const r = await apiFetch(path, { headers: authHeaders() });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function readSavedLang() {
  const { token, tenantId } = getState();
  if (!token || !tenantId) return null;
  try {
    const j = await getJson("/tenants/" + tenantId + "/me/language");
    if (j && Array.isArray(j.available)) available = j.available;
    return (j && j.lang) || "en";
  } catch { return null; } // offline at boot: English stands; a reload re-derives
}

async function loadDict(code) {
  const merged = {};
  // Fallback layer first: the screen-label catalogue.
  try {
    const screens = await getJson("/ui/i18n/screens.json?v=" + SCREENS_V);
    if (screens) {
      for (const row of screens.languages || []) if (row && row.code) dirs[row.code] = row.dir === "rtl" ? "rtl" : "ltr";
      for (const [en, per] of Object.entries(screens.labels || {})) {
        const v = per && per[code];
        if (v) {
          merged[en] = v;
          // The clean build writes some labels with "&" where the
          // catalogue writes "and" ("People & access"): register the
          // catalogue's own translation under that spelling too.
          if (en.includes(" and ")) merged[en.replace(/ and /g, " & ")] = v;
        }
      }
    }
  } catch { /* label layer absent: the app catalogue still applies */ }
  // Primary layer: the app-language catalogue wins on conflict.
  try {
    const app = await getJson("/ui/i18n/" + code + ".json?v=" + APP_CATALOGUE_V);
    if (app) for (const [en, v] of Object.entries(app)) if (v) merged[en] = v;
  } catch { /* no catalogue for this code: strings stay English */ }
  return merged;
}

// ------------------------------------------------------------ DOM paint
const orig = new WeakMap();    // text node -> its English original
const origAttr = new WeakMap(); // element -> { attr: English original }
const painted = new WeakMap(); // node/element -> the value this module last wrote (own-write guard)
let busy = false;

function translateText(node) {
  const o = orig.has(node) ? orig.get(node) : node.nodeValue;
  if (lang === "en") {
    if (orig.has(node) && node.nodeValue !== o) { node.nodeValue = o; painted.set(node, o); }
    return;
  }
  const hit = t(o);
  if (hit !== o) {
    if (!orig.has(node)) orig.set(node, o);
    if (node.nodeValue !== hit) { node.nodeValue = hit; painted.set(node, hit); }
  }
}

function translateAttrs(elm) {
  let saved = origAttr.get(elm);
  for (const a of ATTRS) {
    if (!elm.hasAttribute(a)) continue;
    const o = saved && saved[a] != null ? saved[a] : elm.getAttribute(a);
    const next = lang === "en" ? o : t(o);
    if (next !== o) { if (!saved) saved = {}; saved[a] = o; }
    if (elm.getAttribute(a) !== next) { elm.setAttribute(a, next); painted.set(elm, next); }
  }
  if (saved) origAttr.set(elm, saved);
}

function walk(root) {
  if (!root || busy) return;
  busy = true;
  try {
    // Numeric show-filter (SHOW_ELEMENT 1 | SHOW_TEXT 4): the constant,
    // not the NodeFilter global, so the walk also runs in DOM harnesses
    // that do not publish window globals.
    const w = document.createTreeWalker(root, 5, {
      acceptNode: (n) => {
        const p = n.nodeType === 1 ? n : n.parentNode;
        return p && p.closest && p.closest(SKIP) ? 2 : 1; // FILTER_REJECT (2) / FILTER_ACCEPT (1) as numeric constants
      },
    });
    let n = root.nodeType === 3 ? root : w.currentNode;
    while (n) {
      if (n.nodeType === 3) translateText(n);
      else if (n.nodeType === 1) translateAttrs(n);
      n = w.nextNode();
    }
  } finally { busy = false; }
}

// Screens paint after their data loads, long after boot: re-walk what
// changes. Debounced (input/paint bursts collapse into one walk) —
// event-driven, never a timed repaint.
const pending = [];
let timer = null;
function queueWalk(node) {
  if (node) pending.push(node);
  if (!timer) timer = setTimeout(() => { timer = null; const p = pending.splice(0); p.forEach((x) => { try { if (x && x.isConnected) walk(x); } catch { /* a translation walk must never break the host screen */ } }); }, 60); // lint-ok: 60 ms debounce collapsing a paint burst into one re-walk, the product's own interval
}
function startObserver() {
  if (typeof MutationObserver !== "function") return;
  new MutationObserver((ms) => {
    if (busy) return;
    for (const m of ms) {
      if (m.type === "characterData") {
        if (painted.get(m.target) === m.target.nodeValue) continue; // our own write
        orig.delete(m.target); // genuinely new source text: re-derive from it
        queueWalk(m.target.parentNode);
      } else {
        m.addedNodes.forEach((n) => queueWalk(n.nodeType === 3 ? n.parentNode : n));
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}

async function activate(code) {
  if (!code || code === "en") {
    lang = "en"; dict = {};
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
    walk(document.body);
    document.dispatchEvent(new CustomEvent("zintria:lang", { detail: { lang } }));
    return;
  }
  dict = await loadDict(code);
  lang = code;
  document.documentElement.lang = code;
  document.documentElement.dir = dirs[code] || (code === "ar" ? "rtl" : "ltr");
  walk(document.body);
  // The product's own locale event: renderers that compose strings the
  // catalogue cannot key (dates, counts) re-derive them on this signal.
  document.dispatchEvent(new CustomEvent("zintria:lang", { detail: { lang } }));
}

// Boot: read the saved preference once and paint from it. Fire-and-
// forget by design — first paint is never blocked on the catalogue;
// the walk applies the moment it arrives and the observer covers
// everything painted in between.
export async function initLocale() {
  if (started) return;
  started = true;
  startObserver();
  const saved = await readSavedLang();
  if (saved && saved !== "en" && (!available.length || available.includes(saved))) activate(saved);
}

// The preference can only change in Settings: when navigation leaves
// the Settings screen, re-read it and repaint if it moved. One read
// per departure, event-driven — no polling.
let lastNav = null;
export function noteNavigation(section) {
  const was = lastNav;
  lastNav = section;
  if (was === "settings" && section !== "settings") {
    readSavedLang().then((saved) => {
      if (saved && saved !== lang) activate(saved);
    });
  }
}
