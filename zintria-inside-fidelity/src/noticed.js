// noticed.js — "We've noticed": Gia's proactive nudge (Julie's ruling,
// 24 Dec 2026 — Gia must not wait to be asked, and the notice is
// something LITTLE: a small box that nudges the owner, app-wide).
//
// It surfaces the CURRENT first finding of the same diagnosis set the
// Gia ask flow serves — server: GET /tenants/{id}/gia/noticed, which
// prepares the findings as pending actions; Yes/No are decided at the
// existing POST /gia/agent/confirm, so nothing runs without the
// owner's Yes and an answered finding advances to the next one, never
// re-nagging in the same state. One finding at a time; the ✕ hides the
// box until the first finding changes.
//
// Visibility is owner-level: only roles with ownerAdmin (Owner, CEO)
// are nudged. Money findings are withheld by the server for roles that
// may not see money; the demo twin additionally filters its invoices
// finding by the same canOpen("finance") judgement My Day uses (WS5).
//
// NO POLLING (standing rule): findings load on boot, on navigation and
// on records-changed — never on a timer.

import { apiFetch, authHeaders } from "./api.js";
import { getState, effectiveRole, displayRoleKey, canOpen, subscribe } from "./state.js";
import { onNavigate } from "./router.js";
import { activeDemo } from "./domain.js";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(cls, label, onClick) {
  const b = el("button", cls, label);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

const DISMISS_KEY = "zintria_noticed_dismissed";
const DECIDED_KEY = "zintria_noticed_demo_decided";

let box = null;
let cards = [];
let busy = false;

function demoDecided() {
  try { return JSON.parse(sessionStorage.getItem(DECIDED_KEY) || "[]"); } catch { return []; }
}
function markDemoDecided(key) {
  try { sessionStorage.setItem(DECIDED_KEY, JSON.stringify([...demoDecided(), key])); } catch { /* session only */ }
}
function eligible() {
  const eff = effectiveRole(displayRoleKey());
  return !!(eff && eff.ownerAdmin);
}
function tenantBase() { return "/tenants/" + (getState().tenantId || "demo"); }

function hide() {
  if (box) { box.hidden = true; box.textContent = ""; }
}

async function load() {
  if (!box) return;
  if (!eligible()) { cards = []; hide(); return; }
  const demo = activeDemo();
  if (!demo) {
    const { token, tenantId } = getState();
    if (!token || !tenantId) { cards = []; hide(); return; }
  }
  let data = null;
  try {
    const r = await apiFetch(tenantBase() + "/gia/noticed", { headers: authHeaders() });
    if (r.ok) data = await r.json();
  } catch { /* a failed load simply shows nothing this time */ }
  let list = data && Array.isArray(data.cards) ? data.cards : [];
  if (demo) {
    const decided = demoDecided();
    list = list.filter((c) => !decided.includes(c.key));
    if (!canOpen("finance")) list = list.filter((c) => c.key !== "invoices");
  }
  cards = list;
  paint();
}

function paint(extraAlert) {
  if (!box) return;
  const card = cards[0];
  if (!card) { hide(); return; }
  let dismissed = null;
  try { dismissed = sessionStorage.getItem(DISMISS_KEY); } catch { /* ignore */ }
  if (dismissed && dismissed === card.id) { hide(); return; }
  box.textContent = "";
  box.hidden = false;
  const head = el("div", "noticed-head");
  head.appendChild(el("span", "noticed-kicker", "✧ We've noticed"));
  const close = btn("noticed-close", "✕", () => {
    try { sessionStorage.setItem(DISMISS_KEY, card.id); } catch { /* ignore */ }
    hide();
  });
  close.setAttribute("aria-label", "Dismiss for now");
  head.appendChild(close);
  const art = el("article", "gia-card noticed-card");
  art.appendChild(el("h3", "gia-card-title", card.title || "Gia"));
  for (const row of card.rows || []) {
    const line = el("p", "gia-card-row");
    line.append(el("span", "gia-card-label", String(row[0] ?? "")), el("span", "gia-card-value", String(row[1] ?? "")));
    art.appendChild(line);
  }
  if (extraAlert) art.appendChild(el("p", "gia-alert", extraAlert));
  const acts = el("div", "gia-card-acts");
  acts.append(
    btn("btn btn-primary btn-sm", "Yes", () => answer(true)),
    btn("btn btn-quiet btn-sm", "No", () => answer(false)),
  );
  art.appendChild(acts);
  art.appendChild(el("p", "noticed-note", activeDemo()
    ? "Sample workspace — Gia is showing what she has spotted in the sample records. Nothing is sent or saved here."
    : "Nothing changes until you press Yes."));
  box.append(head, art);
}

function paintClosing() {
  if (!box) return;
  box.textContent = "";
  box.hidden = false;
  const head = el("div", "noticed-head");
  head.appendChild(el("span", "noticed-kicker", "✧ We've noticed"));
  const close = btn("noticed-close", "✕", hide);
  close.setAttribute("aria-label", "Close");
  head.appendChild(close);
  const art = el("article", "gia-card noticed-card");
  art.appendChild(el("p", "gia-card-row", "That's everything Gia has spotted for now."));
  box.append(head, art);
}

async function answer(yes) {
  const card = cards[0];
  if (!card || busy) return;
  if (activeDemo()) {
    // Demo decisions are local to this session: the finding is marked
    // answered so it does not re-nag, and the set advances — the note
    // on the card already says nothing is sent or saved here.
    markDemoDecided(card.key);
    cards = cards.slice(1);
    if (!cards.length) { paintClosing(); return; }
    paint();
    return;
  }
  busy = true;
  try {
    const r = await apiFetch(tenantBase() + "/gia/agent/confirm", {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ id: card.id, yes, token: card.confirm_token || null }),
    });
    if (!r.ok) throw new Error("confirm failed");
    const out = await r.json().catch(() => null);
    if (out && out.card) {
      cards = [out.card, ...cards.slice(1)];
      paint();
    } else {
      cards = [];
      await load();
      if (!cards.length) paintClosing();
    }
  } catch {
    paint("That didn't go through — please try again.");
  } finally {
    busy = false;
  }
}

export function mountNoticed() {
  if (box) return;
  const main = document.getElementById("shell-main");
  if (!main) return;
  box = el("div", "noticed-box");
  box.hidden = true;
  main.appendChild(box);
  onNavigate(() => { load(); });
  subscribe((key) => { if (key === "roleApplied") load(); });
  document.addEventListener("zintria:records-changed", () => { load(); });
  load();
}
