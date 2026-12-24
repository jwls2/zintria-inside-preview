// billing-banner.js — item E (24 Dec 2026): a slim banner shown when the
// workspace's billing access state is grace or read_only. Loads ONCE on
// boot and ONCE per navigation (event-driven via onNavigate — NO
// polling, NO interval, ever). Real mode reads the access block of
// GET /tenants/{id}/billing/subscription (the server's ONE enforcement
// computation, billing/enforcement.access_state). Demo mode: the demo
// twin's access is always "full", so no banner ever paints in a demo.
import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { navigate, onNavigate } from "./router.js";
import { activeDemo } from "./domain.js";

let host = null;
let lastState = "";

function ensureHost() {
  if (host && host.isConnected) return host;
  host = document.createElement("div");
  host.id = "billing-banner";
  host.className = "billing-banner";
  host.hidden = true;
  const main = document.getElementById("shell-main");
  if (main && main.parentElement) main.parentElement.insertBefore(host, main);
  else document.body.appendChild(host);
  return host;
}

async function load() {
  const h = ensureHost();
  if (activeDemo() || !getState().token || !getState().tenantId) {
    h.hidden = true; lastState = ""; return;
  }
  let access = null;
  try {
    const r = await apiFetch("/tenants/" + getState().tenantId + "/billing/subscription", { headers: authHeaders() });
    if (r.ok) { const j = await r.json().catch(() => null); access = j && j.access; }
  } catch { /* no banner on a failed read — the billing page itself reports errors */ }
  const state = access && access.state;
  if (state !== "grace" && state !== "read_only") { h.hidden = true; lastState = ""; return; }
  if (lastState === state && !h.hidden) return;
  lastState = state;
  h.textContent = "";
  const msg = document.createElement("span");
  msg.className = "billing-banner-msg";
  msg.textContent = access.message || (state === "grace"
    ? "Your last payment didn't go through. Update your card in Plans & billing to keep Zintria running."
    : "This workspace is read-only until billing is sorted out in Plans & billing.");
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn btn-sm billing-banner-btn"; b.textContent = "Plans & billing";
  b.addEventListener("click", () => navigate("billing"));
  h.append(msg, b);
  h.hidden = false;
}

export function mountBillingBanner() {
  ensureHost();
  load();
  onNavigate(load);
}
