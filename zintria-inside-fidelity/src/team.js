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
import { getState, consumeDirty, subscribe, setViewedRole, roleOptions, normaliseRoleKey, effectiveRole, ensureMyUserId } from "./state.js";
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
  const currentRole = effectiveRole(getState().viewedRole || getState().realRole || "staff").key;
  if ([...roleSel.options].some((o) => o.value === currentRole)) roleSel.value = currentRole;
  viewAs.appendChild(roleSel);
  viewAs.appendChild(btn("tm-act tm-viewas-apply", "Apply role preview", () => setViewedRole(roleSel.value)));
  cardBody.appendChild(viewAs);
  cardBody.appendChild(el("p", "tm-note", activeDemo() ? "Role preview is for demonstration only. Connected workspace permissions are enforced by the server." : "Role preview changes what you see only. Workspace permissions are enforced by the server."));
  peopleBox.appendChild(cardBody);
  root.appendChild(peopleBox);
  Object.assign(ctx, { pList, peopleSub, roleSel });

  // A role apply made anywhere (this card's Apply button, or the shell
  // rail's picker) keeps this card's dropdown on the same role, and
  // marks the page stale — payloads are role-filtered server-side, so
  // the people list re-derives on the next arrival, never mid-view.
  subscribe((key, eff) => {
    if (key !== "roleApplied") return;
    ctx.stale = true;
    if (eff && eff.key && [...ctx.roleSel.options].some((o) => o.value === eff.key)) ctx.roleSel.value = eff.key;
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
  form.append(mkField("Name", nameIn), mkField("Email address", emailIn), mkField("Role", roleSel));
  body.appendChild(el("p", "helper-text", "This creates a local invitation draft only. No email is sent."));
  const status = el("p", "tm-note"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Prepare invite"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!nameIn.value.trim() || !emailIn.value.trim()) { status.textContent = "Enter a name and email."; return; }
    status.textContent = "Invitation draft prepared for " + nameIn.value.trim() + " as " + roleSel.value + ". No email was sent. (Demo: the draft is not stored on a server.)";
    nameIn.value = ""; emailIn.value = "";
  });
  body.append(form, status);
  showFormModal("Prepare a team invitation", body);
}
