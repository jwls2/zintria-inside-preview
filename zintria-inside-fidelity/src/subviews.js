// subviews.js — Urgent + Blocked screens (C5 content, composition rebuild
// 20 Dec 2026): panel items that used to land on a heading now paint their
// real records — dashboard exceptions + fare alerts (Urgent), dashboard
// blocked tasks (Blocked). The fare-alert row painter is shared with My
// Day's urgent trip strip. Honest empty/failure states; one source failing
// never hides the other.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, canOpen } from "./state.js";
import { navigate, onNavigate, currentSection } from "./router.js";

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
async function getJson(path, tenant) {
  const url = tenant ? "/tenants/" + getState().tenantId + path : path;
  const r = await apiFetch(url, { headers: authHeaders() });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }

export function fareAlertRow(alert) {
  const row = el("div", "md-trip-row");
  const label = alert.label || alert.title || alert.route || "Fare alert";
  const bits = [label];
  if (alert.price != null) bits.push("£" + alert.price);
  row.append(
    el("span", "md-trip-label", bits.join(" · ")),
    btn("md-trip-open btn btn-quiet btn-small", "Open", () => navigate("travel")),
  );
  return row;
}

function screenShell(root, cls, titleText, cardTitle, cardSub) {
  root.className = cls + " c5-screen";
  root.textContent = "";
  const title = el("h1", "c5-title", titleText);
  const card = el("section", "card c5-card");
  const head = el("div", "card-header");
  const titles = el("div", "card-titles");
  titles.append(el("h2", "card-title", cardTitle), el("p", "card-subtitle", cardSub));
  head.appendChild(titles);
  const body = el("div", "c5-body");
  const status = el("p", "c5-status");
  status.setAttribute("role", "status");
  card.append(head, body, status);
  root.append(title, card);
  return { body, status };
}

function wire(ctx, section) {
  onNavigate(() => {
    const here = currentSection() === section;
    if (here && !ctx.onSection) { consumeDirty(section); ctx.load(); }
    ctx.onSection = here;
  });
  document.addEventListener("zintria:records-changed", () => {
    if (currentSection() === section) ctx.load(); else ctx.stale = true;
  });
  ctx.onSection = currentSection() === section;
  ctx.load();
}

export function mountUrgent(root) {
  const { body } = screenShell(root, "urgent", "Urgent", "Needs you now", "Exceptions and fare alerts, as they stand.");
  const ctx = { root, stale: true, onSection: false };
  ctx.load = async () => {
    ctx.stale = false;
    const [dash, fares] = await Promise.allSettled([
      getJson("/dashboard", true),
      getJson("/travel/fare-alerts", true),
    ]);
    body.textContent = "";
    let painted = 0;
    if (dash.status === "fulfilled") {
      const exceptions = (dash.value && dash.value.attention && dash.value.attention.exceptions) || [];
      for (const x of exceptions) {
        const row = el("div", "c5-row");
        row.append(
          el("span", "c5-row-title", x.title || x.name || "Exception"),
          el("span", "c5-row-sub", x.recommended_action || x.severity || ""),
        );
        body.appendChild(row);
        painted++;
      }
    } else {
      body.append(
        el("p", "c5-empty", "Could not load. Try again."),
        btn("btn btn-quiet btn-small", "Try again", () => ctx.load()),
      );
      painted++;
    }
    if (fares.status === "fulfilled") {
      for (const a of itemsOf(fares.value)) {
        body.appendChild(fareAlertRow(a));
        painted++;
      }
    } else {
      body.append(
        el("p", "c5-empty", "Fare alerts could not load. Try again."),
        btn("btn btn-quiet btn-small", "Try again", () => ctx.load()),
      );
      painted++;
    }
    if (!painted) body.appendChild(el("p", "c5-empty", "Nothing urgent."));
  };
  wire(ctx, "urgent");
  return ctx;
}

export function mountBlocked(root) {
  const { body } = screenShell(root, "blocked", "Blocked", "Blocked tasks", "Waiting on something before they can move.");
  const ctx = { root, stale: true, onSection: false };
  ctx.load = async () => {
    ctx.stale = false;
    try {
      const data = await getJson("/dashboard", true);
      const blocked = (data && data.attention && data.attention.blocked_tasks) || [];
      body.textContent = "";
      if (!blocked.length) { body.appendChild(el("p", "c5-empty", "Nothing blocked.")); return; }
      for (const t of blocked) {
        const sub = [t.blocked_reason, t.owner_name].filter(Boolean).join(" · ");
        const inner = [
          el("span", "c5-row-title", t.title || t.name || "Task"),
          el("span", "c5-row-sub", sub),
        ];
        if (canOpen("reminders")) {
          const row = btn("c5-row c5-row-btn", "", () => navigate("reminders", { intent: { filter: "blocked", label: "Blocked" } }));
          row.append(...inner);
          body.appendChild(row);
        } else {
          const row = el("div", "c5-row");
          row.append(...inner);
          body.appendChild(row);
        }
      }
    } catch {
      body.textContent = "";
      body.append(
        el("p", "c5-empty", "Could not load. Try again."),
        btn("btn btn-quiet btn-small", "Try again", () => ctx.load()),
      );
    }
  };
  wire(ctx, "blocked");
  return ctx;
}
