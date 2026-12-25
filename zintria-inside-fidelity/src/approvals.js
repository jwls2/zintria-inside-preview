// approvals.js — the Approvals screen (C5 content, composition rebuild
// 20 Dec 2026) and the ONE approval-queue painter, extracted from
// hr-approvals.js (that copy is deleted; HR & approvals' "Waiting for you"
// imports this). Decide flow, barred-self rule, sole-owner line and
// fail-closed identity are exactly as proven in Wave 3 — moved, not
// rewritten. Nothing is decided from My Day's queue card (D-C19).

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, ensureMyUserId } from "./state.js";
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
function twoStep(b, armedLabel, action) {
  b.addEventListener("click", async () => {
    if (b.disabled) return;
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = armedLabel; return; }
    b.disabled = true;
    try { await action(); } finally { b.disabled = false; }
  });
  return b;
}
// Identity: GET /auth/me through state.js's ensureMyUserId (Wave 3).
async function loadIdentity() {
  try {
    const r = await apiFetch("/auth/me", { headers: { ...authHeaders() } });
    if (!r.ok) return null;
    const j = await r.json().catch(() => null);
    return (j && j.user_id) || null;
  } catch { return null; }
}

// Paint the pending queue into host. allMineEl is the caller's sole-owner
// line element; statusEl the caller's status line (cleared after a
// decision, as Wave 3); onReload re-runs the caller's load. On failure the
// queue paints the honest error line itself (Wave 3 behaviour) — callers
// add nothing.
export async function paintApprovalQueue(host, { allMineEl, statusEl, onReload }) {
  try {
    const data = await req("/approvals?status=pending");
    const items = itemsOf(data);
    const me = await ensureMyUserId(loadIdentity);
    // Requester names from real data (fix round F5): the people list is the
    // one name source; a raw requested_by_id is never painted.
    let peopleById = new Map();
    try {
      const people = await req("/people");
      for (const person of itemsOf(people)) {
        if (person && person.id != null) {
          peopleById.set(String(person.id), person.name || person.email || "");
        }
      }
    } catch { peopleById = new Map(); }
    const requesterName = (it) => {
      const named = it.requested_by_name || it.requester_name || it.display_name;
      if (named) return String(named);
      if (me && it.requested_by_id && String(it.requested_by_id) === String(me)) return "You";
      const fromPeople = it.requested_by_id ? peopleById.get(String(it.requested_by_id)) : "";
      return fromPeople || "A team member";
    };
    host.textContent = "";
    if (!items.length) {
      if (allMineEl) allMineEl.hidden = true;
      host.appendChild(el("p", "hr-empty", "Nothing waiting."));
      return items;
    }
    const mine = (it) => !me || (!!it.requested_by_id && String(it.requested_by_id) === String(me));
    if (allMineEl) {
      allMineEl.hidden = !(me && items.length && items.every(mine));
      if (!allMineEl.hidden) {
        allMineEl.textContent = "You are the only person who can approve. Ask another owner or manager to sign in and approve.";
      }
    }
    for (const it of items) {
      const row = el("div", "hr-appr-row");
      row.dataset.approvalId = it.id;
      row.appendChild(el("span", "hr-appr-summary", it.action_summary || ""));
      if (it.reason) row.appendChild(el("span", "hr-appr-reason", it.reason));
      if (it.amount_ex_vat != null) {
        row.appendChild(el("span", "hr-appr-amount", (it.currency || "") + " " + it.amount_ex_vat));
      }
      if (it.requested_by_id) row.appendChild(el("span", "hr-appr-from", "Requested by " + requesterName(it)));
      const status = el("p", "hr-status"); status.setAttribute("role", "status");
      if (mine(it)) {
        row.appendChild(el("p", "hr-barred", me
          ? "Someone else must approve this. You asked for it."
          : "We could not check who asked for this, so it cannot be decided here."));
      } else {
        const decide = async (decision, b, label) => {
          try {
            await req("/approvals/" + encodeURIComponent(it.id) + "/decide", { method: "POST", body: { decision } });
            if (statusEl) statusEl.textContent = "";
            if (onReload) onReload();
          } catch (err) { status.textContent = errorStatus(err, FALLBACK_MSG); b.dataset.sure = ""; b.textContent = label; }
        };
        const ap = btn("primary", "Approve");
        twoStep(ap, "Press again to approve", () => decide("approve", ap, "Approve"));
        const dc = btn("hr-act", "Decline");
        twoStep(dc, "Press again to decline", () => decide("reject", dc, "Decline"));
        row.append(ap, dc);
      }
      row.appendChild(status);
      host.appendChild(row);
    }
    return items;
  } catch (err) {
    if (allMineEl) allMineEl.hidden = true;
    host.textContent = "";
    host.appendChild(el("p", "hr-empty", errorStatus(err, FALLBACK_MSG)));
    return null;
  }
}

// ------------------------------------------------------------ the page
// (GAP-CLOSING B3, 23 Dec 2026): rebuilt to the comparison build's
// renderApprovals (theirs app.js L866): page head "Approval centre" with
// the "N waiting" pill, theirs' rule notice, "Waiting for your decision"
// card with per-item Review / Approve / Reject (detail text on the row),
// and the Decision history card. The old page (a bare "Approval queue"
// card reusing the HR painter) is DELETED from this mount; the exported
// paintApprovalQueue above stays — hr-approvals.js imports it.
// Demo decisions act on the page's local copy AND are recorded in the
// session overlay `zintria_demo_approval_decisions` (id -> Approved /
// Rejected) + a zintria:records-changed event, so My Day reloads its
// queue; the demo resolver honouring that overlay is a named data need
// for the demo-data owner (see B3 report).

const DEMO_DECISIONS_KEY = "zintria_demo_approval_decisions";
function demoDecisions() {
  try { return JSON.parse(sessionStorage.getItem(DEMO_DECISIONS_KEY) || "{}"); } catch { return {}; }
}
function recordDemoDecision(id, decision) {
  try {
    const d = demoDecisions();
    d[String(id)] = decision;
    sessionStorage.setItem(DEMO_DECISIONS_KEY, JSON.stringify(d));
  } catch { /* storage blocked */ }
  try { document.dispatchEvent(new CustomEvent("zintria:records-changed")); } catch { /* no document */ }
}
function apprStatus(a) {
  const s = String((a && a.status) || "").toLowerCase();
  if (s === "pending" || s === "pending approval") return "Pending approval";
  if (s === "approved" || s === "approve") return "Approved";
  if (s === "rejected" || s === "reject" || s === "declined") return "Rejected";
  return (a && a.status) || "Pending approval";
}
function apprTitle(a) { return a.action_summary || a.title || "Approval"; }
function apprType(a) { return a.action_type || a.type || "Request"; }
function apprCreated(a) {
  const raw = a.created_at || a.created || "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw));
  return m ? "Today · " + String(raw).slice(11, 16) : String(raw);
}
function apprDetail(a) { return a.reason || a.detail || ""; }
// WhatsApp Connection Part A (DESIGN §5, conflict C4): a whatsapp.send
// approval is unlike every other record here — approving EXECUTES the
// send through governance, so the generic "nothing is sent" line is
// false for it and is replaced, for WhatsApp actions only.
function isWhatsAppApproval(a) {
  if (!a) return false;
  const p = a.prepared || {};
  return a.action_type === "whatsapp.send" || p.action === "whatsapp.send" || /^WhatsApp to /.test(a.action_summary || "");
}

export function mountApprovals(root) {
  root.className = "approvals";
  root.textContent = "";
  const ctx = { root, items: [], reviewId: null, onSection: false };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Approval centre"), el("p", "w6-sub", "This is the control point between preparation and commitment. Nothing external happens automatically."));
  heading.appendChild(headCopy);
  ctx.pill = el("span", "status pending", "0 waiting");
  const headActs = el("div", "heading-actions");
  headActs.appendChild(ctx.pill);
  heading.appendChild(headActs);
  root.appendChild(heading);

  const notice = el("div", "notice", "");
  notice.append(el("b", null, "Your rule: "), document.createTextNode("Gia prepares. You approve. An approval in this demo only updates the sample record; it does not send, publish, book or pay."));
  notice.style.marginBottom = "14px";
  root.appendChild(notice);

  ctx.status = el("p", "c5-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);

  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Waiting for your decision"), el("div", "card-subtitle", "Review the details before approving or rejecting."));
  head.appendChild(titles);
  card.appendChild(head);
  ctx.list = el("div", "card-body");
  card.appendChild(ctx.list);
  root.appendChild(card);

  ctx.historyHost = el("div", "b3-history-host");
  root.appendChild(ctx.historyHost);

  ctx.load = async () => {
    try {
      const data = await req("/approvals");
      let items = itemsOf(data);
      if (activeDemo()) {
        const decided = demoDecisions();
        items = items.map((a) => decided[String(a.id)] ? { ...a, status: decided[String(a.id)] } : a);
      }
      ctx.items = items;
    } catch (err) {
      ctx.items = [];
      ctx.status.textContent = errorStatus(err, FALLBACK_MSG);
    }
    paintApprovalsPage(ctx);
  };
  onNavigate(() => {
    const here = currentSection() === "approvals";
    if (here && !ctx.onSection) { consumeDirty("approvals"); ctx.load(); }
    ctx.onSection = here;
  });
  document.addEventListener("zintria:records-changed", () => {
    if (currentSection() === "approvals") ctx.load();
  });
  ctx.onSection = currentSection() === "approvals";
  ctx.load();
  return ctx;
}

function paintApprovalsPage(ctx) {
  const pending = ctx.items.filter((a) => apprStatus(a) === "Pending approval");
  const history = ctx.items.filter((a) => apprStatus(a) !== "Pending approval");
  ctx.pill.textContent = pending.length + " waiting";
  const host = ctx.list;
  host.textContent = "";
  if (!pending.length) {
    const empty = el("div", "empty-state");
    empty.append(el("div", "empty-icon", "✧"), el("b", null, "Nothing is waiting for approval"), el("p", null, "When Gia prepares an action that needs your decision, it will appear here."));
    host.appendChild(empty);
  }
  for (const a of pending) host.appendChild(approvalRow(ctx, a));
  const hh = ctx.historyHost;
  hh.textContent = "";
  if (history.length) {
    const card = el("section", "card section-spacer");
    const head = el("div", "card-header");
    head.appendChild(el("div", "card-title", "Decision history"));
    card.appendChild(head);
    const body = el("div", "card-body");
    for (const a of history) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(el("b", null, apprTitle(a)), el("small", null, apprType(a) + " · " + apprCreated(a)));
      row.append(copy, el("span", "status" + (apprStatus(a) === "Approved" ? "" : " blocked"), apprStatus(a)));
      body.appendChild(row);
    }
    card.appendChild(body);
    hh.appendChild(card);
  }
}

function approvalRow(ctx, a) {
  const row = el("div", "approval-row");
  const copy = el("div", "approval-copy");
  copy.appendChild(el("b", null, apprTitle(a)));
  const small = el("small", null, (isWhatsAppApproval(a) ? "WhatsApp message" : apprType(a)) + " · " + apprCreated(a));
  copy.appendChild(small);
  row.appendChild(copy);
  const acts = el("div", "inline-actions");
  acts.append(
    btn("btn btn-sm", "Review", () => {
      // ROUND-13: the reference presents Review as a centred modal
      // (its approvalReview). The same two lines ours expanded inline
      // under the row now present in the modal, with the decision
      // buttons; the row copy no longer carries the extra detail
      // line (it lives in the modal, as in the reference).
      const body = el("div");
      body.appendChild(el("p", "helper-text", "Prepared by Gia for your decision. " + (apprDetail(a) || "No further detail was recorded.")));
      if (isWhatsAppApproval(a)) {
        // DESIGN §5.2 detail block, built only from the action's own
        // recorded payload (prepared.payload: {to, text, template}) —
        // a line whose fact the record does not carry is omitted.
        const payload = (a.prepared && a.prepared.payload) || {};
        const block = el("div");
        block.appendChild(el("p", "helper-text", "Channel: WhatsApp"));
        if (payload.to) block.appendChild(el("p", "helper-text", "To: " + (String(payload.to).startsWith("+") ? String(payload.to) : "+" + payload.to)));
        if (payload.template) block.appendChild(el("p", "helper-text", "Template: " + payload.template));
        else if (payload.text) block.appendChild(el("p", "helper-text", String(payload.text)));
        if (payload.template) block.appendChild(el("p", "helper-text", "Sent as an approved template, because it is more than 24 hours since this customer last wrote."));
        else if (payload.text) block.appendChild(el("p", "helper-text", "This customer wrote within the last 24 hours."));
        const testLine = el("p", "helper-text", "");
        testLine.hidden = true;
        block.appendChild(testLine);
        body.appendChild(block);
        body.appendChild(el("p", "helper-text", "Approving sends this WhatsApp message. Rejecting means it is not sent."));
        // Test-mode label (DESIGN §6): the connection's mode decides;
        // read from the connections list, filled in when it arrives.
        const connId = a.prepared && a.prepared.connection_id;
        if (connId) {
          req("/connections").then((j) => {
            const rec = itemsOf(j).find((c) => c && String(c.id) === String(connId));
            if (rec && rec.mode === "test") {
              testLine.textContent = "Test version — approving sends to the test service only, not to real WhatsApp.";
              testLine.hidden = false;
            }
          }).catch(() => { /* mode unknown: the line stays omitted */ });
        }
      } else {
        body.appendChild(el("p", "helper-text", "Approving only updates this record — nothing is sent, published, booked or paid from this screen."));
      }
      const mActs = el("div", "heading-actions");
      mActs.append(
        btn("btn", "Close", () => closeFormModal()),
        btn("btn btn-danger", "Reject", async () => { await decideApproval(ctx, a, "Rejected"); closeFormModal(); }),
        btn("btn btn-primary", "Approve", async () => { await decideApproval(ctx, a, "Approved"); closeFormModal(); }),
      );
      body.appendChild(mActs);
      showFormModal("Review prepared action", body);
    }),
    btn("btn btn-sm btn-primary", "Approve", () => decideApproval(ctx, a, "Approved")),
    btn("btn btn-sm btn-danger", "Reject", () => decideApproval(ctx, a, "Rejected")),
  );
  row.appendChild(acts);
  return row;
}

async function decideApproval(ctx, a, decision) {
  try {
    let waExecuteError = null;
    if (activeDemo()) {
      recordDemoDecision(a.id, decision);
    } else {
      await req("/approvals/" + encodeURIComponent(a.id) + "/decide", { method: "POST", body: { decision: decision === "Approved" ? "approve" : "reject" } });
      if (decision === "Approved" && isWhatsAppApproval(a)) {
        // Approving a WhatsApp action executes the send (DESIGN §5.2):
        // the connector action is carried out through its execute
        // endpoint, exactly as the server's other approval consumers
        // do. A refusal here is shown verbatim, never hidden.
        const cid = (a.prepared && a.prepared.connector_action_id)
          || (Array.isArray(a.evidence) && a.evidence[0] && a.evidence[0].connector_action_id);
        if (cid) {
          try { await req("/connector-actions/" + encodeURIComponent(cid) + "/execute", { method: "POST", body: {} }); }
          catch (err) { waExecuteError = err; }
        }
      }
    }
    ctx.items = ctx.items.map((x) => (String(x.id) === String(a.id) ? { ...x, status: decision } : x));
    if (waExecuteError) {
      ctx.status.textContent = errorStatus(waExecuteError, FALLBACK_MSG);
    } else if (decision === "Approved" && isWhatsAppApproval(a) && !activeDemo()) {
      // No "nothing was sent" line for WhatsApp: approving sent it
      // (DESIGN §5.3). No delivery/read claim is made either.
      ctx.status.textContent = "";
    } else {
      ctx.status.textContent = decision === "Approved" ? "Approved. Nothing was sent — the record is updated." : "Rejected. The record is updated.";
    }
    paintApprovalsPage(ctx);
    if (!activeDemo()) { try { document.dispatchEvent(new CustomEvent("zintria:records-changed")); } catch { /* ignore */ } }
  } catch (err) {
    ctx.status.textContent = errorStatus(err, FALLBACK_MSG);
  }
}
