// team.js — Team & roles screen (wholesale replacement, fix pass
// 22 Dec 2026). ONE implementation, built to the comparison build's
// Team & roles page inventory as shown in Julie's reference
// screenshots: page head (eyebrow, title, one line, Invite action),
// ONE People card (real members + staff records in one merged list),
// the View-as role preview inside the card, and one closing note.
// Everything the previous page carried beyond this inventory is
// DELETED, not hidden — see reports/fix-pass-report.md for the full
// removed list. Invitations are managed on the Users screen (the
// Invite button routes there, where this build's proven invite flow
// lives).
//
// This file also owns the ONE cover-requests painter (createCoverBox),
// shared with the Leave screen — that export is Leave's, not this
// page's, and is the only reason it lives here.
//
// Foundations discipline: every call through api.js, shared state only
// via state.js, paint only inside this screen's mount, no timers. The
// View-as preview drives the shell's ONE role system through
// state.js's setViewedRole — the same single write path the shell
// rail's picker uses; it is a display preview only and grants nothing
// (server permissions are enforced on every request).

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe, setViewedRole, roleOptions, normaliseRoleKey, effectiveRole, displayRoleKey, ensureMyUserId } from "./state.js";
import { navigate, onNavigate, currentSection } from "./router.js";
import { activeDemo } from "./domain.js";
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
// Error paints: the server's own message verbatim where the server
// provided one, a queued write's honest text, otherwise the fallback.
function errorStatus(err, fallback) {
  if (err && err.queued) return err.message;
  if (err && err.serverText) return err.serverText;
  return fallback;
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
// Single-step write button with an in-flight guard: the button disables
// synchronously on the first press, so a double fire can only ever
// start ONE write; it re-enables when that write settles.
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
    if (b.disabled) return; // entry check: refuse re-entry while a write is in flight
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = armedLabel; return; }
    b.disabled = true;
    try { await action(); } finally { b.disabled = false; }
  });
  return b;
}

// ------------------------------------------------------------ the merged people list
// One row set from two sources. A person who is both a member and a
// staff record (matched by login_email = member email, case-insensitive
// — the backend's own key) renders as ONE row carrying both halves.
export function mergePeople(members, staff) {
  const rows = [];
  const byEmail = new Map();
  const byId = new Map();
  const byName = new Map();
  for (const m of members || []) {
    const row = { member: m, staff: null, name: m.name || m.email || "Person" };
    rows.push(row);
    if (m.email) byEmail.set(String(m.email).trim().toLowerCase(), row);
    if (m.id != null) byId.set(String(m.id), row);
    if (m.name) byName.set(String(m.name).trim().toLowerCase(), row);
  }
  for (const s of staff || []) {
    const key = String(s.login_email || "").trim().toLowerCase();
    // Match on login email first, then on a shared record id, then on the
    // person's name (demo datasets carry the same person in both lists
    // with a shared id but no email on either side).
    const hit = (key ? byEmail.get(key) : null)
      || (s.id != null ? byId.get(String(s.id)) : null)
      || (s.full_name ? byName.get(String(s.full_name).trim().toLowerCase()) : null);
    // Only the FIRST staff record sharing a member's email merges into
    // that member's row; any further same-email record renders as its
    // own staff row — no source record is ever dropped.
    if (hit && !hit.staff) { hit.staff = s; if (s.full_name) hit.name = s.full_name; }
    else rows.push({ member: null, staff: s, name: s.full_name || "Person" });
  }
  return rows;
}
function rowLeft(row) {
  return !!((row.member && row.member.left_at) || (row.staff && row.staff.left_at));
}
// REG-18: pickers that name a person who can act are fed by joined
// people only — an invited member appears in no picker. Cover Assign is
// name-based (the cover service resolves names), so it takes the merged
// list minus invited members. Used by the Leave screen.
export function assignableNames(rows) {
  return (rows || []).filter((r) => !(r.member && r.member.status === "invited") && !rowLeft(r)).map((r) => r.name);
}

// ------------------------------------------------------------ cover requests
// ONE painter, two mounts (Leave, and formerly this page): createCoverBox
// builds the box; load() re-reads the cover requests every time. The one
// true cover name per state comes from the row's own fields — never
// borrowed from another state. There is NO create route, so no "New
// cover request" control exists here.
export function createCoverBox({ getAssignNames } = {}) {
  const box = el("div", "tm-box tm-cover");
  box.appendChild(el("h2", "tm-h", "Cover requests"));
  const status = el("p", "tm-status"); status.setAttribute("role", "status");
  const list = el("div", "tm-cover-list");
  box.append(status, list);
  const ctx = { data: null, load };

  async function load() {
    try {
      ctx.data = await req("/cover-requests");
      paint();
    } catch (err) {
      list.textContent = "";
      list.appendChild(el("p", "tm-empty", errorStatus(err, FALLBACK_MSG)));
    }
  }
  function coverName(r) {
    if (r.status === "suggested") return r.suggested_person || "";
    if (r.status === "awaiting_response") return r.asked_person || "";
    if (r.status === "filled") return r.covered_by || "";
    return "";
  }
  function paint() {
    list.textContent = "";
    const items = itemsOf(ctx.data);
    if (!items.length) { list.appendChild(el("p", "tm-empty", "No cover requests.")); return; }
    const canManage = !!(ctx.data && ctx.data.can_manage);
    const me = (ctx.data && ctx.data.me) || "";
    for (const r of items) {
      const row = el("div", "tm-cover-row");
      row.dataset.coverId = r.id;
      row.appendChild(el("span", "tm-cover-main",
        (r.person_off || "") + " — " + (r.cover_on || "") + (r.starts_at ? " " + r.starts_at + "–" + (r.ends_at || "") : "")));
      row.appendChild(el("span", "tm-cover-state", r.status || ""));
      if (r.status === "unfilled") {
        row.appendChild(el("p", "tm-cover-note", "No cover found — a manager needs to arrange cover by hand"));
      } else {
        const name = coverName(r);
        if (name) row.appendChild(el("span", "tm-cover-name", name));
      }
      for (const c of r.chain || []) {
        if (!c || !c.person) continue;
        row.appendChild(el("p", "tm-cover-chain",
          c.outcome === "asked" ? "Asked " + c.person : c.person + " — " + String(c.outcome || "").replace(/_/g, " ")));
      }
      const acts = el("div", "tm-actions");
      if (r.status === "suggested" && canManage && r.suggested_person) {
        acts.appendChild(wbtn("primary", "Ask " + r.suggested_person, async () => {
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/ask", { method: "POST", body: {} }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
      }
      if (r.status === "awaiting_response" && me && r.asked_person === me) {
        acts.appendChild(wbtn("primary", "I can cover", async () => {
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/respond", { method: "POST", body: { accept: true } }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
        acts.appendChild(wbtn("tm-act", "Decline", async () => {
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/respond", { method: "POST", body: { accept: false } }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
      }
      if (canManage && !["filled", "cancelled"].includes(r.status)) {
        const sel = el("select", "tm-cover-assign");
        sel.setAttribute("aria-label", "Assign");
        for (const n of (getAssignNames ? getAssignNames() : [])) {
          const o = el("option", null, n); o.value = n; sel.appendChild(o);
        }
        acts.appendChild(sel);
        acts.appendChild(wbtn("tm-act", "Assign", async () => {
          if (!sel.value) return;
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/override", { method: "POST", body: { action: "assign", person_name: sel.value } }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
        acts.appendChild(wbtn("tm-act", "Ask them", async () => {
          if (!sel.value) return;
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/override", { method: "POST", body: { action: "ask", person_name: sel.value } }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
        }));
        const cancel = btn("tm-act", "Cancel request");
        twoStep(cancel, "Press again to cancel this request", async () => {
          try { await req("/cover-requests/" + encodeURIComponent(r.id) + "/override", { method: "POST", body: { action: "cancel" } }); status.textContent = ""; load(); }
          catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); cancel.dataset.sure = ""; cancel.textContent = "Cancel request"; }
        });
        acts.appendChild(cancel);
      }
      if (acts.childNodes.length) row.appendChild(acts);
      list.appendChild(row);
    }
  }
  return { box, load, statusEl: status };
}

// ------------------------------------------------------------ the screen
export function mountTeam(root) {
  root.textContent = "";
  root.classList.add("team");
  const ctx = {
    root,
    members: [], staff: [], merged: [],
    peopleFailed: false,
    stale: true,
    onTeam: true,
  };

  // Page head — the shell's wave banner already sits behind the page
  // top (shell #shell-main background); no second banner is added here.
  const head = el("div", "tm-head");
  const headCopy = el("div", "tm-head-copy");
  const eyebrow = el("div", "tm-eyebrow", "Zintria");
  headCopy.appendChild(eyebrow);
  headCopy.appendChild(el("h1", "tm-h", "Team & roles"));
  headCopy.appendChild(el("p", "tm-subtitle", activeDemo() ? "Preview how roles divide access. Demo invitations are not sent or stored on a server." : "Preview how roles divide access. Invitations are sent and stored on the server."));
  head.appendChild(headCopy);
  head.appendChild(btn("primary tm-invite", "＋ Invite team member", () => { if (activeDemo()) openInviteForm(ctx); else navigate("users"); }));
  root.appendChild(head);
  ctx.eyebrow = eyebrow;

  // ONE People card — the comparison page's own structure: a card
  // header region (title + subtitle, separated by the header border)
  // and a card body region carrying the rows, the preview controls
  // and the closing note.
  const peopleBox = el("section", "card tm-people");
  const cardHead = el("div", "card-header");
  const headTitles = el("div");
  headTitles.appendChild(el("div", "card-title", "People"));
  const peopleSub = el("div", "card-subtitle", "Loading…");
  headTitles.appendChild(peopleSub);
  cardHead.appendChild(headTitles);
  if (activeDemo()) cardHead.appendChild(el("span", "status draft", "Demo workspace"));
  peopleBox.appendChild(cardHead);
  const cardBody = el("div", "card-body");
  const pList = el("div", "tm-people-list");
  cardBody.appendChild(pList);

  // View-as role preview — inside the card, driven by the shell's ONE
  // role system: the Apply button calls state.js's setViewedRole, the
  // same single write path the shell rail's picker uses.
  const viewAs = el("div", "tm-viewas");
  viewAs.appendChild(el("span", "tm-viewas-label", "View the app as"));
  const roleSel = el("select", "tm-viewas-select");
  roleSel.setAttribute("aria-label", "View the app as");
  // GAP-CLOSING B3: the role-preview list is theirs' five (Owner, Admin,
  // Manager, Finance, Staff) — our added CEO, Office Manager, HR and
  // Administrator entries are DELETED from this preview list. Nursery
  // pack roles (Kitchen / Parent) stay pack-gated, as before.
  // 24 Dec 2026 (Julie's ruling): Executive Assistant joins the list —
  // theirs' full role set carries the role (TEAM_ROLE_OPTIONS /
  // canAccess: an assignable role with Client portfolio access) even
  // though their demo picker lists five; Julie ruled ours carries it.
  // It sits where theirs' assignable list puts it: after Manager,
  // before Finance.
  const PREVIEW_ROLES = [["owner", "Owner"], ["admin", "Admin"], ["office_manager", "Manager"], ["executive_assistant", "Executive Assistant"], ["finance", "Finance"], ["staff", "Staff"]];
  const nurseryOk = roleOptions().some((o) => o.key === "kitchen" || o.key === "parent");
  const previewList = nurseryOk ? [...PREVIEW_ROLES, ["kitchen", "Kitchen"], ["parent", "Parent"]] : PREVIEW_ROLES;
  for (const [key, label] of previewList) {
    const opt = el("option", null, label);
    opt.value = key;
    roleSel.appendChild(opt);
  }
  const currentRole = effectiveRole(displayRoleKey()).key;
  if ([...roleSel.options].some((o) => o.value === currentRole)) roleSel.value = currentRole;
  viewAs.appendChild(roleSel);
  viewAs.appendChild(btn("tm-act tm-viewas-apply", "Apply role preview", () => setViewedRole(roleSel.value)));
  cardBody.appendChild(viewAs);
  cardBody.appendChild(el("p", "tm-note", activeDemo() ? "Role preview is for demonstration only. Connected workspace permissions are enforced by the server." : "Role preview changes what you see only. Workspace permissions are enforced by the server."));
  peopleBox.appendChild(cardBody);
  root.appendChild(peopleBox);
  Object.assign(ctx, { pList, peopleSub, roleSel });

  // WS18 + WS21 (24 Dec 2026): staff paperwork and timesheets live
  // with the staff records on this page. Both sections render ONLY
  // when their reads succeed — the server enforces staff.read /
  // staff.write, and a role without that access gets no section at
  // all rather than an empty shell.
  ctx.paperHost = el("div");
  root.appendChild(ctx.paperHost);
  ctx.tsHost = el("div");
  root.appendChild(ctx.tsHost);
  ctx.extraHost = el("div");
  root.appendChild(ctx.extraHost);

  // A role apply made anywhere (this card's Apply button, or the shell
  // rail's picker) keeps this card's dropdown on the same role, and
  // marks the page stale — payloads are role-filtered server-side, so
  // the people list re-derives on the next arrival, never mid-view.
  subscribe((key, eff) => {
    if (key !== "roleApplied") return;
    ctx.stale = true;
    if (eff && eff.key && [...ctx.roleSel.options].some((o) => o.value === eff.key)) ctx.roleSel.value = eff.key;
    // WS18 fix (checker, 24 Dec 2026): the paperwork and timesheets
    // sections are role-filtered — they must REPAINT the moment the
    // previewed role changes, not wait for the next navigation. A
    // staff preview left the owner-filtered paint on screen (a leak).
    loadPaperwork(ctx);
    loadTimesheets(ctx);
  });
  onNavigate(() => {
    const here = currentSection() === "team";
    if (here && !ctx.onTeam) { ctx.stale = false; consumeDirty("team"); loadAll(ctx); }
    ctx.onTeam = here;
  });

  loadAll(ctx);
  return ctx;
}

async function loadAll(ctx) {
  loadWorkspaceName(ctx);
  loadIdentity(ctx);
  await loadPeople(ctx);
  loadPaperwork(ctx);
  loadTimesheets(ctx);
  loadTeamExtras(ctx);
}

// The eyebrow's workspace name is a real server fact: GET /dashboard's
// workspace display name — the same field the shell's workspace block
// reads. The shell's already-painted name is the fallback; nothing is
// invented.
async function loadWorkspaceName(ctx) {
  try {
    const data = await req("/dashboard");
    const name = data && data.workspace && (data.workspace.display_name || data.workspace.name);
    if (name) { ctx.eyebrow.textContent = "Zintria · " + String(name); return; }
  } catch { /* fall through to the shell's painted name */ }
  const shellName = document.getElementById("shell-ws-name");
  const painted = shellName && shellName.textContent.trim();
  if (painted && painted !== "Your workspace") ctx.eyebrow.textContent = "Zintria · " + painted;
}

// "(you)" is proven identity only: state.js's myUserId, loaded from
// GET /auth/me through the ONE identity path. Unproven = no marker.
async function loadIdentity(ctx) {
  await ensureMyUserId(async () => {
    try {
      const r = await apiFetch("/auth/me", { headers: { ...authHeaders() } });
      if (!r.ok) return null;
      const j = await r.json().catch(() => null);
      return (j && j.user_id) || null;
    } catch { return null; }
  });
  if (ctx.merged.length) paintPeople(ctx);
}

async function loadPeople(ctx) {
  try {
    const [m, s] = await Promise.all([req("/members"), req("/records/staff")]);
    ctx.members = itemsOf(m);
    ctx.staff = itemsOf(s);
    ctx.merged = mergePeople(ctx.members, ctx.staff);
    ctx.peopleFailed = false;
    paintPeople(ctx);
  } catch {
    ctx.peopleFailed = true;
    paintPeople(ctx);
  }
}

// A row's role, derived only from the member's / staff record's real
// role fields: a recognised role key resolves through state.js's ONE
// role table; a descriptive role text (e.g. a job title the server
// sends as the role) is carried verbatim; anything else fails closed
// to Staff — the Owner/Staff pattern of the reference page.
function rowRole(row) {
  const known = new Set(roleOptions().map((o) => o.key));
  const memberKey = row.member ? normaliseRoleKey(String(row.member.role || "")) : "";
  const staffKey = row.staff ? normaliseRoleKey(String(row.staff.access_role || "")) : "";
  const job = (row.staff && row.staff.job_role) || "";
  if (known.has(memberKey)) {
    const label = effectiveRole(memberKey).label;
    return {
      pill: label, owner: memberKey === "owner",
      access: memberKey === "owner" ? "Owner · Full workspace access" : (job ? label + " · " + job : label + " · Workspace access"),
    };
  }
  if (row.member && row.member.role) {
    return { pill: known.has(staffKey) ? effectiveRole(staffKey).label : "Staff", owner: false, access: String(row.member.role) };
  }
  if (known.has(staffKey)) {
    const label = effectiveRole(staffKey).label;
    return { pill: label, owner: staffKey === "owner", access: job ? label + " · " + job : label + " · Workspace access" };
  }
  return { pill: "Staff", owner: false, access: job || "Staff · Workspace access" };
}

function paintPeople(ctx) {
  const box = ctx.pList;
  box.textContent = "";
  if (ctx.peopleFailed) {
    ctx.peopleSub.textContent = "People in this workspace.";
    const p = el("p", "tm-empty", "Team could not load. Try again.");
    p.appendChild(btn("tm-act", "Try again", () => loadAll(ctx)));
    box.appendChild(p);
    return;
  }
  // Leavers are not painted on this page (see the fix-pass report).
  const live = ctx.merged.filter((r) => !rowLeft(r));
  // GAP-CLOSING B3: theirs' demo People card leads with "Business Owner
  // (you)" (renderTeam, app.js L1059). The demo datasets carry no owner
  // member row, so in demo mode the owner row is painted from the demo
  // workspace itself, ahead of the dataset's people.
  if (activeDemo() && !live.some((r) => r.member && String(r.member.role || "").toLowerCase() === "owner")) {
    live.unshift({ name: "Business Owner (you)", member: { id: "demo-owner", role: "owner", status: "active" }, staff: null, demoOwner: true });
  }
  const invited = live.filter((r) => r.member && r.member.status === "invited").length;
  ctx.peopleSub.textContent = activeDemo()
    ? "Sample users · role preview only"
    : live.length + (live.length === 1 ? " person" : " people") + " in this workspace" +
      (invited ? " · " + invited + " invited" : "") +
      " · Roles are checked by the server on every request.";
  if (!live.length) { box.appendChild(el("p", "tm-empty", "No people yet.")); return; }
  const myId = getState().myUserId;
  for (const row of live) box.appendChild(paintRow(row, myId));
}

function paintRow(row, myId) {
  const div = el("div", "tm-person");
  const parts = String(row.name || "Person").trim().split(/\s+/);
  const ini = ((parts[0] || "P").charAt(0) + ((parts[1] || "").charAt(0))).toUpperCase();
  div.appendChild(el("span", "tm-avatar", ini));
  const copy = el("span", "tm-person-copy");
  const isMine = !!(myId && row.member && String(row.member.id) === String(myId));
  copy.appendChild(el("span", "tm-person-name", row.name + (isMine ? " (you)" : "")));
  const role = rowRole(row);
  copy.appendChild(el("span", "tm-person-sub", role.access));
  div.appendChild(copy);
  // The reference page's two pill styles: the plain status pill for
  // the owner, the draft status pill for everyone else.
  div.appendChild(el("span", "tm-person-status" + (role.owner ? "" : " tm-pill-draft"), role.pill));
  return div;
}

// GAP-CLOSING B3: theirs' demo invite form (openInviteForm, app.js —
// "Prepare a team invitation": Name / Email address / Role [Staff,
// Manager, Finance, Administrator] + "This creates a local invitation
// draft only. No email is sent."). Demo-only here: the live invitation
// flow stays on the Users screen, where this build's proven flow lives.
function openInviteForm(ctx) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const nameIn = el("input"); nameIn.type = "text"; nameIn.placeholder = "Team member name";
  const emailIn = el("input"); emailIn.type = "email"; emailIn.placeholder = "name@example.com";
  const roleSel = el("select");
  for (const r of ["Staff", "Manager", "Finance", "Administrator"]) {
    const o = el("option", null, r); o.value = r; roleSel.appendChild(o);
  }
  const starterBox = el("input"); starterBox.type = "checkbox";
  form.append(mkField("Name", nameIn), mkField("Email address", emailIn), mkField("Role", roleSel), mkField("New starter — in the live product this also creates their staff record and onboarding checklist", starterBox));
  body.appendChild(el("p", "helper-text", "This creates a local invitation draft only. No email is sent."));
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Prepare invite"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!nameIn.value.trim() || !emailIn.value.trim()) { status.textContent = "Enter a name and email."; return; }
    status.textContent = "Invitation draft prepared for " + nameIn.value.trim() + " as " + roleSel.value + (starterBox.checked ? ", marked as a new starter" : "") + ". No email was sent. (Demo: the draft is not stored on a server.)";
    nameIn.value = ""; emailIn.value = "";
  });
  body.append(form, status);
  showFormModal("Prepare a team invitation", body);
}

// ------------------------------------------------------------ WS18 staff paperwork
// STRICT gating: the section renders only when BOTH record reads
// succeed (the server enforces staff.read). Owner/HR-level roles
// (owner / ceo / admin / hr / manager / office_manager) see
// everyone's paperwork; any other viewer is filtered to their OWN
// name only — matched against the people list's proven identity.
const PAPERWORK_PRIV_ROLES = ["owner", "ceo", "admin", "hr", "manager", "office_manager", "general_manager"];
function tsStore(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function tsStoreSet(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* session only */ } }

async function loadPaperwork(ctx) {
  let contracts, training;
  try {
    const [c, t] = await Promise.all([req("/records/contract"), req("/records/training")]);
    contracts = itemsOf(c); training = itemsOf(t);
  } catch { ctx.paperHost.textContent = ""; return; } // no access -> no section at all
  ctx.contracts = contracts; ctx.training = training;
  paintPaperwork(ctx);
}
function paperworkVisible(ctx, rows) {
  const roleKey = effectiveRole(displayRoleKey()).key;
  if (PAPERWORK_PRIV_ROLES.includes(roleKey)) return rows;
  const myId = getState().myUserId;
  const mine = (ctx.merged || []).find((r) => r.member && myId && String(r.member.id) === String(myId));
  const myName = mine ? String(mine.name || "").trim().toLowerCase() : "";
  if (!myName) return [];
  return rows.filter((r) => String(r.person_name || "").trim().toLowerCase() === myName);
}
function paintPaperwork(ctx) {
  const host = ctx.paperHost;
  host.textContent = "";
  const contracts = paperworkVisible(ctx, ctx.contracts || []);
  const training = paperworkVisible(ctx, ctx.training || []);
  const roleKey = effectiveRole(displayRoleKey()).key;
  const priv = PAPERWORK_PRIV_ROLES.includes(roleKey);
  const card = el("section", "card tm-people");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Staff paperwork"), el("div", "card-subtitle", priv
    ? "Contracts, training, certificates and checks for everyone on the team — the same records the nursery surface uses. Expiry dates feed the renewals watch in Documents."
    : "Your own contract, training and certificates. Nobody else's paperwork is shown to you."));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  const people = [...new Set([...contracts.map((r) => r.person_name), ...training.map((r) => r.person_name)].filter(Boolean))].sort();
  if (!people.length) body.appendChild(el("p", "tm-empty", priv ? "No paperwork recorded yet." : "No paperwork recorded for you yet."));
  for (const name of people) {
    body.appendChild(el("h3", null, name));
    const list = el("div", "tm-people-list");
    for (const c of contracts.filter((r) => r.person_name === name)) {
      const row = el("div", "tm-person");
      const copy = el("span", "tm-person-copy");
      copy.append(el("span", "tm-person-name", "Contract · " + (c.job_title || c.contract_type || "Contract")), el("span", "tm-person-sub", "Starts " + (c.starts_on || "—") + (c.probation_ends_on ? " · Probation ends " + c.probation_ends_on : "") + (c.review_on ? " · Review " + c.review_on : "")));
      row.append(copy, el("span", "tm-person-status tm-pill-draft", c.status || "draft"));
      list.appendChild(row);
    }
    for (const t of training.filter((r) => r.person_name === name)) {
      const row = el("div", "tm-person");
      const copy = el("span", "tm-person-copy");
      copy.append(el("span", "tm-person-name", (t.course || "Training")), el("span", "tm-person-sub", "Done " + (t.done_on || "—") + (t.expires_on ? " · Expires " + t.expires_on + " (watched in Documents)" : "") + (t.certificate_ref ? " · Certificate " + t.certificate_ref : "")));
      row.append(copy, el("span", "tm-person-status tm-pill-draft", t.course_type || "training"));
      list.appendChild(row);
    }
    body.appendChild(list);
  }
  if (priv) {
    const acts = el("div", "inline-actions");
    acts.append(
      btn("btn btn-sm", "＋ Add contract", () => openPaperworkForm(ctx, "contract")),
      btn("btn btn-sm", "＋ Add training record", () => openPaperworkForm(ctx, "training")),
    );
    body.appendChild(acts);
  }
  card.appendChild(body);
  host.appendChild(card);
}
function openPaperworkForm(ctx, kind) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => { const f = el("div", "field" + (full ? " full" : "")); f.append(el("label", null, label), control); return f; };
  const nameIn = el("input"); nameIn.type = "text"; nameIn.placeholder = "Team member name";
  const fields = [mkField("Person", nameIn)];
  let payload = () => ({ person_name: nameIn.value.trim() });
  if (kind === "contract") {
    const typeIn = el("input"); typeIn.type = "text"; typeIn.value = "employment";
    const jobIn = el("input"); jobIn.type = "text"; jobIn.placeholder = "Job title";
    const startIn = el("input"); startIn.type = "date";
    const probIn = el("input"); probIn.type = "date";
    const statusSel = el("select");
    for (const s of ["draft", "awaiting_approval", "approved", "signed", "ended"]) { const o = el("option", null, s); o.value = s; statusSel.appendChild(o); }
    fields.push(mkField("Contract type", typeIn), mkField("Job title", jobIn), mkField("Starts", startIn), mkField("Probation ends", probIn), mkField("Status", statusSel));
    payload = () => ({ person_name: nameIn.value.trim(), contract_type: typeIn.value.trim() || "employment", job_title: jobIn.value.trim(), starts_on: startIn.value || null, probation_ends_on: probIn.value || null, status: statusSel.value });
  } else {
    const courseIn = el("input"); courseIn.type = "text"; courseIn.placeholder = "Course name";
    const ctypeIn = el("input"); ctypeIn.type = "text"; ctypeIn.placeholder = "first_aid, safeguarding…";
    const doneIn = el("input"); doneIn.type = "date";
    const expIn = el("input"); expIn.type = "date";
    const certIn = el("input"); certIn.type = "text"; certIn.placeholder = "Certificate reference";
    fields.push(mkField("Course", courseIn), mkField("Course type", ctypeIn), mkField("Done", doneIn), mkField("Expires", expIn), mkField("Certificate ref", certIn));
    payload = () => ({ person_name: nameIn.value.trim(), course: courseIn.value.trim(), course_type: ctypeIn.value.trim(), done_on: doneIn.value || null, expires_on: expIn.value || null, certificate_ref: certIn.value.trim() });
  }
  form.append(...fields);
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Save"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const rec = payload();
    if (!rec.person_name) { status.textContent = "Name the team member first."; return; }
    try {
      if (!activeDemo()) await req("/records/" + kind, { method: "POST", body: rec });
      else {
        const arr = kind === "contract" ? (ctx.contracts = [...(ctx.contracts || []), { id: "con-local-" + Date.now(), ...rec }]) : (ctx.training = [...(ctx.training || []), { id: "tr-local-" + Date.now(), ...rec }]);
        void arr;
      }
      closeFormModal();
      if (activeDemo()) paintPaperwork(ctx); else loadPaperwork(ctx);
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  body.append(form, status);
  showFormModal(kind === "contract" ? "Add a contract record" : "Add a training record", body);
}

// ------------------------------------------------------------ WS21 timesheets
async function loadTimesheets(ctx) {
  let view;
  try { view = await req("/timesheets"); } catch { ctx.tsHost.textContent = ""; return; }
  if (activeDemo()) {
    const key = "zintria-ts-" + ((activeDemo() || {}).code || "live");
    const overrides = tsStore(key, {});
    for (const item of view.items || []) {
      const o = overrides[item.shift_id];
      if (o) { item.timesheet = o; item.state = o.status; }
    }
    view.outstanding = (view.items || []).filter((i) => i.state === "missing" || i.state === "recorded").length;
  }
  ctx.tsView = view;
  paintTimesheets(ctx);
}
function paintTimesheets(ctx) {
  const host = ctx.tsHost;
  const view = ctx.tsView;
  if (!view) { host.textContent = ""; return; }
  host.textContent = "";
  const card = el("section", "card tm-people");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Timesheets — actual hours"), el("div", "card-subtitle", "Week of " + (view.week_start || "") + ". Planned vs actual, side by side. Pay runs on APPROVED actual hours; a shift with no approved actuals stays labelled planned in the payroll export — the two are never silently mixed. " + (view.outstanding ? view.outstanding + " outstanding." : "Nothing outstanding.")));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  const wrap = el("div", "table-wrap");
  const t = el("table", "data-table tbl-timesheets");
  const thead = el("thead"); const htr = el("tr");
  for (const h of ["Person", "Day", "Planned", "Actual", "Difference", "State", ""]) htr.appendChild(el("th", null, h));
  thead.appendChild(htr); t.appendChild(thead);
  const tbody = el("tbody");
  const items = view.items || [];
  if (!items.length) {
    const tr = el("tr"); const td = el("td", null, "No shifts on the rota this week.");
    td.colSpan = 7; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const item of items) {
    const tr = el("tr");
    const ts = item.timesheet;
    const actual = item.absence ? "— (absent)" : ts ? ts.actual_start + "–" + ts.actual_end + " (" + ts.actual_hours + "h)" : "Not recorded";
    const diff = item.absence ? "0h — " + (item.absence.kind_label || "absent") : ts ? ((ts.late_minutes > 0 ? ts.late_minutes + " min late · " : "") + (ts.diff_hours > 0 ? "+" : "") + ts.diff_hours + "h") : "—";
    const state = item.absence ? "Absent · " + (item.absence.kind_label || "") : item.state === "approved" ? "Approved" : item.state === "recorded" ? "Recorded — awaiting approval" : "Missing";
    tr.append(el("td", null, item.person_name || ""), el("td", null, item.works_on || ""), el("td", null, (item.planned_start || "") + "–" + (item.planned_end || "") + " (" + item.planned_hours + "h)"), el("td", null, actual), el("td", null, diff), el("td", null, state));
    const acts = el("div", "inline-actions");
    if (!item.absence && item.state !== "approved") acts.appendChild(btn("btn btn-sm", ts ? "Correct hours" : "Record hours", () => openTimesheetForm(ctx, item)));
    if (!item.absence && item.state === "recorded" && view.can_approve) acts.appendChild(btn("btn btn-sm btn-primary", "Approve", async () => {
      try {
        if (!activeDemo()) await req("/timesheets/" + encodeURIComponent(ts.id) + "/approve", { method: "POST", body: {} });
        else {
          const key = "zintria-ts-" + ((activeDemo() || {}).code || "live");
          const overrides = tsStore(key, {});
          overrides[item.shift_id] = { ...ts, status: "approved" };
          tsStoreSet(key, overrides);
        }
        loadTimesheets(ctx);
      } catch (err) { /* surfaced by reload state */ }
    }));
    const td = el("td"); td.appendChild(acts); tr.appendChild(td);
    tbody.appendChild(tr);
  }
  t.appendChild(tbody); wrap.appendChild(t); body.appendChild(wrap);
  card.appendChild(body);
  host.appendChild(card);
}
function openTimesheetForm(ctx, item) {
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => { const f = el("div", "field" + (full ? " full" : "")); f.append(el("label", null, label), control); return f; };
  const ts = item.timesheet || {};
  const startIn = el("input"); startIn.type = "time"; startIn.value = ts.actual_start || item.planned_start || "";
  const endIn = el("input"); endIn.type = "time"; endIn.value = ts.actual_end || item.planned_end || "";
  const breakIn = el("input"); breakIn.type = "number"; breakIn.min = "0"; breakIn.value = ts.break_minutes != null ? ts.break_minutes : 0;
  form.append(mkField("Actual start", startIn), mkField("Actual finish", endIn), mkField("Break (minutes)", breakIn));
  body.appendChild(el("p", "helper-text", item.person_name + " · " + item.works_on + " · planned " + item.planned_start + "–" + item.planned_end + ". A correction is recorded as a correction — the previous figures stay in the record, and the timesheet goes back to awaiting approval."));
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const save = btn("btn btn-primary", "Save hours"); save.type = "submit";
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!startIn.value || !endIn.value) { status.textContent = "Give the actual start and finish times."; return; }
    const payload = { rota_shift_id: item.shift_id, actual_start: startIn.value, actual_end: endIn.value, break_minutes: Number(breakIn.value) || 0 };
    try {
      if (!activeDemo()) await req("/timesheets", { method: "POST", body: payload });
      else {
        const hm = (x) => { const [h, m] = String(x).slice(0, 5).split(":").map(Number); return h * 60 + m; };
        let mins = hm(payload.actual_end) - hm(payload.actual_start); if (mins <= 0) mins += 1440;
        const actualHours = Math.round(Math.max(0, mins - payload.break_minutes) / 60 * 100) / 100;
        const rec = { id: ts.id || "ts-local-" + Date.now(), rota_shift_id: item.shift_id, person_name: item.person_name, works_on: item.works_on, actual_start: payload.actual_start, actual_end: payload.actual_end, break_minutes: payload.break_minutes, status: "recorded", planned_hours: item.planned_hours, actual_hours: actualHours, diff_hours: Math.round((actualHours - item.planned_hours) * 100) / 100, late_minutes: hm(payload.actual_start) - hm(item.planned_start), corrections: ts.corrections || [] };
        const key = "zintria-ts-" + ((activeDemo() || {}).code || "live");
        const overrides = tsStore(key, {});
        overrides[item.shift_id] = rec;
        tsStoreSet(key, overrides);
      }
      closeFormModal();
      loadTimesheets(ctx);
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  body.append(form, status);
  showFormModal("Record actual hours", body);
}


// ------------------------------------------------------------ item L (24 Dec 2026): Team additions
// Starter checklists, leavers & handovers, the people-record sections
// (appraisals, disciplinary & grievance, pensions, fit notes, return
// to work, TOIL), absence patterns + leave balances, the pay-run pack
// and the org chart. Records ride the generic records API; demo writes
// go to the same localStorage stores demo-data.js reads.
const HR_ROLES = ["owner", "ceo", "hr"];
function batchKey(name) { const d = activeDemo(); return "zintria-batch-" + (d ? d.code : "live") + "-" + name; }
function batchLoad(name, fallback) { try { const v = localStorage.getItem(batchKey(name)); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function batchSave(name, v) { try { localStorage.setItem(batchKey(name), JSON.stringify(v)); } catch { /* session only */ } }
function teamCard(host, title, sub) {
  const card = el("section", "card tm-people");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", title));
  if (sub) titles.append(el("div", "card-subtitle", sub));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  host.appendChild(card);
  return body;
}
function mkF2(label, control, full) { const f = el("div", "field" + (full ? " full" : "")); f.append(el("label", null, label), control); return f; }
function textIn2(placeholder) { const i = el("input"); i.type = "text"; if (placeholder) i.placeholder = placeholder; return i; }
function dateIn2() { const i = el("input"); i.type = "date"; return i; }
function numIn2() { const i = el("input"); i.type = "number"; i.step = "any"; return i; }
function selIn2(options, value) { const s2 = el("select"); for (const [v, l] of options) { const o = el("option", null, l); o.value = v; if (String(v) === String(value)) o.selected = true; s2.appendChild(o); } return s2; }

async function loadTeamExtras(ctx) {
  const host = ctx.extraHost;
  if (!host) return;
  host.textContent = "";
  const demo = !!activeDemo();
  const roleKey = effectiveRole(displayRoleKey()).key;
  const hr = HR_ROLES.includes(roleKey);
  const priv = PAPERWORK_PRIV_ROLES.includes(roleKey);
  paintChecklists(ctx, host, demo);
  if (hr) paintLeavers(ctx, host, demo);
  paintRecordsSection(ctx, host, demo, {
    kind: "appraisal", title: "Appraisals", privOnly: false,
    sub: priv ? "Reviews for everyone on the team." : "Your own appraisals.",
    fields: [
      { key: "person_name", label: "Person", type: "text" },
      { key: "review_on", label: "Review date", type: "date" },
      { key: "reviewer", label: "Reviewer", type: "text" },
      { key: "notes", label: "Notes", type: "text" },
      { key: "agreed_actions", label: "Agreed actions", type: "text" },
      { key: "next_on", label: "Next review", type: "date" },
    ],
    line: (r) => (r.person_name || "") + " · Review " + (r.review_on || "—") + (r.reviewer ? " by " + r.reviewer : "") + (r.next_on ? " · Next " + r.next_on : ""),
  });
  if (hr) {
    paintRecordsSection(ctx, host, demo, {
      kind: "disciplinary_case", title: "Disciplinary cases", privOnly: true,
      sub: "Owner and HR only. The person's own rows are also visible to them in the live product.",
      fields: [
        { key: "person_name", label: "Person", type: "text" },
        { key: "opened_on", label: "Opened", type: "date" },
        { key: "what_happened", label: "What happened", type: "text" },
        { key: "stage", label: "Stage", type: "text" },
        { key: "outcome", label: "Outcome", type: "text" },
        { key: "hearing_on", label: "Hearing date", type: "date" },
      ],
      line: (r) => (r.person_name || "") + " · Opened " + (r.opened_on || "—") + (r.stage ? " · " + r.stage : "") + (r.outcome ? " · " + r.outcome : ""),
    });
    paintRecordsSection(ctx, host, demo, {
      kind: "grievance_case", title: "Grievance cases", privOnly: true,
      sub: "Owner and HR only. The person's own rows are also visible to them in the live product.",
      fields: [
        { key: "person_name", label: "Person", type: "text" },
        { key: "raised_on", label: "Raised", type: "date" },
        { key: "grievance", label: "Grievance", type: "text" },
        { key: "stage", label: "Stage", type: "text" },
        { key: "outcome", label: "Outcome", type: "text" },
        { key: "appeal_state", label: "Appeal", type: "select", options: [["none", "None"], ["raised", "Raised"], ["heard", "Heard"]] },
      ],
      line: (r) => (r.person_name || "") + " · Raised " + (r.raised_on || "—") + (r.stage ? " · " + r.stage : "") + (r.appeal_state && r.appeal_state !== "none" ? " · Appeal " + r.appeal_state : ""),
    });
  }
  paintRecordsSection(ctx, host, demo, {
    kind: "pension_record", title: "Pension records", privOnly: false,
    sub: "Auto-enrolment position per person. Zintria records it — it does not run the pension scheme.",
    fields: [
      { key: "person_name", label: "Person", type: "text" },
      { key: "scheme_name", label: "Scheme", type: "text" },
      { key: "status", label: "Status", type: "select", options: [["enrolled", "Enrolled"], ["opted_out", "Opted out"], ["postponed", "Postponed"], ["not_eligible", "Not eligible"], ["not_assessed", "Not assessed"]] },
      { key: "assessed_on", label: "Assessed", type: "date" },
      { key: "employer_pct", label: "Employer %", type: "number" },
      { key: "employee_pct", label: "Employee %", type: "number" },
    ],
    line: (r) => (r.person_name || "") + " · " + (r.scheme_name || "Scheme") + " · " + (r.status || "") + (r.employer_pct != null && r.employer_pct !== "" ? " · Employer " + r.employer_pct + "%" : ""),
  });
  paintRecordsSection(ctx, host, demo, {
    kind: "fit_note", title: "Fit notes", privOnly: false,
    sub: "Fit notes and the adjustments agreed while someone is off or returning.",
    fields: [
      { key: "person_name", label: "Person", type: "text" },
      { key: "issued_on", label: "Issued", type: "date" },
      { key: "expires_on", label: "Expires", type: "date" },
      { key: "adjustments", label: "Adjustments", type: "text" },
      { key: "notes", label: "Notes", type: "text" },
    ],
    line: (r) => (r.person_name || "") + " · Issued " + (r.issued_on || "—") + (r.expires_on ? " · Expires " + r.expires_on : ""),
  });
  paintRecordsSection(ctx, host, demo, {
    kind: "return_to_work", title: "Return to work", privOnly: false,
    sub: "Return-to-work records after an absence.",
    fields: [
      { key: "person_name", label: "Person", type: "text" },
      { key: "returned_on", label: "Returned", type: "date" },
      { key: "adjustments", label: "Adjustments", type: "text" },
      { key: "follow_up_on", label: "Follow-up", type: "date" },
      { key: "notes", label: "Notes", type: "text" },
    ],
    line: (r) => (r.person_name || "") + " · Returned " + (r.returned_on || "—") + (r.follow_up_on ? " · Follow-up " + r.follow_up_on : ""),
  });
  paintRecordsSection(ctx, host, demo, {
    kind: "toil", title: "Time off in lieu (TOIL)", privOnly: false,
    sub: "Hours earned and taken, per person.",
    fields: [
      { key: "person_name", label: "Person", type: "text" },
      { key: "on_date", label: "Date", type: "date" },
      { key: "kind", label: "Earned or taken", type: "select", options: [["earned", "Earned"], ["taken", "Taken"]] },
      { key: "hours", label: "Hours", type: "number" },
      { key: "note", label: "Note", type: "text" },
    ],
    line: (r) => (r.person_name || "") + " · " + (r.kind || "") + " " + (r.hours != null ? r.hours : "") + "h on " + (r.on_date || "—"),
  });
  paintAbsence(ctx, host, demo);
  if (hr) paintPayrollPack(ctx, host, demo);
  paintOrgChart(ctx, host, demo);
}

// (i) starter checklists — one per staff record, loaded on demand.
function paintChecklists(ctx, host, demo) {
  const staff = ctx.staff || [];
  if (!staff.length) return;
  const body = teamCard(host, "Starter checklists", "The onboarding checklist seeded when a starter joins — right to work, contract, pay details, emergency contact and training.");
  for (const person of staff) {
    const row = el("div", "tm-person");
    const copy = el("span", "tm-person-copy");
    copy.append(el("span", "tm-person-name", person.name || person.person_name || "Person"));
    row.append(copy);
    const detail = el("div");
    row.appendChild(btn("tm-act", "Checklist", async () => {
      detail.textContent = "Loading…";
      try {
        const j = await req("/records/staff/" + encodeURIComponent(person.id) + "/checklist");
        detail.textContent = "";
        for (const item of (j.items || [])) {
          const r2 = el("div", "tm-person");
          r2.append(el("span", "tm-person-name", (item.done ? "✓ " : "○ ") + (item.label || item.key)), el("span", "tm-person-sub", item.detail || ""));
          detail.appendChild(r2);
        }
        detail.appendChild(el("p", "tm-note", j.complete ? "Checklist complete." : (j.outstanding != null ? j.outstanding + " item(s) outstanding." : "")));
      } catch (err) { detail.textContent = ""; detail.appendChild(el("p", "tm-note", errorStatus(err, FALLBACK_MSG))); }
    }));
    const wrap = el("div");
    wrap.append(row, detail);
    body.appendChild(wrap);
  }
}

// (ii) leavers & handovers — owner/HR only.
function paintLeavers(ctx, host, demo) {
  const body = teamCard(host, "Leaving & handovers", "Start a handover when someone leaves: everything still open is gathered into one pack, each item is reassigned, and the handover only completes when nothing is left open.");
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const listHost = el("div");
  const people = (ctx.merged || []).filter((r) => r.member && !rowLeft(r));
  const form = el("form", "form-grid");
  const personSel = el("select");
  for (const r of people) { const o = el("option", null, r.name); o.value = String(r.member.id); personSel.appendChild(o); }
  const dayIn = dateIn2();
  form.append(mkF2("Person leaving", personSel), mkF2("Last working day", dayIn));
  const start = btn("btn btn-primary", "Start handover"); start.type = "submit";
  form.appendChild(start);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const person = people.find((r) => String(r.member.id) === personSel.value);
    if (!person || !dayIn.value) { status.textContent = "Pick the person and their last working day."; return; }
    try {
      if (demo) {
        const rows = batchLoad("handovers", []);
        const items = [];
        try {
          const tj = await req("/tasks");
          for (const t of itemsOf(tj)) {
            const done = t.done === true || ["completed", "complete", "done"].includes(String(t.status || "").toLowerCase());
            if (!done) items.push({ id: "hi-" + t.id, kind: "task", label: t.title || "Task", detail: t.due_on || t.due_at || "", state: "open", assigned_to_name: person.name });
          }
        } catch { /* items stay empty */ }
        rows.unshift({ id: "ho-" + Date.now(), leaver_user_id: person.member.id, leaver_name: person.name, last_working_day: dayIn.value, status: "open", successor_user_id: null, items, created_at: new Date().toISOString() });
        batchSave("handovers", rows);
        status.textContent = "Handover started for " + person.name + " (demo).";
      } else {
        await req("/handovers", { method: "POST", body: { leaver_user_id: Number(person.member.id), last_working_day: dayIn.value } });
        status.textContent = "Handover started for " + person.name + ".";
      }
      paintHandoverList();
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  body.append(form, listHost, status);
  const paintHandoverList = async () => {
    listHost.textContent = "";
    let handovers = [];
    if (demo) handovers = batchLoad("handovers", []);
    else { try { handovers = itemsOf(await req("/handovers")); } catch { handovers = []; } }
    if (!handovers.length) { listHost.appendChild(el("p", "tm-empty", "No handovers yet.")); return; }
    for (const h of handovers) {
      const row = el("div", "tm-person");
      const copy = el("span", "tm-person-copy");
      copy.append(el("span", "tm-person-name", (h.leaver_name || "Leaver") + " — last day " + (h.last_working_day || "")), el("span", "tm-person-sub", "Status: " + (h.status || "open")));
      row.append(copy, btn("tm-act", "Open pack", () => openHandoverPack(ctx, demo, h, status, paintHandoverList)));
      listHost.appendChild(row);
    }
  };
  paintHandoverList();
}
async function openHandoverPack(ctx, demo, h, status, refresh) {
  let pack = h;
  if (!demo) { try { pack = await req("/handovers/" + encodeURIComponent(h.id)); } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); return; } }
  const bodyEl = el("div");
  const items = pack.items || [];
  bodyEl.appendChild(el("p", "helper-text", items.length ? items.filter((i) => i.state === "open").length + " item(s) still open. The handover cannot complete while anything is open — the server refuses it and says why." : "Nothing is open in this pack."));
  const people = (ctx.merged || []).filter((r) => r.member);
  for (const item of items) {
    const row = el("div", "tm-person");
    const copy = el("span", "tm-person-copy");
    copy.append(el("span", "tm-person-name", (item.label || item.kind || "Item") + " — " + (item.state || "open")), el("span", "tm-person-sub", item.detail || ""));
    row.appendChild(copy);
    if (item.state === "open") {
      const toSel = el("select");
      for (const r of people) { const o = el("option", null, r.name); o.value = String(r.member.id); toSel.appendChild(o); }
      row.append(toSel, btn("tm-act", "Reassign", async () => {
        try {
          if (demo) {
            const rows = batchLoad("handovers", []);
            const hh = rows.find((x) => String(x.id) === String(pack.id));
            const it = hh && (hh.items || []).find((x) => String(x.id) === String(item.id));
            if (it) { it.state = "reassigned"; it.assigned_to_name = (people.find((r) => String(r.member.id) === toSel.value) || {}).name || ""; }
            batchSave("handovers", rows);
          } else {
            await req("/handovers/" + encodeURIComponent(pack.id) + "/items/" + encodeURIComponent(item.id) + "/reassign", { method: "POST", body: { to_user_id: Number(toSel.value) } });
          }
          closeFormModal();
          status.textContent = "Item reassigned.";
          refresh();
        } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
      }));
    }
    bodyEl.appendChild(row);
  }
  const acts = el("div", "heading-actions");
  acts.append(btn("btn", "Close", () => closeFormModal()), btn("btn btn-primary", "Complete handover", async () => {
    try {
      if (demo) {
        const rows = batchLoad("handovers", []);
        const hh = rows.find((x) => String(x.id) === String(pack.id));
        const open = hh ? (hh.items || []).filter((i) => i.state === "open").length : 0;
        if (open) throw new Error("This handover still has " + open + " open item(s) — reassign or close them first. (Demo mirrors the server's refusal.)");
        if (hh) hh.status = "complete";
        batchSave("handovers", rows);
      } else {
        await req("/handovers/" + encodeURIComponent(pack.id) + "/complete", { method: "POST", body: {} });
      }
      closeFormModal();
      status.textContent = "Handover completed.";
      refresh();
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  }));
  bodyEl.appendChild(acts);
  showFormModal("Handover — " + (pack.leaver_name || "leaver"), bodyEl);
}

// (iv) generic people-record sections.
async function paintRecordsSection(ctx, host, demo, spec) {
  const body = teamCard(host, spec.title, spec.sub);
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const listHost = el("div");
  body.append(listHost, status);
  let rows = [];
  const load = async () => {
    listHost.textContent = "";
    if (demo) rows = batchLoad("records-" + spec.kind, []);
    else { try { rows = itemsOf(await req("/records/" + spec.kind)); } catch { rows = []; } }
    // non-priv viewers see only their own rows (the server also gates)
    const roleKey = effectiveRole(displayRoleKey()).key;
    if (!PAPERWORK_PRIV_ROLES.includes(roleKey)) {
      const myName = ((ctx.merged || []).find((r) => r.member && String(r.member.id) === String(getState().myUserId)) || {}).name || "";
      rows = rows.filter((r) => myName && r.person_name === myName);
    }
    if (!rows.length) listHost.appendChild(el("p", "tm-empty", "Nothing recorded yet."));
    for (const r of rows) {
      const row = el("div", "tm-person");
      const copy = el("span", "tm-person-copy");
      copy.append(el("span", "tm-person-name", spec.line(r)));
      row.appendChild(copy);
      listHost.appendChild(row);
    }
  };
  const form = el("form", "form-grid");
  const controls = {};
  for (const f of spec.fields) {
    const c = f.type === "date" ? dateIn2() : f.type === "number" ? numIn2() : f.type === "select" ? selIn2(f.options, f.options[0][0]) : textIn2(f.label);
    controls[f.key] = c;
    form.append(mkF2(f.label, c));
  }
  const add = btn("btn btn-sm btn-primary", "Add"); add.type = "submit";
  form.appendChild(add);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const rec = {};
    for (const f of spec.fields) { const v = controls[f.key].value; rec[f.key] = f.type === "number" ? (v === "" ? null : Number(v)) : (v === "" ? null : v); }
    if (!rec.person_name) { status.textContent = "Name the person first."; return; }
    try {
      if (demo) { const all = batchLoad("records-" + spec.kind, []); all.unshift({ id: Date.now(), ...rec }); batchSave("records-" + spec.kind, all); }
      else await req("/records/" + spec.kind, { method: "POST", body: rec });
      status.textContent = "Saved.";
      load();
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  body.appendChild(form);
  load();
}

function paintAbsence(ctx, host, demo) {
  const body = teamCard(host, "Absence patterns & leave balances", "Patterns are flagged from the absence records — episodes, days and the watch window are set by the business. Leave balances include TOIL.");
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  body.appendChild(status);
  (async () => {
    try {
      const p = await req("/absence/patterns");
      const s2 = (p && p.settings) || {};
      body.appendChild(el("p", "tm-note", "Watch: " + (s2.episodes != null ? s2.episodes : 3) + " episodes or " + (s2.days != null ? s2.days : 8) + " days within " + (s2.window_days != null ? s2.window_days : 180) + " days" + (s2.enabled === false ? " (watch off)" : "") + "."));
      const flags = (p && p.flags) || [];
      if (!flags.length) body.appendChild(el("p", "tm-empty", "No absence patterns flagged."));
      for (const f of flags) body.appendChild(el("p", "tm-note", (f.person_name || "Person") + ": " + (f.episodes != null ? f.episodes + " episodes, " : "") + (f.days != null ? f.days + " days" : "") + (f.note ? " — " + f.note : "")));
    } catch { body.appendChild(el("p", "tm-note", "Absence patterns are visible to the owner and HR.")); }
    try {
      const lb = await req("/absence/leave-balances");
      const rows = (lb && (lb.leave_balances || lb.items)) || [];
      for (const r of rows) body.appendChild(el("p", "tm-note", (r.person_name || "") + ": allowance " + (r.allowance_days != null ? r.allowance_days : "—") + " days, taken " + (r.taken_days != null ? r.taken_days : "—") + ", remaining " + (r.remaining != null ? r.remaining : (r.remaining_days != null ? r.remaining_days : "—")) + "."));
      for (const t of ((lb && lb.toil) || [])) body.appendChild(el("p", "tm-note", (t.person_name || "") + " TOIL: earned " + t.earned + "h, taken " + t.taken + "h, balance " + t.balance + "h."));
    } catch { /* balances hidden without access */ }
  })();
}

function paintPayrollPack(ctx, host, demo) {
  const body = teamCard(host, "Pay-run pack", "The pack for whoever runs payroll: approved hours, starters, leavers, pay changes, absence, TOIL balances and CIS deductions for the period. Zintria does not calculate tax or National Insurance and does not file with HMRC.");
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const form = el("form", "form-grid");
  const fromIn = dateIn2(); const toIn = dateIn2();
  const now = new Date();
  fromIn.value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-01";
  toIn.value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  form.append(mkF2("From", fromIn), mkF2("To", toIn));
  const acts = el("div", "heading-actions");
  const view = btn("btn btn-primary", "View pack"); view.type = "submit";
  const csvBtn = btn("btn", "Download CSV", async () => {
    try {
      if (demo) {
        const pack = await req("/payroll/pack?from=" + fromIn.value + "&to=" + toIn.value);
        downloadTextLocal((pack && pack.hours_csv) || "", "payroll-pack.csv", "text/csv");
      } else {
        const r = await apiFetch(tenantBase() + "/payroll/pack.csv?from=" + encodeURIComponent(fromIn.value) + "&to=" + encodeURIComponent(toIn.value), { headers: authHeaders() });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const blob = await r.blob();
        const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "payroll-pack.csv"; document.body.appendChild(a); a.click(); a.remove();
      }
      status.textContent = "CSV downloaded.";
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  acts.append(view, csvBtn);
  form.appendChild(acts);
  const out = el("div");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    out.textContent = "Loading…";
    try {
      const pack = await req("/payroll/pack?from=" + encodeURIComponent(fromIn.value) + "&to=" + encodeURIComponent(toIn.value));
      out.textContent = "";
      const ts = pack.timesheets || {};
      out.append(
        el("p", "tm-note", "Approved timesheets: " + (ts.approved != null ? ts.approved : "—") + " · recorded but not approved: " + (ts.recorded_unapproved != null ? ts.recorded_unapproved : "—") + "."),
        el("p", "tm-note", "Starters: " + ((pack.starters || []).length) + " · Leavers: " + ((pack.leavers || []).length) + " · Pay changes: " + ((pack.pay_changes || []).length) + " · Absence entries: " + ((pack.absence || []).length) + " · CIS deductions: " + ((pack.cis_deductions || []).length) + "."),
        el("p", "tm-note", "TOIL balances: " + ((pack.toil_balances || []).map((t) => t.person + " " + t.balance_hours + "h").join("; ") || "none") + "."),
      );
      if (pack.boundary) out.appendChild(el("p", "tm-note", pack.boundary));
    } catch (err) { out.textContent = ""; status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  body.append(form, out, status);
}
function downloadTextLocal(text, filename, type) {
  const blob = new Blob([text], { type: type || "text/plain" });
  const a = el("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
}

function paintOrgChart(ctx, host, demo) {
  const body = teamCard(host, "Org chart", "Who reports to whom, from the staff records. This is a view — reporting lines are edited on each person's staff record.");
  (async () => {
    try {
      const j = await req("/org-chart");
      const nodes = (j && j.nodes) || [];
      if (!nodes.length) { body.appendChild(el("p", "tm-empty", "No staff records yet.")); return; }
      const byId = new Map(nodes.map((n) => [String(n.id), n]));
      const children = new Map();
      const roots = [];
      for (const n of nodes) {
        const parent = n.reports_to != null ? byId.get(String(n.reports_to)) : null;
        if (parent) { if (!children.has(parent.id)) children.set(parent.id, []); children.get(parent.id).push(n); }
        else roots.push(n);
      }
      const renderNode = (n, depth) => {
        const wrap = el("div");
        wrap.style.marginLeft = (depth * 18) + "px";
        wrap.appendChild(el("p", "tm-note", n.name + (n.job_role ? " — " + n.job_role : "") + (n.reports_to_missing ? " (manager not on record)" : "")));
        for (const c of (children.get(n.id) || [])) wrap.appendChild(renderNode(c, depth + 1));
        return wrap;
      };
      for (const r of roots) body.appendChild(renderNode(r, 0));
    } catch { body.appendChild(el("p", "tm-note", "The org chart could not be loaded.")); }
  })();
}
