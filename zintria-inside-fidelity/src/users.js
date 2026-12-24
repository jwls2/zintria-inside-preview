// users.js — People & access, Phase 2 Wave 3 (spec:
// research/wave3-spec-2026-12-19.md §3). ONE screen for members' access:
// the P1 list, one person detail (role / areas / approve-alone / remove
// access), and the invite family (P2/P3/P4) built to the source-verified
// contracts. The role select shows EXACTLY P1's roles — the built-ins are
// the only assignable values; custom roles are not assignable through
// this API (§1.3.1, backend gap) and no string here implies otherwise.
// Leaving is NOT here (§3.3): it lives on Team rows; this screen removes
// access (P6), a different act with a different route.
// Foundations discipline: every call through api.js, shared state only
// via state.js, paint only inside this screen's mount, no timers, no
// role logic of this screen's own (the router gate owns arrival). A
// queued (never-stored) write is never reported as saved — req() throws
// it, exactly as in team.js/documents.js.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { activeDemo } from "./domain.js";
function nurseryPackOk() { const s = getState(); const d = activeDemo(); return s.pack === "nursery" || s.pack === "childcare" || (d && d.pack === "nursery"); }
function roleVisible(r) { return nurseryPackOk() || r.group !== "business"; }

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
  const lab = el("label", "us-field");
  lab.appendChild(el("span", "us-field-label", labelText));
  lab.appendChild(input);
  return lab;
}
function textInput(cls, value) {
  const i = el("input", cls);
  i.type = "text";
  if (value != null) i.value = value;
  return i;
}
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

// ------------------------------------------------------------ the screen
export function mountUsers(root) {
  root.textContent = "";
  root.classList.add("users");
  const ctx = {
    root,
    data: null,          // the P1 payload of this arrival only — never cached across arrivals
    selectedId: null,    // person detail open for this id, or null for the list
    inviteLink: null,    // { personId, link } — the link box currently open
    inviteSentFor: null, // personId whose invite email has been sent this view
    stale: true,
    onUsers: true,
  };
  root.appendChild(el("h1", "us-h", "People & access"));
  // Restyle §3.3 item 1: demo pageHead Invite action — its real job is to
  // bring the proven invite form (below, in this screen) into view. It
  // POSTs nothing itself; the invite flow (§3.2/§7.3) is untouched.
  const headInvite = btn("primary us-head-invite", "Invite team member", () => {
    ctx.inviteBox.hidden = false;
    ctx.inviteBox.scrollIntoView({ block: "start" });
    const f = ctx.inviteBox.querySelector("input");
    if (f) f.focus({ preventScroll: true });
  });
  root.appendChild(headInvite);
  const status = el("p", "us-status"); status.setAttribute("role", "status");
  ctx.status = status;
  const listBox = el("div", "us-list");
  const detailBox = el("div", "us-detail");
  detailBox.hidden = true;
  const inviteBox = el("div", "us-invite");
  root.append(status, listBox, detailBox, inviteBox);
  Object.assign(ctx, { listBox, detailBox, inviteBox });
  buildInviteForm(ctx);

  // Role switch while sitting here: mark stale only (contract A.6.2 —
  // P1 is role-filtered server-side; re-derive on next arrival).
  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "users";
    if (here && !ctx.onUsers) { ctx.stale = false; consumeDirty("users"); loadPeople(ctx); }
    ctx.onUsers = here;
  });

  loadPeople(ctx);
  return ctx;
}

async function loadPeople(ctx, { keepDetail = false } = {}) {
  try {
    ctx.data = await req("/people");
    ctx.loadFailed = false;
  } catch {
    ctx.data = null;
    ctx.loadFailed = true;
  }
  if (!keepDetail) { /* list repaint below honours ctx.selectedId */ }
  paint(ctx);
}

function paint(ctx) {
  if (ctx.loadFailed || !ctx.data) {
    ctx.listBox.hidden = false;
    ctx.detailBox.hidden = true;
    ctx.inviteBox.hidden = true;
    ctx.listBox.textContent = "";
    const p = el("p", "us-empty", "People & access could not load. Try again.");
    p.appendChild(btn("us-act", "Try again", () => loadPeople(ctx)));
    ctx.listBox.appendChild(p);
    return;
  }
  fillInviteRoles(ctx);
  ctx.inviteBox.hidden = !!ctx.selectedId;
  if (ctx.selectedId) {
    const item = itemsOf(ctx.data).find((x) => x.id === ctx.selectedId);
    if (item) { paintDetail(ctx, item); return; }
    ctx.selectedId = null;
  }
  ctx.detailBox.hidden = true;
  ctx.listBox.hidden = false;
  paintList(ctx);
}

// The invite form's Role select is fed by the same P1 roles list; it is
// (re)filled whenever a P1 payload lands.
function fillInviteRoles(ctx) {
  const sel = ctx.inviteRoleSel;
  if (!sel || !ctx.data) return;
  const cur = sel.value;
  sel.textContent = "";
  for (const r of (ctx.data.roles || []).filter(roleVisible)) {
    const o = el("option", null, r.label);
    o.value = r.key;
    sel.appendChild(o);
  }
  if (cur && (ctx.data.roles || []).some((r) => r.key === cur)) sel.value = cur;
}

function statusOf(item) {
  if (item.left) return "Left";
  return item.status === "invited" ? "Invited" : "Active";
}

function paintList(ctx) {
  const box = ctx.listBox;
  box.textContent = "";
  for (const item of itemsOf(ctx.data)) {
    const row = el("div", "us-person");
    row.dataset.personId = item.id;
    // Restyle §3.3 item 2: demo .profile-avatar initials, as Team §2.2.
    const _parts = String(item.name || item.email || "Person").trim().split(/\s+/);
    const _ini = ((_parts[0] || "P").charAt(0) + ((_parts[1] || "").charAt(0))).toUpperCase();
    row.appendChild(el("span", "us-avatar", _ini));
    row.appendChild(el("span", "us-person-name", item.name || item.email || "Person"));
    if (item.email && item.name) row.appendChild(el("span", "us-person-email", item.email));
    row.appendChild(el("span", "us-person-role", item.label || ""));
    row.appendChild(el("span", "us-person-status", statusOf(item)));
    if (item.me) row.appendChild(el("span", "us-person-you", "You"));
    if (ctx.inviteSentFor === item.id) row.appendChild(el("span", "us-person-sent", "Invite sent."));
    row.appendChild(btn("us-act", "Open", () => { ctx.selectedId = item.id; paint(ctx); }));
    box.appendChild(row);
  }
}

// ------------------------------------------------------------ person detail (§3.1)
function paintDetail(ctx, item) {
  ctx.listBox.hidden = true;
  const box = ctx.detailBox;
  box.hidden = false;
  box.textContent = "";
  box.appendChild(btn("us-act", "Back", () => { ctx.selectedId = null; ctx.inviteLink = null; paint(ctx); }));
  box.appendChild(el("p", "us-detail-head", (item.name || item.email || "Person") + (item.email && item.name ? " · " + item.email : "")));
  const status = el("p", "us-status"); status.setAttribute("role", "status");

  // Role select — P1's roles EXACTLY (the assignable truth, §1.3.1).
  const roleSel = el("select", "us-role");
  roleSel.setAttribute("aria-label", "Role");
  for (const r of ((ctx.data && ctx.data.roles) || []).filter(roleVisible)) {
    const o = el("option", null, r.label);
    o.value = r.key;
    roleSel.appendChild(o);
  }
  if (item.role_key) roleSel.value = item.role_key;
  box.appendChild(field("Role", roleSel));

  // What they can open — one switch per P1 area, from the item's
  // effective areas as sent.
  const areasWrap = el("div", "us-areas");
  areasWrap.appendChild(el("span", "us-areas-label", "What they can open"));
  const switches = new Map();
  for (const a of (ctx.data && ctx.data.areas) || []) {
    const lab = el("label", "us-area");
    lab.appendChild(el("span", null, a.label));
    const sw = el("input", "us-area-toggle");
    sw.type = "checkbox";
    sw.dataset.area = a.key;
    sw.checked = !!((item.areas || {})[a.key]);
    sw.setAttribute("aria-label", a.label);
    lab.appendChild(sw);
    areasWrap.appendChild(lab);
    switches.set(a.key, sw);
  }
  box.appendChild(areasWrap);

  // Can approve alone — never offered where the route 409s by_role.
  if (item.approves_alone_by_role) {
    box.appendChild(el("p", "us-approve-alone-line", "The owner and the CEO can always approve alone."));
  } else {
    const lab = el("label", "us-approve-alone");
    lab.appendChild(el("span", null, "Can approve alone"));
    const sw = el("input", "us-approve-alone-toggle");
    sw.type = "checkbox";
    sw.checked = !!item.can_approve_alone;
    sw.setAttribute("aria-label", "Can approve alone");
    sw.addEventListener("change", async () => {
      if (sw.disabled) return;
      sw.disabled = true;
      try {
        await req("/people/" + encodeURIComponent(item.id) + "/approve-alone", { method: "PUT", body: { on: sw.checked } });
        status.textContent = "Saved.";
        loadPeople(ctx, { keepDetail: true });
      } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); sw.checked = !sw.checked; }
      finally { sw.disabled = false; }
    });
    lab.appendChild(sw);
    box.appendChild(lab);
  }

  const save = wbtn("primary", "Save changes", async () => {
    // Areas are sent only when a switch changed — P5 clears overrides
    // on a server-role change, and untouched switches must not be wiped.
    const body = {};
    if (roleSel.value !== item.role_key) body.role = roleSel.value;
    const areas = {};
    let areasChanged = false;
    for (const [k, sw] of switches) {
      areas[k] = sw.checked;
      if (sw.checked !== !!((item.areas || {})[k])) areasChanged = true;
    }
    if (areasChanged) body.areas = areas;
    if (!Object.keys(body).length) { status.textContent = ""; return; }
    try {
      await req("/people/" + encodeURIComponent(item.id), { method: "PUT", body });
      await loadPeople(ctx, { keepDetail: true });
      // The re-read repainted the detail — the Saved line lands on the
      // NEW status element, not the detached one.
      const fresh = ctx.detailBox.querySelector(".us-detail .us-status") || ctx.detailBox.querySelector(".us-status");
      if (fresh) fresh.textContent = "Saved.";
    } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
  });
  box.appendChild(save);

  // Invited rows: the invite link family (P3/P4).
  if (item.status === "invited" && !item.left) {
    const linkBox = el("div", "us-link-box");
    const linkSlot = el("div", "us-link-slot");
    const paintLink = () => {
      linkSlot.textContent = "";
      if (ctx.inviteLink && ctx.inviteLink.personId === item.id) {
        linkSlot.appendChild(el("span", "us-invite-link", ctx.inviteLink.link));
        linkSlot.appendChild(btn("us-act", "Copy link", async (ev) => {
          const copy = ev.currentTarget;
          try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("no clipboard");
            await navigator.clipboard.writeText(ctx.inviteLink.link);
            copy.textContent = "Copied.";
          } catch { copy.textContent = "Copy failed \u2014 the link is shown above."; }
        }));
      }
    };
    // Show mints a FRESH link every press (P3 inserts a new token; the
    // old one stops working) \u2014 the screen never caches the first link.
    linkBox.appendChild(wbtn("us-act", "Show invite link", async () => {
      try {
        const data = await req("/people/" + encodeURIComponent(item.id) + "/invite-link", { method: "POST", body: {} });
        ctx.inviteLink = { personId: item.id, link: (data && data.invite_link) || "" };
        status.textContent = "";
        paintLink();
      } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); }
    }));
    linkBox.appendChild(linkSlot);
    linkBox.appendChild(wbtn("us-act", "Send invite email", async () => {
      try {
        await req("/people/" + encodeURIComponent(item.id) + "/send-invite", { method: "POST", body: {} });
        ctx.inviteSentFor = item.id;
        status.textContent = "Invite sent.";
      } catch (err) {
        // On a 502 the server's copy-link message shows and the link box
        // stays open (errorStatus carries the server's own words).
        status.textContent = errorStatus(err, FALLBACK_MSG);
      }
    }));
    if (ctx.inviteSentFor === item.id) linkBox.appendChild(el("p", "us-sent-line", "Invite sent."));
    box.appendChild(linkBox);
    paintLink();
  }

  // Remove access (P6) — the only remove route on this API.
  if (!item.left) {
    const rm = btn("us-act", "Remove access");
    twoStep(rm, "Press again to remove access", async () => {
      try {
        await req("/people/" + encodeURIComponent(item.id), { method: "DELETE" });
        ctx.selectedId = null;
        ctx.inviteLink = null;
        ctx.status.textContent = "";
        loadPeople(ctx);
      } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); rm.dataset.sure = ""; rm.textContent = "Remove access"; }
    });
    box.appendChild(rm);
  }
  box.appendChild(status);
}

// ------------------------------------------------------------ invite someone (§3.1)
function buildInviteForm(ctx) {
  const box = ctx.inviteBox;
  box.textContent = "";
  const form = el("form", "us-invite-form");
  const status = el("p", "us-status"); status.setAttribute("role", "status");
  ctx.inviteStatus = status;
  const name = textInput("us-in-name", "");
  const email = textInput("us-in-email", "");
  email.type = "email";
  const roleSel = el("select", "us-in-role");
  roleSel.setAttribute("aria-label", "Role");
  ctx.inviteRoleSel = roleSel;
  form.append(field("Name", name), field("Email", email), field("Role", roleSel));
  // Item L(iii) (24 Dec 2026): a new starter gets a staff record and a
  // seeded onboarding checklist (people_access_api starter flag).
  const starterBox = el("input"); starterBox.type = "checkbox";
  const startOn = el("input"); startOn.type = "date";
  form.append(field("New starter — create their staff record and onboarding checklist", starterBox), field("Start date (for a starter)", startOn));
  const submit = btn("primary", "Add and get invite link");
  submit.type = "submit";
  const cancel = btn("us-act", "Cancel", () => {
    name.value = ""; email.value = ""; status.textContent = "";
    if (roleSel.options.length) roleSel.selectedIndex = 0;
  });
  form.append(submit, cancel, status);
  let saving = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;
    const body = { email: email.value.trim(), name: name.value.trim(), role: roleSel.value };
    if (starterBox.checked) { body.starter = true; if (startOn.value) body.start_on = startOn.value; }
    saving = true;
    submit.disabled = true;
    try {
      const created = await req("/people/invite", { method: "POST", body });
      // Success: the row comes from a re-read P1 (never a local insert);
      // its detail opens with the link box open, carrying the link P2
      // itself returned, plus Copy link and Send invite email.
      name.value = ""; email.value = "";
      status.textContent = "";
      ctx.selectedId = created && created.id;
      if (created && created.invite_link) ctx.inviteLink = { personId: created.id, link: created.invite_link };
      await loadPeople(ctx, { keepDetail: true });
    } catch (err) {
      // A2/F-B1B3-5: the API is now atomic (no person row is created when
      // the invite fails), so a failure line is true. Say what actually
      // happened: the server's own structured message when it sent one
      // (e.g. "This person already has access or an invite."), otherwise
      // the plain failure line. The typed values stay, and the list
      // re-reads so a server write can never be dressed up as a completed
      // invite — or hidden if one somehow exists.
      const d = err && err.data;
      const specific = (d && d.detail && typeof d.detail === "object" && d.detail.message) ||
        (d && typeof d.message === "string" && d.message) || null;
      status.textContent = specific || "The invite could not be created. Try again.";
      loadPeople(ctx, { keepDetail: true });
    } finally { saving = false; submit.disabled = false; }
  });
  box.appendChild(form);
  ctx.inviteFields = { name, email, roleSel };
}

