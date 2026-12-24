// api.js — the ONE fetch pipeline (plan §4 unification 4; spec: research/fetch-pipeline.md §5).
// Every server call in the clean build goes through apiFetch() or one of the three named
// sub-pipelines. Nothing else in the clean build calls fetch (the lint enforces it), and
// window.fetch is never re-assigned — the patching mechanism itself is what is being
// eliminated; the ordered semantics of the 8 live wrappers are reproduced here as
// explicit steps. No wrapper in the live code adds auth headers to passing traffic, so
// this pipeline does not either (research §1) — callers pass their headers; authHeaders()
// is the one helper for callers that build them from the session.
//
// Step map (research §5): 1 normalise · 2 no-tenant · 3 demo-tab intercept ·
// 3b demo read interception (Group C, 21 Dec 2026 — demo GETs served from
// demo-data.js, never dispatched) · 3c demo Gia interception (Group C phase 2,
// P2-6 — demo Gia requests answered locally, never dispatched) · 4 share
// injection · 5 offline-queue classify · 6 Gia reroute (request) · 7 held reads ·
// 8 dead-token check · 9 onboarding defer · 10 demo write guard · 11 dispatch ·
// 12 dead-token note + two-step · 13 Gia fallback · 14 interactive retries ·
// 15 offline-queue catch · 16 queue flush · 17 two-step surface.

import { getState, readQueue, writeQueue } from "./state.js";
import { demoResolve } from "./demo-data.js";

const nativeFetch = window.fetch.bind(window);

// ------------------------------------------------------------ UI handlers
// Screen/shell-owned UI the pipeline needs (two-step prompt, child picker, dietary
// confirm, toasts, Gia card). Registered by the shell at boot; until then the safe
// defaults apply (prompts decline, so the original server response is returned —
// exactly what the live code does when its box is dismissed).
const handlers = {
  twoStepCode: async () => false,        // (isSpareAllowed) -> Promise<boolean verified>
  twoStepEnrol: async () => false,       // () -> Promise<boolean enrolled>
  pickChild: async () => "",             // (choices) -> Promise<childId|"">
  confirmDietary: async () => false,     // () -> Promise<boolean saveAnyway>
  toast: () => {},
  giaCard: () => {},                     // (card, headers, prefix) -> void
  giaAfter: null,                        // (data) -> void, optional
  demoTabWrite: null,                    // (url, method, init) -> Promise<Response|null>
};
export function setApiHandlers(partial) { Object.assign(handlers, partial); }

export function authHeaders() {
  const { token, tenantId } = getState();
  const h = {};
  if (token) h.Authorization = "Bearer " + token;
  if (tenantId) h["X-Tenant-Id"] = tenantId;
  return h;
}

// ------------------------------------------------------------ helpers
function jsonResponse(status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}
function urlOf(input) { return typeof input === "string" ? input : (input && input.url) || ""; }
function methodOf(input, init) {
  return String((init && init.method) || (input && input.method) || "GET").toUpperCase();
}
function sentToken(input, init) {
  const read = (h) => {
    if (!h) return null;
    if (typeof h.get === "function") return h.get("Authorization") || h.get("authorization");
    if (Array.isArray(h)) { for (const [k, v] of h) if (String(k).toLowerCase() === "authorization") return v; return null; }
    for (const k of Object.keys(h)) if (k.toLowerCase() === "authorization") return h[k];
    return null;
  };
  const fromInit = init && read(init.headers);
  const fromInput = input && typeof input !== "string" && read(input.headers);
  const auth = fromInit || fromInput || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (m) return m[1];
  try { return sessionStorage.getItem("atlas_token"); } catch { return null; }
}
function demoMode() { try { return sessionStorage.getItem("zintria_try_demo"); } catch { return null; } }
function isDemoSession() { return ["lh", "rt", "cn"].includes(demoMode() || ""); }

// ------------------------------------------------------------ step 7/8/12: secure mechanisms
const heldReads = new Map(); // '<METHOD> <url>' -> status
let heldFingerprint = null;
function stateFingerprint() {
  let dm = ""; try { dm = sessionStorage.getItem("zintria_demo_mode:" + (getState().tenantId || "")) || ""; } catch { /* ignore */ }
  return [getState().token || "", getState().tenantId || "", demoMode() || "", dm, window.location.hash].join("|");
}
function heldCheck(method, url) {
  const fp = stateFingerprint();
  if (fp !== heldFingerprint) { heldReads.clear(); heldFingerprint = fp; }
  if (method !== "GET" && method !== "HEAD") return null;
  const st = heldReads.get(method + " " + url);
  if (!st) return null;
  return jsonResponse(st, { code: st === 404 ? "not_found" : "forbidden", message: "Not requested again until you move to another page or sign in again." });
}
function remember(method, url, status) {
  if ((method === "GET" || method === "HEAD") && (status === 403 || status === 404)) {
    heldReads.set(method + " " + url, status);
  }
}

let authDeadFor = null;      // the latched dead token value
let authDropScheduled = false;
function noteAuthDead(url, status, sentTok) {
  if (status !== 401 || !url.includes("/tenants/")) return;
  if (demoMode()) return; // demo sessions exempt
  let current = null; try { current = sessionStorage.getItem("atlas_token"); } catch { /* ignore */ }
  if (!sentTok || current !== sentTok) return; // a fresher sign-in owns the session now
  authDeadFor = sentTok;
  if (!authDropScheduled) {
    authDropScheduled = true;
    setTimeout(dropDeadSession, 50); // lint-ok: the live 50 ms delay lets in-flight callers receive the first real 401 before the drop (secure.js §3.2b)
  }
}
function dropDeadSession() {
  try { sessionStorage.removeItem("atlas_token"); sessionStorage.removeItem("atlas_tenant"); } catch { /* ignore */ }
  try { history.replaceState(null, "", "#signin"); } catch { window.location.hash = "signin"; }
  window.location.reload();
}

// ------------------------------------------------------------ step 9: onboarding defer
const GATED_DURING_ONBOARDING = /\/(finance|money|late-payments|debt-actions|billing|absence|leave)(\/|$|\?)|\/records\/(staff|vacancy|candidate|contract|onboarding|expense|budget|invoice|payment|funding|training)(\/|$|\?)/;
const GATED_HASHES = new Set(["ws-finance","finance","ws-team","team","ws-leave","leave","ws-hr-approvals","hr_approvals","ws-onboarding","onboarding","ws-users","user_management"]);
function userOpenedGatedScreen() {
  const h = window.location.hash.replace(/^#/, "");
  if (GATED_HASHES.has(h)) return true;
  // The onboarding section is always mounted in the shell; its text only counts
  // when that screen is actually open (not hidden) — otherwise the defer could
  // never engage once the section carries the words staff/hr/money (spec §D R-4).
  const page = document.querySelector("#ws-onboarding, [data-screen='onboarding']");
  return !!(page && !page.hidden && /(finance|staff|hr|money|people)/i.test(page.textContent || ""));
}
function onboardingDeferApplies(url) {
  if (!document.documentElement.hasAttribute("data-ob-hold-gated")) return false;
  if (document.documentElement.getAttribute("data-ob-hold-gated") !== "1") return false;
  if (!GATED_DURING_ONBOARDING.test(url)) return false;
  if (!url.includes("/tenants/")) return false;
  if (url.includes("/two-step")) return false;
  if (url.includes("/onboarding") && !url.includes("/records/onboarding")) return false;
  return !userOpenedGatedScreen();
}
// Live code re-checks on a 250 ms loop (flag F10 — unbounded polling). The clean build
// waits on events only: the gated-loads event, hashchange, and the hold attribute
// clearing (MutationObserver). Semantics preserved — gated calls wait, then proceed.
// Every wake-up RE-CHECKS the hold (live semantics, spec §D R-4): the gated-loads
// event alone does not release a call while the hold is still set.
function waitUntilGatedAllowed() {
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener("zintria-gated-loads", check);
      window.removeEventListener("hashchange", check);
      obs.disconnect();
      resolve();
    };
    const check = () => { if (!document.documentElement.hasAttribute("data-ob-hold-gated") || userOpenedGatedScreen()) done(); };
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ob-hold-gated"] });
    window.addEventListener("zintria-gated-loads", check);
    window.addEventListener("hashchange", check);
    check();
  });
}

// ------------------------------------------------------------ steps 5/15/16: offline queue (oq12, exact)
const QUEUE_RX = /\/tenants\/[0-9a-f-]{36}\/records\/[a-z]+(\/[0-9a-f-]{36})?$/;
function opid() { return "op-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
function headersToObject(h) {
  const out = {};
  if (!h) return out;
  if (typeof h.forEach === "function" && typeof h.get === "function") { h.forEach((v, k) => { out[k] = v; }); return out; }
  if (Array.isArray(h)) { for (const [k, v] of h) out[k] = v; return out; }
  return { ...h };
}
function queueable(method, url, input) {
  if (typeof input !== "string") return false; // Request inputs are never queueable (live behaviour)
  if (method !== "POST" && method !== "PATCH") return false;
  return QUEUE_RX.test(url.split("?")[0]);
}
function fakeOk(item) {
  return jsonResponse(202, { id: item.id, queued: true, offline: true, ...(item.body || {}) });
}
function enqueue(item) {
  const q = readQueue();
  q.push(item);
  writeQueue(q);
}
let flushing = false;
export async function flushQueue() {
  if (flushing) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return; // live oq12 never replays offline
  const next = readQueue().find((i) => i.state === "waiting");
  if (!next) return;
  flushing = true;
  try {
    const headers = { ...next.headers, ...authHeaders(), "Content-Type": "application/json" };
    let r;
    try {
      r = await pipeline(next.url, { method: next.method, headers, body: next.body ? JSON.stringify(next.body) : undefined }, { fromStep: 6 });
    } catch {
      return; // network rejection during flush: item stays waiting, flush ends (live behaviour)
    }
    const q = readQueue();
    const idx = q.findIndex((i) => i.id === next.id);
    if (idx === -1) return;
    if (r.ok) {
      q.splice(idx, 1);
      writeQueue(q);
      const kind = (next.url.match(/\/records\/([a-z]+)/) || [])[1] || "";
      document.dispatchEvent(new CustomEvent("zintria:records-changed", { detail: { kind } }));
    } else if (r.status === 401) {
      return; // stop; item left waiting
    } else {
      let msg = "It could not be saved.";
      try {
        const j = await r.clone().json();
        if (j && j.detail && j.detail.message) msg = j.detail.message;
        else if (j && typeof j.detail === "string" && j.detail) msg = j.detail;
        else if (j && j.message) msg = j.message;
      } catch { /* keep default */ }
      q[idx].state = r.status === 409 ? "conflict" : "problem";
      q[idx].status = r.status;
      q[idx].message = msg;
      writeQueue(q);
    }
  } finally {
    flushing = false;
    if (readQueue().some((i) => i.state === "waiting")) {
      setTimeout(() => { flushQueue(); }, 400); // lint-ok: the live 400 ms continuation between serial queue replays — a work queue draining, not a poll (oq12 §3.6)
    }
  }
}
window.addEventListener("online", () => { flushQueue(); });
window.addEventListener("load", () => { flushQueue(); });
window.addEventListener("hashchange", () => { flushQueue(); });
if (typeof document !== "undefined" && document.readyState === "complete") flushQueue();

// Queue UI operations (oq12 semantics): Try again / Discard.
export function queueRetry(id) {
  const q = readQueue();
  const it = q.find((i) => i.id === id);
  if (!it) return;
  it.state = "waiting"; delete it.status; delete it.message;
  if (it.method === "PATCH" && it.headers) delete it.headers["X-Base-Updated-At"];
  writeQueue(q);
  flushQueue();
}
export function queueDiscard(id) {
  writeQueue(readQueue().filter((i) => i.id !== id));
}
export function queueCounts() {
  const q = readQueue();
  return { waiting: q.filter((i) => i.state === "waiting").length, needsLook: q.filter((i) => i.state === "conflict" || i.state === "problem").length };
}

// ------------------------------------------------------------ step 4: share injection (ds1)
// Single-use by design: the pending share is consumed by the next template save and
// cleared either way — the live global could leak onto an unrelated later save (flag F9).
let pendingShare = null;
export function setPendingShare(share) { pendingShare = share; }

// ------------------------------------------------------------ steps 6/13: Gia reroute (gaagent)
const GIA_ASK_RX = /^(\/tenants\/[^/]+)\/gia\/ask$/;
function giaHistory() { try { return JSON.parse(sessionStorage.getItem("zga_hist") || "[]"); } catch { return []; } }

// ------------------------------------------------------------ step 17/12: two-step (secure)
// Sub-calls run on the guard-only entry (steps 9–11 only — live secure's call()
// uses rawFetch = app guard + native fetch, with NO secure post-processing:
// no dead-token note and no held-read remember run on this route).
let tsStatusCache = null;
let tsAsking = null;
let tsEnrolPromptUsed = false;
let tsQuietUntil = 0;
function enrolLaterKey() { return "zsec_enrol_later:" + (getState().token || ""); }
function enrolLater() {
  if (tsStatusCache && tsStatusCache.not_now) return true;
  try { return !!sessionStorage.getItem(enrolLaterKey()); } catch { return false; }
}
// Live call() (secure.js:31): '/tenants/<tenant>' + path, with the session's
// Authorization + X-Tenant-Id + JSON content type — the tenant prefix and auth
// headers are part of the contract (the tester proved the API 403s without them).
async function tsCall(path, init) {
  const tid = getState().tenantId || "";
  const headers = { ...authHeaders(), "Content-Type": "application/json", ...((init && init.headers) || {}) };
  return fetchGuardOnly("/tenants/" + tid + path, { ...(init || {}), headers });
}
export const TwoStep = {
  async status(force) {
    if (!tsStatusCache || force) {
      const r = await tsCall("/two-step", undefined);
      tsStatusCache = r.ok ? await r.json() : null;
    }
    return tsStatusCache;
  },
  async enrol() { return handlers.twoStepEnrol(); },
  async askForCode() { return handlers.twoStepCode(true); },
  refreshBanner() { /* banner is shell UI; status fetch warms the cache */ return TwoStep.status(true); },
};
async function askTwoStep(code) {
  if (tsAsking) return tsAsking;
  const mine = (async () => {
    try {
      if (code === "two_step_enrol_required") {
        if (enrolLater() || tsEnrolPromptUsed) return false;
        tsEnrolPromptUsed = true;
        const st = await TwoStep.status(true).catch(() => null);
        if (!st || !st.available || !st.show_enrol_prompt || st.enrolled || st.not_now) return false;
        const ok = await handlers.twoStepEnrol();
        if (!ok) {
          try { sessionStorage.setItem(enrolLaterKey(), "1"); } catch { /* ignore */ }
          if (tsStatusCache) tsStatusCache.not_now = true;
          try { await tsCall("/two-step/not-now", { method: "POST" }); } catch { /* persistence is best-effort */ }
        }
        return ok;
      }
      // two_step_code_required
      if (Date.now() < tsQuietUntil) return false;
      const ok = await handlers.twoStepCode(true);
      if (!ok) tsQuietUntil = Date.now() + 60000; // 60 s quiet window after cancel
      return ok;
    } catch { return false; }
  })();
  // Clear the shared-prompt slot when this run settles. This must be attached
  // AFTER the assignment: a run that exits synchronously (quiet window,
  // enrol-later, enrol-once) would otherwise run its finally before the
  // assignment lands and leave tsAsking stuck on a stale resolved promise,
  // silently suppressing every later prompt in the session.
  tsAsking = mine;
  const clearMine = () => { if (tsAsking === mine) tsAsking = null; };
  mine.then(clearMine, clearMine);
  return mine;
}

// ------------------------------------------------------------ the pipeline
// fromStep: internal entries re-enter at a step (research §5 step 0).
//   full apiFetch = 1 · fetchBelowRecords = 6 (Gia step included) · fetchBelowGia = 7 ·
//   flush replays = 6 · fetchGuardOnly = 9 (guard + dispatch ONLY: steps 9–11, no step 12/14).
async function pipeline(input, init, { fromStep = 1, retried = false, twoStepRetried = false, skipInteractive = false, guardOnly = false } = {}) {
  let url = urlOf(input);
  const method = methodOf(input, init);
  // Two clones for a Request input, taken before dispatch: one is consumed by the
  // dispatch, the other stays pristine for the two-step retry (a dispatched Request
  // cannot be re-sent — the first version of this file reused one clone for both).
  const isRequest = !!(input && typeof input !== "string" && typeof input.clone === "function");
  const dispatchInput = isRequest ? input.clone() : input;
  const retryInput = isRequest ? input.clone() : input;
  const sentTok = sentToken(input, init);
  let workInit = init;
  let queueItem = null;
  let giaMark = null;

  if (fromStep === 1 && isDemoSession() && (method === "GET" || method === "HEAD")) {
    // Step 1b — demo read interception, BEFORE the no-tenant short-circuit
    // (GAP-CLOSING B1 root-cause fix, 23 Dec 2026). A demo session opened
    // from the try-demo entry has NO signed-in tenant: tenantId is null, so
    // every screen builds "/tenants/null/…" URLs and step 2 below answered
    // {items: []} for all of them — demoResolve (step 3b) was never reached
    // and every page rendered empty despite a fully populated demo-data.js.
    // In a demo session the demo resolver is therefore consulted FIRST,
    // for tenant URLs, bare content paths and /auth/me + /help/articles
    // (demoResolve returns null for anything it does not own, and the
    // pipeline then continues exactly as before).
    const demoResponse = demoResolve(demoMode(), url);
    if (demoResponse) return demoResponse;
  }
  if (fromStep <= 2) {
    // Step 2 — no-tenant short-circuit (ob8)
    if (/^(https?:\/\/[^/]+)?\/tenants\/(undefined|null)?\//.test(url)) {
      return method === "GET"
        ? jsonResponse(200, { items: [], signed_out: true })
        : jsonResponse(401, { code: "no_tenant", message: "Please sign in first." });
    }
  }
  if (fromStep <= 3) {
    // Step 3 — Little-Horizons demo-tab write intercept (ob8), via the demo module's handler
    if (demoMode() === "lh" && method !== "GET" && method !== "HEAD" && handlers.demoTabWrite) {
      try {
        const r = await handlers.demoTabWrite(url, method, workInit);
        if (r) return r;
      } catch { /* any error falls through (live behaviour) */ }
    }
  }
  if (fromStep <= 3) {
    // Step 3b — demo read interception (fix programme Group C, spec item 3;
    // research/phase3-gates-g2g4-skeptic-results-2026-12-21.md §5). While a
    // demo session is active, every GET/HEAD content read against a tenant is
    // answered from the active demo's seeded dataset (demo-data.js) and is
    // NEVER dispatched to the network with the user's token/tenant — real→demo
    // isolation is a property of this pipeline, not of each screen. This step
    // REPLACES the old flag-only read path (spec item 12): there is no longer
    // any code path in which demo mode dispatches a content read to the user's
    // tenant. Shell/identity reads (demoResolve returns null for them) pass
    // through untouched, as do all non-tenant reads. Full-pipeline entries
    // only (fromStep 1): the captured sub-pipelines reproduce live's routes,
    // whose callers are writes/two-step/Gia sub-calls, not content reads.
    if (fromStep === 1 && isDemoSession() && (method === "GET" || method === "HEAD")) {
      const demoResponse = demoResolve(demoMode(), url);
      if (demoResponse) return demoResponse;
    }
  }
  if (fromStep <= 6) {
    // Step 3c — demo Gia interception (fix programme Group C phase 2, P2-6;
    // tester-proven flank, phase-1 test report §5). The step-10 write guard
    // EXEMPTS Gia ask/agent verbatim, so without this step a Gia request in a
    // demo session is dispatched to the REAL tenant's server Gia, which reads
    // the real workspace server-side — on Tenant A it answered nothing only
    // because Gia is off there. This step extends step 3b's principle to the
    // Gia POST paths: while a demo session is active, every non-GET request
    // to a tenant /gia/ path (ask, agent incl. /stream and /confirm, hear,
    // voice confirm) is answered LOCALLY and NEVER dispatched. The ONE
    // behaviour (builder's choice, recorded in the phase-2 report): Gia
    // paints the demo view's honest refusal — the step-10 guard message,
    // verbatim — because server Gia has no access to the demo dataset and
    // answering "from the dataset" for some questions would invent the rest;
    // a partial, sometimes-invented Gia is worse than an honest refusal.
    // The step-3/step-10 guard code below is byte-unchanged by this step.
    // GET /gia/prefs is NOT intercepted: it is a named CONFIG exemption in
    // demo-data.js (the caller's own prefs, no workspace records).
    if (isDemoSession() && method !== "GET" && method !== "HEAD" &&
        /\/tenants\/[^/]+\/gia\//.test(url)) {
      return jsonResponse(200, {
        ok: false, code: "demo_view",
        reply: "This is the demo view, so nothing is saved. Choose Leave demo to work on your own business.",
        message: "This is the demo view, so nothing is saved. Choose Leave demo to work on your own business.",
      });
    }
  }
  if (fromStep <= 4) {
    // Step 4 — share injection (ds1), before queueing so queued copies carry the fields
    if (pendingShare && method === "POST" && /\/records\/template(\?|$)/.test(url) && workInit && typeof workInit.body === "string") {
      const share = pendingShare; pendingShare = null;
      try {
        const body = JSON.parse(workInit.body);
        if (share.people && share.people.length) body.share_people = share.people;
        if (share.roles && share.roles.length) body.share_roles = share.roles;
        workInit = { ...workInit, body: JSON.stringify(body) };
      } catch { /* continue with the request unchanged */ }
    }
  }
  if (fromStep <= 5) {
    // Step 5 — offline-queue classification and pre-check (oq12)
    if (queueable(method, url, input)) {
      const headers = headersToObject(workInit && workInit.headers);
      if (method === "POST" && !Object.keys(headers).some((k) => k.toLowerCase() === "x-client-op")) headers["X-Client-Op"] = opid();
      let parsedBody = null;
      try { parsedBody = workInit && workInit.body ? JSON.parse(workInit.body) : null; } catch { parsedBody = null; }
      queueItem = { id: headers["X-Client-Op"] || opid(), url, method, headers, body: parsedBody, at: new Date().toISOString(), state: "waiting" };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        enqueue(queueItem);
        handlers.toast("Saved on this device. It will send when you are back online.");
        return fakeOk(queueItem);
      }
      workInit = { ...(workInit || {}), headers };
    }
  }
  if (fromStep <= 6) {
    // Step 6 — Gia reroute, request half (gaagent)
    const m = GIA_ASK_RX.exec(typeof input === "string" ? input : "");
    if (m && workInit && method === "POST") {
      try {
        const body = JSON.parse(workInit.body || "{}");
        const stored = giaHistory();
        // Live injects the stored history whenever it is longer than the caller's —
        // a caller that sends no history field at all gets the stored history too
        // (spec §D R-2); a missing field is a caller history of length 0.
        const callerHistory = Array.isArray(body.history) ? body.history : [];
        if (callerHistory.length < stored.length) body.history = stored.slice(-12);
        giaMark = { prefix: m[1], origUrl: url, origInit: workInit, sentBody: body };
        url = m[1] + "/gia/agent";
        workInit = { ...workInit, body: JSON.stringify(body) };
      } catch { /* unparseable body — no reroute */ }
    }
  }
  if (fromStep <= 7) {
    // Step 7 — held reads (secure)
    const held = heldCheck(method, url);
    if (held) return held;
  }
  if (fromStep <= 8) {
    // Step 8 — dead-token check (secure)
    if (authDeadFor && getState().token === authDeadFor && url.includes("/tenants/")) {
      return jsonResponse(401, { code: "signed_out", message: "Your sign-in has expired. Please sign in again." });
    }
  }
  if (fromStep <= 9) {
    // Step 9 — onboarding defer (secure)
    if (onboardingDeferApplies(url)) await waitUntilGatedAllowed();
  }
  if (fromStep <= 10) {
    // Step 10 — try-demo write guard (app.js:1863-1868, exemption tests verbatim:
    // /auth/, read-aloud, /support-bot/, voice sessions, Gia ask/agent incl.
    // /stream and /confirm with query strings allowed)
    if (isDemoSession() && method !== "GET" && method !== "HEAD") {
      const voiceOk = /\/voice\/sessions(\/|$)/.test(url) || /\/gia\/(ask|agent)(\/stream|\/confirm)?(\?|$)/.test(url);
      const exempt = /\/auth\//.test(url) || /read-aloud/.test(url) || /\/support-bot\//.test(url) || voiceOk;
      if (!exempt) {
        return jsonResponse(403, { code: "demo_view", message: "This is the demo view, so nothing is saved. Choose Leave demo to work on your own business." });
      }
    }
  }

  // Step 11 — dispatch (rejections propagate to step 15 / the caller)
  let response;
  try {
    response = await nativeFetch(typeof input === "string" ? url : dispatchInput, workInit);
  } catch (err) {
    // Step 13 (rejection half) — Gia fallback to the original /gia/ask
    if (giaMark) {
      return pipeline(giaMark.origUrl, giaMark.origInit, { fromStep: 7, retried });
    }
    // Step 15 — offline-queue catch
    if (queueItem) {
      enqueue(queueItem);
      handlers.toast("No signal. Saved on this device and will send when you are back online.");
      return fakeOk(queueItem);
    }
    throw err;
  }

  // Guard-only route (fetchGuardOnly): live secure's call() is guard + native
  // ONLY (steps 9–11). Step 12 (dead-token note + held-read remember + two-step),
  // step 13 and step 14 must NOT run here — a sub-call 401 must not latch the
  // dead-token state and a sub-call 403/404 GET must not pollute heldReads.
  if (guardOnly) return response;

  // Step 12 — dead-token note + two-step (secure post-processing). The two-step
  // retry re-enters at step 9 (defer + demo guard + dispatch, as live's captured
  // chain did) with twoStepRetried set, so it can never prompt twice.
  response = await securePost(response, {
    url, method, sentTok, twoStepRetried,
    redispatch: () => pipeline(retryInput, workInit, { fromStep: 9, twoStepRetried: true, retried: true }),
  });

  // Step 13 — Gia fallback / history (gaagent response half)
  if (giaMark) {
    if (!response.ok) {
      return pipeline(giaMark.origUrl, giaMark.origInit, { fromStep: 7, retried });
    }
    try {
      const d = await response.clone().json();
      if (d && d.ok) {
        // Live history shape (zd2-gaagent.js:77): {role, content} entries, kept to the last 12.
        const hist = giaHistory();
        hist.push({ role: "user", content: giaMark.sentBody.message || "" }, { role: "assistant", content: d.reply || "" });
        try { sessionStorage.setItem("zga_hist", JSON.stringify(hist.slice(-12))); } catch { /* ignore */ }
        if (handlers.giaAfter) {
          setTimeout(() => handlers.giaAfter(d), 80); // lint-ok: live Gia post-answer hook timing (80 ms) — a UI follow-up, not a data repaint (gaagent §3.3)
        }
      }
      // Live renders a card whenever the agent reply carries one — it is not
      // gated on d.ok (spec §D R-3). A reply may carry a PLURAL d.cards list
      // (live renders the extras via zGaMoreCards): EVERY card is scheduled,
      // in order — dropping the extras is a silent partial render.
      if (d && (d.card || (Array.isArray(d.cards) && d.cards.length))) {
        const hdrs = giaMark.origInit && giaMark.origInit.headers;
        const cards = [];
        if (d.card) cards.push(d.card);
        if (Array.isArray(d.cards)) for (const c of d.cards) if (c) cards.push(c);
        cards.forEach((card, i) => {
          setTimeout(() => handlers.giaCard(card, hdrs, giaMark.prefix), 60 + i * 10); // lint-ok: live Gia card render timing (60 ms) — a UI follow-up, not a data repaint (gaagent §3.3)
        });
      }
    } catch { /* parse failure: pass the response up unchanged */ }
    return response;
  }

  // Step 14 — interactive retries (rl5 child picker, then nu10 dietary confirm).
  // Strictly one-shot, as live: a request already retried once never re-enters
  // either prompt (the retried flag rides every retry dispatch below).
  if (!skipInteractive && !retried && typeof input === "string" && (method === "POST" || method === "PATCH") && workInit && typeof workInit.body === "string") {
    if (response.status === 409 && /\/tenants\/[^/]+\/records\/[a-z_]+(\/[0-9a-f-]{36})?(\?|$)/i.test(url)) {
      try {
        const j = await response.clone().json();
        const detail = (j && j.detail) || j || {};
        if (detail.code === "ambiguous_child" && Array.isArray(detail.choices) && detail.choices.length) {
          const chosen = await handlers.pickChild(detail.choices);
          if (chosen) {
            const body = JSON.parse(workInit.body);
            body.child_id = chosen;
            return pipeline(url, { ...workInit, body: JSON.stringify(body) }, { fromStep: 7, retried: true });
          }
        }
      } catch { /* fall through with the original 409 */ }
    }
    if (response.status === 422 && /\/records\/meal(\/|$)/.test(url)) {
      try {
        const j = await response.clone().json();
        const detail = (j && j.detail) || j || {};
        if (detail.code === "dietary" && await handlers.confirmDietary()) {
          const body = JSON.parse(workInit.body);
          body.alternatives_noted = true;
          return pipeline(url, { ...workInit, body: JSON.stringify(body) }, { fromStep: 7, retried: true });
        }
      } catch { /* fall through with the original 422 */ }
    }
  }

  return response;
}

// Step 12 implementation — noteAuthDead + held-read remember + two-step interception.
async function securePost(response, { url, method, sentTok, twoStepRetried = false, redispatch = null }) {
  noteAuthDead(url, response.status, sentTok);
  const isTenants = url.includes("/tenants/");
  const isTwoStep = url.includes("/two-step");
  if (response.status !== 403 || !isTenants || isTwoStep || twoStepRetried) {
    remember(method, url, response.status);
    return response;
  }
  let code = null;
  try {
    const j = await response.clone().json();
    code = (j && (j.code || (j.detail && j.detail.code))) || null;
  } catch { /* not JSON — treated as any other 403 */ }
  if (code !== "two_step_code_required" && code !== "two_step_enrol_required") {
    remember(method, url, response.status);
    return response;
  }
  const ok = await askTwoStep(code).catch(() => false);
  if (!ok || !redispatch) {
    remember(method, url, response.status);
    return response;
  }
  // Exactly one retry, via the pristine pre-dispatch clone through steps 9–11;
  // its own step-12 pass has twoStepRetried set, so no second prompt can occur.
  return redispatch();
}

// ------------------------------------------------------------ public entries (step 0)
// The three sub-pipeline entries reproduce live's captured-reference routes
// (research/fetch-pipeline.md §5 step 0; skeptic Correction 8):
//  - fetchBelowGia = gaagent's captured chain (secure + guard): skips steps 2–6,
//    and step 14 (rl5/nu10 sit ABOVE gaagent in the live stack).
//  - fetchBelowRecords = rl5's captured chain: it passes THROUGH gaagent, so the
//    Gia step (6) IS included; steps 2–5 are skipped, as is step 14 (rl5's own
//    post-processing cannot prompt itself).
//  - fetchGuardOnly = secure's captured call() route (rawFetch = guard + native
//    fetch ONLY): steps 9–11 — no step 12 (dead-token note / held-read remember /
//    two-step), no step 14 interactive retries.
export function apiFetch(input, init) { return pipeline(input, init, { fromStep: 1 }); }
export function fetchBelowGia(input, init) { return pipeline(input, init, { fromStep: 7, skipInteractive: true }); }
export function fetchBelowRecords(input, init) { return pipeline(input, init, { fromStep: 6, skipInteractive: true }); }
export function fetchGuardOnly(input, init) { return pipeline(input, init, { fromStep: 9, skipInteractive: true, guardOnly: true }); }
export default apiFetch;
