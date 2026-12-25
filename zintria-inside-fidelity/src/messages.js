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
import { onNavigate, currentSection, navigate } from "./router.js";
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
  // WhatsApp Connection Part A (SPEC §4.3 / DESIGN §4.1): the old
  // "Nothing is sent from this screen" subtitle is REPLACED — replies
  // can now be prepared here (WhatsApp, after approval).
  headCopy.appendChild(el("p", "w6-sub", "Keep live messages separate from private drafts. Replies are prepared here and sent only after approval."));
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

// ------------------------------------------------------------ WhatsApp
// channel (WhatsApp Connection Part A, SPEC §4.3 / DESIGN §4.2–§4.4).
// A thread is WhatsApp when the server item says so (channel /
// source_kind), OR — data accommodation for threads filed before S6,
// whose stored source_kind is 'other' — its external_ref starts
// 'whatsapp:'. New data always carries the whatsapp kind; the legacy
// check exists only so already-filed threads still read as WhatsApp.
const WA_NON_TEXT = "This message wasn't text, and Zintria can't show it here.";
function isWhatsApp(item) {
  if (!item) return false;
  if (item.channel === "whatsapp" || item.source_kind === "whatsapp") return true;
  return item.source_kind === "other" && String(item.external_ref || "").startsWith("whatsapp:");
}
function waSnippetText(snippet) {
  const flat = String(snippet || "").replace(/\s+/g, " ").trim();
  if (!flat) return WA_NON_TEXT;
  return flat.length > 180 ? flat.slice(0, 180) + "…" : flat;
}

function paintInbox(ctx) {
  // GAP-CLOSING B3 (23 Dec 2026): rows rebuilt to theirs' renderInbox
  // (app.js L693): avatar, from + time, subject, snippet, priority tag,
  // and the "Review reply draft" / "Mark read" (or "Mark unread")
  // actions — populated for the demo message shape ({sender, subject,
  // meta, when, unread}) as well as the live shape ({from_name, body,
  // read, created_at}). In a demo session Mark read/unread acts on the
  // page's local copy; Review reply draft opens the draft editor
  // pre-addressed to the sender with the reply subject.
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
    if (isWhatsApp(m)) {
      // WhatsApp row (DESIGN §4.2): same geometry, channel tag in the
      // neutral draft tone, and ONE action — Open thread. No email
      // draft action, no Mark read/unread (no server behaviour was
      // specced for WhatsApp threads in Part A).
      const wrow = el("div", "w6-row w6-msg-row email-item");
      wrow.appendChild(el("div", "email-avatar", initials(from)));
      const wmain = el("div", "email-main");
      const wtop = el("div", "email-top");
      const wfrom = el("b", null, from);
      if (unread) wfrom.appendChild(el("span", "gold", " ·"));
      wtop.append(wfrom, el("span", "status draft", "WhatsApp"), el("small", null, when));
      wmain.appendChild(wtop);
      if (subject) wmain.appendChild(el("div", "email-subject", subject));
      wmain.appendChild(el("div", "email-snippet", waSnippetText(snippet)));
      const wacts = el("div", "mail-actions");
      const openBtn = btn("w6-btn btn btn-sm", "Open thread");
      openBtn.setAttribute("aria-label", "Open WhatsApp thread with " + from);
      openBtn.addEventListener("click", async () => {
        if (openBtn.disabled) return;
        openBtn.disabled = true;
        try { await openWhatsAppThread(ctx, m, openBtn); } finally { openBtn.disabled = false; }
      });
      wacts.appendChild(openBtn);
      wmain.appendChild(wacts);
      wrow.appendChild(wmain);
      wrow.appendChild(el("span", "status" + (priority === "Important" ? " pending" : ""), priority));
      list.appendChild(wrow);
      continue;
    }
    const acts = el("div", "mail-actions");
    acts.appendChild(wbtn("w6-btn btn btn-sm", "Review reply draft", async () => {
      // FIX (24 Dec 2026, fidelity — preserved by Phase 11 over the
      // WhatsApp snapshot, which predates it): this used to open the
      // editor on a made-up object with `body: m.draft || ""` — no
      // inbox payload has a `draft` field, so the editor ALWAYS opened
      // blank. The reply draft is a real Saved draft (the same /drafts
      // store painted below): resolve it and open THAT.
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
// still empty. (Fidelity fix, preserved by Phase 11.)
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

// ------------------------------------------------------------ WhatsApp
// thread panel (DESIGN §4.3–§4.4). Messages come from the existing
// GET /inbox/threads/{id}; composer state from GET
// /connections/{id}/whatsapp-contacts. No polling: the panel loads on
// open and on its Refresh button only. NOTE (server build report,
// named gap 3): an executed whatsapp.send's outbound copy is NOT filed
// back into the thread server-side (thread_id is dropped in
// _clean_payload), so this panel never paints a sent reply into the
// thread itself — after approval the copy's absence is the honest
// state, and the approval-waiting wording covers it.
async function openWhatsAppThread(ctx, item, opener) {
  const name = item.from_name || item.sender || item.from || item.title || "";
  const panel = el("div");
  const listHost = el("div", "wa-thread-list");
  const composerHost = el("div", "wa-composer");
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  panel.append(listHost, composerHost, status);
  const ui = { panel, listHost, composerHost, status, bannerDone: false };
  listHost.appendChild(el("p", "helper-text", "Loading messages…"));
  showFormModal(name ? name + " · WhatsApp" : "WhatsApp", panel, {
    onClose: () => { if (opener) opener.focus(); },
  });
  await loadWaThread(ctx, item, ui, name);
}

// F2b fix (24 Dec 2026): the connections list is cached on the
// thread PANEL (ui), never on the page ctx. Screens mount once per
// page load (app.js mounts only when dataset.mounted is unset), so a
// ctx-level cache lives for the whole session: a list fetched while
// a connection was revoked (or before a reconnect existed) was
// reused after disconnect+reconnect, and the composer resolved
// against that stale state — the false W4. A panel is created fresh
// by openWhatsAppThread on every thread open, so the first lookup in
// a panel always fetches the CURRENT list (a fetch on the user's own
// action — opening a thread — not polling); re-paints within the
// same open panel (Refresh, post-error re-render) reuse that fetch.
async function waConnections(ui) {
  if (!ui.waConnections) {
    try { const j = await req("/connections"); ui.waConnections = itemsOf(j); }
    catch { ui.waConnections = []; }
  }
  return ui.waConnections;
}

// F2 fix (24 Dec 2026): the composer resolves against the tenant's
// CURRENT live WhatsApp connection, not the connection id keyed into
// the thread's external_ref. Threads keep their original connection id;
// after disconnect+reconnect that record is revoked and a new live
// record exists — the thread must still be replyable through the live
// record. waId still comes from the thread key.
async function liveWaConnection(ui) {
  const all = await waConnections(ui);
  return all.find((c) => c && (c.provider === "whatsapp" || c.key === "whatsapp" || c.kind === "whatsapp") && c.status !== "revoked") || null;
}

async function loadWaThread(ctx, item, ui, name) {
  const { listHost, composerHost, status } = ui;
  listHost.textContent = "";
  listHost.appendChild(el("p", "helper-text", "Loading messages…"));
  let thread = null, messages = [];
  try {
    const j = await req("/inbox/threads/" + encodeURIComponent(item.thread_id || item.id));
    thread = (j && j.thread) || null;
    messages = (j && Array.isArray(j.messages)) ? j.messages : [];
  } catch (err) {
    listHost.textContent = "";
    status.textContent = errorLine(err);
    listHost.appendChild(btn("btn btn-sm btn-quiet", "Refresh", () => loadWaThread(ctx, item, ui, name)));
    return;
  }
  status.textContent = "";
  const ext = String((thread && thread.external_ref) || item.external_ref || "");
  const parts = ext.split(":");
  const connId = parts.length >= 3 && parts[0] === "whatsapp" ? parts[1] : null;
  const waId = parts.length >= 3 && parts[0] === "whatsapp" ? parts.slice(2).join(":") : null;
  const threadId = (thread && thread.id) || item.thread_id || item.id;

  // Test banner (DESIGN §6 + F2 fix, 24 Dec 2026): once, at the top of
  // the panel. Shown when the resolved live connection is a test
  // connection; also when there is no live connection but the thread's
  // keyed (original) connection was a test connection, because the
  // history shown is still test data. Either record being test is
  // enough — the banner describes the data on screen.
  if (!ui.bannerDone) {
    const keyedRec = connId ? (await waConnections(ui)).find((c) => c && String(c.id) === String(connId)) : null;
    const liveRec = await liveWaConnection(ui);
    if ((liveRec && liveRec.mode === "test") || (keyedRec && keyedRec.mode === "test")) {
      ui.panel.insertBefore(el("div", "notice", "Test version — demonstration only. These are made-up messages; nothing here is real WhatsApp."), listHost);
    }
    ui.bannerDone = true;
  }

  listHost.textContent = "";
  const refreshRow = el("div", "heading-actions");
  refreshRow.appendChild(btn("btn btn-sm btn-quiet", "Refresh", () => loadWaThread(ctx, item, ui, name)));
  listHost.appendChild(refreshRow);
  if (!messages.length) {
    listHost.appendChild(el("p", "helper-text", "No messages in this thread yet."));
  }
  for (const msg of messages) {
    const block = el("div");
    const sender = el("div");
    sender.append(el("b", null, msg.direction === "out" ? "You" : (name || msg.from_addr || "")), el("small", null, fmtWhen(msg.received_at || msg.created_at)));
    block.appendChild(sender);
    const bodyText = String(msg.body_text || "").trim();
    block.appendChild(el("p", null, bodyText ? msg.body_text : WA_NON_TEXT));
    listHost.appendChild(block);
  }
  await paintWaComposer(ctx, ui, { connId, waId, threadId });
}

function waCloseBtn() { return btn("btn btn-sm btn-quiet", "Close", () => closeFormModal()); }

function waApprovalWaiting(host) {
  host.textContent = "";
  const line = el("p", "helper-text", "Ready and waiting for approval. It will be sent when it's approved in Approvals.");
  line.setAttribute("role", "status");
  host.appendChild(line);
  const acts = el("div", "heading-actions");
  acts.append(
    btn("btn btn-sm", "Open Approvals", () => { closeFormModal(); navigate("approvals"); }),
    waCloseBtn(),
  );
  host.appendChild(acts);
}

function waPendingLine(n) {
  return n === 1
    ? "1 template still being checked by WhatsApp can't be used yet."
    : n + " templates still being checked by WhatsApp can't be used yet.";
}

async function paintWaComposer(ctx, ui, t) {
  const host = ui.composerHost;
  host.textContent = "";
  ui.status.textContent = "";
  const paintW4 = () => {
    host.textContent = "";
    host.appendChild(el("p", null, "WhatsApp isn't connected. Open Connections to link it."));
    const acts = el("div", "heading-actions");
    acts.append(
      btn("btn btn-sm", "Open Connections", () => { closeFormModal(); navigate("connections"); }),
      waCloseBtn(),
    );
    host.appendChild(acts);
  };
  if (!t.waId) { paintW4(); return; }
  // F2 fix (24 Dec 2026): resolve against the tenant's current live
  // WhatsApp connection and use THAT record's id for the contacts call
  // and the actions POSTs below. t.connId is the thread's original
  // (possibly revoked) connection id and is no longer used here.
  // F2b: liveWaConnection resolves from the panel-open fetch (see
  // waConnections), so this is the state as of opening this thread.
  const rec = await liveWaConnection(ui);
  if (!rec) { paintW4(); return; }
  const liveId = rec.id;
  let data = null;
  try {
    data = await req("/connections/" + encodeURIComponent(liveId) + "/whatsapp-contacts");
  } catch (err) {
    ui.status.textContent = errorLine(err);
    const acts = el("div", "heading-actions");
    acts.append(
      btn("btn btn-sm btn-quiet", "Refresh", () => paintWaComposer(ctx, ui, t)),
      waCloseBtn(),
    );
    host.appendChild(acts);
    return;
  }
  const contact = ((data && data.contacts) || []).find((c) => String(c.wa_id) === String(t.waId)) || null;
  const templates = (data && Array.isArray(data.templates)) ? data.templates : [];
  const approved = templates.filter((x) => x && x.approved);
  const pendingCount = templates.filter((x) => x && !x.approved).length;

  if (contact && contact.window_open) {
    // W1 — window open: free text, prepared for approval, never "Sent".
    host.appendChild(el("p", "helper-text", "This customer wrote within the last 24 hours, so you can reply with a typed message."));
    const ta = el("textarea", "w6-input");
    ta.rows = 4;
    ta.setAttribute("aria-label", "Reply on WhatsApp");
    ta.placeholder = "Type your reply…";
    host.appendChild(ta);
    const acts = el("div", "heading-actions");
    const send = wbtn("btn btn-primary", "Send reply", async () => {
      try {
        await req("/connections/" + encodeURIComponent(liveId) + "/actions", {
          method: "POST",
          body: { action: "whatsapp.send", payload: { to: t.waId, text: ta.value, thread_id: t.threadId } },
        });
        waApprovalWaiting(host);
      } catch (err) {
        const saved = ta.value;
        ui.status.textContent = errorLine(err);
        await paintWaComposer(ctx, ui, t);
        const nta = host.querySelector("textarea");
        if (nta) { nta.value = saved; nta.dispatchEvent(new Event("input")); }
        ui.status.textContent = errorLine(err);
      }
    });
    send.disabled = true;
    ta.addEventListener("input", () => { send.disabled = !ta.value.trim(); });
    acts.append(send, waCloseBtn());
    host.appendChild(acts);
    return;
  }

  if (approved.length) {
    // W2 — window closed, approved templates exist: the textarea is
    // replaced by the template picker, never merely disabled.
    host.appendChild(el("p", null, "It's been more than 24 hours since this customer last wrote, so a typed reply can't be sent. You can send a template WhatsApp has approved."));
    const sel = el("select", "w6-input");
    sel.setAttribute("aria-label", "Approved template");
    for (const tpl of approved) { const o = el("option", null, tpl.name); o.value = tpl.name; sel.appendChild(o); }
    host.appendChild(sel);
    if (pendingCount) host.appendChild(el("p", "helper-text", waPendingLine(pendingCount)));
    host.appendChild(el("p", "helper-text", "Templates are sent exactly as written in your WhatsApp Manager. If a template has blanks to fill in, Zintria can't fill them yet."));
    const acts = el("div", "heading-actions");
    const send = wbtn("btn btn-primary", "Send template", async () => {
      try {
        await req("/connections/" + encodeURIComponent(liveId) + "/actions", {
          method: "POST",
          body: { action: "whatsapp.send", payload: { to: t.waId, template: sel.value, thread_id: t.threadId } },
        });
        waApprovalWaiting(host);
      } catch (err) {
        ui.status.textContent = errorLine(err);
        await paintWaComposer(ctx, ui, t);
        ui.status.textContent = errorLine(err);
      }
    });
    acts.append(send, waCloseBtn());
    host.appendChild(acts);
    return;
  }

  // W3 — window closed, no approved templates: no send control at all.
  host.appendChild(el("p", null, "It's been more than 24 hours since this customer last wrote, so a typed reply can't be sent — and there are no approved templates to send instead."));
  host.appendChild(el("p", null, "Templates are created and approved in your WhatsApp Manager. Once one is approved, it will appear here."));
  if (pendingCount) host.appendChild(el("p", "helper-text", waPendingLine(pendingCount)));
  const acts = el("div", "heading-actions");
  acts.append(waCloseBtn());
  host.appendChild(acts);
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
