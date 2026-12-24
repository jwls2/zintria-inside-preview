// state.js — the ONE state store (plan §3) and the ONE View As / role system (plan §4
// unification 2; spec: research/viewas-spec.md Part 2). Every genuinely shared value
// lives here, one writer per value. Screens read state; they never assign shared
// state themselves, and nothing repaints on a timer from outside its owner (B2).
//
// Storage compatibility (ruling A19; inventory: research/storage-keys.md — 94 keys):
// the clean build keeps the existing key names and formats, so a customer's device
// carries over. This module owns the session/role/queue/demo keys now; each screen
// wave folds its own keys in through state.rawGet/rawSet — never a new name.

import { navigate, goHome, currentSection, resolveSection, setNavigationGate, HOME } from "./router.js";
import { activeDemo } from "./domain.js";

// ---------------------------------------------------------------- store core
const listeners = new Set();
const state = {
  // session
  token: null,          // bearer token (sessionStorage 'atlas_token')
  tenantId: null,       // sessionStorage 'atlas_tenant'
  myUserId: null,       // the signed-in user's id — memory ONLY, never a
                        // storage key. The access token is opaque (it
                        // carries no identity), so this is loaded from
                        // GET /auth/me, the session's own identity record
                        // (ensureMyUserId below). Null = identity not
                        // proven: consumers must fail CLOSED.
  // role system (see RoleView below)
  realRole: null,       // from GET /permissions/me — set once per sign-in, NEVER by View As
  mayViewAs: false,     // from GET /view-as (403 latches false for the session)
  solo: false,          // from GET /members (active count <= 1); demos exempt
  viewedRole: null,     // the ONLY role the display layer uses; persisted as 'atlas_role'.
                        // null means NO role choice exists yet (BL-1): applyRole paints
                        // the fail-closed staff role from the null, and setRealRole makes
                        // the viewed role follow the server's real role when it arrives.
  viewedRoleChosen: false, // true once a role choice EXISTS: a saved 'atlas_role' was
                        // loaded, or setViewedRole ran. A chosen role wins over the
                        // arriving real role; an unchosen one never blocks it.
  grants: {},           // server grants cache ('atlas_role_grants')
  bizRoles: [],         // tenant-defined roles, installed atomically
  tenantHidden: [],     // tenant config hidden_sections (live bizFilterSections input), canonical spellings
  customAccess: {},     // server custom-access map (live Z_CUSTOM_ACCESS) — office_manager 'custom'
  seesSalaries: null,   // server-fed; null = use role default until the server value lands
  // product context
  pack: null,           // business-type pack key
  demoDismissed: [],    // per-USER dismissed demo codes (spec item 10) — the
                        // server record (GET /auth/me demo_dismissed_companies)
                        // is the truth; this is its mirror, written ONLY by
                        // setDemoDismissed below and loaded at boot.
  dirtyScreens: new Set(), // screens to re-derive on next open (spec §2.3 step 9)
};

export function getState() { return Object.freeze({ ...state, dirtyScreens: new Set(state.dirtyScreens) }); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// Role-applied notification: applyRole() is the ONE role-apply pass — it paints
// the shell rail synchronously itself, and on completion it notifies subscribers
// with ("roleApplied", eff) so any screen's role-dependent chrome repaints in
// the SAME turn, from the SAME single trigger. Screens subscribe here (never a
// timer, never a screen-local workaround); later waves' screens use this too.
function notifyRoleApplied(eff) { for (const fn of listeners) fn("roleApplied", eff); }
function set(key, value) {
  if (state[key] === value) return;
  state[key] = value;
  for (const fn of listeners) fn(key, value);
}

// ---------------------------------------------------------------- raw storage
// The only place storage keys are named for the foundation-owned set.
const LS = { role: "atlas_role", grants: "atlas_role_grants", queue: "zintria_offline_queue_v2", legacyOutbox: "atlas_offline_outbox_v1", demoDismissed: "zintria_demo_dismissed" };
const SS = { token: "atlas_token", tenant: "atlas_tenant", wsIdentity: "atlas_ws_identity" };
export function rawGet(store, key) { try { return (store === "session" ? sessionStorage : localStorage).getItem(key); } catch { return null; } }
export function rawSet(store, key, value) { try { (store === "session" ? sessionStorage : localStorage).setItem(key, value); } catch { /* storage full/blocked — state stays in memory */ } }
export function rawRemove(store, key) { try { (store === "session" ? sessionStorage : localStorage).removeItem(key); } catch { /* ignore */ } }

// ---------------------------------------------------------------- session
export function setSession(token, tenantId) {
  if (token !== state.token) { set("myUserId", null); identityPromise = null; }
  if (token) rawSet("session", SS.token, token); else rawRemove("session", SS.token);
  if (tenantId) rawSet("session", SS.tenant, tenantId); else rawRemove("session", SS.tenant);
  set("token", token); set("tenantId", tenantId);
}
// ---------------------------------------------------------------- identity
// The ONE writer of myUserId. The value comes only from GET /auth/me (the
// backend's own session-identity record: it returns the principal's
// user_id for the presented token) — never from a storage key: the old
// 'atlas_user' key was never written by any sign-in in this tree, and a
// stale local copy could also survive sign-out and govern the next
// session. ensureMyUserId(loader) runs the caller's api.js load at most
// once per session until it lands; a failure leaves myUserId null
// (unproven) and a later arrival may try again.
export function setMyUserId(id) { set("myUserId", id ? String(id) : null); }
let identityPromise = null;
export function ensureMyUserId(loader) {
  if (state.myUserId) return Promise.resolve(state.myUserId);
  if (!identityPromise) {
    identityPromise = Promise.resolve()
      .then(loader)
      .then((id) => { identityPromise = null; if (id) setMyUserId(id); return state.myUserId; })
      .catch(() => { identityPromise = null; return null; });
  }
  return identityPromise;
}
export function loadSession() {
  set("token", rawGet("session", SS.token));
  set("tenantId", rawGet("session", SS.tenant));
  return { token: state.token, tenantId: state.tenantId };
}
// ---------------------------------------------------------------- workspace identity cache
// The shell switcher's painted identity (workspace name + sub-label),
// cached in sessionStorage so a returning session paints the REAL name
// at first paint instead of a placeholder — the comparison build does
// the same (its sessionStorage workspace-name key). Written ONLY by
// app.js's identity load, from the server's own dashboard payload, and
// keyed by tenant so a cached paint can never name another workspace;
// the server refresh follows at every boot and overwrites it. Cleared
// with the rest of session storage on sign-out.
export function loadWorkspaceCache() {
  try {
    const j = JSON.parse(rawGet("session", SS.wsIdentity) || "null");
    if (j && j.name) return { tenantId: j.tenantId || null, name: String(j.name), sub: j.sub ? String(j.sub) : "" };
  } catch { /* a corrupt cache is no cache */ }
  return null;
}
export function saveWorkspaceCache(tenantId, name, sub) {
  if (!name) return;
  rawSet("session", SS.wsIdentity, JSON.stringify({ tenantId: tenantId || null, name: String(name), sub: sub ? String(sub) : "" }));
}
export function signOut() {
  // Live behaviour (zd2-sec.js / zd2-rl1.js): sign-out clears session storage.
  try { sessionStorage.clear(); } catch { /* ignore */ }
  set("token", null); set("tenantId", null); set("realRole", null);
  set("myUserId", null); identityPromise = null;
  // Wave 3 Package 0 (§8.1): a View As choice must not survive sign-out —
  // neither in memory nor on the device. Reset to the BL-1 "no choice
  // exists" state and remove the persisted key (setViewedRole is its only
  // writer; signOut is its only remover). Callers own the repaint, as
  // with the rest of this function — no applyRole() call here.
  set("viewedRole", null); set("viewedRoleChosen", false);
  rawRemove("local", LS.role);
  // A dismissal cache must not survive sign-out on a shared device (design
  // §2.2): the next user's list comes from their own /auth/me at boot.
  set("demoDismissed", Object.freeze([]));
  rawRemove("local", LS.demoDismissed);
}

// ---------------------------------------------------------------- demo dismissals (spec item 10)
// The ONE writer of the dismissal mirror. Values are validated to the three
// ruled demo codes; the server record is written by the shell/Settings
// callers through /auth/demo-dismiss + /auth/demo-restore BEFORE this mirror
// is updated, so the mirror never paints a dismissal the server refused.
const DEMO_CODES = Object.freeze(["lh", "rt", "cn"]);
export function setDemoDismissed(list) {
  const clean = Object.freeze([...new Set((list || []).filter((c) => DEMO_CODES.includes(c)))]);
  set("demoDismissed", clean);
  rawSet("local", LS.demoDismissed, JSON.stringify(clean));
}
export function loadDemoDismissed() {
  try { setDemoDismissed(JSON.parse(rawGet("local", LS.demoDismissed) || "[]")); }
  catch { set("demoDismissed", Object.freeze([])); }
  return state.demoDismissed;
}

// ---------------------------------------------------------------- offline queues (compat, A19)
// oq12 queue entries keep their exact shape; api.js owns flushing. state.js owns the
// first-load compat: the LEGACY outbox (offline.js 'atlas_offline_outbox_v1', a second
// queue with a different shape and no live enqueuer) is drained into the oq12 queue on
// first load so a customer's device never loses a saved write at the swap (flag F13 in
// research/fetch-pipeline.md is designed out: there is only one queue from now on).
export function readQueue() {
  try { return JSON.parse(rawGet("local", LS.queue) || "[]"); } catch { return []; }
}
export function writeQueue(entries) { rawSet("local", LS.queue, JSON.stringify(entries)); }
export function firstLoadCompat() {
  // D10 (G1 residual, phase3-gate-noleak §5): remove-only legacy keys the
  // old tree only ever deleted — the clean build neither reads nor uses
  // them, so first load removes them.
  rawRemove("local", "atlas_custom_access");
  rawRemove("local", "zintria_cookie_note");
  let migrated = 0;
  const legacyRaw = rawGet("local", LS.legacyOutbox);
  if (legacyRaw) {
    try {
      const legacy = JSON.parse(legacyRaw);
      const items = Array.isArray(legacy) ? legacy : (legacy.items || []);
      if (items.length) {
        const q = readQueue();
        for (const it of items) {
          q.push({
            id: it.id || ("op-legacy-" + (it.createdAt || Date.now())),
            url: it.url, method: it.method || "POST",
            headers: it.headers || {}, body: it.payload ?? null,
            at: it.createdAt ? new Date(it.createdAt).toISOString() : new Date().toISOString(),
            state: "waiting",
          });
          migrated++;
        }
        writeQueue(q);
      }
    } catch { /* unreadable legacy outbox — leave the key untouched rather than destroy data */ }
    if (migrated || !legacyRaw) rawRemove("local", LS.legacyOutbox);
  }
  return { migrated };
}

// ================================================================ RoleView
// The single role system (spec Part 2). Section lists start from ROLE_VIEWS at
// build 7094f71 with names converted ONCE to the router's canonical spellings
// (documents->docs, hr_approvals->hr-approvals, user_management->users) — one
// naming system everywhere. Deliberate rulings recorded:
//  - HR gets NO docs section: ROLE_VIEWS (the section system grants were built
//    against) wins over the rail regex table VIEWAS_RULES (spec §2.1).
//  - Unknown role keys fail CLOSED to 'staff' (spec §2.1 — reverses app.js's
//    ceo fallback deliberately; a display layer must fail closed).
//  - 'children' is the nursery pack's section key: Wave 4 resolved it — the
//    router has #ws-children (label "Nursery") and canOpen pack-gates it.
//  - Executive Assistant added 24 Dec 2026 (Julie's ruling): the comparison
//    build's full role set carries executive_assistant (canAccess /
//    TEAM_ROLE_OPTIONS) and ours had none. Its sections map their EA row
//    onto our keys: inbox->messages, documents->docs, clients->clients,
//    reports flag on; finance / approvals / team / settings / users off.
//    Money follows our comparable no-money role (admin): money:false and a
//    NO_MONEY_ROLES entry. 'leave' is included — it is the self-service
//    leave page even Staff carries; an EA is not more restricted than
//    Staff on their own leave.
//  - 'clients' joins EVERY built-in role's list in the same change: it was
//    previously in no list at all (ungated — open to every role). Listing
//    it only in EA's row would have gated Client portfolio away from all
//    other roles. Listing it everywhere keeps every existing role's
//    access exactly as it was; tenant-defined (biz) roles now need
//    'clients' in their server-supplied section list to open it.

const ROLES = Object.freeze({
  owner:          { label: "Owner",          sections: ["reminders","urgent","approvals","messages","blocked","meetings","docs","finance","team","onboarding","hr-approvals","children","settings","users","clients"], reports: true,  money: true,  safeguarding: true,  ownerAdmin: true },
  ceo:            { label: "CEO",            sections: ["reminders","urgent","approvals","messages","blocked","meetings","docs","finance","team","onboarding","hr-approvals","children","settings","users","leave","clients"], reports: true, money: true, safeguarding: true, ownerAdmin: true },
  office_manager: { label: "Office Manager", sections: ["urgent","blocked","meetings","docs","team","finance","settings","users","children","clients"], reports: true, money: true, safeguarding: false, ownerAdmin: false },
  hr:             { label: "HR",             sections: ["team","messages","blocked","reminders","onboarding","hr-approvals","finance","children","clients"], reports: false, money: true, safeguarding: false, ownerAdmin: false },
  finance:        { label: "Finance",        sections: ["reminders","blocked","finance","docs","clients"], reports: true, money: true, safeguarding: false, ownerAdmin: false },
  admin:          { label: "Administrator",  sections: ["reminders","meetings","docs","messages","clients"], reports: false, money: false, safeguarding: false, ownerAdmin: false },
  executive_assistant: { label: "Executive Assistant", sections: ["reminders","messages","meetings","docs","clients","onboarding","leave"], reports: true, money: false, safeguarding: false, ownerAdmin: false },
  staff:          { label: "Staff",          sections: ["reminders","messages","leave","children","clients"], reports: false, money: false, safeguarding: false, ownerAdmin: false },
  kitchen:        { label: "Kitchen",        sections: ["reminders", "children", "clients"], reports: false, money: false, safeguarding: false, ownerAdmin: false, kidsOnly: true },
  parent:         { label: "Parent",         sections: ["children", "clients"], reports: false, money: false, safeguarding: false, ownerAdmin: false, kidsOnly: true },
});
const ROLE_ALIASES = Object.freeze({
  manager: "office_manager", general_manager: "office_manager",
  nursery_assistant: "staff", practitioner: "staff", operator: "staff", room_lead: "staff",
  cook: "kitchen", chef: "kitchen",
  accounts: "finance", bookkeeper: "finance", finance_manager: "finance",
  ea: "executive_assistant", // the server's own short code (ob8 role_map: "ea" -> "executive_assistant")
});
const NO_MONEY_ROLES = Object.freeze({ admin: 1, staff: 1, kitchen: 1, executive_assistant: 1 }); // app.js Z_NO_MONEY_ROLES
const SALARY_DEFAULT_ROLES = Object.freeze({ ceo: 1, owner: 1, hr: 1 });  // zSalApplyView default

const bizRoleMap = new Map(); // key -> role def, installed atomically by installBizRoles

export function normaliseRoleKey(key) {
  const k = String(key || "").trim();
  return ROLE_ALIASES[k] || k;
}
function roleDef(key) { return ROLES[key] || bizRoleMap.get(key) || null; }

// Section spellings arriving from the server (biz config, biz roles, hidden lists)
// use live spellings; convert once, here, through the router's one spelling table.
function canonicalSection(s) { return resolveSection(s) || s; }

// effectiveRole — the one derivation. The five hard-coded corrections from app.js's
// effectiveRole, re-expressed as named rules (spec §2.1):
//  R-OM-APPROVALS: Office Manager gets 'approvals' only when the owner granted it.
//  R-ADMIN-ONBOARDING: admin never gets 'onboarding' (strip after grants merge).
//  R-FORCED-LEAVE: ceo/owner/hr/office_manager always have 'leave'.
//  R-NO-MONEY: admin/staff/kitchen lose 'finance' unless granted it.
//  R-STAFF-STRIP: staff loses approvals/hr-approvals/urgent unless granted approvals.
export function effectiveRole(key) {
  const raw = normaliseRoleKey(key);
  const base = roleDef(raw);
  const k = base ? raw : "staff"; // I-7: one fail-closed fallback, everywhere
  const def = base || ROLES.staff;
  const extra = (k === "ceo" || k === "owner") ? [] : (state.grants[k] || []);
  let sections = Array.from(new Set([...(def.sections || []), ...extra.filter((s) => s !== "reports")]));
  if (k === "office_manager" && !extra.includes("approvals")) sections = sections.filter((s) => s !== "approvals"); // R-OM-APPROVALS
  if (k === "admin") sections = sections.filter((s) => s !== "onboarding");                                          // R-ADMIN-ONBOARDING
  if (["ceo", "owner", "hr", "office_manager"].includes(k) && !sections.includes("leave")) sections.push("leave");     // R-FORCED-LEAVE
  if (NO_MONEY_ROLES[k] && !extra.includes("finance")) sections = sections.filter((s) => s !== "finance");              // R-NO-MONEY
  if (k === "staff" && !extra.includes("approvals")) sections = sections.filter((s) => !["approvals", "hr-approvals", "urgent"].includes(s)); // R-STAFF-STRIP
  // bizFilterSections (live app.js:11104): the tenant's own hidden_sections are
  // removed from every role's effective list — applied last, as live does.
  if (state.tenantHidden.length) sections = sections.filter((s) => !state.tenantHidden.includes(s));
  return Object.freeze({
    key: k, label: def.label,
    sections: Object.freeze(sections),
    reports: !!def.reports || extra.includes("reports"),
    money: !!def.money, safeguarding: !!def.safeguarding, ownerAdmin: !!def.ownerAdmin,
    kidsOnly: !!def.kidsOnly, granted: Object.freeze(extra.slice()),
    // live effectiveRole's 'custom' (app.js:3053): custom-access items, office_manager only.
    custom: Object.freeze(k === "office_manager" ? (state.customAccess[k] || []).slice() : []),
  });
}

// displayRoleKey — the ONE derivation of the role the display layer
// paints for: a chosen View As wins, then the signed-in real role, then
// the no-role fallback. The fallback is "staff" (fail-closed) EXCEPT
// while a demo session is active: the demo viewer is the prospective
// owner — that is the demo's purpose, and the reference demo's own
// default (its preferences start at Owner). A demo session has no
// signed-in role (loadRealRole returns early without a token, and every
// demo read is answered locally from the seeded sample dataset by
// api.js), so the staff fallback hid Finance, Meetings, Documents,
// Reports, Onboarding, Approvals, Settings and Team from the demo rail
// and Julie hit a demo with no Finance tab (24 Dec 2026). No real-
// workspace path is weakened: a signed-in session's real role is loaded
// from /permissions/me before this fallback can matter, a chosen View
// As still wins inside a demo, and the paint stays fail-closed
// everywhere else.
export function displayRoleKey() {
  return state.viewedRole || state.realRole || (activeDemo() ? "owner" : "staff");
}

export function setTenantHidden(list) {  set("tenantHidden", (list || []).map(canonicalSection));
  applyRole();
}
export function setCustomAccess(map) {
  set("customAccess", map || {});
  applyRole();
}
export function setPack(pack) { set("pack", pack || null); }

// Sections that appear in NO role's list are ungated (research: scout/
// travel/zs46 have no role key and skip role gating on live) — canOpen must not
// bounce them home. Only genuinely gated sections are role-checked.
function gatedSections() {
  const out = new Set();
  for (const def of Object.values(ROLES)) for (const s of def.sections) out.add(s);
  for (const def of bizRoleMap.values()) for (const s of def.sections || []) out.add(s);
  return out;
}
export function canOpen(section) {
  // Wave 7 fix round (correction 9 — cold deep-link): while the role is
  // UNPROVEN (no real role loaded yet, no saved View As choice), a
  // navigation arrival must not be judged on the fail-closed staff
  // default. At boot that default rewrote a cold #ws-settings deep link
  // to #ws-myday before /permissions/me could answer — reproduced 3/3 in
  // Chromium against an owner whose final role IS owner. The staff PAINT
  // stays fail-closed; only the gate verdict waits. When the real role
  // lands, setRealRole → applyRole reconciles again with the truth, and
  // a genuinely denied section bounces then.
  // DEMO EXCEPTION (24 Dec 2026, Julie's find — Workstream 5): the
  // leniency below exists for the signed-in boot race, where a real
  // role IS coming. In a demo session no real role ever arrives, so
  // "unproven" never resolves — the leniency let a staff-level demo
  // view click My Day's £596 outstanding-invoices figure straight into
  // Finance admin while the rail hid Finance. In a demo the display
  // role (displayRoleKey: the owner view, or a chosen View As) is the
  // settled truth, so arrivals are judged on it, exactly as the paint
  // is. The signed-in boot protection is untouched (no demo is active
  // there).
  if (section !== HOME && section !== "myday" &&
      state.realRole === null && !state.viewedRoleChosen && !activeDemo()) return true;
  const eff = effectiveRole(displayRoleKey());
  if (section === "reports") return eff.reports;
  // Wave 4 (P0-3): the Nursery section exists only on a kids pack — the
  // pack condition composes WITH the role condition, never instead of it.
  if (section === "children") {
    // Phase 2 (P2-3): while the lh demo is active, the DEMO's pack is the
    // pack that counts — the Nursery screen is the demo's principal screen
    // and must open from the rail on any tenant (closes F-G2G4-3). Outside
    // a demo, the tenant-pack rule below is unchanged.
    const demo = activeDemo();
    return eff.sections.includes("children") &&
      (state.pack === "nursery" || state.pack === "childcare" || (demo && demo.pack === "nursery"));
  }
  // FIDELITY REBUILD: zs46 is now Trade records (theirs, renderRecords) — a
  // universal page. The NURSERY boxes inside it are gated in nursery.js
  // paintTools (nursery demo / nursery pack only); the route itself is open.
  if (section === HOME || section === "myday") return true;
  if (!gatedSections().has(section)) return true; // ungated section — no role key owns it
  return eff.sections.includes(section);
}

// The router learns its navigation gate from here (Wave 2 fix round,
// tester F1): state.js registers canOpen with the router at load, so
// navigate()/hashchange/boot arrivals are gated in the foundations
// without a circular import (the router never imports this module).
setNavigationGate(canOpen);

// The single write path for the viewed role (spec §2.3). No debounce, no timer,
// no drop guard (I-2, I-9): the whole paint completes in this synchronous turn.
export function setViewedRole(key) {
  const norm = normaliseRoleKey(key);
  const k = roleDef(norm) ? norm : "staff";
  set("viewedRole", k);
  set("viewedRoleChosen", true);
  rawSet("local", LS.role, k); // the ONLY write of 'atlas_role' in the clean build (I-1)
  applyRole();
}

export function loadViewedRole() {
  const saved = rawGet("local", LS.role);
  if (!saved) {
    // No saved View As choice exists: viewedRole stays null — the "no choice
    // yet" state (BL-1). The old code committed the fail-closed staff default
    // here, and setRealRole could then never replace it, so a fresh sign-in
    // painted staff forever even for an owner. From null, applyRole still
    // paints staff (fail-closed) until the real role arrives and is followed.
    return state.viewedRole;
  }
  // A saved value exists — a deliberate View As choice (or a corrupt one).
  // It wins over the arriving real role. An unknown value fails closed: it
  // resolves to the real role if that is already known, otherwise staff —
  // the unknown string itself never grants anything.
  const norm = normaliseRoleKey(saved);
  set("viewedRole", roleDef(norm) ? norm : displayRoleKey());
  set("viewedRoleChosen", true);
  return state.viewedRole;
}

export function setRealRole(role, { mayViewAs = false, solo = false } = {}) {
  const norm = normaliseRoleKey(role);
  set("realRole", norm || null);
  set("mayViewAs", !!mayViewAs);
  set("solo", !!solo);
  if (!state.viewedRoleChosen) {
    // No role choice exists yet: the viewed role follows the real role.
    // An unknown/unloadable real role leaves viewedRole null, from which
    // applyRole paints the fail-closed staff role. Following the real role
    // never writes 'atlas_role' — setViewedRole is its only writer (I-1).
    set("viewedRole", roleDef(norm) ? norm : null);
  }
}
export function setGrants(grants) {
  set("grants", grants || {});
  rawSet("local", LS.grants, JSON.stringify(state.grants));
  applyRole();
}
export function loadGrants() {
  try { set("grants", JSON.parse(rawGet("local", LS.grants) || "{}")); } catch { set("grants", {}); }
  return state.grants;
}
export function setSeesSalaries(v) { set("seesSalaries", v); applyRole(); }
// installBizRoles — a faithful port of live bizInstallRoles (app.js:11133):
// keys colliding with a built-in are skipped; 'reports' is stripped from the
// section list and carried as the reports flag; section spellings are converted
// to canonical; nursery-named roles stay off a non-kids desk (live zNurseryRoleName
// + kidsOn — here: unless the tenant pack is a kids pack).
const NURSERY_ROLE_NAME = /nursery|childcare|room.?lead|\bkitchen\b|practitioner|ofsted/i;
export function installBizRoles(defs) {
  bizRoleMap.clear();
  const kidsPack = state.pack === "nursery" || state.pack === "childcare";
  for (const r of defs || []) {
    if (!r || !r.key || ROLES[r.key]) continue;
    if (!kidsPack && NURSERY_ROLE_NAME.test(String(r.label || "") + " " + String(r.key || ""))) continue;
    const raw = (r.sections || []).map(canonicalSection);
    bizRoleMap.set(r.key, {
      label: r.label || r.key,
      sections: raw.filter((s) => s !== "reports"),
      reports: raw.includes("reports"),
      money: false, safeguarding: false, ownerAdmin: false, biz: true,
    });
  }
  set("bizRoles", Object.freeze(Array.from(bizRoleMap.values())));
  applyRole(); // exactly one apply (spec §2.1)
}
export function roleOptions() {
  // FIDELITY REBUILD 22 Dec: pack gating (leak-diagnosis 1a) — nursery kidsOnly
  // roles ship only inside a nursery/childcare pack or the nursery demo.
  const nurseryOk = state.pack === "nursery" || state.pack === "childcare" || (typeof activeDemo === "function" && activeDemo()?.pack === "nursery");
  const base = Object.entries(ROLES).filter(([, d]) => nurseryOk || !d.kidsOnly).map(([key, d]) => ({ key, label: d.label }));
  const biz = Array.from(bizRoleMap.entries()).map(([key, d]) => ({ key, label: d.label }));
  return [...base, ...biz];
}

// apply() — one synchronous pass (spec §2.3 steps 1–10). This module is the only
// writer of body[data-atlas-role] in the clean build (I-1).
export function applyRole() {
  if (typeof document === "undefined") return null;
  const eff = effectiveRole(displayRoleKey());
  const body = document.body;
  body.setAttribute("data-atlas-role", eff.key);
  body.classList.toggle("z-no-money", !eff.sections.includes("finance"));
  body.classList.toggle("z-no-children", !eff.sections.includes("children"));
  const seesSalaries = state.seesSalaries !== null ? state.seesSalaries : !!SALARY_DEFAULT_ROLES[eff.key];
  body.classList.toggle("z-no-salaries", !seesSalaries);

  document.querySelectorAll("[data-role-section]").forEach((el) => {
    const s = el.getAttribute("data-role-section");
    el.classList.toggle("is-role-hidden", !eff.sections.includes(s));
    el.toggleAttribute("hidden", !eff.sections.includes(s));
  });
  document.querySelectorAll("[data-role-jump]").forEach((el) => {
    const s = el.getAttribute("data-role-jump");
    el.toggleAttribute("hidden", !eff.sections.includes(s));
  });
  // Role-nav pass: sections whose visibility is a role FLAG, not a role's
  // section list (reports: eff.reports; pricing: hidden for admin). Any
  // future data-role-nav section adds its role condition HERE.
  // (Wave 2 fix round, skeptic correction 1: when this pass toggled from
  // eff.reports alone, removeMenuItem("reports") hid the My Day menu
  // entry but left the rail button visible — F-TW1-1 reborn.)
  // (Remediation 22 Dec 2026, skeptic Check 5 / R4: the menu-removal
  // state this pass once composed with was provably inert — no
  // writer remained after the My Day menu card's deletion — and has been
  // deleted with both of its reads; visibility here is the role flag alone.)
  document.querySelectorAll("[data-role-nav]").forEach((el) => {
    const nav = el.getAttribute("data-role-nav");
    const s = el.getAttribute("data-section") || nav;
    let roleHidden;
    if (nav === "reports") roleHidden = !eff.reports;
    else if (nav === "pricing") roleHidden = eff.key === "admin";
    else roleHidden = false;
    el.toggleAttribute("hidden", roleHidden);
  });

  // Rail pass (spec §2.3 step 5): a rail item is visible iff its declared section
  // is permitted under eff; ungated sections (no role key) always show.
  const gated = gatedSections();
  document.querySelectorAll("#shell-rail [data-section], #shell-rail-bottom [data-section]").forEach((el) => {
    // Rail items carrying data-role-nav (reports) are NOT judged by this
    // generic pass: reports is in no role's sections list, so the
    // gated-sections test would show it to everyone — its visibility is
    // controlled by the role-nav pass above (Wave 2 spec §B.2), so the
    // skip here exempts the item from the section-list test only.
    if (el.getAttribute("data-role-nav")) return;
    const s = el.getAttribute("data-section");
    // Wave 4 (P0-3): the Nursery rail item is pack-gated on top of the
    // role composition — hidden unless the tenant pack is a kids
    // pack (the same test installBizRoles uses).
    const demoNow = activeDemo();
    const packHidden = s === "children" && state.pack !== "nursery" && state.pack !== "childcare" &&
      !(demoNow && demoNow.pack === "nursery"); // P2-3: lh demo presents its own pack rail
    const visible = !packHidden &&
      (s === HOME || !gated.has(s) || eff.sections.includes(s));
    el.toggleAttribute("hidden", !visible);
  });

  // Banner — visible on EVERY screen while previewing (spec §2.5 honesty device).
  const banner = document.getElementById("role-banner");
  if (banner) {
    const previewing = state.realRole && state.viewedRole && state.viewedRole !== state.realRole;
    banner.hidden = !previewing;
    if (previewing) banner.textContent = "Viewing as " + eff.label;
  }
  const picker = document.getElementById("role-select");
  if (picker) picker.value = eff.key;

  // Route reconciliation — through the router only (A6/A7): a denied current
  // screen lands home exactly once; a permitted screen is left entirely alone.
  const cur = currentSection();
  const bouncedHome =
    (cur !== HOME && !canOpen(cur)) || (cur === "reports" && !eff.reports);
  if (bouncedHome) goHome();

  if (!bouncedHome) {
    // Non-current screens are marked dirty and re-derive on arrival (A8) — a switch
    // never paints a screen the user is not looking at. (Unchanged by the
    // notification below: a bounced apply still marks nothing, exactly as the
    // old early returns did; the CURRENT screen is never dirty-marked — it is
    // repainted through the notification instead, which is what fixes a role
    // switch made while the user is sitting on that screen.)
    document.querySelectorAll("[data-screen]").forEach((el) => {
      const s = el.getAttribute("data-screen");
      if (s !== cur) state.dirtyScreens.add(s);
    });
  }
  // Notify AFTER reconciliation, so a subscriber that reads currentSection()
  // sees the screen actually shown (e.g. My Day after a bounce home).
  notifyRoleApplied(eff);
  return eff;
}

export function consumeDirty(screen) {
  const was = state.dirtyScreens.has(screen);
  state.dirtyScreens.delete(screen);
  return was;
}

// Records-changed dirty marking (follow-up fix, 23 Dec 2026): a records
// change (e.g. an approval decided on the Approvals page, which dispatches
// zintria:records-changed) marks every NON-current screen dirty, exactly
// as applyRole's A8 pass does, so a screen that only re-derives when dirty
// (My Day) drops the changed rows on arrival instead of painting its stale
// copy. The current screen is never marked — it hears the event itself.
// Event-driven only; no polling.
if (typeof document !== "undefined") {
  document.addEventListener("zintria:records-changed", () => {
    const cur = currentSection();
    document.querySelectorAll("[data-screen]").forEach((el) => {
      const s = el.getAttribute("data-screen");
      if (s && s !== cur) state.dirtyScreens.add(s);
    });
  });
}

// Picker eligibility (spec §2.2): renders iff mayViewAs && !solo.
export function pickerVisible() { return !!state.mayViewAs && !state.solo; }
