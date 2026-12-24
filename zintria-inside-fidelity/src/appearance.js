// appearance.js — per-user LIGHT MODE (item Q, Julie's ruling 24 Dec
// 2026). Scope: the MIDDLE SECTION only (#shell-main and its screens).
// The left rail/panel, topbar and Control Panel keep the standard dark
// look — Julie confirmed this on the follow-up ruling; middle only.
//
// Persistence (honest note): the server HAS a per-user preferences
// endpoint — GET/PUT /tenants/{id}/preferences/me (workspace.py,
// user_preferences table, prefs JSON). Signed-in mode therefore stores
// {appearance:"light"|"dark"} there, so the choice follows the person.
// A per-user-keyed localStorage copy (key includes tenant + user id
// when known) is kept as the boot-time cache so the right theme paints
// before the preferences read returns, and as the only store in demo
// mode (per-demo key). Dark is the default and the untouched look:
// light rules exist only under html[data-appearance="light"].
import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo } from "./domain.js";

const LS_PREFIX = "zintria-appearance-";

function cacheKey() {
  const d = activeDemo();
  if (d) return LS_PREFIX + "demo-" + d.code;
  const st = getState();
  return LS_PREFIX + (st.tenantId || "anon") + "-" + (st.myUserId || "me");
}
export function cachedAppearance() {
  try { return localStorage.getItem(cacheKey()) === "light" ? "light" : "dark"; } catch { return "dark"; }
}
function cacheAppearance(v) {
  try { localStorage.setItem(cacheKey(), v); } catch { /* storage blocked */ }
}
export function applyAppearance(v) {
  const light = v === "light";
  if (light) document.documentElement.setAttribute("data-appearance", "light");
  else document.documentElement.removeAttribute("data-appearance");
  return light ? "light" : "dark";
}
// Boot: paint the cached choice immediately (no flash of the wrong
// theme), then — signed-in only — reconcile with the server preference.
export function initAppearance() {
  applyAppearance(cachedAppearance());
  if (activeDemo() || !getState().token) return;
  (async () => {
    try {
      const r = await apiFetch("/tenants/" + getState().tenantId + "/preferences/me", { headers: authHeaders() });
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      const v = j && j.prefs && j.prefs.appearance;
      if (v === "light" || v === "dark") { cacheAppearance(v); applyAppearance(v); }
    } catch { /* the cached choice stands */ }
  })();
}
export async function setAppearance(v) {
  const next = v === "light" ? "light" : "dark";
  cacheAppearance(next);
  applyAppearance(next);
  if (activeDemo() || !getState().token) return { saved: "local" };
  try {
    // Merge with the existing prefs object: the endpoint REPLACES the
    // whole prefs JSON, so read-modify-write is the only safe shape.
    let prefs = {};
    try {
      const r = await apiFetch("/tenants/" + getState().tenantId + "/preferences/me", { headers: authHeaders() });
      if (r.ok) { const j = await r.json().catch(() => null); if (j && j.prefs) prefs = j.prefs; }
    } catch { /* write with what we have */ }
    prefs.appearance = next;
    const r = await apiFetch("/tenants/" + getState().tenantId + "/preferences/me", {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ prefs }),
    });
    return { saved: r.ok ? "server" : "local" };
  } catch { return { saved: "local" }; }
}
