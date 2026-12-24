// messages.js — the ONE Messages implementation (Phase 2 Wave 6;
// restyled 21 Dec 2026 to research/restyle-wave6-spec-2026-12-21.md
// §4: demo final-cascade component language — .card/.email-item/
// .toggle/.notice — our behaviour, endpoints, dispatch bodies and
// every destination unchanged; NO Connect button (DNP-9); h1
// "Messages" not demo "Inbox" (D-G1); no subject/priority/unread-dot
// invented for inbox rows (D-G2); no per-row Delete, Mark unread or
// Review reply draft (D-G3); exactly one New draft, in the head
// (D-G4 — the move only re-parents the same button element, its
// click handler and the editor open path are untouched); empties
// keep our one-line §9.2 strings (D-G5); mail/calendar paints the
// server's C-A messages in .notice blocks (D-G6); spec:
// research/wave6-spec-2026-12-20.md §7). It replaces the live patch
// file apps/web/drafts.js (server-backed editor only — its demo-mode
// local store is NOT ported; the dormant localStorage editor stays
// deleted). Two cards, matching the comparison build's Inbox page
// (22 Dec 2026 rebuild): Priority inbox (GET /messages/inbox) and
// Saved drafts (GET /drafts — the SAME store Gia saves to, read
// unfiltered by author or origin, §1.6: that is the front-end half
// of F-GIA-1). The old third "Mail and calendar" card is REMOVED:
// the comparison build keeps mail and calendar apart (Inbox page,
// Calendar page), and the long provider-status/thread list it dumped
// here was Julie's 22 Dec complaint. Mail/calendar connection status
// lives on the Connections screen; the /mail-calendar and
// /inbox/threads endpoints themselves are untouched.
// The recipient picker is fed from GET /drafts/recipients ONLY
// (§1.7): on an empty answer the surface says so in one line and
// offers no control that can only fail (GIA-033's front-end half).
// Server guard lines paint verbatim.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { showFormModal, closeFormModal } from "./modal.js";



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
  if (!r.ok) { const e = new Error(serverMsg(data, FALLBACK_MSG)); e.status = r.status; e.data = data; e.serverText = serverMsg(data, ""); throw e; }
  return data;
}
function errorLine(err) { return (err && err.serverText) || FALLBACK_MSG; }
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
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
    if (b.disabled) return;
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = armedLabel; return; }
    b.disabled = true;
    try { await action(); } finally { b.disabled = false; }
  });
  return b;
}
function fmtWhen(v) { return v ? String(v).slice(0, 16).replace("T", " ") : ""; }
// Demo renderInbox avatar derivation: first letters of the first two
// name parts, upper-cased; no usable name -> empty avatar (D-G2:
// nothing invented).
function initials(name) {
  const parts = String(name || "").split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}
function card(title, cls, subtitle) {
  const box = el("div", "card " + (cls || ""));
  const head = el("div", "card-header");
  const titles = el("div", "card-head-copy");
  titles.appendChild(el("div", "card-title", title));
  if (subtitle) titles.appendChild(el("div", "card-subtitle", subtitle));
  head.appendChild(titles);
  const body = el("div", "card-body");
  box.append(head, body);
  return { box, head, body };
}

export function mountMessages(root) {
  root.textContent = "";
  root.classList.add("messages");
  const ctx = { root, stale: true, onSection: true, drafts: [], inbox: [], recipients: null, current: null };
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.appendChild(el("div", "page-eyebrow", workspaceEyebrow()));
  headCopy.appendChild(el("h1", "w6-h", "Inbox"));
  headCopy.appendChild(el("p", "w6-sub", "Keep live messages separate from private drafts. Nothing is sent from this screen."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  // The ONE New draft control (D-G4), in the head per the demo's
  // Compose-draft head-action pattern; same handler, same editor.
  const newBtn = wbtn("w6-primary", "Compose draft", async () => { await openEditor(ctx, null); });
  headActs.appendChild(newBtn);
  heading.appendChild(headActs);
  root.appendChild(heading);

  // ---- Priority inbox (comparison build's Inbox card)
  const inbox = card("Priority inbox", "w6-inbox", activeDemo() ? "Sample messages · demonstration data only" : "No external mailbox is connected.");
  ctx.inboxCount = el("span", "w6-count-pill status draft");
  ctx.inboxCount.hidden = true; // painted only after load, from the list itself
  inbox.head.appendChild(ctx.inboxCount);
  ctx.inboxStatus = el("p", "w6-status"); ctx.inboxStatus.setAttribute("role", "status");
  ctx.inboxList = el("div", "w6-list");
  inbox.body.append(ctx.inboxList, ctx.inboxStatus);
  root.appendChild(inbox.box);

  // ---- Your drafts
  const drafts = card("Saved drafts", "w6-drafts", "Private drafts stored in this workspace.");
  ctx.draftCount = el("span", "w6-count-pill status draft");
  ctx.draftCount.hidden = true; // painted only after load, from the list itself (§4.2 item 3)
  drafts.head.appendChild(ctx.draftCount);
  ctx.draftStatus = el("p", "w6-status"); ctx.draftStatus.setAttribute("role", "status");
  ctx.draftList = el("div", "w6-list");
  ctx.editorBox = el("div", "w6-editor");
  ctx.editorBox.hidden = true;
  drafts.body.append(ctx.draftList, ctx.editorBox, ctx.draftStatus);
  root.appendChild(drafts.box);

  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "messages";
    if (here && !ctx.onSection) { ctx.stale = false; consumeDirty("messages"); loadAll(ctx); }
    ctx.onSection = here;
  });
  loadAll(ctx);
  return ctx;
}

async function loadAll(ctx) {
  await Promise.all([loadInbox(ctx), loadDrafts(ctx)]);
}

// ------------------------------------------------------------ inbox (§7.2)
async function loadInbox(ctx) {
  try {
    const j = await req("/messages/inbox");
    ctx.inbox = itemsOf(j);
    ctx.inboxStatus.textContent = "";
  } catch (err) { ctx.inboxStatus.textContent = errorLine(err); ctx.inbox = []; }
  paintInbox(ctx);
}

function paintInbox(ctx) {
  // GAP-CLOSING B3 (23 Dec 2026): rows rebuilt to theirs' renderInbox
  // (app.js L693): avatar, from + time, subject, snippet, priority tag,
  // and the "Review reply draft" / "Mark read" (or "Mark unread")
  // actions — populated for the demo message shape ({sender, subject,
  // meta, when, unread}) as well as the live shape ({from_name, body,
  // read, created_at}). In a demo session Mark read/unread acts on the
  // page's local copy; Review reply draft opens the saved reply
  // draft for that sender/subject from the drafts store (see
  // replyDraftFor), or a new pre-addressed reply draft when none
  // has been saved.
  const list = ctx.inboxList;
  list.textContent = "";
  if (ctx.inboxCount) {
    ctx.inboxCount.textContent = activeDemo() ? "Demo messages" : "Not connected";
    ctx.inboxCount.hidden = false;
  }
  if (!ctx.inbox.length) {
    const empty = el("div", "w6-empty empty-state");
    empty.append(el("b", null, activeDemo() ? "Your demo inbox is clear" : "No live inbox connection"),
      el("p", null, activeDemo() ? "No sample messages are in the inbox." : "Connect an email provider to read real messages. Saved drafts are shown separately below."));
    list.appendChild(empty);
    return;
  }
  for (const m of ctx.inbox) {
    const from = m.from_name || m.sender || m.from || m.title || "";
    const unread = m.unread != null ? !!m.unread : !m.read;
    const when = m.when || (m.created_at ? fmtWhen(m.created_at) : "");
    const subject = m.subject || m.title || "";
    const snippet = m.snippet || m.body || m.meta || "";
    const priority = m.priority || (unread ? "Important" : "Normal");
    const row = el("div", "w6-row w6-msg-row email-item");
    row.appendChild(el("div", "email-avatar", initials(from)));
    const main = el("div", "email-main");
    const top = el("div", "email-top");
    const fromEl = el("b", null, from);
    if (unread) fromEl.appendChild(el("span", "gold", " ·"));
    top.append(fromEl, el("small", null, when));
    main.appendChild(top);
    if (subject) main.appendChild(el("div", "email-subject", subject));
    if (snippet) {
      const flat = String(snippet).replace(/\s+/g, " ").trim();
      main.appendChild(el("div", "email-snippet", flat.length > 180 ? flat.slice(0, 180) + "…" : flat));
    }
    const acts = el("div", "mail-actions");
    acts.appendChild(wbtn("w6-btn btn btn-sm", "Review reply draft", async () => {
      // FIX (24 Dec 2026): this used to open the editor on a made-up
      // object with `body: m.draft || ""` — no inbox payload has a
      // `draft` field (the live /messages/inbox shape is {id, body,
      // from_name, created_at, read}; the demo resolver spreads the
      // message, which likewise carries no `draft`), so the editor
      // ALWAYS opened blank and Save stayed disabled. The reply
      // draft is a real Saved draft (the same /drafts store painted
      // below): resolve it and open THAT — real id, real body.
      const found = await replyDraftFor(ctx, from, subject);
      if (found) { await openEditor(ctx, found); return; }
      // No saved reply draft exists for this message: fall back to
      // a NEW reply draft addressed to the sender — blank is honest
      // here, because there is no draft to review yet.
      await openEditor(ctx, {
        id: null,
        recipient_name: from,
        subject: subject ? "Re: " + subject : "",
        body: "",
        can_edit: true,
      });
    }));
    acts.appendChild(wbtn("w6-btn btn btn-sm btn-quiet", unread ? "Mark read" : "Mark unread", async () => {
      if (activeDemo()) {
        m.unread = !unread; m.read = unread;
        paintInbox(ctx);
        return;
      }
      try {
        await req("/messages/" + encodeURIComponent(m.id) + "/read", { method: "POST", body: {} });
        await loadInbox(ctx);
      } catch (err) { ctx.inboxStatus.textContent = errorLine(err); }
    }));
    main.appendChild(acts);
    row.appendChild(main);
    row.appendChild(el("span", "status" + (priority === "Important" ? " pending" : ""), priority));
    list.appendChild(row);
  }
}

// The saved reply draft for an inbox message, if one exists: the
// unsent draft in the /drafts store addressed to the message's
// sender, or — failing that — the unsent draft whose subject is
// this message's subject (with or without a "Re: " prefix). Drafts
// are loaded by loadAll alongside the inbox, but a click can land
// before that read finishes, so load them first if the list is
// still empty.
async function replyDraftFor(ctx, from, subject) {
  if (!ctx.drafts || !ctx.drafts.length) { try { await loadDrafts(ctx); } catch { /* keep empty */ } }
  const unsent = (ctx.drafts || []).filter((d) => d && !d.sent_at && (d.body || d.subject || d.recipient_name));
  const who = String(from || "").trim().toLowerCase();
  if (who) {
    const byRecipient = unsent.find((d) => String(d.recipient_name || "").trim().toLowerCase() === who);
    if (byRecipient) return byRecipient;
  }
  const core = String(subject || "").replace(/^re:\s*/i, "").trim().toLowerCase();
  if (core.length >= 4) {
    const bySubject = unsent.find((d) => {
      const ds = String(d.subject || "").replace(/^re:\s*/i, "").trim().toLowerCase();
      return ds && (ds === core || ds.includes(core) || core.includes(ds));
    });
    if (bySubject) return bySubject;
  }
  return null;
}

// ------------------------------------------------------------ drafts list (§7.3)
async function loadDrafts(ctx) {
  try {
    const j = await req("/drafts");
    ctx.drafts = itemsOf(j);
    ctx.draftStatus.textContent = "";
  } catch (err) { ctx.draftStatus.textContent = errorLine(err); }
  paintDrafts(ctx);
}

function paintDrafts(ctx) {
  const list = ctx.draftList;
  list.textContent = "";
  ctx.draftCount.textContent = ctx.drafts.length + " saved";
  ctx.draftCount.hidden = false;
  if (!ctx.drafts.length) return;
  for (const d of ctx.drafts) {
    const row = el("div", "w6-row w6-draft-row email-item");
    row.dataset.id = String(d.id);
    row.appendChild(el("div", "email-avatar", "✎"));
    const label = d.subject || String(d.body || "").split("\n")[0].slice(0, 80) || "Draft";
    const main = el("div", "email-main");
    const top = el("div", "email-top");
    top.appendChild(el("b", null, d.recipient_name || label));
    if (d.updated_at) top.appendChild(el("small", null, fmtWhen(d.updated_at)));
    main.appendChild(top);
    if (d.recipient_name && d.subject) main.appendChild(el("div", "email-subject", d.subject));
    const firstLine = String(d.body || "").split("\n")[0].slice(0, 80);
    if (firstLine) main.appendChild(el("div", "email-snippet", firstLine));
    if (d.sent_at) main.appendChild(el("p", "w6-line w6-sent helper-text", "Sent to " + (d.sent_to_name || d.recipient_name || d.recipient_email || "")));
    const rb = btn("w6-rowbtn", null, () => openEditor(ctx, d));
    rb.appendChild(main);
    row.appendChild(rb);
    if (!d.sent_at) row.appendChild(el("span", "status draft", "Draft"));
    list.appendChild(row);
  }
}

// ------------------------------------------------------------ editor (§7.3/§7.4)
async function openEditor(ctx, draft) {
  const box = ctx.editorBox;
  box.textContent = "";
  box.hidden = false;
  ctx.current = draft || null;
  const isNew = !draft || !draft.id;
  const d = draft || {};
  const canEdit = isNew || d.can_edit !== false;
  const wrap = el("div", "w6-editor-wrap");
  box.appendChild(wrap);

  const body = el("textarea", "w6-input w6-draft-body");
  body.rows = 8;
  body.value = d.body || "";
  wrap.appendChild(body);

  // A prepared recipient is payload truth, shown as data — never
  // re-typed, and such a draft never shows the picker (DF5, §7.4).
  const prepared = !!(d.recipient_email || d.recipient_name);
  if (d.subject) wrap.appendChild(el("p", "w6-line w6-draft-subject helper-text", d.subject));
  if (d.recipient_name) wrap.appendChild(el("p", "w6-line w6-draft-recipient helper-text", d.recipient_name));
  if (d.recipient_email) wrap.appendChild(el("p", "w6-line w6-draft-recipient-email helper-text", d.recipient_email));

  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  ctx.editorStatus = status;

  // Recipient picker — only for a draft with NO prepared recipient,
  // fed from GET /drafts/recipients and nothing else (§7.4).
  let pickerSel = null;
  if (!prepared) {
    const pickerBox = el("div", "w6-picker");
    wrap.appendChild(pickerBox);
    // Read fresh on every editor open — the picker is the server's
    // current answer, never a cached copy (§7.4).
    try { const j = await req("/drafts/recipients"); ctx.recipients = itemsOf(j); }
    catch { ctx.recipients = []; }
    if (!ctx.recipients.length) {
      pickerBox.appendChild(el("p", "w6-line w6-picker-empty helper-text", "No one else can receive messages yet."));
    } else {
      pickerSel = el("select", "w6-input w6-picker-sel");
      pickerSel.setAttribute("aria-label", "Send to");
      for (const r of ctx.recipients) { const o = el("option", null, r.name || String(r.id)); o.value = String(r.id); pickerSel.appendChild(o); }
      pickerBox.appendChild(pickerSel);
    }
  }

  const acts = el("div", "w6-actions");
  // Save: explicit only. A brand-new draft is CREATED by its first Save
  // (POST /drafts); an existing one is PATCHed. Empty body cannot save.
  const save = wbtn("w6-primary", "Save", async () => {
    try {
      if (activeDemo()) {
        // Demo: drafts live in the page's local copy (theirs' local demo
        // behaves the same way); nothing is dispatched.
        if (isNew) {
          ctx.drafts = [{ id: "draft-local-" + Date.now(), body: body.value, subject: d.subject || "", recipient_name: d.recipient_name || "", updated_at: new Date().toISOString() }, ...ctx.drafts];
        } else {
          ctx.drafts = ctx.drafts.map((x) => (String(x.id) === String(d.id) ? { ...x, body: body.value } : x));
        }
        paintDrafts(ctx);
        closeEditor(ctx);
        return;
      }
      if (isNew) {
        const j = await req("/drafts", { method: "POST", body: { body: body.value } });
        ctx.current = j && j.id ? j : { ...(j || {}), body: body.value };
      } else {
        await req("/drafts/" + encodeURIComponent(d.id), { method: "PATCH", body: { body: body.value } });
      }
      await loadDrafts(ctx);
      closeEditor(ctx);
    } catch (err) { status.textContent = errorLine(err); }
  });
  save.disabled = !body.value.trim() || !canEdit;
  body.addEventListener("input", () => { save.disabled = !body.value.trim(); });
  acts.appendChild(save);

  if (!isNew) {
    // Share switch (PATCH {shared} only) — the demo .toggle paint on
    // the proven checkbox control (its change event is the contract).
    const shareLab = el("label", "w6-share");
    const share = el("input", "w6-share-switch toggle");
    share.type = "checkbox";
    share.checked = !!d.shared;
    share.disabled = !canEdit;
    share.addEventListener("change", async () => {
      share.disabled = true;
      try { await req("/drafts/" + encodeURIComponent(d.id), { method: "PATCH", body: { shared: share.checked } }); }
      catch (err) { status.textContent = errorLine(err); share.checked = !share.checked; }
      finally { share.disabled = false; }
    });
    shareLab.append(share, el("span", null, "Let the team see this"));
    acts.appendChild(shareLab);

    // History (G-E): who/when/what-kind, never text.
    const histBox = el("div", "w6-history");
    histBox.hidden = true;
    const hist = wbtn("w6-btn btn btn-sm", "History", async () => {
      try {
        const j = await req("/drafts/" + encodeURIComponent(d.id) + "/history");
        histBox.textContent = "";
        for (const h of itemsOf(j)) histBox.appendChild(el("p", "w6-line helper-text", [fmtWhen(h.at), h.who, h.what].filter(Boolean).join(" · ")));
        histBox.hidden = false;
      } catch (err) { status.textContent = errorLine(err); }
    });
    acts.append(hist, histBox);

    // Delete, two-step (G-D).
    const del = twoStep(btn("w6-btn btn btn-sm w6-del", "Delete"), "Yes, delete", async () => {
      try {
        await req("/drafts/" + encodeURIComponent(d.id), { method: "DELETE" });
        await loadDrafts(ctx);
        closeEditor(ctx);
      } catch (err) { status.textContent = errorLine(err); }
    });
    const keep = btn("w6-btn btn btn-sm btn-quiet w6-keep", "Keep it", () => { delete del.dataset.sure; del.textContent = "Delete"; del.classList.remove("btn-danger"); keep.hidden = true; });
    keep.hidden = true;
    del.addEventListener("click", () => { if (del.dataset.sure === "1") { keep.hidden = false; del.classList.add("btn-danger"); } });
    if (canEdit) acts.append(del, keep);
  }
  wrap.appendChild(acts);

  // ---- send flow (§7.4): Check -> preview verbatim -> Confirm and send.
  if (!isNew && canEdit) {
    const checkBox = el("div", "w6-check");
    const checkBtn = wbtn("w6-btn btn btn-sm", "Check before sending", async () => {
      checkBox.textContent = "";
      status.textContent = "";
      try {
        const payload = {};
        if (pickerSel && pickerSel.value) payload.to_user_id = pickerSel.value;
        const j = await req("/drafts/" + encodeURIComponent(d.id) + "/check", { method: "POST", body: payload });
        paintCheck(ctx, checkBox, d, j, pickerSel, status);
      } catch (err) { status.textContent = errorLine(err); }
    });
    wrap.append(checkBtn, checkBox);
  }

  const cancel = btn("w6-btn btn btn-quiet", "Cancel", () => closeEditor(ctx));
  wrap.append(cancel, status);
  showFormModal(isNew ? "Compose email draft" : "Edit saved email draft", box);
}

function paintCheck(ctx, checkBox, draft, j, pickerSel, status) {
  checkBox.textContent = "";
  if (j && j.recipient) checkBox.appendChild(el("p", "w6-line helper-text", typeof j.recipient === "string" ? j.recipient : (j.recipient.name || j.recipient.email || "")));
  if (j && j.subject) checkBox.appendChild(el("p", "w6-line helper-text", j.subject));
  if (j && j.body) checkBox.appendChild(el("p", "w6-line helper-text", j.body));
  if (j && j.note) checkBox.appendChild(el("p", "w6-line w6-check-note notice", j.note));
  const confirm = wbtn("w6-primary", "Confirm and send", async () => {
    try {
      const payload = { confirm: true };
      if (pickerSel && pickerSel.value) payload.to_user_id = pickerSel.value;
      const r = await req("/drafts/" + encodeURIComponent(draft.id) + "/send", { method: "POST", body: payload });
      if (r && r.status === "cannot_send") {
        status.textContent = r.reason || "";
      } else {
        status.textContent = (r && (r.message || r.status)) || "";
        await loadDrafts(ctx);
        closeEditor(ctx);
      }
    } catch (err) { status.textContent = errorLine(err); }
  });
  const cancel = btn("w6-btn btn btn-quiet", "Cancel", () => { checkBox.textContent = ""; });
  checkBox.append(confirm, cancel);
}

function closeEditor(ctx) {
  closeFormModal();
  ctx.editorBox.hidden = true;
  ctx.editorBox.textContent = "";
  ctx.current = null;
}
