// app.js — shell & boot. The ONLY entry point. Plan §3: shell owns the page skeleton,
// the one navigation, the one overlay manager, and boot behaviour (folded from the old
// inline boot scripts — zboot veil, signed-in gating — written once, here).
// Screens register themselves with the shell; the shell never reaches into a screen.

import { SECTIONS, HOME, labelFor, anchorFor, bootRouter, navigate, goBack, goHome, backTarget, hasBackTarget, currentSection, onNavigate } from "./router.js";
import { loadSession, firstLoadCompat, loadGrants, loadViewedRole, applyRole, getState, setSession, setRealRole, setViewedRole, setPack, roleOptions, pickerVisible, subscribe, setDemoDismissed, loadDemoDismissed, loadWorkspaceCache, saveWorkspaceCache } from "./state.js";
import { flushQueue, apiFetch, authHeaders } from "./api.js";
import { mountMyDay } from "./myday.js";
import { mountFinance } from "./finance.js";
import { mountReminders } from "./reminders.js";
import { mountDocuments } from "./documents.js";
import { mountReports } from "./reports.js";
import { mountTeam } from "./team.js";
import { mountUsers } from "./users.js";
import { mountLeave } from "./leave.js";
import { mountHrApprovals } from "./hr-approvals.js";
import { mountNursery, mountRecordsTools } from "./nursery.js";
import { initGia, syncVoiceControls } from "./gia.js";
import { mountTravel } from "./travel.js";
import { mountMeetings } from "./meetings.js";
import { mountMessages } from "./messages.js";
import { mountSettings, mountSetup } from "./setup.js";
import { mountConnections } from "./connections.js";
import { mountSupport } from "./support.js";
import { mountApprovals } from "./approvals.js";
import { mountContacts, mountClients, mountCalendar, mountDelegation, mountActivity, mountBilling, mountGiaPage } from "./gap-pages.js";
import { mountMarketing } from "./marketing.js";
import { mountScout } from "./scout.js";
import { mountGroup } from "./group.js";
import { mountHelp } from "./help.js";
import { mountNoticed } from "./noticed.js";
import { mountBillingBanner } from "./billing-banner.js";
import { initAppearance } from "./appearance.js";
import { mountUrgent, mountBlocked } from "./subviews.js";
import { signOut } from "./state.js";
import { DEMOS, activeDemo, enterDemo, exitDemoMode } from "./domain.js";
import { demoShellCounts, demoDataset, demoApprovalDecisions } from "./demo-data.js";
import { initLocale, noteNavigation, t as tr } from "./i18n.js";

const SCREENS = new Map(); // canonical -> { mount(el) }
export function registerScreen(canonical, mount) {
  SCREENS.set(canonical, mount);
}

// --- Left panel navigation (SHELL REBUILD, 20 Dec 2026 — Julie's
// failed-gate ruling: the frame follows the comparison build's inside
// exactly: sections listed DOWN a fixed left panel, grouped/labelled as
// the spec groups them where our section set allows, in the router's
// existing section order — no section is re-ordered to fit a group).
// Icons are painted by CSS from data-icon (attr()), never as text nodes:
// a nav button's textContent stays exactly its section label, which the
// proven harnesses assert. The active treatment is the spec's: gold-tint
// gradient + inset 2px gold left bar + gold icon, driven by the SAME
// aria-current="page" paintCurrent() has always set. ---
// Panel order (Amendment 2, Julie's screenshots, 20 Dec 2026): the
// WORKSPACE group follows the DEMO's order for the sections that
// correspond to ours — My Day, Inbox→Messages, Contacts→Team,
// Calendar→Meetings, Tasks→Reminders, Documents, Travel, Finance,
// Trade records→Records tools, Reports. (Gia has no section in our
// product — she is the shell FAB/panel; Client portfolio does not
// exist and is NOT created.) Our sections with no demo counterpart
// follow in the same visual language, in router relative order, in
// SETUP / GROWTH / SETTINGS & HELP groups — every placement is listed
// as a mapping deviation in the results. NOTE: this panel order is
// deliberately NOT the router's SECTIONS order; L1-01's rail-order
// assertion is the one harness expectation this ruling supersedes.
// C2 (SHELL FIX ROUND, 20 Dec 2026): Connections and Support DO have
// demo counterparts — in the demo's workspace.html both sit in the
// WORKSPACE nav immediately after Reports — so they were moved there
// from Setup / Settings & help, and L1-01 was rewritten in the same
// round to hard-code this ruled order (Amendment 2 as its source).
const NAV_GROUPS = Object.freeze([
  { label: "Workspace", sections: ["myday", "gia", "messages", "contacts", "clients", "calendar", "reminders", "meetings", "docs", "travel", "finance", "zs46", "reports", "connections", "support", "help"] },
  { label: "Setup", sections: ["onboarding", "delegation", "activity"] },
  { label: "Growth", sections: ["marketing", "approvals", "scout"] },
  { label: "", sections: ["settings", "team", "billing"] },
]);
// Icons lifted from the repo's workspace.html nav (its own glyph per
// route) for corresponding sections; ours-only sections take a glyph
// in the same set style (listed as mapping deviations in the results).
const NAV_ICONS = Object.freeze({
  gia: "✧", group: "⌂",
  contacts: "♧", clients: "▣", calendar: "▦", delegation: "⇄", activity: "◷", marketing: "✦", billing: "▣",
  myday: "◈", messages: "✉", team: "♙", meetings: "◷", reminders: "☷",
  docs: "▤", travel: "↗", finance: "£", zs46: "◇", reports: "▥",
  onboarding: "✧", users: "♙", "hr-approvals": "▣", leave: "◐",
  children: "✿", connections: "⌁", approvals: "☑",
  urgent: "!", blocked: "⊘", scout: "◎", settings: "⚙", support: "✚",
});

// GAP-CLOSING B1 (item C): rail badges are painted from the active demo's
// own dataset counts (demo-data.js demoShellCounts) — My Day nav-count =
// open tasks, Inbox dot = unread messages waiting, Approvals pill =
// pending approvals. In a real workspace no demo counts exist, so no
// badges are painted (never an invented number).
function paintRailBadges() {
  const rail = document.getElementById("shell-rail");
  if (!rail) return;
  const d = activeDemo();
  const counts = d ? demoShellCounts(d.code) : null;
  for (const b of document.querySelectorAll("#shell-rail button[data-section], #shell-rail-bottom button[data-section]")) {
    for (const old of b.querySelectorAll(".nav-count, .nav-dot, .approval-pill")) old.remove();
    if (!counts) continue;
    const add = (cls, text) => { const s = document.createElement("span"); s.className = cls; if (text != null) s.textContent = text; b.appendChild(s); };
    if (b.dataset.section === "myday" && counts.openTasks) add("nav-count", String(counts.openTasks));
    if (b.dataset.section === "messages" && counts.unread) add("nav-dot", null);
    if (b.dataset.section === "approvals" && counts.approvals) add("approval-pill", String(counts.approvals));
  }
  // Notification dot in the topbar follows the same counts.
  const dot = document.querySelector(".notification-button i");
  if (dot) dot.hidden = !(counts && (counts.approvals || counts.unread));
}

function renderRail() {
  const rail = document.getElementById("shell-rail");
  rail.textContent = "";
  const bottomRail = document.getElementById("shell-rail-bottom");
  if (bottomRail) bottomRail.textContent = "";
  const mk = (canonical, target) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nav-item";
    b.textContent = tr(labelFor(canonical));
    b.dataset.section = canonical;
    b.dataset.icon = NAV_ICONS[canonical] || "·";
    // Reports is gated by the eff.reports flag, not by any role's section
    // list: applyRole()'s [data-role-nav="reports"] pass owns its visibility.
    if (canonical === "reports") b.dataset.roleNav = "reports";
    b.addEventListener("click", () => { navigate(canonical); });
    target.appendChild(b);
  };
  NAV_GROUPS.forEach((g, gi) => {
    // The last group (Settings / Team & roles / Plans & billing) lives in
    // the bottom-anchored .shell-panel-foot cluster, immediately after
    // #shell-connection-mini — exactly where the comparison build's
    // .sidebar-bottom puts them (workspace.html lines 55-61).
    const isBottomGroup = gi === NAV_GROUPS.length - 1 && bottomRail;
    const target = isBottomGroup ? bottomRail : rail;
    if (g.label) {
      const lab = document.createElement("div");
      lab.className = "side-label";
      lab.textContent = tr(g.label);
      target.appendChild(lab);
    }
    for (const canonical of g.sections) mk(canonical, target);
  });
  paintRailBadges();
}



// --- Shell Back pill (Julie's ruling, 24 Dec 2026: "theres no back
// button on any of the pages"). ONE pill, shell-owned, at the top of
// #shell-main above every page's heading. It rides the router's own
// explicit stack — the label is rendered from backTarget() so the
// words and the destination can never disagree, the click is the
// router's goBack() (which re-checks the role gate on arrival, so Back
// can never land on a page the current role cannot open), and the
// pill paints only while the stack has somewhere to go: on a cold
// landing it is absent, never a dead control. The reference build has
// no page Back button — this is a deliberate, ruled exception.
function paintBackPill() {
  const pill = document.getElementById("shell-back");
  if (!pill) return;
  if (!hasBackTarget()) { pill.hidden = true; pill.style.display = "none"; return; }
  pill.textContent = "← Back to " + labelFor(backTarget());
  pill.hidden = false;
  pill.style.display = "";
}

function paintCurrent() {
  const cur = currentSection();
  // OVERLAY FIX 23 Dec 2026 (confirmed faults #14/#15/#16): overlays and
  // page modals are shell/body-level, so a dialog opened on one page
  // (e.g. the Control Panel dialog from Launch & Growth) stayed in front
  // of every page visited afterwards — Settings, Team & roles and Plans
  // & billing were all found hidden behind it. Presentation only:
  // navigating now closes every open overlay/modal, so each page
  // renders clean, exactly as the comparison build presents its pages.
  while (closeTopOverlay()) { /* drain the stack */ }
  document.querySelectorAll(".b2-modal-backdrop").forEach((n) => n.remove());
  document.querySelectorAll("#shell-rail button, #shell-rail-bottom button").forEach((b) => {
    if (b.dataset.section === cur) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  // Topbar breadcrumb: the third agreeing current-section signal (panel
  // active treatment + breadcrumb + the screen's own heading).
  const crumb = document.getElementById("shell-crumb-section");
  if (crumb) crumb.textContent = tr(labelFor(cur));
  // Content measure (D-C16 global ruling, Wave 7 consistency pass):
  // the demo's 1500px / 31px 34px 45px measure is the #shell-main base
  // rule for every screen; nursery views alone keep the shell measure
  // as built (1100px / 16px, VT-23 closed on that basis).
  const main = document.getElementById("shell-main");
  if (main) main.classList.toggle("nursery-measure", cur === "children");
  closePanelOnPhone();
  const el = document.querySelector(`[data-screen="${cur}"]`);
  const screen = SCREENS.get(cur);
  if (el && screen && !el.dataset.mounted) {
    el.dataset.mounted = "1";
    screen.mount(el);
  }
}

// --- The ONE overlay manager (plan §4: cv9 + safe1 + cl1 unified). Escape closes only the top layer (B9). ---
const overlayStack = [];
export function openOverlay(node, { onClose } = {}) {
  const root = document.getElementById("overlay-root");
  const wrap = document.createElement("div");
  wrap.className = "overlay";
  wrap.appendChild(node);
  root.appendChild(wrap);
  const entry = { wrap, onClose };
  overlayStack.push(entry);
  return entry;
}
export function closeTopOverlay() {
  const entry = overlayStack.pop();
  if (!entry) return false;
  entry.wrap.remove();
  if (entry.onClose) entry.onClose();
  return true;
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeTopOverlay();
});

// The View As picker (spec §2.2): rendered only when the server says this real
// role may preview and the desk is not solo. Options come from the one role
// table; changing it goes through the single write path (setViewedRole).
function renderRolePicker() {
  const wrap = document.getElementById("role-picker-wrap");
  const sel = document.getElementById("role-select");
  if (!wrap || !sel) return;
  const show = pickerVisible();
  wrap.hidden = !show;
  if (!show) return;
  const current = getState().viewedRole;
  sel.textContent = "";
  for (const o of roleOptions()) {
    const opt = document.createElement("option");
    opt.value = o.key;
    opt.textContent = o.label;
    sel.appendChild(opt);
  }
  if (current) sel.value = current;
  sel.onchange = () => setViewedRole(sel.value);
}

// --- Panel identity (SHELL REBUILD): the workspace block and the
// panel-foot profile row carry REAL identity only — the workspace's own
// display name (GET /dashboard, the same field My Day's demo block
// reads) and the signed-in identity (GET /auth/me). Each load is
// best-effort and paints only on success; the markup carries no
// placeholder name — a returning session repaints from the session
// identity cache (state.js), never an invented name. No polling,
// no retry. ---
let shellProfileName = null;
let shellWorkspaceName = null;
function renderProfile(eff) {
  const el = document.getElementById("shell-profile-name");
  if (!el) return;
  if (activeDemo()) { paintShellIdentity(); return; } // demo profile row is the demo's (item C)
  el.textContent = shellProfileName || (eff && eff.label) || "Signed in";
  const sub = document.getElementById("shell-profile-sub");
  if (sub) sub.textContent = eff ? eff.label : "";
  const tav = document.getElementById("shell-top-avatar");
  if (tav) tav.textContent = el.textContent.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}
// P2-1 (item 6, closes F-G2G4-5): while a demo is active the shell chrome
// paints the DEMO, never the real workspace — #shell-ws-name reads
// "<Demo name> — Demo workspace", #shell-crumb-ws reads the demo's name,
// and the avatar carries the demo's initials. Returns true when a demo
// paint was applied (the caller then skips the real-name paint).
function paintShellIdentity() {
  const d = activeDemo();
  // GAP-CLOSING B1 (items A + C): demo-only chrome follows the demo, and
  // is hidden again outside a demo — the banner and the footer's
  // "Local demo data" marker are demo-mode surfaces (theirs
  // syncChromeMode hides the banner in a connected workspace).
  const banner = document.getElementById("shell-demo-banner");
  if (banner) banner.hidden = !d;
  // Connection mini (theirs syncChromeMode): demo -> "Demo mode";
  // a real token session -> "Secure workspace / Connected · {name}";
  // no token and no demo -> hidden. Never Connected without a token.
  const mini = document.getElementById("shell-connection-mini");
  if (mini) {
    const { token, tenantId } = getState();
    const connected = !d && !!token && !!tenantId;
    mini.hidden = !(d || connected);
    if (d || connected) {
      mini.textContent = "";
      const dot = document.createElement("span"); dot.className = "status-dot"; dot.setAttribute("aria-hidden", "true");
      const copy = document.createElement("span");
      const b = document.createElement("b");
      const s = document.createElement("small");
      if (d) {
        b.textContent = "Demo mode";
        s.textContent = "Sample information only · saved in this browser";
      } else {
        b.textContent = "Secure workspace";
        let wsName = shellWorkspaceName;
        if (!wsName) {
          const wsEl = document.getElementById("shell-ws-name");
          const painted = wsEl ? wsEl.textContent.trim() : "";
          wsName = painted ? painted : "Workspace";
        }
        s.textContent = "Connected · " + wsName;
      }
      copy.append(b, s);
      mini.append(dot, copy);
    }
  }
  const footLive = document.getElementById("shell-foot-live");
  if (footLive) footLive.style.visibility = d ? "" : "hidden";
  paintRailBadges();
  if (!d) {
    const sub = document.getElementById("shell-profile-sub");
    if (sub) sub.textContent = "";
    return false;
  }
  const ws = document.getElementById("shell-ws-name");
  if (ws) ws.textContent = d.name;
  const wsSub = document.getElementById("shell-ws-sub");
  if (wsSub) wsSub.textContent = "Demo workspace"; // theirs: switcher sub-label in demo mode
  const crumbWs = document.getElementById("shell-crumb-ws");
  if (crumbWs) crumbWs.textContent = d.name;
  const av = document.querySelector(".shell-ws-avatar");
  if (av) av.textContent = d.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  // Theirs profile row in demo: "Business Owner / Owner · Demo".
  const pname = document.getElementById("shell-profile-name");
  if (pname) pname.textContent = "Business Owner";
  const psub = document.getElementById("shell-profile-sub");
  if (psub) psub.textContent = "Owner · Demo";
  const tav = document.getElementById("shell-top-avatar");
  if (tav) tav.textContent = "BO";
  return true;
}

// The switcher's ONE real-mode painter: name, sub-label, breadcrumb and
// avatar initials all move together, from the one identity value.
function paintWorkspaceIdentity(name, sub) {
  shellWorkspaceName = String(name); // the connection mini's "Connected · {name}" reads the same value
  const ws = document.getElementById("shell-ws-name");
  if (ws) ws.textContent = String(name);
  const wsSub = document.getElementById("shell-ws-sub");
  if (wsSub) wsSub.textContent = sub || "";
  const crumbWs = document.getElementById("shell-crumb-ws");
  if (crumbWs) crumbWs.textContent = String(name);
  const av = document.querySelector(".shell-ws-avatar");
  if (av) av.textContent = String(name).split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}
// First-paint identity for a returning real session: the session cache
// (state.js) repaints the real name at once, before the server refresh
// lands — the switcher never shows a placeholder name. A demo, when one
// is active, owns the paint (paintShellIdentity) and this stays out.
function paintCachedWorkspaceIdentity() {
  if (activeDemo()) return;
  const { token, tenantId } = getState();
  if (!token || !tenantId) return;
  const c = loadWorkspaceCache();
  if (c && String(c.tenantId) === String(tenantId)) { shellWorkspaceName = String(c.name); paintWorkspaceIdentity(c.name, c.sub); paintShellIdentity(); }
}

async function loadWorkspaceIdentity() {
  const { token, tenantId } = getState();
  if (!token || !tenantId) return;
  try {
    const r = await apiFetch("/tenants/" + tenantId + "/dashboard", { headers: authHeaders() });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const name = j && j.workspace && (j.workspace.display_name || j.workspace.name);
      if (name) shellWorkspaceName = String(name);
      if (name && !paintShellIdentity()) {
        // Real-mode sub-label: the workspace's own industry, which the
        // dashboard payload already carries — theirs paints their
        // tenant record's country · currency · timezone here, but our
        // payload has no such triple, so no copy is invented; with no
        // industry on record the build's established real-mode sub
        // ("Workspace", as in the switcher modal's rows) stands.
        const sub = j.workspace.industry ? String(j.workspace.industry) : "Workspace";
        paintWorkspaceIdentity(String(name), sub);
        saveWorkspaceCache(tenantId, String(name), sub);
      }
    }
  } catch { /* identity stays at the cached paint, if any */ }
  try {
    const r = await apiFetch("/auth/me", { headers: authHeaders() });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const name = j && (j.name || j.display_name || j.email);
      if (name) { shellProfileName = String(name); renderProfile(null); }
      // P2-4(a): the dismissal set rides this SAME /auth/me payload — the
      // server record is the truth; state.js's mirror is updated from it
      // here, at boot, before the panel's first post-load repaint.
      if (j && Array.isArray(j.demo_dismissed_companies)) {
        setDemoDismissed(j.demo_dismissed_companies);
            }
    }
  } catch { /* profile falls back to the role label via renderProfile */ }
}

// Boot role load: the real role is a server fact (GET /permissions/me), View As
// eligibility is server-decided (GET /view-as; 403 latches false), solo comes
// from GET /members. Async completion applies through the state store and one
// apply() — it reads live state at completion, never a captured role (A5).
async function loadRealRole() {
  const { token, tenantId } = getState();
  if (!token || !tenantId) return;
  try {
    const base = "/tenants/" + tenantId;
    // me and view-as are independent server facts: dispatch them in order
    // (me first, view-as second) without serialising on each other's
    // responses — the boot call order is then structural, not a race
    // against screens' own loaders (Wave 3: L1-03 made deterministic).
    const mePromise = apiFetch(base + "/permissions/me", { headers: authHeaders() });
    const vaPromise = apiFetch(base + "/view-as", { headers: authHeaders() });
    const meRes = await mePromise;
    if (!meRes.ok) { vaPromise.catch(() => {}); return; }
    const me = await meRes.json();
    const vaRes = await vaPromise;
    let solo = false;
    try {
      const mRes = await apiFetch(base + "/members", { headers: authHeaders() });
      if (mRes.ok) {
        const m = await mRes.json();
        const list = Array.isArray(m) ? m : (m.items || m.members || []);
        solo = list.filter((x) => !x || x.active !== false).length <= 1;
      }
    } catch { /* solo stays false — the picker errs on showing, server still gates */ }
    setRealRole(me.role, { mayViewAs: vaRes.ok, solo });
    applyRole();
    renderRolePicker();
  } catch { /* offline at boot: defaults stand; the next navigation re-derives */ }
}

// Boot pack load (Wave 4, P0-3): ONE GET /pack at boot through api.js so
// the pack-gated Nursery rail item and the router gate judge from the
// tenant's real pack, not from whichever screen happens to fetch it.
// Documents' own /pack fetch is untouched (it needs chosen/templates).
async function loadPack() {
  const { token, tenantId } = getState();
  if (!token || !tenantId) return;
  try {
    const r = await apiFetch("/tenants/" + tenantId + "/pack", { headers: authHeaders() });
    if (!r.ok) return;
    const j = await r.json().catch(() => null);
    if (j && j.current && j.current.key) { setPack(j.current.key); applyRole(); }
  } catch { /* offline at boot: the pack stays unknown and Nursery stays hidden */ }
}

// --- Left-panel demo list (Wave 7 fix round, Item F; design:
// research/demo-list-delete-design-2026-12-20.md §5). Shell chrome,
// painted by this ONE function from domain.js's DEMOS catalogue. Entry
// rides the existing zintria_try_demo session key (the same mechanism
// My Day's demo desks use, with the api.js step-10 write guard in
// force); exit returns to the user's own workspace. A reload follows
// entry/exit so every screen re-derives under the new mode — the demo
// note and guard are the existing ones, nothing new is invented.
// PHASE 2 (Group C, P2-4): the Delete buttons ARE painted now — the
// per-user dismissal backend landed in phase 1 (user_demo_dismissals,
// migration 177; POST /auth/demo-dismiss + /auth/demo-restore; the set
// rides GET /auth/me as demo_dismissed_companies). Two-step per design
// §4: first click arms the row in place ("Delete <Name>?" + Delete +
// Cancel, no other text); confirm writes to the server FIRST and the
// row is removed only on success; Cancel writes nothing. Delete is NOT
// offered while any demo mode is active (design §4.4). Settings → Demo
// desks (setup.js) offers the same Delete plus Add back for dismissed
// demos.
// --- Phone panel (SHELL REBUILD, 20 Dec 2026): the comparison build's
// OWN phone pattern — at ≤850px the panel is off-canvas
// (translateX(-100%)) and the topbar's menu button slides it in
// (.open). The demos block lives in the panel at every width now, so
// the old placeDemos relocation (and its PHONE_MQ) is DELETED with the
// top-pill frame it served: on phone the panel simply carries the
// demos with it, and the topbar stays a slim bar — the phone-header
// guard's behaviour (no header covering content at 320/390/landscape)
// holds by construction and is re-proven by the new guard leg. ---
const PHONE_MQ = window.matchMedia("(max-width: 850px)");
function closePanelOnPhone() {
  if (!PHONE_MQ.matches) return;
  const sb = document.getElementById("shell-sidebar");
  const btn = document.getElementById("shell-menu-btn");
  if (sb) sb.classList.remove("open");
  if (btn) { btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "Open navigation"); }
}



// --- Workspace switcher (FIX ROUND, tester F2 — theirs HAS one:
// workspace.html switcher + app.js L1659 modal). Clicking the workspace
// block opens a modal listing workspaces: in demo mode, our demo workspaces
// (Current pill on the active one, Switch on the others, dismissed demos
// excluded); in API mode, the account's real workspaces from
// GET /auth/workspaces (their api-client listWorkspaces route), falling back
// to the current workspace alone when that route is unavailable (NAMED GAP
// if the backend has no such route). Switching a demo enters it and reloads;
// switching a real workspace re-scopes the session tenant and reloads. ---
// Reload onto My Day WITHOUT a history navigation. The switch handlers
// used to assign window.location.hash = "#ws-myday" immediately before
// reload(): in Chromium that assignment fires popstate, and the ruled
// Back-exits-demo handler in boot() cannot tell it from a real Back
// press — it exited the demo the switch had just entered, so every
// switch landed on the sign-in gate (traced: popstate arrived with the
// NEW demo's key already set). history.replaceState rewrites the
// address in place — no popstate, no hashchange, no new history entry
// (the same mechanism renderSignInGate uses for #signin) — so a switch
// never masquerades as a Back navigation, and the Back handler itself
// is untouched: a real Back traversal still fires popstate and exits.
function reloadOnSection(section) {
  try { history.replaceState(null, "", anchorFor(section)); } catch { /* address stays; boot falls back to My Day */ }
  window.location.reload();
}
function reloadOnMyDay() { reloadOnSection(HOME); }
// switchToWorkspace(target, section) — THE workspace-switch helper
// (Head-Office build, SPEC §7.4), extracted from the switcher's own
// handlers below, which now call it too (replace-don't-layer: the
// switcher's two inline switch sequences are deleted). `target` is a
// demo code ("lh"/"rt"/"cn") for a demo workspace or a tenant id for a
// real one; the landing section defaults to My Day and is named by its
// anchor through the same replaceState+reload mechanism reloadOnMyDay
// has always used, so boot's gated deep-link path judges the landing
// exactly like any cold arrival. A switch into a dismissed demo is
// refused by enterDemo and simply does not happen.
export function switchToWorkspace(target, section = HOME) {
  const demo = DEMOS.find((d) => d.code === target);
  if (demo) {
    exitDemoMode(); // enterDemo refuses while a demo is open — leave first, then enter
    if (enterDemo(demo.code)) reloadOnSection(section);
    return;
  }
  if (activeDemo()) exitDemoMode();
  if (target && String(target) !== String(getState().tenantId)) setSession(getState().token, target);
  reloadOnSection(section);
}
// The group page (and any future cross-workspace surface) reaches the
// helper by event, never by importing the shell (the Control Panel
// event precedent below).
document.addEventListener("zintria:switch-workspace", (e) => {
  const d = (e && e.detail) || {};
  if (d.target) switchToWorkspace(d.target, d.section || HOME);
});
function switcherFocusable() {
  const modal = document.getElementById("ws-switcher-modal");
  if (!modal) return [];
  return [...modal.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter((el) => !el.disabled && el.getClientRects().length);
}
function focusFirstSwitcherControl() {
  const items = switcherFocusable();
  if (items.length) items[0].focus();
}
// One document-level keydown for the open switcher: Escape closes it
// from anywhere while it is open (focus may sit on any control inside
// it), and Tab cycles within the modal instead of escaping into the
// page behind. Added on open, removed on close — no other listener.
function onWorkspaceSwitcherKeydown(e) {
  if (!document.getElementById("ws-switcher-modal")) { document.removeEventListener("keydown", onWorkspaceSwitcherKeydown); return; }
  if (e.key === "Escape") { e.preventDefault(); closeWorkspaceSwitcher(); return; }
  if (e.key !== "Tab") return;
  const items = switcherFocusable();
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!items.includes(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
function closeWorkspaceSwitcher() {
  const old = document.getElementById("ws-switcher-modal");
  document.removeEventListener("keydown", onWorkspaceSwitcherKeydown);
  if (old) {
    old.remove();
    const ws = document.getElementById("shell-workspace");
    if (ws) ws.focus();
  }
}
async function openWorkspaceSwitcher() {
  closeWorkspaceSwitcher();
  const overlay = document.createElement("div");
  overlay.id = "ws-switcher-modal";
  overlay.className = "ws-switcher-overlay";
  const modal = document.createElement("div");
  modal.className = "ws-switcher";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Switch business workspace");
  const h = document.createElement("h2"); h.textContent = "Switch workspace"; modal.appendChild(h);
  const list = document.createElement("div"); list.className = "ws-switcher-list"; modal.appendChild(list);
  const close = document.createElement("button"); close.type = "button"; close.className = "btn"; close.textContent = "Close";
  close.addEventListener("click", closeWorkspaceSwitcher);
  modal.appendChild(close);
  overlay.appendChild(modal);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeWorkspaceSwitcher(); });
  document.body.appendChild(overlay);
  document.addEventListener("keydown", onWorkspaceSwitcherKeydown);
  const row = (name, meta, pillText, onSwitch) => {
    const r = document.createElement("div"); r.className = "ws-switcher-row";
    const copy = document.createElement("span");
    const b = document.createElement("b"); b.textContent = name;
    const s = document.createElement("small"); s.textContent = meta;
    copy.append(b, document.createElement("br"), s);
    r.appendChild(copy);
    if (onSwitch) {
      const sw = document.createElement("button"); sw.type = "button"; sw.className = "btn btn-sm"; sw.textContent = "Switch";
      sw.addEventListener("click", onSwitch);
      r.appendChild(sw);
      // The whole row is the click target, not just the small Switch
      // button: a row that names a workspace reads as clickable, and
      // clicking its name did nothing — Julie hit exactly that in the
      // preview (24 Dec 2026, "why cant i click into the demos"). The
      // button keeps its own handler; a click that lands on the button
      // is left to it so the switch fires exactly once.
      r.classList.add("ws-row-clickable");
      r.addEventListener("click", (e) => { if (!e.target.closest("button")) onSwitch(); });
    } else {
      const pill = document.createElement("span"); pill.className = "status draft"; pill.textContent = pillText || "Current";
      r.appendChild(pill);
    }
    list.appendChild(r);
  };
  const active = activeDemo();
  const dismissed = getState().demoDismissed || [];
  if (active || !getState().token) {
    for (const d of DEMOS) {
      if (dismissed.includes(d.code)) continue;
      if (active && d.code === active.code) row(d.name, "Demo workspace", "Current", null);
      else row(d.name, d.trade + " · Demo workspace", null, () => switchToWorkspace(d.code));
    }
    if (active && getState().token) row("My workspace", "Your own workspace", null, () => switchToWorkspace(getState().tenantId));
    focusFirstSwitcherControl();
    return;
  }
  // API mode: real workspaces.
  let listed = false;
  try {
    const r = await apiFetch("/auth/workspaces", { headers: authHeaders() });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const items = (j && (j.items || j.workspaces)) || (Array.isArray(j) ? j : []);
      for (const w of items) {
        const name = w.display_name || w.name || "Workspace";
        const tid = w.tenant_id || w.id;
        if (tid && String(tid) === String(getState().tenantId)) row(name, "Workspace", "Current", null);
        else if (tid) row(name, "Workspace", null, () => switchToWorkspace(tid));
        listed = true;
      }
    }
  } catch { /* fall through to the current-workspace row */ }
  if (!listed) {
    const cur = document.getElementById("shell-ws-name");
    row(cur && cur.textContent ? cur.textContent : "Workspace", "Workspace", "Current", null);
  }
  focusFirstSwitcherControl();
}

// --- App footer (GAP-CLOSING B1 item D, 23 Dec 2026): theirs' footer is
// the plain line in index.html ("© 2026 Zintria · Prepared with care. … ·
// Local demo data") — there is no footer painter any more. The old
// renderFooter() link row (Support · Privacy · Terms · Cookies ·
// Accessibility · Status · Affiliates · Settings · Sign out) is DELETED;
// Support/Settings/Sign out all live in the rail and panel foot already.

// --- Control Panel entry (Wave 7 §8, zd2-cp1 fold-in). Shell-owned, ONE
// implementation. Boot asks the badge route exactly once (no polling, no
// retry, nothing cached in storage). Only a 200 {creator:true} answer
// renders the entry, in both census placements; every other answer —
// 404 included — renders nothing and paints nothing. ---
let cpEntry = null; // { count } once the creator badge has answered 200
export function controlPanelEntry() { return cpEntry; }
export async function openControlPanel() {
  try {
    const r = await apiFetch("/control/api/auth/from-zintria", { method: "POST", headers: authHeaders() });
    if (r.ok) { window.location.href = "/control/"; return true; }
  } catch { /* stays put, paints nothing — the panel's own 404 discipline */ }
  return false;
}
function paintControlPanelEntry() {
  for (const id of ["cp-masthead", "cp-rail"]) {
    const host = document.getElementById(id);
    if (!host) continue;
    host.textContent = "";
    if (!cpEntry) continue;
    const b = document.createElement("button");
    b.type = "button"; b.className = "cp-entry"; b.dataset.cpPlacement = id;
    b.textContent = "Control Panel" + (id === "cp-masthead" && cpEntry.count ? " (" + cpEntry.count + ")" : "");
    if (id === "cp-masthead" && cpEntry.count) {
      const badge = document.createElement("span");
      badge.className = "cp-badge"; badge.textContent = String(cpEntry.count);
      b.appendChild(badge);
    }
    b.addEventListener("click", () => { openControlPanel(); });
    host.appendChild(b);
  }
}
async function loadControlPanelEntry() {
  const { token } = getState();
  if (!token) return;
  try {
    const r = await apiFetch("/control/api/badge", { headers: authHeaders() });
    if (!r.ok) return; // absent paint is the designed answer for everyone else
    const j = await r.json().catch(() => null);
    if (j && j.creator === true) { cpEntry = { count: j.count || 0 }; paintControlPanelEntry(); }
  } catch { /* offline at boot: no entry, no retry */ }
}
// Settings' Support section reaches the same one implementation by event,
// never by a second code path (§4.1 item 12).
document.addEventListener("zintria:open-control-panel", () => { openControlPanel(); });

// --- Head-Office (Group) rail entry (SPEC §3.2 — the Control Panel
// badge precedent, applied to a server fact). The entry is NOT in the
// static NAV_GROUPS: at boot the shell asks GET /auth/group?lite=1
// exactly once (no polling, no retry) and only a 200 paints it, as its
// own unlabelled group at the TOP of #shell-rail; every other answer
// paints nothing. In a demo session there is no server group, so the
// demo rule replaces the probe: the entry paints while the session
// holds 2+ non-dismissed demo workspaces (SPEC §9.2), and follows
// demo entry/exit and dismissal changes in the same turn. ---
let groupEntryEligible = false;
function paintGroupEntry() {
  const rail = document.getElementById("shell-rail");
  if (!rail || rail.querySelector('[data-section="group"]')) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "nav-item";
  b.textContent = tr(labelFor("group"));
  b.dataset.section = "group";
  b.dataset.icon = NAV_ICONS.group || "⌂";
  b.addEventListener("click", () => { navigate("group"); });
  rail.insertBefore(b, rail.firstChild);
}
function removeGroupEntry() {
  const rail = document.getElementById("shell-rail");
  const b = rail && rail.querySelector('[data-section="group"]');
  if (b) b.remove();
}
function refreshGroupEntry() {
  if (activeDemo()) {
    const dismissed = getState().demoDismissed || [];
    const live = DEMOS.filter((d) => !dismissed.includes(d.code)).length;
    if (live >= 2) paintGroupEntry(); else removeGroupEntry();
    return;
  }
  if (groupEntryEligible) paintGroupEntry();
}
async function loadGroupEntry() {
  if (activeDemo()) { refreshGroupEntry(); return; }
  const { token } = getState();
  if (!token) return;
  try {
    const r = await apiFetch("/auth/group?lite=1", { headers: authHeaders() });
    if (!r.ok) return; // absent paint is the designed answer for everyone else
    groupEntryEligible = true;
    paintGroupEntry();
  } catch { /* offline at boot: no entry, no retry */ }
}


// --- Topbar search pill (composition rebuild §6, D-C13): the demo's
// "Search anything… ⌘K" pill in the topbar, carrying My Day's proven
// search behaviour (moved here from myday.js; the full-width box and its
// Search button are deleted). Signed-in shell only. ⌘K and Ctrl+K both
// focus + select; the overlay manager owns Escape while an overlay is
// open. No bell, avatar or read-aloud icon is added.
const SEARCH_DEST = Object.freeze({
  document: "docs", file: "docs", office_file: "docs",
  reminder: "reminders", task: "reminders", note: "messages",
  message: "messages", mail: "messages", meeting: "meetings", event: "calendar",
  staff: "team", member: "team", person: "team", invoice: "finance", bill: "finance",
  contact: "contacts", client: "clients", draft: "messages", travel: "travel",
  approval: "approvals", child: "children", record: "zs46", workspace: "myday",
});
// GAP-CLOSING B1 (item B): theirs' topbar actions beside the search box —
// voice-read, notifications and the top avatar. Voice-read mirrors theirs
// (workspace.html #voice-read → app.js L2182 speak(page-content text);
// speak() L1594 cancels any current speech first): the main button is a
// start/stop toggle. Alongside it sit the three small read-aloud
// controls (Julie, 24 Dec 2026 — a deliberate improvement over theirs,
// whose button could not be paused or stopped): Pause, Continue
// (resumes from the pause, never a restart) and Stop, at the Gia voice
// row's measured small size; the same three acts are spoken commands
// through Gia ("pause" / "continue" / "stop"). It uses
// speechSynthesis directly because gia.js's
// readAloud() is the server-clip path for Gia's replies, not page text.
// The bell mirrors theirs (workspace.html .notification-button): glyph +
// dot, aria "Open approvals", and a click navigates to Approvals — theirs
// has no dropdown panel (Julie's ruling, 24 Dec 2026: "It should take you
// to wherever it needs to go"). The dot is painted by paintRailBadges from
// the active demo's real counts (approvals waiting / unread messages) —
// never an invented state; in a real workspace no demo counts exist, so
// no dot is painted.
let voiceReading = false;
let voicePaused = false;
function renderTopActions() {
  const topbar = document.getElementById("shell-topbar");
  if (!topbar || topbar.querySelector(".top-actions-wrap")) return;
  const wrap = document.createElement("div");
  wrap.className = "top-actions-wrap";
  const voice = document.createElement("button");
  voice.type = "button"; voice.className = "icon-button"; voice.id = "shell-voice-read";
  voice.title = "Read this page aloud"; voice.setAttribute("aria-label", "Read this page aloud");
  voice.setAttribute("aria-pressed", "false"); voice.textContent = "◖";
  voice.addEventListener("click", () => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      voice.title = "Read-aloud is not supported by this browser";
      return;
    }
    if (voiceReading || window.speechSynthesis.speaking || window.speechSynthesis.paused) {
      window.speechSynthesis.cancel(); voiceReading = false; voicePaused = false;
      voice.setAttribute("aria-pressed", "false");
      voice.title = "Read this page aloud";
      syncVoiceControls(); syncTopVoice();
      return;
    }
    const main = document.getElementById("shell-main");
    const text = main ? main.innerText.slice(0, 3500) : "";
    if (!text.trim()) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB"; u.rate = 0.96;
    u.onend = () => { voiceReading = false; voicePaused = false; voice.setAttribute("aria-pressed", "false"); voice.title = "Read this page aloud"; syncVoiceControls(); syncTopVoice(); };
    u.onerror = u.onend;
    voiceReading = true; voice.setAttribute("aria-pressed", "true");
    window.speechSynthesis.speak(u);
    syncVoiceControls(); syncTopVoice();
  });
  // The three small controls alongside the read-aloud button.
  const vcBar = document.createElement("div");
  vcBar.className = "vc-bar top-voice-controls";
  const mkVc = (cls, label, act) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "gia-vc-btn " + cls; b.textContent = label;
    b.disabled = true;
    b.addEventListener("click", act);
    vcBar.appendChild(b);
    return b;
  };
  const topPause = mkVc("gia-vc-pause", "Pause", () => {
    if (window.speechSynthesis && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause(); voicePaused = true;
    }
    syncVoiceControls(); syncTopVoice();
  });
  const topContinue = mkVc("gia-vc-continue", "Continue", () => {
    if (window.speechSynthesis && window.speechSynthesis.paused) {
      window.speechSynthesis.resume(); voicePaused = false; // resumes the same utterance — never a restart
    }
    syncVoiceControls(); syncTopVoice();
  });
  const topStop = mkVc("gia-vc-stop", "Stop", () => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    voiceReading = false; voicePaused = false;
    voice.setAttribute("aria-pressed", "false");
    voice.title = "Read this page aloud";
    syncVoiceControls(); syncTopVoice();
  });
  function syncTopVoice() {
    const s = ("speechSynthesis" in window) ? window.speechSynthesis : null;
    const playing = !!(s && s.speaking && !s.paused);
    const paused = !!(s && s.paused);
    topPause.disabled = !playing;
    topContinue.disabled = !paused;
    topStop.disabled = !(playing || paused);
  }
  // Two-way sync (final skeptic S2): when the Gia row or a spoken
  // command changes the shared synthesiser, gia.js broadcasts and this
  // bar re-syncs too — it must never show Pause disabled while speech
  // is playing, or Continue enabled when nothing is paused.
  document.addEventListener("zintria:voice-state", syncTopVoice);
  wrap.appendChild(vcBar);
  const bell = document.createElement("button");
  bell.type = "button"; bell.className = "icon-button notification-button"; bell.id = "shell-notifications";
  bell.setAttribute("aria-label", "Open approvals"); bell.textContent = "♧";
  const dot = document.createElement("i"); dot.setAttribute("aria-hidden", "true"); dot.hidden = true;
  bell.appendChild(dot);
  bell.addEventListener("click", () => { navigate("approvals"); });
  const avatar = document.createElement("button");
  avatar.type = "button"; avatar.className = "top-avatar"; avatar.id = "shell-top-avatar";
  avatar.textContent = "BO"; avatar.title = "Back to My Day";
  avatar.setAttribute("aria-label", "Back to My Day");
  // Julie's ruling (24 Dec 2026): the header picture is the home control —
  // tapping it goes back to My Day. (The workspace switcher stays on the
  // workspace block and the profile ••• button; it is not this picture.)
  avatar.addEventListener("click", () => goHome());
  wrap.append(voice, bell, avatar);
  topbar.appendChild(wrap);
  paintRailBadges();
}

function renderSearchPill() {
  const topbar = document.getElementById("shell-topbar");
  if (!topbar || topbar.querySelector(".md-search")) return;
  const { token, tenantId } = getState();
  if ((!token || !tenantId) && !activeDemo()) return; // signed-in shell, or a demo workspace (item B)
  const wrap = document.createElement("div");
  wrap.className = "search-wrap";
  const form = document.createElement("form");
  form.className = "md-search";
  form.setAttribute("role", "search");
  const glyph = document.createElement("span");
  glyph.className = "search-glyph"; glyph.textContent = "⌕"; glyph.setAttribute("aria-hidden", "true");
  const input = document.createElement("input");
  input.className = "md-search-box"; input.id = "md-search-box"; input.type = "search";
  input.placeholder = "Search anything…"; input.setAttribute("aria-label", "Search anything");
  const kbd = document.createElement("kbd");
  kbd.className = "search-kbd"; kbd.textContent = "⌘ K";
  form.append(glyph, input, kbd);
  const panel = document.createElement("div");
  panel.className = "search-panel"; panel.hidden = true;
  const status = document.createElement("p");
  status.className = "md-search-status"; status.setAttribute("role", "status");
  const out = document.createElement("ul");
  out.className = "md-search-results";
  panel.append(status, out);
  wrap.append(form, panel);
  topbar.appendChild(wrap);
  const close = () => { panel.hidden = true; };
  form.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 560px)").matches && !wrap.classList.contains("expanded")) {
      wrap.classList.add("expanded");
      input.focus();
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    out.textContent = ""; status.textContent = "";
    panel.hidden = false;
    if (!q) { status.textContent = "Type a word to search."; return; }
    try {
      const r = await apiFetch("/tenants/" + getState().tenantId + "/search?q=" + encodeURIComponent(q), { headers: authHeaders() });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const rows = Array.isArray(j) ? j : ((j && (j.items || j.events || j.people)) || []);
      // D1 / F-B1B3-3: the server search index holds documents but never
      // calendar events, so meetings could never be found. Merge matching
      // calendar events from the calendar route the Meetings screen itself
      // reads (in demo sessions api.js serves the demo dataset for both
      // routes, so the merge stays inside the demo). A calendar failure
      // never hides the server results.
      try {
        const cr = await apiFetch("/tenants/" + getState().tenantId + "/calendar/events?limit=500", { headers: authHeaders() });
        if (cr.ok) {
          const cj = await cr.json().catch(() => null);
          const events = Array.isArray(cj) ? cj : ((cj && (cj.items || cj.events)) || []);
          const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
          const seen = new Set(rows.map((x) => String(x.entity_id || x.id || "")));
          for (const ev of events) {
            if (!ev || ev.cancelled_at) continue;
            const hay = [ev.title || ev.summary || "", ev.location || "", ev.notes || ev.description || ""].join(" ").toLowerCase();
            if (!tokens.length || !tokens.every((tk) => hay.includes(tk))) continue;
            const id = String(ev.id || "");
            if (id && seen.has(id)) continue;
            if (id) seen.add(id);
            rows.push({ entity_type: "meeting", entity_id: ev.id, title: ev.title || ev.summary || "Meeting" });
          }
        }
      } catch { /* calendar unavailable: server results still paint */ }
      if (!rows.length) { status.textContent = "Nothing found."; return; }
      for (const row of rows) {
        const li = document.createElement("li");
        const dest = SEARCH_DEST[String(row.entity_type || "").toLowerCase()] || "myday";
        const b = document.createElement("button");
        b.type = "button"; b.className = "md-hit";
        b.textContent = row.title || row.name || "Result";
        const kind = document.createElement("span");
        kind.className = "md-hit-kind";
        kind.textContent = String(row.entity_type || "").replace(/_/g, " ");
        b.appendChild(kind);
        b.addEventListener("click", () => { close(); navigate(dest); });
        li.appendChild(b);
        out.appendChild(li);
      }
    } catch { status.textContent = "Search could not load. Try again."; }
  });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && String(e.key || "").toLowerCase() === "k") {
      if (overlayStack.length) return; // the overlay manager owns the keyboard
      e.preventDefault();
      wrap.classList.add("expanded");
      input.focus();
      input.select();
    } else if (e.key === "Escape" && !overlayStack.length) {
      if (!panel.hidden) close();
      else if (wrap.classList.contains("expanded")) { wrap.classList.remove("expanded"); input.value = ""; }
    }
  });
}

// --- Signed-out gate (Phase 3 fix programme A6 — PUB-043). ---
// Root cause: the shell had NO signed-out state at all. Sign out cleared
// the token and reloaded at #signin, but #signin resolved to no route
// (router.resolveHash returns null for it), boot fell back to HOME, and
// the full workspace re-rendered with no token and no sign-in prompt —
// the fault was the re-entry, not the clearing (skeptic Ruling 1,
// research/phase3-census-b9-b7-skeptic-results-2026-12-21.md).
// The gate is at the boot layer, the one place every arrival passes:
// with no session token (and no demo session — the demo paths ride the
// zintria_try_demo key exactly as api.js step 10 defines them), the
// workspace shell is never painted and no screen mounts; the app lands
// on the sign-in screen and stays there. A genuinely dead token WITH a
// token present still boots and is dropped by api.js's dropDeadSession
// on its first 401, which reloads at #signin — into this gate.
function demoSessionActive() {
  try { return ["1", "lh", "rt", "cn"].includes(sessionStorage.getItem("zintria_try_demo") || ""); }
  catch { return false; }
}
// One-shot boot flash: a message written to sessionStorage just before a
// reload (today: per-demo Delete in setup.js) is read once, removed, and
// painted on whichever screen the reload lands on — the workspace (boot)
// or the sign-in gate — so the action is never silent after the reload.
function takeBootFlash() {
  try {
    const m = sessionStorage.getItem("zintria_flash");
    if (m) sessionStorage.removeItem("zintria_flash");
    return m || null;
  } catch { return null; }
}
function renderSignInGate() {
  for (const id of ["shell-sidebar", "shell-topbar", "shell-main", "shell-footer"]) {
    const chrome = document.getElementById(id);
    // Inline display as well as the hidden flag: the shell's own CSS
    // sets display on these elements, which overrides the UA [hidden]
    // rule — the attribute alone would leave the chrome painted.
    if (chrome) { chrome.hidden = true; chrome.style.display = "none"; }
  }
  if (window.location.hash !== "#signin") {
    try { history.replaceState(null, "", "#signin"); } catch { window.location.hash = "signin"; }
  }
  const gate = document.createElement("main");
  gate.id = "signin-gate";
  const h = document.createElement("h1");
  h.textContent = "Sign in";
  gate.appendChild(h);
  const gateFlash = takeBootFlash();
  if (gateFlash) {
    const fp = document.createElement("p");
    fp.id = "boot-flash"; fp.className = "signin-status"; fp.setAttribute("role", "status");
    fp.textContent = gateFlash;
    gate.appendChild(fp);
  }
  const form = document.createElement("form");
  form.id = "signin-form";
  const email = document.createElement("input");
  email.type = "email"; email.id = "signin-email"; email.required = true;
  email.setAttribute("aria-label", "Email"); email.setAttribute("autocomplete", "username");
  email.placeholder = "Email";
  const password = document.createElement("input");
  password.type = "password"; password.id = "signin-password"; password.required = true;
  password.setAttribute("aria-label", "Password"); password.setAttribute("autocomplete", "current-password");
  password.placeholder = "Password";
  const submit = document.createElement("button");
  submit.type = "submit"; submit.className = "primary"; submit.textContent = "Sign in";
  const status = document.createElement("p");
  status.className = "signin-status"; status.setAttribute("role", "status");
  form.append(email, password, submit, status);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.textContent = "Signing in…";
    try {
      const r = await apiFetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value.trim(), password: password.value }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.access_token) {
        status.textContent = (j && (j.message || (j.detail && j.detail.message))) || "Sign-in failed.";
        return;
      }
      // A demo opened before sign-in must not follow the user into their real
      // workspace: the demo key rides sessionStorage, which survives sign-in
      // (only sign-out cleared it), and api.js answers every content read
      // from the demo dataset while it is set — nursery demo people on a
      // real Team page. End any carried-over demo here; demos remain one
      // deliberate click away in the panel and on My Day's Demo desks.
      exitDemoMode();
      setSession(j.access_token, j.tenant_id || null);
      window.location.hash = "#ws-myday";
      window.location.reload();
    } catch { status.textContent = "Sign-in failed."; }
  });
  gate.appendChild(form);
  const links = document.createElement("nav");
  links.className = "signin-links";
  for (const [label, href] of [["Support", "support.html"], ["Pricing", "pricing.html"], ["Zintria home", "/"]]) {
    const a = document.createElement("a");
    a.textContent = label; a.href = href;
    links.appendChild(a);
  }
  gate.appendChild(links);
  document.body.appendChild(gate);
  const veil = document.getElementById("boot-veil");
  if (veil) requestAnimationFrame(() => veil.classList.add("lifted"));
}

export function boot() {
  // Foundations boot order: session -> storage compat (A19: legacy outbox drains
  // into the one queue before any flush) -> grants -> viewed role -> first paint.
  loadSession();
  initAppearance(); // Item Q: per-user light mode — cached choice paints at boot, server preference reconciles
  // FIDELITY REBUILD (leak-diagnosis 5a): a restored stored token must clear any
  // surviving demo key at boot — deliberate demo entry always happens after boot.
  if (getState().token && sessionStorage.getItem("zintria_try_demo")) exitDemoMode();
  // FIDELITY REBUILD (leak-diagnosis 5b): browser Back out of a demo exits it.
  window.addEventListener("popstate", () => {
    if (activeDemo()) { exitDemoMode(); window.location.reload(); }
  });
  // A6/PUB-043 gate: no token and no demo session — the workspace must
  // not render at all; land on the sign-in screen and stay there.
  if (!getState().token && !demoSessionActive()) { renderSignInGate(); return; }
  firstLoadCompat();
  loadDemoDismissed(); // P2-4(a): the cached dismissal mirror paints the first panel; /auth/me corrects it at boot
  initLocale(); // A15/F-B1B3-2: paint shell + screens in the saved app language (i18n.js)
  loadGrants();
  loadViewedRole();
  renderRail();
  renderSearchPill();
  renderTopActions();
  // Demo banner "What does this mean?" (item A) — theirs showDemoInfo
  // (app.js L2180): a modal explaining the prototype. Ours through the
  // one overlay manager, with the same sense in our demo's words.
  const demoInfo = document.getElementById("demo-info");
  if (demoInfo) demoInfo.addEventListener("click", () => {
    const panel = document.createElement("div");
    panel.className = "card cp-overlay-panel";
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Demos");
    const h = document.createElement("h2"); h.textContent = "Demos";
    const p1 = document.createElement("p");
    p1.textContent = "This demo holds sample information only, so you can see how Zintria works with a populated business. You can navigate every module and see totals update. Everything stays in this browser on this device.";
    const p2 = document.createElement("p");
    p2.textContent = "No external account is connected. Nothing in this demo can send an email, publish a post, book travel, sign a contract or move money.";
    const close = document.createElement("button");
    close.type = "button"; close.className = "btn btn-primary"; close.textContent = "Close";
    close.addEventListener("click", () => { closeTopOverlay(); });
    panel.append(h, p1, p2, close);
    openOverlay(panel);
    close.focus();
  });
  const profileMore = document.getElementById("shell-profile-more");
  if (profileMore) profileMore.addEventListener("click", () => openWorkspaceSwitcher());
  paintShellIdentity(); // P2-1: a boot that lands inside a demo (refresh, P2-7) paints the demo chrome at once
  paintCachedWorkspaceIdentity(); // a returning real session paints its real name at once; the server refresh follows in loadWorkspaceIdentity()
  // In-place demo entry/exit (the My Day desks do not reload): domain.js
  // announces the change; the shell repaints its chrome, the demo list and
  // the pack-gated rail in the same turn. On exit the real identity is
  // re-read so the real name returns exactly as at boot.
  window.addEventListener("zintria:demo-mode", () => {
    if (!paintShellIdentity()) { paintCachedWorkspaceIdentity(); loadWorkspaceIdentity(); }
      applyRole();
  });
  // Settings → Demo desks writes the same dismissal record (setup.js);
  // the panel repaints from state.js's mirror when it changes.
  const bootFlash = takeBootFlash();
  if (bootFlash) {
    const main = document.getElementById("shell-main");
    if (main) {
      const fp = document.createElement("p");
      fp.id = "boot-flash"; fp.className = "status-line"; fp.setAttribute("role", "status");
      fp.textContent = bootFlash;
      main.prepend(fp);
    }
  }
  bootRouter();
  applyRole();
  flushQueue();
  subscribe((key, eff) => { if (key === "roleApplied") { renderRolePicker(); renderProfile(eff); } });
  loadRealRole();
  loadPack();
  loadWorkspaceIdentity();
  loadControlPanelEntry(); // Wave 7: ONE badge call per boot (CP1 — no polling)
  loadGroupEntry(); // Head-Office: ONE lite probe per boot (SPEC §3.2 — no polling); demo sessions paint by the demo rule instead
  window.addEventListener("zintria:demo-mode", refreshGroupEntry);
  subscribe((key) => { if (key === "demoDismissed") refreshGroupEntry(); });
  initGia(); // Wave 5: the ONE Gia surface is shell-level, initialised once at boot (no router section)
  paintCurrent();
  onNavigate(paintCurrent);
  // Back pill: wired once, repainted on every arrival (the stack it
  // reads changes exactly when navigation does).
  const backPill = document.getElementById("shell-back");
  if (backPill) backPill.addEventListener("click", () => goBack());
  paintBackPill();
  onNavigate(paintBackPill);
  mountBillingBanner(); // Item E: billing access banner — loads on boot/navigation only, never polls
  mountNoticed(); // WS7: the "We've noticed" nudge — shell-level, loads on boot/navigation, never polls
  // Follow-up fix 2: rail badges (My Day count, Inbox dot, Approvals pill,
  // and the topbar notification dot they share paintRailBadges with) are
  // data-driven, so they must repaint whenever the underlying records
  // change or the user navigates — not only at boot / demo-switch /
  // role-apply. Event-driven only, mirroring state.js's records-changed
  // listener and the onNavigate registrations above; no polling.
  onNavigate(paintRailBadges);
  document.addEventListener("zintria:records-changed", paintRailBadges);
  onNavigate(noteNavigation); // A15: leaving Settings re-reads the saved language and repaints if it changed
  noteNavigation(currentSection()); // seed the tracker with the landing section (bootRouter fired before this registration)
  // Phone panel toggle (spec pattern): the topbar menu button slides
  // the off-canvas panel in/out at ≤850px; on desktop it is not shown.
  const menuBtn = document.getElementById("shell-menu-btn");
  const sidebar = document.getElementById("shell-sidebar");
  if (menuBtn && sidebar) {
    menuBtn.addEventListener("click", () => {
      const open = sidebar.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    });
  }
  // Panel-foot Sign out: the SAME one sign-out path as the footer's
  // (state.signOut + sign-in hash + reload) — no second implementation.
  const panelSignOut = document.getElementById("shell-signout");
  if (panelSignOut) panelSignOut.addEventListener("click", () => { signOut(); window.location.hash = "#signin"; window.location.reload(); });
  // A real <button>: click (mouse, Enter and Space alike) is the one
  // activation path — the div-era keydown shim is deleted with the div.
  const wsBlock = document.getElementById("shell-workspace");
  if (wsBlock) {
    wsBlock.addEventListener("click", () => openWorkspaceSwitcher());
  }
  // Wordmark returns to My Day (M1).
  const wordmark = document.getElementById("shell-wordmark");
  if (wordmark) {
    wordmark.setAttribute("role", "button");
    wordmark.setAttribute("tabindex", "0");
    wordmark.addEventListener("click", () => { goHome(); });
    wordmark.addEventListener("keydown", (e) => { if (e.key === "Enter") goHome(); });
  }
  const veil = document.getElementById("boot-veil");
  requestAnimationFrame(() => veil.classList.add("lifted"));
}

registerScreen("myday", { mount: (el) => mountMyDay(el, { openOverlay }) });
// Finance / Reminders destinations (restyle fix round C1): the smallest
// honest screens for the sections My Day's donuts lead to — previously
// these sections had no painter at all and landed empty.
registerScreen("finance", { mount: (el) => mountFinance(el) });
registerScreen("reminders", { mount: (el) => mountReminders(el) });
registerScreen("docs", { mount: (el) => mountDocuments(el) });
registerScreen("reports", { mount: (el) => mountReports(el) });
registerScreen("team", { mount: (el) => mountTeam(el) });
registerScreen("users", { mount: (el) => mountUsers(el) });
registerScreen("leave", { mount: (el) => mountLeave(el) });
registerScreen("hr-approvals", { mount: (el) => mountHrApprovals(el) });
registerScreen("children", { mount: (el) => mountNursery(el) });
registerScreen("zs46", { mount: (el) => mountRecordsTools(el) });
registerScreen("travel", { mount: (el) => mountTravel(el) });
registerScreen("meetings", { mount: (el) => mountMeetings(el) });
registerScreen("messages", { mount: (el) => mountMessages(el) });
registerScreen("settings", { mount: (el) => mountSettings(el) });
registerScreen("onboarding", { mount: (el) => mountSetup(el) });
registerScreen("connections", { mount: (el) => mountConnections(el) });
registerScreen("support", { mount: (el) => mountSupport(el) });
// C5 content (composition rebuild, 20 Dec 2026): Approvals, Urgent,
// Blocked and Scout paint their real records; Invite is removed as a
// standalone section (coordinator ruling 2 — the proven invite flow
// lives in People & access). No heading-only screen survives.
registerScreen("approvals", { mount: (el) => mountApprovals(el) });
registerScreen("contacts", { mount: (el) => mountContacts(el) });
registerScreen("clients", { mount: (el) => mountClients(el) });
registerScreen("calendar", { mount: (el) => mountCalendar(el) });
registerScreen("delegation", { mount: (el) => mountDelegation(el) });
registerScreen("activity", { mount: (el) => mountActivity(el) });
registerScreen("billing", { mount: (el) => mountBilling(el) });
registerScreen("gia", { mount: (el) => mountGiaPage(el) });
registerScreen("marketing", { mount: (el) => mountMarketing(el) });
registerScreen("urgent", { mount: (el) => mountUrgent(el) });
registerScreen("blocked", { mount: (el) => mountBlocked(el) });
registerScreen("scout", { mount: (el) => mountScout(el) });
registerScreen("group", { mount: (el) => mountGroup(el) });
registerScreen("help", { mount: (el) => mountHelp(el) });

boot();
