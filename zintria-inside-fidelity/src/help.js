// help.js — Help (item 31, 24 Dec 2026).
//
// A searchable help section in plain words, reachable from the rail
// and from the Support page, with a straight route from any topic
// into raising a support case. Content describes the product as it
// actually works — it is the server's own help library
// (packages/help_centre), served at GET /help/articles in a real
// workspace and carried in the demo as a generated copy of the same
// library (help-articles.json — generated, never hand-duplicated).
// Owner-only topics (billing failures, erasure, ownership) are
// hidden from staff roles, per the ruling.

import { apiFetch } from "./api.js";
import { activeDemo, workspaceEyebrow } from "./domain.js";
import { displayRoleKey } from "./state.js";
import { navigate } from "./router.js";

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
const OWNER_ROLES = new Set(["owner", "ceo"]);

let cache = null;
async function loadArticles() {
  if (cache) return cache;
  if (activeDemo()) {
    const r = await fetch(new URL("./help-articles.json", import.meta.url));
    cache = await r.json();
    return cache;
  }
  const r = await apiFetch("/help/articles", { method: "GET" });
  const data = await r.json();
  cache = data.articles || [];
  return cache;
}

export async function mountHelp(host) {
  host.innerHTML = "";
  const wrap = el("section", "page");
  const head = el("div", "page-head");
  head.appendChild(el("div", "eyebrow", workspaceEyebrow()));
  head.appendChild(el("h1", null, "Help"));
  head.appendChild(el("p", "page-sub", "Plain answers about how Zintria works. Search, or browse by topic."));
  wrap.appendChild(head);

  const searchRow = el("div", "card");
  const input = el("input", "input");
  input.type = "search";
  input.placeholder = "Search help — try \u201chow do I chase an invoice\u201d";
  input.setAttribute("aria-label", "Search help");
  searchRow.appendChild(input);
  wrap.appendChild(searchRow);

  const list = el("div");
  wrap.appendChild(list);
  host.appendChild(wrap);

  const role = displayRoleKey();
  const canSeeOwner = OWNER_ROLES.has(role);
  let articles = [];
  try { articles = await loadArticles(); } catch { /* painted below */ }
  const visible = articles.filter((a) => canSeeOwner || !a.owner_only);

  function paint(items, note) {
    list.innerHTML = "";
    if (note) list.appendChild(el("p", "page-sub", note));
    if (!items.length) {
      list.appendChild(el("p", "page-sub", "Nothing matched that. Try different words — or raise a support case and the team will help."));
    }
    const byCat = new Map();
    for (const a of items) {
      if (!byCat.has(a.category)) byCat.set(a.category, []);
      byCat.get(a.category).push(a);
    }
    for (const [cat, group] of byCat) {
      const card = el("div", "card");
      card.appendChild(el("h3", null, cat));
      for (const a of group) {
        const row = btn("btn ghost", a.title, () => paintArticle(a));
        row.style.display = "block";
        row.style.textAlign = "left";
        card.appendChild(row);
      }
      list.appendChild(card);
    }
    const stuck = el("div", "card");
    stuck.appendChild(el("h3", null, "Still stuck?"));
    stuck.appendChild(el("p", "page-sub", "Raise a support case and the team will pick it up."));
    stuck.appendChild(btn("btn", "Go to Support", () => navigate("support")));
    list.appendChild(stuck);
  }

  function paintArticle(a) {
    list.innerHTML = "";
    const card = el("div", "card");
    card.appendChild(btn("btn ghost", "\u2190 All help topics", () => paint(visible)));
    card.appendChild(el("h3", null, a.title));
    const body = el("div");
    for (const para of String(a.body || "").split(/\n{2,}/)) {
      body.appendChild(el("p", null, para));
    }
    card.appendChild(body);
    card.appendChild(btn("btn", "Still stuck? Raise a support case", () => navigate("support")));
    list.appendChild(card);
  }

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { paint(visible); return; }
    const scored = visible.map((a) => {
      const t = (a.title || "").toLowerCase(), b = (a.body || "").toLowerCase();
      let score = 0;
      for (const w of q.split(/\s+/)) {
        if (w.length < 3) continue;
        if (t.includes(w)) score += 3;
        if (b.includes(w)) score += 1;
      }
      return { a, score };
    }).filter((x) => x.score > 0).sort((x, y) => y.score - x.score);
    paint(scored.map((x) => x.a), scored.length ? `Best matches for \u201c${input.value.trim()}\u201d:` : null);
  });

  paint(visible);
}
