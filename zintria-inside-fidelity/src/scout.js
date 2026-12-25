// scout.js — Gia's monthly scout: ONE report painter shared by My Day's
// capped card and the Scout screen's full report (C5 content, composition
// rebuild 20 Dec 2026; extracted from myday.js, that copy deleted). The
// disclaimer is painted as sent, once. No report paints the honest empty
// line.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { workspaceEyebrow } from "./domain.js";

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
const cap = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// full=false is My Day's capped card (summary 200, five findings at 160);
// full=true is the Scout screen (everything, untruncated).
export function paintScoutReport(host, report, { full = false } = {}) {
  host.textContent = "";
  const summary = report && typeof report.summary === "string" ? report.summary : "";
  const findings = report && Array.isArray(report.findings) ? report.findings : [];
  const disclaimer = report && typeof report.disclaimer === "string" ? report.disclaimer : "";
  if (!summary && !findings.length) {
    host.appendChild(el("p", "md-empty", "Nothing new this month."));
    if (disclaimer) host.appendChild(el("p", "md-scout-disclaimer", disclaimer));
    return;
  }
  if (summary) host.appendChild(el("p", "md-scout-line", full ? summary : cap(summary, 200)));
  const shown = full ? findings : findings.slice(0, 5);
  if (shown.length) {
    const list = el("ul", "md-scout-list");
    for (const f of shown) {
      const text = typeof f === "string" ? f : (f && (f.title || f.summary || f.text)) || "";
      if (text) list.appendChild(el("li", "", full ? text : cap(text, 160)));
    }
    if (list.children.length) host.appendChild(list);
  }
  if (disclaimer) host.appendChild(el("p", "md-scout-disclaimer", disclaimer));
}

export function mountScout(root) {
  root.className = "scout c5-screen";
  root.textContent = "";
  const ctx = { root, stale: true, onSection: false };
  // Page heading at the Messages/fidelity page-heading standard (Julie's
  // direct ruling, 24 Dec 2026): page-heading + page-eyebrow + big white
  // Manrope H1 (clamp(25px,3vw,34px), 700, #fff, from the ONE shared
  // .page-heading h1 rule) + w6-sub line. DIVERGENCE FROM FIDELITY,
  // ON JULIE'S RULING: the fidelity build carries Scout's old lone
  // 18px .c5-title here; Julie ruled that title WRONG, so Scout follows
  // her ruling, not the fidelity copy. The sub-line reuses this screen's
  // own existing wording (the report card's subtitle).
  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Gia's monthly scout"), el("p", "w6-sub", "What Gia found, in full."));
  heading.appendChild(headCopy);
  const card = el("section", "card c5-card");
  const head = el("div", "card-header");
  const titles = el("div", "card-titles");
  titles.append(el("h2", "card-title", "This month's report"), el("p", "card-subtitle", "What Gia found, in full."));
  head.appendChild(titles);
  ctx.body = el("div", "c5-scout");
  ctx.status = el("p", "c5-status");
  ctx.status.setAttribute("role", "status");
  card.append(head, ctx.body, ctx.status);
  root.append(heading, card);
  ctx.load = async () => {
    ctx.stale = false;
    try {
      const r = await apiFetch("/tenants/" + getState().tenantId + "/dashboard", { headers: authHeaders() });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      paintScoutReport(ctx.body, data && data.gia_scout, { full: true });
    } catch {
      ctx.body.textContent = "";
      ctx.body.append(
        el("p", "md-scout-line", "Could not load. Try again."),
        btn("btn btn-quiet btn-small", "Try again", () => ctx.load()),
      );
    }
  };
  onNavigate(() => {
    const here = currentSection() === "scout";
    if (here && !ctx.onSection) { consumeDirty("scout"); ctx.load(); }
    ctx.onSection = here;
  });
  document.addEventListener("zintria:records-changed", () => {
    if (currentSection() === "scout") ctx.load(); else ctx.stale = true;
  });
  ctx.onSection = currentSection() === "scout";
  ctx.load();
  return ctx;
}
