// router.js — the ONE router. Consolidation plan §3/§4 (unification 3), rulings A20, B8, A8, A13, A1/A2.
//
// Canonical table is DATA in this file (research: clean-build/research/router-table.md/.json,
// extracted from zd2-md3.js WS_CANON + app.js canonicalWorkspaceSectionId at build 7094f71 —
// the two live copies agree; this is now the only copy).
// - One canonical spelling per section; the 6 legacy aliases resolve here and nowhere else.
// - Bare legacy hashes that live code lets fall through to My Day (team/files/myday/workspace/attention
//   without the ws- form) keep doing exactly that: unknown spellings resolve to home.
// - The router renders ONLY the target section (A8) and the address always names the screen shown (A7).
// - Back is an explicit target stack owned here — never browser-history guessing (A2).

export const SECTIONS = Object.freeze([
  { canonical: "reminders",   anchor: "#ws-reminders",   aliases: [] },
  { canonical: "approvals",   anchor: "#ws-approvals",   aliases: [] },
  { canonical: "messages",    anchor: "#ws-messages",    aliases: [] },
  { canonical: "meetings",    anchor: "#ws-meetings",    aliases: [] },
  { canonical: "docs",        anchor: "#ws-docs",        aliases: ["documents", "ws-documents"] },
  { canonical: "reports",     anchor: "#ws-reports",     aliases: [] },
  { canonical: "finance",     anchor: "#ws-finance",     aliases: [] },
  { canonical: "team",        anchor: "#ws-team",        aliases: [] },
  { canonical: "settings",    anchor: "#ws-settings",    aliases: [] },
  { canonical: "onboarding",  anchor: "#ws-onboarding",  aliases: [] },
  { canonical: "travel",      anchor: "#ws-travel",      aliases: [] },
  { canonical: "zs46",        anchor: "#ws-zs46",        aliases: [] },
  { canonical: "connections", anchor: "#ws-connections", aliases: [] },
  { canonical: "support",     anchor: "#ws-support",     aliases: [] },
  { canonical: "contacts",    anchor: "#ws-contacts",    aliases: [] },
  { canonical: "clients",     anchor: "#ws-clients",     aliases: [] },
  { canonical: "calendar",    anchor: "#ws-calendar",    aliases: [] },
  { canonical: "delegation",  anchor: "#ws-delegation",  aliases: [] },
  { canonical: "activity",    anchor: "#ws-activity",    aliases: [] },
  { canonical: "billing",     anchor: "#ws-billing",     aliases: [] },
  { canonical: "gia",         anchor: "#ws-gia",         aliases: [] },
  { canonical: "marketing",   anchor: "#ws-marketing",   aliases: [] },
  // Scout restored 24 Dec 2026 on Julie's ruling ("Put the Scout page
  // back too") — a deliberate exception to the copy-theirs round-10
  // removal, like the Travel search restoration. The screen, its rail
  // icon and its label were never deleted; only this route entry, the
  // rail item and the My Day card were.
  { canonical: "scout",       anchor: "#ws-scout",       aliases: [] },
  // Head-Office (Group) View, 24 Dec 2026: canonical section `group`.
  // In NO role's section list (state.js ROLES) on purpose — the server
  // (GET /auth/group) is the gate, exactly as SPEC §3.2 settles.
  { canonical: "group",       anchor: "#ws-group",       aliases: [] },
  // Help (item 31): in the rail and reachable from Support.
  { canonical: "help",        anchor: "#ws-help",        aliases: [] },
]);

export const HOME = "myday"; // My Day is the home screen; it is not a #ws-* section.

// Section labels live with the section table (ONE source): the shell rail,
// the Back pill and the My Day menu all read labels from here — no second
// label/section list exists anywhere else in the build.
export const SECTION_LABELS = Object.freeze({
  myday: "My Day", reminders: "Tasks", urgent: "Urgent", approvals: "Approvals",
  messages: "Inbox", blocked: "Blocked", meetings: "Meetings", docs: "Documents",
  finance: "Finance", scout: "Scout", team: "Team & roles", settings: "Settings", reports: "Reports",
  users: "People & access", "hr-approvals": "HR approvals", onboarding: "Onboarding & workspaces",
  leave: "Leave", travel: "Travel", zs46: "Trade records",
  children: "Nursery", connections: "Connections", support: "Support",
  contacts: "Contacts", clients: "Client portfolio", calendar: "Calendar",
  delegation: "Delegation & cover", activity: "Activity history", billing: "Plans & billing",
  gia: "Gia", marketing: "Launch & Growth", help: "Help",
  group: "Head office", // static rail/back-pill label; the page H1 carries the owner's group name
});
export function labelFor(canonical) { return SECTION_LABELS[canonical] || canonical; }

// --- Navigation gate (foundations, Wave 2 fix round — tester finding F1). ---
// The role system lives in state.js, and state.js already imports this
// router, so the router cannot import canOpen back (a cycle). Instead the
// gate arrives by REGISTRATION — the same pattern api.js uses for its UI
// handlers: state.js registers its canOpen() at load, and every arrival
// path below consults it. With no gate registered (router-only test
// graphs) navigation is ungated, exactly as before.
let navigationGate = null;
export function setNavigationGate(fn) { navigationGate = typeof fn === "function" ? fn : null; }
function gateAllows(canonical) { return !navigationGate || navigationGate(canonical); }

const byName = new Map();
for (const s of SECTIONS) {
  byName.set(s.canonical, s.canonical);
  for (const a of s.aliases) byName.set(a, s.canonical);
}

// Resolve a CODE spelling (canonical name, alias, or ws- form) to a canonical section.
// Used by in-app callers (rail, screens) that already speak canonical names.
export function resolveSection(spelling) {
  if (!spelling) return HOME;
  let s = String(spelling).trim().toLowerCase();
  if (s.startsWith("#")) s = s.slice(1);
  if (s === "" || s === "myday" || s === "home") return HOME;
  if (byName.has(s)) return byName.get(s);
  if (s.startsWith("ws-") && byName.has(s.slice(3))) return byName.get(s.slice(3));
  return null;
}

// Resolve a URL HASH exactly as the live baseline does: only the #ws- forms and the
// ruled aliases land on a section; bare legacy spellings (team, files, workspace,
// attention) fall through to My Day — that is what customers get today (router research
// flags), and the clean build does not silently invent friendlier routing.
export function resolveHash(hash) {
  if (!hash) return HOME;
  let s = String(hash).trim().toLowerCase();
  if (s.startsWith("#")) s = s.slice(1);
  if (s === "") return HOME;
  if (s.startsWith("ws-")) {
    const rest = s.slice(3);
    // #ws-myday is the address anchorFor(HOME) itself writes: it must
    // resolve on hashchange arrivals too (browser Back/Forward into My
    // Day), not only at boot. (Restyle fix, 20 Dec 2026 — Julie's
    // current-section clarity standard: every arrival path must land.)
    if (rest === "myday" || rest === "home") return HOME;
    if (byName.has(rest)) return byName.get(rest);
    if (byName.has(s)) return byName.get(s);
    return null;
  }
  if (byName.has(s) && SECTIONS.some((x) => x.aliases.includes(s))) return byName.get(s);
  return null; // bare/unknown spelling — boot falls back to HOME, matching live fall-through
}

export function anchorFor(canonical) {
  if (canonical === HOME) return "#ws-myday";
  const s = SECTIONS.find((x) => x.canonical === canonical);
  return s ? s.anchor : "#ws-myday";
}

// --- Navigation state: an explicit stack so Back always lands where its label says (A2). ---
const stack = [];
let current = HOME;
const listeners = new Set();

export function currentSection() { return current; }
export function onNavigate(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// --- Navigation intent (My Day restyle fix round, C1 — 20 Dec 2026). ---
// A control that summarises a SUBSET of a section's records (a donut
// segment, its legend row) must land on that subset, not the whole pile:
// navigate() accepts an intent { filter, label, scope } which is stored against
// the resolved target and CONSUMED by the destination screen on arrival
// (consumeNavIntent) — the same one-shot pattern as state.consumeDirty.
// Any arrival that carries no intent (rail, Back, hashchange, a plain
// navigate) clears a pending intent for that target, so a filtered view
// can never leak into a later ordinary arrival.
let navIntent = null; // { section, filter, label, scope } | null
export function consumeNavIntent(section) {
  if (navIntent && navIntent.section === section) {
    const intent = navIntent;
    navIntent = null;
    return intent;
  }
  return null;
}
export function peekNavIntent(section) {
  return navIntent && navIntent.section === section ? navIntent : null;
}

function emit() {
  for (const fn of listeners) fn(current);
}

// Show exactly one screen: the target section, or My Day. Every other mount is hidden (A8).
function paint(canonical) {
  const mounts = document.querySelectorAll("[data-screen]");
  mounts.forEach((el) => {
    el.hidden = el.getAttribute("data-screen") !== canonical;
  });
}

export function navigate(spelling, { replace = false, intent = null } = {}) {
  const target = resolveSection(spelling) ?? HOME;
  // Intent (C1): stored against the RESOLVED target before emit(), so the
  // destination's onNavigate handler consumes it on this very arrival. A
  // navigate without intent clears any pending intent — ordinary arrivals
  // are always unfiltered.
  navIntent = intent && target !== HOME ? { section: target, filter: intent.filter || null, label: intent.label || null, scope: intent.scope || null } : null;
  // Gated arrival (tester F1): aliases resolve BEFORE the gate
  // (resolveSection above), so an alias of a gated section is judged as
  // its canonical section. A denied arrival bounces home exactly as
  // applyRole()'s route reconciliation does — goHome() clears the Back
  // stack, so the stack never names a screen the user was bounced away
  // from and backTarget() after a bounce is HOME (TRC-049 stays beaten).
  // Ungated sections pass the gate for every role (canOpen's own rule).
  if (target !== HOME && !gateAllows(target)) return goHome();
  if (!replace && current !== target) stack.push(current);
  current = target;
  const anchor = anchorFor(target);
  if (window.location.hash !== anchor) {
    history.pushState(null, "", anchor);
  }
  paint(target);
  emit();
  return target;
}

// Back: pops the explicit stack. The label is rendered from backTarget() so the words
// and the destination can never disagree (A1/A2).
export function backTarget() {
  return stack.length ? stack[stack.length - 1] : HOME;
}
// Whether Back has anywhere to go at all: backTarget() alone cannot say
// (an empty stack also reports HOME), and the shell Back pill must never
// sit on a page dead — it paints only when this is true.
export function hasBackTarget() {
  return stack.length > 0;
}
export function goBack() {
  navIntent = null; // Back is an ordinary arrival — never a filtered one (C1)
  const target = stack.length ? stack.pop() : HOME;
  // Back is an arrival too: a stack entry a role change has since denied
  // must not land — bounce home with the stack cleared, as above.
  if (target !== HOME && !gateAllows(target)) {
    stack.length = 0;
    return navigate(HOME, { replace: true });
  }
  current = target;
  const anchor = anchorFor(target);
  if (window.location.hash !== anchor) history.pushState(null, "", anchor);
  paint(target);
  emit();
  return target;
}

// Going Home via the rail rewrites the address to home (A13) — no stale #ws-settings.
export function goHome() {
  stack.length = 0;
  return navigate(HOME, { replace: true });
}

export function bootRouter() {
  const fromHash = resolveHash(window.location.hash);
  current = fromHash ?? HOME;
  if (fromHash === null && window.location.hash) {
    history.replaceState(null, "", anchorFor(HOME));
  }
  // A gated deep link is gated at boot as on every other arrival: the
  // address is rewritten home so it names the screen actually shown (A7).
  if (current !== HOME && !gateAllows(current)) {
    current = HOME;
    history.replaceState(null, "", anchorFor(HOME));
  }
  // Round-11 geometry fix (load-time auto-scroll): the #ws-* hash IS
  // the id of the section element it names, so once paint() unhides
  // that section the browser performs its native fragment scroll to
  // it — landing at scrollY = section top (152px) minus
  // scroll-padding-top (84px) = 68px on EVERY fresh load, dragging
  // the sticky demo banner down over the H1 (the reference build's
  // routes name no element, so it never scrolls). The fragment is
  // therefore held out of the address while the boot paint happens
  // and restored with replaceState (which never scrolls) once the
  // load completes; a short guard also resets any late fragment
  // scroll until the user scrolls for themselves.
  const bootAnchor = anchorFor(current);
  const holdFragment = window.location.hash.replace(/^#/, "").startsWith("ws-");
  if (holdFragment) {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  paint(current);
  if (holdFragment) {
    let userScrolled = false;
    const noteUserScroll = () => { userScrolled = true; };
    window.addEventListener("wheel", noteUserScroll, { passive: true });
    window.addEventListener("touchstart", noteUserScroll, { passive: true });
    const restoreAnchor = () => {
      history.replaceState(null, "", bootAnchor);
      if (!userScrolled) window.scrollTo(0, 0);
      window.removeEventListener("wheel", noteUserScroll);
      window.removeEventListener("touchstart", noteUserScroll);
    };
    if (document.readyState === "complete") restoreAnchor();
    else window.addEventListener("load", restoreAnchor, { once: true });
    setTimeout(() => { if (!userScrolled && window.location.hash !== bootAnchor) restoreAnchor(); else if (!userScrolled) window.scrollTo(0, 0); }, 1200);
  }
  window.addEventListener("hashchange", () => {
    const t = resolveHash(window.location.hash);
    // Round-9/10 fidelity fix: a #ws- hash that names no section (the
    // removed children/users routes, the round-10 removed urgent/blocked/
    // hr-approvals/leave routes, or any unknown ws- spelling) falls
    // back to My Day, exactly as the reference build falls back for
    // routes it does not have. Non-ws hashes (e.g. #signin) are untouched.
    // (Scout was in that removed list until 24 Dec 2026, when Julie
    // ruled it back — it is a live route again, in SECTIONS above.)
    if (!t && window.location.hash.replace(/^#/, "").startsWith("ws-")) { goHome(); return; }
    if (t && t !== current) {
      navIntent = null; // address-driven arrivals carry no segment intent (C1)
      // Gated hash arrival (tester F1): bounce home via goHome() — the
      // denied section is never pushed onto the Back stack and the stack
      // is cleared, exactly as a navigate() bounce behaves.
      if (!gateAllows(t)) { goHome(); return; }
      stack.push(current);
      current = t;
      paint(t);
      emit();
      // Round-11: same native fragment scroll as at boot — an
      // address-driven arrival names the section's own id, so the
      // browser would scroll it under the sticky banner; an arrival
      // lands at the top of its page, as the reference's does.
      window.scrollTo(0, 0);
    }
  });
  return current;
}
