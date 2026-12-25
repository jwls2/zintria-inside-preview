// marketing.js — Launch & Growth Studio (pair-19, Julie's FINAL ruling
// 23 Dec 2026 ~20:05): the CUSTOMER page. Same structure, section order,
// layout and classes as the comparison build's renderMarketing()
// (app.js L865) + renderMarketingCreativeLab() (L810) +
// renderImmersiveAdShowcase() (L833) — structure only. Their CONTENT is
// Zintria's own marketing and is NEVER used here:
//   - Julie's filled Launch & Growth stays in her Control Panel only
//     (shell machinery, unchanged by this file).
//   - A real workspace gets a BLANK STUDIO: empty states for its own
//     story/film/campaign, plus ONE generic labelled EXAMPLE story and
//     ONE generic labelled EXAMPLE campaign (a family bakery) that live
//     in this page TEMPLATE — not in tenant data — and are dismissible.
//   - A demo workspace is populated with the DEMO business's own seeded
//     content (demo-data.js: ds.marketing / ds.marketingStory /
//     ds.marketingConcepts), served through the records/marketing route.
// Persistence follows the gap-pages.js pattern: reads through apiFetch;
// in a demo the write guard refuses tenant writes, so mutations apply to
// a sessionStorage collection keyed per demo code (b2-<code>-marketing)
// — an item created in lh cannot appear in rt/cn or any real workspace.
// In a signed-in workspace, writes go through the API first and a failed
// write is reported, never painted as saved. "Request approval" adds a
// pending approval (demo: demo-data.js's per-demo added-approvals store,
// which the Approvals page reads; live: POST /approvals). Nothing here
// publishes, posts or calls anything external.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo } from "./domain.js";
import { onNavigate, currentSection } from "./router.js";
import { demoAddApproval, demoDataset } from "./demo-data.js";
import { showFormModal, closeFormModal } from "./modal.js";

// ------------------------------------------------------------ small helpers (gap-pages.js pattern)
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
function tenantBase() { return "/tenants/" + (getState().tenantId || "demo"); }
async function getJson(path) {
  try {
    const r = await apiFetch(tenantBase() + path, { headers: authHeaders() });
    if (!r.ok) return null;
    return await r.json().catch(() => null);
  } catch { return null; }
}
function itemsOf(j) {
  if (!j) return [];
  if (Array.isArray(j)) return j;
  return j.items || j.results || j.records || [];
}
async function writeJson(path, method, body) {
  try {
    return await apiFetch(tenantBase() + path, {
      method, headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { return null; }
}
function toast(message, isError) {
  let host = document.querySelector(".b2-toast-root");
  if (!host) { host = el("div", "b2-toast-root"); document.body.appendChild(host); }
  const t = el("div", "b2-toast" + (isError ? " error" : ""), message);
  host.appendChild(t);
  setTimeout(() => { t.remove(); }, 4200);
}
function showModal(title, bodyEl, actions) {
  closeModal();
  const backdrop = el("div", "b2-modal-backdrop");
  const modal = el("div", "b2-modal");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", title);
  const head = el("div", "b2-modal-head");
  head.appendChild(el("h2", "b2-modal-title", title));
  const close = btn("b2-modal-close", "×", () => closeModal());
  close.setAttribute("aria-label", "Close");
  head.appendChild(close);
  const content = el("div", "b2-modal-content");
  content.appendChild(bodyEl);
  modal.append(head, content);
  if (actions && actions.length) {
    const bar = el("div", "b2-modal-actions");
    for (const a of actions) bar.appendChild(a);
    modal.appendChild(bar);
  }
  backdrop.appendChild(modal);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) closeModal(); });
  document.body.appendChild(backdrop);
  const first = modal.querySelector("input, select, textarea");
  if (first) first.focus();
  return modal;
}
function closeModal() {
  const old = document.querySelector(".b2-modal-backdrop");
  if (old) old.remove();
}
function field(labelText, input) {
  const f = el("div", "field");
  f.appendChild(el("label", null, labelText));
  f.appendChild(input);
  return f;
}
function textInput(value, placeholder) {
  const i = el("input");
  i.type = "text";
  if (value != null) i.value = value;
  if (placeholder) i.placeholder = placeholder;
  return i;
}
function textArea(value, placeholder) {
  const i = el("textarea");
  if (value != null) i.value = value;
  if (placeholder) i.placeholder = placeholder;
  i.rows = 4;
  return i;
}
function selectInput(options, value) {
  const s = el("select");
  for (const o of options) {
    const opt = el("option", null, o);
    opt.value = o;
    if (o === value) opt.selected = true;
    s.appendChild(opt);
  }
  return s;
}
function uid(prefix) { return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

// ------------------------------------------------------------ session collection (gap-pages.js pattern, per workspace)
const overlays = {};
function overlayKey(name) {
  const d = activeDemo();
  return "b2-" + (d ? d.code : "live-" + (getState().tenantId || "anon")) + "-" + name;
}
function collection(name, fetched) {
  if (overlays[name]) return overlays[name];
  let local = null;
  try {
    const raw = sessionStorage.getItem(overlayKey(name));
    if (raw) local = JSON.parse(raw);
  } catch { local = null; }
  const col = { rows: Array.isArray(local) ? local : fetched, dirty: Array.isArray(local) };
  overlays[name] = col;
  return col;
}
function persist(name) {
  const col = overlays[name];
  if (!col) return;
  col.dirty = true;
  try { sessionStorage.setItem(overlayKey(name), JSON.stringify(col.rows)); } catch { /* session only */ }
}

// ------------------------------------------------------------ generic template content (real workspaces)
// Plainly generic, labelled EXAMPLE in the UI. Lives in this template
// only — never written to tenant data.
const GENERIC_STORY = {
  eyebrow: "EXAMPLE · A FAMILY BAKERY",
  headline: "Warm bread, ready when you are.",
  body: "This is an example story for a fictional family bakery, shown so you can see the shape of a good brand story. It is not your story — replace it with your own: begin with a moment your customer recognises, then show the change your business makes.",
  mockLabel: "SATURDAY MORNING", mockLines: ["OUT OF THE OVEN.", "STILL WARM.", "GONE BY TEN."], mockFoot: "EXAMPLE BAKERY",
};
const GENERIC_CAMPAIGN = {
  campaign: "Saturday Morning Queue (Example)", channel: "Instagram", audience: "Business owner",
  hook: "STILL WARM AT EIGHT. GONE BY TEN.",
  goal: "Example goal: help local customers picture collecting warm bread on Saturday morning.",
  script: "Example script: The shutters go up. The first trays come out of the oven. By ten, the Saturday loaves are gone. Order ahead and yours will be waiting, still warm.",
  caption: "Example caption: Saturday loaves, out of the oven at eight and gone by ten. Order ahead at the example bakery and collect yours warm. #ExampleBakery",
};
const GENERIC_CONCEPTS = {
  a: { audience: "Business owner", tab: "I run a business",
    hook: "THE MORNING EVERYTHING LANDED AT ONCE.",
    opening: "Open at the peak of your customer's day: the moment everything needs them at once. Use your own customer's real morning, in your own words.",
    reveal: "Show your real product or service doing its work, with genuine captures from your business. Label any staged or demo material clearly.",
    payoff: "Your customer sees the calmer moment your business makes possible — described in their words, not yours.",
    cta: "See how it works", goal: "Template goal: help your customer picture the moment your business makes easier.",
    script: "Template script: [Your customer's busiest moment]. [The interruption]. [The change your business makes]. [One clear next step]. Replace every bracket with your own words before use.",
    caption: "Template caption: Start with your customer's moment, not your feature list. Then one clear next step. Replace this template with your own caption before use." },
  b: { audience: "Executive assistant / VA", tab: "I support business leaders",
    hook: "THREE CLIENTS. EVERY DETAIL IN ITS PLACE.",
    opening: "Open at the peak: a change lands for one client while another is waiting. Use a moment your own clients would recognise.",
    reveal: "Show how your service keeps each client's work separate and in order, using genuine examples you have permission to share.",
    payoff: "The person you support sees work that is prepared, separated and ready for their decision.",
    cta: "See the assistant journey", goal: "Template goal: help assistants picture keeping several clients' work moving without mixing them.",
    script: "Template script: [One client's change]. [Another client's deadline]. [How your service keeps them separate]. [One clear next step]. Replace every bracket with your own words before use.",
    caption: "Template caption: Different clients, priorities and time zones — kept in their own places. Replace this template with your own caption before use." },
};
function genericShowcase(bizName) {
  return {
    kicker: bizName ? (bizName.toUpperCase() + " · TODAY") : "EXAMPLE · A FAMILY BAKERY",
    titleA: "Your day.", titleB: "Back in hand.",
    tasks: [
      { b: "Review the first job of the day", s: "Prepared for your approval" },
      { b: "Check what changed overnight", s: "One item to review" },
      { b: "Chase the one thing waiting", s: "Due date highlighted" },
    ],
    floats: [
      { k: "FIRST JOB", b: "Ready to review", s: "Today" },
      { k: "MESSAGE", b: "Reply prepared", s: "Waiting for your yes" },
      { k: "MONEY", b: "One decision waiting", s: "Due this week" },
    ],
  };
}
function demoShowcase(ds) {
  if (!ds) return genericShowcase(null);
  const t = (ds.tasks || []).filter((x) => !x.done).slice(0, 3);
  return {
    kicker: ds.company.toUpperCase() + " · TODAY",
    titleA: "Your day.", titleB: "Back in hand.",
    tasks: t.length ? t.map((x) => ({ b: x.title, s: (x.priority || "Normal") + " priority · " + (x.source || "Task list") })) : genericShowcase(ds.company).tasks,
    floats: [
      { k: "TODAY", b: ds.attentionItems && ds.attentionItems[0] ? ds.attentionItems[0] : "First job ready", s: "Waiting for your review" },
      { k: "APPROVALS", b: (ds.approvals && ds.approvals[0]) ? ds.approvals[0].action_summary : "Nothing waiting", s: "Prepared for your decision" },
      { k: "MESSAGES", b: (ds.messages && ds.messages[0]) ? (ds.messages[0].subject || ds.messages[0].title || "New message") : "Inbox clear", s: "Sample message" },
    ],
  };
}

function normCampaign(c) {
  const d = (c && c.data && typeof c.data === "object") ? c.data : {};
  return {
    id: c.id || uid("mkt"),
    campaign: c.campaign || c.title || c.name || d.campaign || "",
    channel: c.channel || d.channel || "Instagram",
    audience: c.audience || d.audience || "Business owner",
    hook: c.hook || d.hook || "",
    goal: c.goal || d.goal || d.objective || c.summary || "",
    script: c.script || d.script || "",
    caption: c.caption || d.caption || "",
    status: c.status || "Draft",
    example: !!(c.example || d.example),
  };
}

// ------------------------------------------------------------ the page
export function mountMarketing(root) {
  root.textContent = "";
  root.classList.add("b2", "marketing");
  const ctx = { root, audience: "a", campaigns: [], story: null, concepts: null, onSection: false, exampleDismissed: false };
  try { ctx.exampleDismissed = sessionStorage.getItem(overlayKey("example-dismissed")) === "1"; } catch { /* session only */ }
  onNavigate(() => {
    const here = currentSection() === "marketing";
    if (here && !ctx.onSection) load(ctx);
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "marketing";
  load(ctx);
  return ctx;
}

async function load(ctx) {
  const j = await getJson("/records/marketing");
  const col = collection("marketing", itemsOf(j).map(normCampaign));
  ctx.campaigns = col.rows;
  const d = activeDemo();
  const ds = d ? demoDataset(d.code) : null;
  ctx.story = (j && j.story) || (ds && ds.marketingStory) || null;
  ctx.concepts = (j && j.concepts) || (ds && ds.marketingConcepts) || null;
  ctx.bizName = ds ? ds.company : "";
  paint(ctx);
}

function currentCampaign(ctx) {
  return ctx.campaigns[0] || null;
}

function paint(ctx) {
  const root = ctx.root;
  root.textContent = "";
  const demo = !!activeDemo();
  // 1 — Page head (theirs' subtitle is product UI copy, kept verbatim)
  const head = el("div", "page-heading");
  const copy = el("div", "page-head-copy");
  copy.appendChild(el("div", "w6-eyebrow", demo ? "Zintria · " + ((demoDataset(activeDemo().code) || {}).company || activeDemo().name) : "Zintria"));
  copy.appendChild(el("h1", "w6-h", "Launch & Growth Studio"));
  copy.appendChild(el("p", "w6-sub", "Build campaigns around the moment customers want to experience. Story first, product proof second, and every public post held for your approval."));
  head.appendChild(copy);
  const acts = el("div", "heading-actions");
  acts.appendChild(btn("btn btn-primary", "＋ New campaign", () => openCampaignForm(ctx, null)));
  head.appendChild(acts);
  root.appendChild(head);
  const status = el("p", "w6-status"); status.setAttribute("role", "status"); ctx.status = status;
  root.appendChild(status);

  paintHero(ctx, root, demo);
  paintCreativeLab(ctx, root);
  paintShowcase(ctx, root);
  paintStoryBoard(ctx, root);
  paintJourneys(ctx, root);
  paintBenchmarks(ctx, root);
  paintCustomerHero(ctx, root);
  paintExecutive(ctx, root);

  // 7 — Film card + Campaign message card
  const grid = el("div", "grid grid-2 section-spacer");
  grid.appendChild(filmCard(ctx));
  grid.appendChild(campaignCard(ctx));
  root.appendChild(grid);

  // Campaign list (every saved campaign is a record: edit / delete / request approval)
  if (ctx.campaigns.length > 1) {
    const body = cardInto(root, "Your campaigns", ctx.campaigns.length + " draft campaigns saved in this workspace");
    for (const c of ctx.campaigns) body.appendChild(campaignRow(ctx, c));
  }

  // 8 — Channel readiness: this workspace's own channels
  const chBody = cardInto(root, "Channel readiness", "Prepare and approve content here. Publishing happens in the channel itself unless a connected publishing route is shown for that channel.", true);
  for (const [name, sub] of [["Instagram", "Reels and stories"], ["Facebook", "Page posts and video"], ["TikTok", "Short-form video"], ["YouTube", "Shorts and video"], ["LinkedIn", "Company updates"]]) {
    const row = el("div", "settings-row");
    const l = el("div");
    l.appendChild(el("b", null, name));
    l.appendChild(el("small", null, sub));
    row.append(l, el("span", "status blocked", "Not connected"));
    chBody.appendChild(row);
  }

  paintStudioPosts(ctx, root, demo);

  // 9 — Closing notice (honest product voice)
  const n = el("div", "notice section-spacer",
    "Everything in this studio is a draft. Nothing is published, posted or sent from here: a campaign only leaves this page after the owner approves that exact draft, and approval on its own does not publish anything. Before any post goes public, check every claim in it against what your business actually does today, and use genuine captures of your own product or service as proof.");
  root.appendChild(n);
}

function cardInto(root, title, sub, spacer) {
  const c = el("section", "card" + (spacer ? " section-spacer" : ""));
  const head = el("div", "card-header");
  const hc = el("div");
  hc.appendChild(el("div", "card-title", title));
  if (sub) hc.appendChild(el("div", "card-subtitle", sub));
  head.appendChild(hc);
  c.appendChild(head);
  const body = el("div", "card-body");
  c.appendChild(body);
  root.appendChild(c);
  return body;
}

// 2 — Brand story hero
function paintHero(ctx, root, demo) {
  const hero = el("section", "marketing-hero story-hero");
  const left = el("div");
  const own = currentCampaign(ctx);
  if (demo && ctx.story) {
    left.appendChild(el("div", "eyebrow", ctx.story.eyebrow));
    const h = el("h2", null, ctx.story.headline);
    left.appendChild(h);
    left.appendChild(el("p", null, ctx.story.body));
  } else if (own && own.hook) {
    left.appendChild(el("div", "eyebrow", "YOUR BRAND STORY"));
    left.appendChild(el("h2", null, own.hook));
    left.appendChild(el("p", null, own.goal || "Your story starts with the moment your customer recognises. Edit your campaign to shape it."));
  } else {
    left.appendChild(el("div", "eyebrow", "YOUR BRAND STORY"));
    left.appendChild(el("h2", null, "Your brand story"));
    left.appendChild(el("p", null, "This space is yours. Start with the moment your customer wants to experience — the pressure, the interruption, then the relief your business creates — and build your story around it. Nothing is written here for you."));
    if (!ctx.exampleDismissed) {
      const ex = el("div", "mkt-example-block");
      ex.appendChild(el("span", "status draft", "Example"));
      ex.appendChild(el("b", null, GENERIC_STORY.headline));
      ex.appendChild(el("p", null, GENERIC_STORY.body));
      const dismiss = btn("btn btn-sm", "Dismiss example", () => {
        ctx.exampleDismissed = true;
        try { sessionStorage.setItem(overlayKey("example-dismissed"), "1"); } catch { /* session only */ }
        paint(ctx);
      });
      ex.appendChild(dismiss);
      left.appendChild(ex);
    }
  }
  const actions = el("div", "mkt-actions");
  actions.appendChild(btn("btn btn-primary", own ? "Use this story in my campaign" : "Start your story", () => openCampaignForm(ctx, own)));
  actions.appendChild(btn("btn", "Edit campaign", () => openCampaignForm(ctx, own)));
  left.appendChild(actions);
  hero.appendChild(left);
  const mock = el("div", "video-mock story-video-mock");
  const s = (demo && ctx.story) ? ctx.story : GENERIC_STORY;
  mock.appendChild(el("span", "video-label", demo && ctx.story ? ctx.story.mockLabel : "EXAMPLE · " + GENERIC_STORY.mockLabel));
  const strong = el("strong");
  for (const line of (demo && ctx.story ? ctx.story.mockLines : GENERIC_STORY.mockLines)) {
    strong.appendChild(document.createTextNode(line));
    strong.appendChild(el("br"));
  }
  mock.appendChild(strong);
  mock.appendChild(el("small", null, demo && ctx.story ? ctx.story.mockFoot : GENERIC_STORY.mockFoot + " · EXAMPLE"));
  hero.appendChild(mock);
  root.appendChild(hero);
}

// 3 — The 15-second Creative Lab
function conceptFor(ctx) {
  const src = ctx.concepts || GENERIC_CONCEPTS;
  return src[ctx.audience] || src.a;
}
function paintCreativeLab(ctx, root) {
  const c = conceptFor(ctx);
  const sec = el("section", "creative-lab section-spacer");
  sec.setAttribute("aria-labelledby", "creative-lab-title");
  const top = el("div", "creative-lab-top");
  const tl = el("div");
  tl.appendChild(el("div", "eyebrow", "THE 15-SECOND CREATIVE LAB"));
  const h = el("h3", null, "Start where the feeling is strongest."); h.id = "creative-lab-title";
  tl.appendChild(h);
  tl.appendChild(el("p", null, "Build the opening around one customer, one recognisable problem and one visible change. The product comes in as proof, not as a lecture."));
  top.append(tl, el("span", "creative-lab-stamp", "SOUND-OFF FIRST"));
  sec.appendChild(top);
  const tabs = el("div", "creative-audience-tabs");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Choose campaign audience");
  const src = ctx.concepts || GENERIC_CONCEPTS;
  for (const key of ["a", "b"]) {
    const t = btn("creative-tab" + (ctx.audience === key ? " active" : ""), src[key].tab, () => { ctx.audience = key; paint(ctx); });
    if (ctx.audience === key) t.classList.add("active");
    t.setAttribute("aria-pressed", ctx.audience === key ? "true" : "false");
    tabs.appendChild(t);
  }
  sec.appendChild(tabs);
  const hook = el("div", "creative-hook-card");
  const hl = el("div");
  hl.appendChild(el("span", "creative-step-label", "FIRST FRAME · OPEN AT THE PEAK"));
  hl.appendChild(el("h4", null, c.hook));
  hl.appendChild(el("p", null, c.opening));
  const side = el("div", "creative-hook-side");
  side.append(el("span", null, "0–3 SEC"), el("b", null, "Make them stop scrolling."), el("small", null, "The scene must make sense with the sound completely off."));
  hook.append(hl, side);
  sec.appendChild(hook);
  const seq = el("div", "creative-sequence");
  for (const [label, title, body] of [
    ["03–07 SEC · THE REVEAL", "Show the difference", c.reveal],
    ["07–12 SEC · THE PAYOFF", "Show the customer's better moment", c.payoff],
    ["12–15 SEC · ONE NEXT STEP", c.cta, "No menu of competing buttons. Give the viewer one simple next move."],
  ]) {
    const a = el("article");
    a.append(el("span", null, label), el("b", null, title), el("p", null, body));
    seq.appendChild(a);
  }
  sec.appendChild(seq);
  const review = el("div", "creative-review");
  const rh = el("div");
  rh.append(el("div", "eyebrow", "BEFORE ANYTHING GOES PUBLIC"), el("b", null, "Seven checks that protect the brand"));
  review.appendChild(rh);
  const rg = el("div", "creative-review-grid");
  ["Customer-specific: the right person recognises themselves.", "Peak moment first: no slow founder story or backstory.", "Sound-off clear: the story works without a voice-over.", "One idea: one problem, one outcome, one CTA.", "Visible proof: real product captures, clearly labelled demo data.", "Reliable promise: show what works consistently, not a one-off trick.", "Respectful selling: no fake scarcity, guilt, pressure or invented claims."].forEach((txt, i) => {
    const d = el("div");
    d.append(el("i", null, String(i + 1).padStart(2, "0")), el("span", null, txt));
    rg.appendChild(d);
  });
  review.appendChild(rg);
  sec.appendChild(review);
  const rule = el("div", "creative-layout-rule");
  rule.appendChild(el("span", "creative-layout-icon", "◎"));
  const rc = el("div");
  rc.append(el("b", null, "Poster and feed layout"), el("p", null, "Lead with the visual. Put the headline immediately beneath it, then one supporting line and one action. A glance should be enough to understand the point."));
  rule.appendChild(rc);
  rule.appendChild(btn("btn btn-primary", "Use this concept in my draft", () => {
    openCampaignForm(ctx, null, {
      campaign: "", channel: "Instagram", audience: c.audience, hook: c.hook, goal: c.goal, script: c.script, caption: c.caption,
    });
  }));
  sec.appendChild(rule);
  sec.appendChild(el("p", "creative-proof-note", "Proof status matters: verify every capability before public claims are made. Marketing drafts never connect accounts or publish automatically."));
  root.appendChild(sec);
}

// 4 — Immersive creative showcase
function paintShowcase(ctx, root) {
  const demo = !!activeDemo();
  const ds = demo ? demoDataset(activeDemo().code) : null;
  const sc = demo ? demoShowcase(ds) : genericShowcase(null);
  const sec = el("section", "immersive-showcase section-spacer");
  sec.setAttribute("aria-labelledby", "immersive-showcase-title");
  const copy = el("div", "immersive-showcase-copy");
  copy.appendChild(el("div", "eyebrow", "IMMERSIVE CREATIVE · CONCEPT PREVIEW"));
  const h = el("h3", null, "Make the viewer feel the difference."); h.id = "immersive-showcase-title";
  copy.appendChild(h);
  copy.appendChild(el("p", null, demo
    ? "Use depth, movement and light to pull someone into the moment — then reveal the calmer picture your business creates. The phone below shows this workspace's own work, as sample material."
    : "Use depth, movement and light to pull someone into the moment — then reveal the calmer picture your business creates. The phone below is a generic example; replace it with your own material."));
  const tech = el("div", "immersive-tech-list");
  for (const t of ["3D depth & parallax", "Cinematic camera push", "Glass and metal materials", "Kinetic typography", "Sound-off storytelling"]) tech.appendChild(el("span", null, t));
  copy.appendChild(tech);
  copy.appendChild(el("small", "immersive-disclaimer", "This is a visual concept preview, not a live product capture or finished 3D advert."));
  sec.appendChild(copy);
  const stage = el("div", "immersive-stage");
  stage.setAttribute("aria-label", "Illustrative advert concept with layered 3D panels");
  stage.append(el("div", "immersive-stage-glow"), el("div", "immersive-stage-ring"));
  const floatCls = ["immersive-float-top", "immersive-float-right", "immersive-float-left"];
  sc.floats.forEach((f, i) => {
    const card = el("div", "immersive-float-card " + floatCls[i]);
    card.append(el("small", null, f.k), el("b", null, f.b), el("span", null, f.s));
    stage.appendChild(card);
  });
  const phone = el("div", "immersive-phone");
  phone.appendChild(el("div", "immersive-phone-glint"));
  const screen = el("div", "immersive-phone-screen");
  const top = el("div", "immersive-screen-top");
  top.append(el("span", "immersive-mini-mark", "◇"), el("span", null, demo ? (ds ? ds.name.toUpperCase() : "YOUR BUSINESS") : "EXAMPLE"), el("i"));
  screen.appendChild(top);
  screen.appendChild(el("div", "immersive-screen-kicker", sc.kicker));
  const title = el("div", "immersive-screen-title");
  title.append(document.createTextNode(sc.titleA), el("br"), el("em", null, sc.titleB));
  screen.appendChild(title);
  screen.appendChild(el("div", "immersive-screen-rule"));
  sc.tasks.forEach((t, i) => {
    const row = el("div", "immersive-screen-task");
    const inner = el("div");
    inner.append(el("b", null, t.b), el("small", null, t.s));
    row.append(el("span", null, String(i + 1).padStart(2, "0")), inner, el("i", null, "↗"));
    screen.appendChild(row);
  });
  const foot = el("div", "immersive-screen-footer");
  foot.append(el("span", null, "YOU"), el("b", null, "Prepared. You decide."));
  screen.appendChild(foot);
  phone.appendChild(screen);
  stage.appendChild(phone);
  const cap = el("div", "immersive-stage-caption");
  cap.append(el("span", null, "01 / 03"), document.createTextNode(" VISUAL CONCEPT · " + (demo ? "SAMPLE EXAMPLE" : "GENERIC EXAMPLE")));
  stage.appendChild(cap);
  sec.appendChild(stage);
  root.appendChild(sec);
}

// 5 — Story Arc / Journeys / Benchmarks (framework sections; worked examples are the viewing business's or generic)
function paintStoryBoard(ctx, root) {
  const demo = !!activeDemo();
  const beats = demo && ctx.bizName ? [
    ["01 · THE MOMENT", "A busy morning at " + ctx.bizName + ".", "The day starts at full pace: people arriving, messages landing and the first decisions already waiting."],
    ["02 · THE TENSION", "Everything needs you.", "You are spending the morning chasing updates instead of doing the work your customers came for."],
    ["03 · THE SHIFT", "One clear picture.", "The important work comes into view, with the next step prepared for your decision."],
    ["04 · THE PAYOFF", "You are back in charge.", "You can see what matters, make the decisions and get on with the day."],
  ] : [
    ["01 · THE MOMENT", "Your customer's busiest moment.", "Name the exact moment your customer feels the problem most strongly. Start the story there, not with your business."],
    ["02 · THE TENSION", "Everything needs them.", "Show what that moment costs them — time, calm, money or confidence — in words they would use themselves."],
    ["03 · THE SHIFT", "One clear change.", "Show the one change your business makes to that moment. One change, clearly shown, beats a list of features."],
    ["04 · THE PAYOFF", "Their better moment.", "End on the moment they want: calmer, clearer, finished — whichever your business honestly delivers."],
  ];
  const sec = el("section", "story-board section-spacer");
  const heading = el("div", "story-board-heading");
  const hl = el("div");
  hl.append(el("div", "eyebrow", "THE STORY ARC"), el("h3", null, "Take them through a moment, not a menu."));
  heading.append(hl, el("span", "story-board-note", "A reusable standard for every channel"));
  sec.appendChild(heading);
  const wrap = el("div", "story-beats");
  for (const [k, b, p] of beats) {
    const a = el("article");
    a.append(el("span", null, k), el("b", null, b), el("p", null, p));
    wrap.appendChild(a);
  }
  sec.appendChild(wrap);
  const rule = el("div", "story-rule");
  rule.append(el("b", null, "Creative rule"), el("span", null, "Make people feel the problem and picture the relief before explaining the product. Use features as proof, never as the opening line."));
  sec.appendChild(rule);
  root.appendChild(sec);
}
function paintJourneys(ctx, root) {
  const demo = !!activeDemo();
  const cards = demo && ctx.bizName ? [
    ["01 · YOUR MAIN CUSTOMER", "Start with the person who buys.", "It is their busiest moment. Show the moment they get a clear picture of what matters and what needs their decision at " + ctx.bizName + ".", "Journey: recognise the pressure → see the experience → understand the value → take the next step."],
    ["02 · THE PEOPLE WHO HELP THEM", "Keep every detail in hand.", "Several people, priorities and deadlines. Show the relief of work that is properly separated, clearly owned and easy to follow.", "Journey: recognise the juggling → see the experience → understand the boundaries → take the next step."],
  ] : [
    ["01 · YOUR MAIN CUSTOMER", "Start with the person who buys.", "Help your main customer recognise their own problem in the first seconds: their busiest moment, in their words, before your product appears.", "Journey: recognise the pressure → see the experience → understand the value → take the next step."],
    ["02 · THE PEOPLE WHO HELP THEM", "Keep every detail in hand.", "Most customers are helped by someone — an assistant, a partner, a team. Show that person's version of the same moment, with their own pressures.", "Journey: recognise the juggling → see the experience → understand the boundaries → take the next step."],
  ];
  const sec = el("section", "audience-paths section-spacer");
  const heading = el("div", "audience-paths-heading");
  const hl = el("div");
  hl.append(el("div", "eyebrow", "TWO CLEAR CUSTOMER JOURNEYS"), el("h3", null, "One offer. Two doors in."));
  heading.append(hl, el("p", null, "Help each person recognise their own problem before showing them the product."));
  sec.appendChild(heading);
  const grid = el("div", "audience-path-grid");
  cards.forEach(([k, h, p, j], i) => {
    const a = el("article", "audience-path-card" + (i === 1 ? " assistant" : ""));
    a.append(el("span", "audience-path-kicker", k), el("h4", null, h), el("p", null, p), el("small", null, j));
    grid.appendChild(a);
  });
  sec.appendChild(grid);
  sec.appendChild(el("div", "audience-path-note", "These are audience journeys for your marketing plan. Publish capability claims only after the corresponding live workflow has been verified."));
  root.appendChild(sec);
}
function paintBenchmarks(ctx, root) {
  const sec = el("section", "benchmark-lessons section-spacer");
  const hl = el("div");
  hl.append(el("div", "eyebrow", "BEST-IN-CLASS BENCHMARKS"), el("h3", null, "Learn the principle. Make your own version."));
  sec.appendChild(hl);
  const grid = el("div", "benchmark-lesson-grid");
  for (const [b, p] of [
    ["Clarity", "Like Linear, state the category and who it helps in plain language."],
    ["Visible value", "Like Ramp, lead with time and money saved, then show the workflow that supports the promise."],
    ["Show the work", "Use familiar real-world tasks and credible product proof, not a wall of feature claims."],
  ]) {
    const d = el("div");
    d.append(el("b", null, b), el("p", null, p));
    grid.appendChild(d);
  }
  sec.appendChild(grid);
  sec.appendChild(el("div", "audience-path-note", "Do not copy brand wording, customer logos or published performance claims. Your business must earn its own proof."));
  root.appendChild(sec);
}

// 6 — Customer Is the Hero + Executive Standard (framework; worked example is generic / the customer's own)
function paintCustomerHero(ctx, root) {
  const demo = !!activeDemo();
  const sec = el("section", "customer-hero-rule section-spacer");
  const copy = el("div", "customer-hero-copy");
  copy.append(el("div", "eyebrow", "THE CUSTOMER IS THE HERO"), el("h3", null, "Tell their story. Let your business play the guide."));
  copy.appendChild(el("p", null, "Start with the moment the customer wants: the morning they feel prepared, the work that no longer feels scattered, the decision they can make with confidence. Your brand appears only after the customer can picture the change."));
  sec.appendChild(copy);
  const ex = el("div", "customer-hero-example");
  ex.appendChild(el("div", "example-label", "DON'T OPEN WITH"));
  ex.appendChild(el("p", null, demo
    ? "“" + ctx.bizName + " offers a full range of services, facilities, features and options for every need.”"
    : "“We are an innovative, solutions-driven provider offering a full range of services, features and options for every need.”"));
  ex.appendChild(el("div", "example-label example-label-good", "OPEN WITH THE CUSTOMER"));
  ex.appendChild(el("p", null, demo
    ? "Open instead on your customer's own busiest moment at " + ctx.bizName + " — the moment they recognise — and let your business enter as the guide that makes it easier."
    : "Open instead on your customer's own busiest moment, in their words — then let your business enter as the guide that makes it easier."));
  ex.appendChild(el("small", null, "Then prove the promise with the real product, clearly showing what works today and what is still being connected."));
  sec.appendChild(ex);
  root.appendChild(sec);
}
function paintExecutive(ctx, root) {
  const sec = el("section", "executive-voice-rule section-spacer");
  const left = el("div");
  left.append(el("div", "eyebrow", "THE EXECUTIVE STANDARD"), el("h3", null, "Give the answer. Then show the reasoning."));
  left.appendChild(el("p", null, "Busy decision-makers do not need a performance or a lecture. They need a clear recommendation, the next step and the evidence that supports it."));
  sec.appendChild(left);
  const ex = el("div", "executive-voice-example");
  ex.append(el("span", null, "THE STANDARD TO AIM FOR · EXAMPLE"), el("b", null, "“I've checked what we have. Here's the issue, here's the best next step, and here's what I need you to approve.”"));
  ex.appendChild(el("small", null, "Short first. Supporting detail available. Never pretend an action has been completed when it has only been prepared."));
  sec.appendChild(ex);
  root.appendChild(sec);
}

// 7 — Film card + Campaign card
// Film card buttons added 24 Dec 2026 (Julie's ruling on the live call:
// the comparison build's Launch & Growth has "Download launch film" and
// "Export poster"; ours left them out — "put them in and make sure they
// work"). Placement, labels and classes follow theirs exactly: a
// <video class="marketing-sample-video"> with the three btn btn-sm
// actions in a flex row beneath it. Behaviour matches theirs in kind but
// the CONTENT is this workspace's own, never Zintria's: theirs downloads
// a fixed embedded sample MP4 and exports a fixed Zintria poster; here
// both files are generated in the browser, at click time, from the story
// this page is actually showing (demo business's own story / the
// workspace's own campaign / the labelled generic EXAMPLE). No film is
// pre-made and nothing is passed off as filmed footage.
function slugify(s) {
  const out = String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return out || "your-business";
}
function filmContent(ctx) {
  const demo = !!activeDemo();
  const own = currentCampaign(ctx);
  if (demo && ctx.story) {
    return { eyebrow: ctx.story.eyebrow, label: ctx.story.mockLabel, lines: ctx.story.mockLines.slice(0, 3), foot: ctx.story.mockFoot, headline: ctx.story.headline, slug: slugify(ctx.bizName) };
  }
  if (own && own.hook) {
    const words = own.hook.replace(/\s+/g, " ").trim().split(" ");
    const lines = [];
    for (let i = 0; i < words.length && lines.length < 3; i += 3) lines.push(words.slice(i, i + 3).join(" "));
    return { eyebrow: "YOUR BRAND STORY", label: own.campaign || "YOUR STORY", lines, foot: (ctx.bizName || "YOUR BUSINESS").toUpperCase(), headline: own.goal || "", slug: slugify(ctx.bizName || own.campaign) };
  }
  return { eyebrow: GENERIC_STORY.eyebrow, label: "EXAMPLE · " + GENERIC_STORY.mockLabel, lines: GENERIC_STORY.mockLines.slice(0, 3), foot: GENERIC_STORY.mockFoot + " · EXAMPLE", headline: GENERIC_STORY.headline, slug: "example-story" };
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return url;
}
function fitFont(g, text, weight, maxSize, maxWidth, family) {
  let size = maxSize;
  while (size > 18) {
    g.font = weight + " " + size + "px " + family;
    if (g.measureText(text).width <= maxWidth) break;
    size -= 4;
  }
  return size;
}
function wrapLines(g, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (cur && g.measureText(next).width > maxWidth) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
// Poster composition follows theirs' exportCreative() (1080x1920 canvas:
// dark gradient, champagne glow, diamond rings, eyebrow, label, big
// lines with the last in gold, sub line, rule, footer) — drawn from this
// workspace's own story content, in Arial exactly as theirs draws it.
function drawPoster(g, W, H, content) {
  const k = W / 1080;
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#141214"); grad.addColorStop(0.55, "#09090a"); grad.addColorStop(1, "#030304");
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(850 * k, 400 * k, 20 * k, 850 * k, 400 * k, 600 * k);
  glow.addColorStop(0, "rgba(255,239,203,.32)"); glow.addColorStop(1, "rgba(181,137,77,0)");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#f1d79d"; g.globalAlpha = 0.65; g.lineWidth = 3 * k;
  for (let n = 0; n < 3; n++) {
    const size = (180 + n * 65) * k;
    g.beginPath();
    g.moveTo(820 * k, 230 * k - size); g.lineTo(820 * k + size, 230 * k); g.lineTo(820 * k, 230 * k + size); g.lineTo(820 * k - size, 230 * k);
    g.closePath(); g.stroke();
  }
  g.globalAlpha = 1;
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  fitFont(g, content.eyebrow.toUpperCase(), "700", 33 * k, 896 * k, "Arial");
  g.fillStyle = "#f4e5c6"; g.fillText(content.eyebrow.toUpperCase(), 92 * k, 160 * k);
  fitFont(g, content.label.toUpperCase(), "700", 28 * k, 896 * k, "Arial");
  g.fillStyle = "#f0d9a7"; g.fillText(content.label.toUpperCase(), 92 * k, 1110 * k);
  const lines = content.lines.length ? content.lines : [content.headline || "YOUR STORY"];
  const maxLen = Math.max(...lines.map((l) => l.length), 1);
  const big = Math.min(112 * k, (896 * k) / (maxLen * 0.62));
  g.font = "800 " + big + "px Arial";
  lines.forEach((line, i) => {
    g.fillStyle = i === lines.length - 1 ? "#e9d09c" : "#fffdf8";
    g.fillText(line.toUpperCase(), 92 * k, (1260 + i * 125) * k);
  });
  if (content.headline) {
    fitFont(g, content.headline, "", 35 * k, 896 * k, "Arial");
    g.fillStyle = "#e0d4c0"; g.fillText(content.headline, 92 * k, 1630 * k);
  }
  g.fillStyle = "#f0d9a7"; g.fillRect(92 * k, 1700 * k, 896 * k, 4 * k);
  const foot = content.foot.toUpperCase() + " · VERIFY PRODUCT CLAIMS BEFORE PUBLISHING";
  fitFont(g, foot, "", 24 * k, 896 * k, "Arial");
  g.fillStyle = "#b4a58b"; g.fillText(foot, 92 * k, 1780 * k);
}
function posterDataUrl(content) {
  try {
    const c = document.createElement("canvas");
    c.width = 540; c.height = 960;
    drawPoster(c.getContext("2d"), 540, 960, content);
    return c.toDataURL("image/png");
  } catch { return undefined; }
}
function exportPoster(ctx) {
  const content = filmContent(ctx);
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1920;
  drawPoster(c.getContext("2d"), 1080, 1920, content);
  c.toBlob((blob) => {
    if (!blob) { toast("The poster could not be created in this browser.", true); return; }
    downloadBlob(blob, content.slug + "-story-poster.png");
    toast("Story poster exported as a PNG, from this page's own story. It is a static creative, not a photograph.");
  }, "image/png");
}
// The launch film is generated live from the same content (theirs'
// createAnimatedReel pattern: canvas + captureStream + MediaRecorder,
// exported WebM) — one scene per story line, so the downloaded file IS
// this workspace's story, not a sample of anyone else's.
function downloadLaunchFilm(ctx, button) {
  const content = filmContent(ctx);
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    toast("This browser cannot generate the film directly. You can still export the poster.", true);
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 720; canvas.height = 1280;
  const g = canvas.getContext("2d");
  const stream = canvas.captureStream(30);
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mime = candidates.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) { toast("This browser does not support the video format needed for the film.", true); stream.getTracks().forEach((t) => t.stop()); return; }
  let recorder;
  try { recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 }); }
  catch { toast("The film recorder could not start in this browser.", true); stream.getTracks().forEach((t) => t.stop()); return; }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onerror = () => toast("Film generation encountered a browser recording error.", true);
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (button) { button.disabled = false; button.textContent = "Download launch film"; }
    if (!chunks.length) { toast("The film could not be created in this browser.", true); return; }
    const blob = new Blob(chunks, { type: mime });
    const url = downloadBlob(blob, content.slug + "-launch-film.webm");
    if (ctx.filmVideo) ctx.filmVideo.src = url;
    toast("Your launch film is ready — a browser-generated motion-graphics WebM made from this page's own story. It is not filmed footage.");
  };
  const lines = content.lines.length ? content.lines : [content.headline || "YOUR STORY"];
  const perScene = 2.2;
  const total = lines.length * perScene;
  const start = performance.now();
  let frameTimer = null;
  function draw() {
    const t = Math.min(total, (performance.now() - start) / 1000);
    const idx = Math.min(lines.length - 1, Math.floor(t / perScene));
    const local = (t - idx * perScene) / perScene;
    const pulse = (Math.sin(t * 1.15) + 1) / 2;
    const grad = g.createLinearGradient(0, 0, 720, 1280);
    grad.addColorStop(0, "#141214"); grad.addColorStop(0.55, "#09090a"); grad.addColorStop(1, "#030304");
    g.fillStyle = grad; g.fillRect(0, 0, 720, 1280);
    const glow = g.createRadialGradient(560, 260, 10, 560, 260, 420);
    glow.addColorStop(0, "rgba(255,239,203," + (0.22 + pulse * 0.08) + ")"); glow.addColorStop(1, "rgba(181,137,77,0)");
    g.fillStyle = glow; g.fillRect(0, 0, 720, 1280);
    g.strokeStyle = "rgba(241,215,157,.6)"; g.lineWidth = 2;
    for (let n = 0; n < 3; n++) {
      const size = 110 + n * 40;
      g.beginPath();
      g.moveTo(560, 170 - size); g.lineTo(560 + size, 170); g.lineTo(560, 170 + size); g.lineTo(560 - size, 170);
      g.closePath(); g.stroke();
    }
    g.textAlign = "left";
    fitFont(g, content.eyebrow.toUpperCase(), "700", 19, 604, "Arial");
    g.fillStyle = "#f4e5c6"; g.fillText(content.eyebrow.toUpperCase(), 58, 96);
    fitFont(g, content.label.toUpperCase(), "700", 17, 604, "Arial");
    g.fillStyle = "#f0d9a7"; g.fillText(content.label.toUpperCase(), 58, 620);
    g.globalAlpha = Math.min(1, Math.max(0, local * 4));
    g.font = "800 62px Arial";
    const wrapped = wrapLines(g, lines[idx].toUpperCase(), 604);
    g.fillStyle = idx === lines.length - 1 ? "#e9d09c" : "#fffdf8";
    wrapped.forEach((line, i) => g.fillText(line, 58, 700 + i * 74));
    g.globalAlpha = 1;
    if (idx === lines.length - 1 && content.headline) {
      fitFont(g, content.headline, "", 23, 604, "Arial");
      g.fillStyle = "#e0d4c0"; g.fillText(content.headline, 58, 1010);
    }
    g.fillStyle = "#e8ca8f"; g.fillRect(58, 1130, 604, 3);
    g.fillStyle = "#fff0c8"; g.fillRect(58, 1130, 604 * (t / total), 3);
    fitFont(g, content.foot.toUpperCase(), "", 14, 604, "Arial");
    g.fillStyle = "#c0b39d"; g.fillText(content.foot.toUpperCase(), 58, 1180);
    if (t >= total) { if (frameTimer) { clearInterval(frameTimer); frameTimer = null; } try { recorder.stop(); } catch { /* already stopped */ } }
  }
  if (button) { button.disabled = true; button.textContent = "Creating film…"; }
  recorder.start(250);
  toast("Creating your launch film from this page's story… Keep this tab open until the download starts.");
  // Frames are driven by a timer, not requestAnimationFrame alone:
  // rAF pauses in an inactive tab, which would stall the recording.
  draw();
  frameTimer = setInterval(draw, 1000 / 30);
}
function filmCard(ctx) {
  const demo = !!activeDemo();
  const content = filmContent(ctx);
  const c = el("section", "card");
  const head = el("div", "card-header");
  const hc = el("div");
  hc.append(el("div", "card-title", demo ? (ctx.bizName || "Your") + " launch film" : "Your launch film"), el("div", "card-subtitle", "Story concept · generated in your browser from this page's story"));
  head.append(hc, el("span", "status draft", "Preview"));
  c.appendChild(head);
  const body = el("div", "card-body");
  const video = el("video", "marketing-sample-video");
  video.controls = true;
  video.setAttribute("playsinline", "");
  video.preload = "metadata";
  const poster = posterDataUrl(content);
  if (poster) video.poster = poster;
  ctx.filmVideo = video;
  body.appendChild(video);
  const acts = el("div");
  acts.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px";
  const dl = btn("btn btn-sm", "Download launch film", () => downloadLaunchFilm(ctx, dl));
  acts.append(
    dl,
    btn("btn btn-sm", "Export poster", () => exportPoster(ctx)),
    btn("btn btn-sm", "Create my own Reel", () => openCampaignForm(ctx, null)),
  );
  body.appendChild(acts);
  body.appendChild(el("p", "helper-text", "The film and poster are generated in your browser from the story shown on this page — branded motion graphics, not filmed footage or a product walkthrough. Nothing is published from here."));
  c.appendChild(body);
  return c;
}
function campaignCard(ctx) {
  const own = currentCampaign(ctx);
  const c = el("section", "card");
  const head = el("div", "card-header");
  const hc = el("div");
  if (own) {
    hc.append(el("div", "card-title", "Campaign message"), el("div", "card-subtitle", own.campaign + " · " + own.channel));
  } else if (!ctx.exampleDismissed) {
    hc.append(el("div", "card-title", "Campaign message"), el("div", "card-subtitle", GENERIC_CAMPAIGN.campaign + " · " + GENERIC_CAMPAIGN.channel));
  } else {
    hc.append(el("div", "card-title", "Campaign message"), el("div", "card-subtitle", "No campaign yet"));
  }
  head.append(hc, el("span", "status draft", "Draft"));
  c.appendChild(head);
  const body = el("div", "card-body");
  const show = own || (ctx.exampleDismissed ? null : GENERIC_CAMPAIGN);
  if (!show) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No campaign yet"), el("p", null, "Create your first campaign and it will appear here, ready to edit and send for approval."));
    body.appendChild(empty);
    body.appendChild(btn("btn btn-sm btn-primary", "＋ New campaign", () => openCampaignForm(ctx, null)));
  } else {
    if (!own) {
      const tag = el("div", "mkt-example-tag");
      tag.append(el("span", "status draft", "Example campaign"));
      tag.appendChild(btn("btn btn-sm", "Dismiss example", () => {
        ctx.exampleDismissed = true;
        try { sessionStorage.setItem(overlayKey("example-dismissed"), "1"); } catch { /* session only */ }
        paint(ctx);
      }));
      body.appendChild(tag);
    } else if (own.example) {
      body.appendChild(el("span", "status draft", "Example"));
    }
    const sf = el("div", "field");
    sf.append(el("label", null, "Video script"), el("div", "helper-text mkt-script", show.script));
    body.appendChild(sf);
    const cf = el("div", "field");
    cf.style.marginTop = "14px";
    cf.append(el("label", null, "Caption"), el("div", "helper-text mkt-caption", show.caption));
    body.appendChild(cf);
    const acts = el("div", "mkt-actions");
    if (own) {
      acts.appendChild(btn("btn btn-sm", "Edit words", () => openCampaignForm(ctx, own)));
      acts.appendChild(btn("btn btn-sm", "Request approval", () => requestApproval(ctx, own)));
      acts.appendChild(btn("btn btn-sm btn-danger", "Delete", () => deleteCampaign(ctx, own)));
    } else {
      acts.appendChild(btn("btn btn-sm", "Use this example as a starting point", () => openCampaignForm(ctx, null, { ...GENERIC_CAMPAIGN, campaign: "" })));
    }
    body.appendChild(acts);
  }
  c.appendChild(body);
  return c;
}
function campaignRow(ctx, c) {
  const row = el("div", "settings-row");
  const l = el("div");
  l.appendChild(el("b", null, c.campaign || "Untitled campaign"));
  const small = el("small", null, (c.channel || "") + (c.example ? " · Example" : "") + (c.hook ? " · " + c.hook : ""));
  l.appendChild(small);
  row.appendChild(l);
  const acts = el("span", "inline-actions");
  acts.append(
    btn("btn btn-sm", "Edit", () => openCampaignForm(ctx, c)),
    btn("btn btn-sm", "Request approval", () => requestApproval(ctx, c)),
    btn("btn btn-sm btn-danger", "Delete", () => deleteCampaign(ctx, c)),
  );
  row.appendChild(acts);
  return row;
}

// ------------------------------------------------------------ campaign form / save / delete / approval
function openCampaignForm(ctx, existing, prefill) {
  const base = existing || prefill || { campaign: "", channel: "Instagram", audience: "Business owner", hook: "", goal: "", script: "", caption: "" };
  const form = el("div", "form-grid");
  const nameI = textInput(base.campaign, "Campaign name");
  const audI = selectInput(["Business owner", "Executive assistant / VA", "Parents choosing a nursery", "Nursery practitioners", "Guests booking a table", "Event organisers", "Homeowners planning work", "Site tradespeople"], base.audience || "Business owner");
  const chanI = selectInput(["LinkedIn", "Instagram", "Facebook", "TikTok", "YouTube"], base.channel || "Instagram");
  const hookI = textInput(base.hook, "The line people see in the opening seconds");
  const goalI = textArea(base.goal, "What should this campaign achieve?");
  const scriptI = textArea(base.script, "Start at the peak moment. Show the change. Keep it clear with sound off.");
  const captionI = textArea(base.caption, "Customer-first caption and one clear next step…");
  form.append(
    field("Campaign name", nameI), field("Who is this for?", audI), field("Primary channel", chanI),
    field("First-frame hook", hookI), field("Campaign goal", goalI), field("Video script", scriptI), field("Caption", captionI),
  );
  const wrap = el("div");
  wrap.appendChild(form);
  wrap.appendChild(el("p", "helper-text", "Draft only. Before publication, verify every product claim against the working product and use genuine product captures for proof."));
  showModal(existing ? "Edit launch campaign" : "New campaign", wrap, [
    btn("btn", "Cancel", () => closeModal()),
    btn("btn btn-primary", "Save campaign", async () => {
      const rec = {
        id: existing ? existing.id : uid("mkt"),
        campaign: nameI.value.trim() || "Untitled campaign",
        channel: chanI.value, audience: audI.value, hook: hookI.value.trim(),
        goal: goalI.value.trim(), script: scriptI.value.trim(), caption: captionI.value.trim(),
        status: "Draft", example: existing ? !!existing.example : false,
      };
      const demo = !!activeDemo();
      if (!demo) {
        const r = await writeJson("/records/marketing" + (existing ? "/" + encodeURIComponent(rec.id) : ""), existing ? "PATCH" : "POST", {
          record_type: "marketing_campaign", title: rec.campaign, summary: rec.goal, status: "draft",
          data: { channel: rec.channel, audience: rec.audience, hook: rec.hook, objective: rec.goal, script: rec.script, caption: rec.caption, example: rec.example },
        });
        if (r && !r.ok) { toast("Campaign could not be saved.", true); return; }
        if (!r) { toast("Campaign could not be saved.", true); return; }
      }
      const col = collection("marketing", ctx.campaigns);
      if (existing) {
        const i = col.rows.findIndex((x) => x.id === existing.id);
        if (i >= 0) col.rows[i] = rec; else col.rows.unshift(rec);
      } else col.rows.unshift(rec);
      ctx.campaigns = col.rows;
      persist("marketing");
      closeModal();
      toast(demo ? "Campaign saved as a draft in this demo workspace. It has not been published." : "Campaign saved as a draft. It has not been published.");
      paint(ctx);
    }),
  ]);
}

async function deleteCampaign(ctx, c) {
  const demo = !!activeDemo();
  if (!demo) {
    const r = await writeJson("/records/marketing/" + encodeURIComponent(c.id), "DELETE");
    if (r && !r.ok) { toast("Campaign could not be deleted.", true); return; }
    if (!r) { toast("Campaign could not be deleted.", true); return; }
  }
  const col = collection("marketing", ctx.campaigns);
  col.rows = col.rows.filter((x) => x.id !== c.id);
  ctx.campaigns = col.rows;
  persist("marketing");
  toast("Campaign deleted.");
  paint(ctx);
}

async function requestApproval(ctx, c) {
  const demo = activeDemo();
  const summary = "Approve campaign: " + (c.campaign || "Untitled campaign");
  const reason = "Campaign copy and creative preview are ready for owner review. Publishing remains disabled. Channel: " + (c.channel || "") + ".";
  if (demo) {
    demoAddApproval(demo.code, {
      id: uid("ap-mkt"), tenant_id: "demo", status: "pending",
      action_summary: summary, reason,
      evidence: [], amount_ex_vat: null, currency: null, risk: null, deadline_at: null,
      prepared: {}, autonomy_level: "approve", action_type: "Marketing campaign", requested_by_type: "demo",
      requested_by_id: null, decided_by: null, decided_at: null, decision_note: null,
      created_at: new Date().toISOString(),
    });
    toast("Campaign submitted for review. Nothing was published.");
    if (ctx.status) ctx.status.textContent = "Approval requested for “" + (c.campaign || "Untitled campaign") + "”. Nothing was published.";
    return;
  }
  const r = await writeJson("/approvals", "POST", {
    action_type: "publish_post", action_summary: summary, reason,
    target_type: "marketing_campaign", target_id: c.id,
  });
  if (!r || !r.ok) { toast("Approval could not be requested.", true); return; }
  toast("Campaign submitted for review. Nothing was published.");
}


// ------------------------------------------------------------ item K (24 Dec 2026): Studio posts
// Compose / draft / publish / schedule against studio_api.py. A post is
// only ever shown "published" on a real provider receipt — the server
// records failed + the plain reason when nothing is connected, and the
// demo twin does exactly the same locally.
function studioStore(code) { try { return JSON.parse(localStorage.getItem("zintria-batch-" + code + "-studioposts") || "[]") || []; } catch { return []; } }
function studioSave(code, rows) { try { localStorage.setItem("zintria-batch-" + code + "-studioposts", JSON.stringify(rows)); } catch { /* session only */ } }
async function paintStudioPosts(ctx, root, demo) {
  const body = cardInto(root, "Posts", "Write a post for your own connected social accounts. Drafts stay here until you publish or schedule them.", true);

  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const listHost = el("div");
  let posts = [];
  let providers = [];
  if (demo) { posts = studioStore(activeDemo().code); providers = []; }
  else {
    try {
      const j = await getJson("/studio/posts");
      posts = (j && j.posts) || [];
      providers = (j && j.connected_providers) || [];
    } catch { posts = []; }
  }
  body.appendChild(el("p", "helper-text", providers.length ? "Connected: " + providers.join(", ") : "No social account is connected yet — publishing will record the post as failed with the reason, never as sent."));
  const paintList = () => {
    listHost.textContent = "";
    if (!posts.length) listHost.appendChild(el("p", "helper-text", "No posts yet."));
    for (const p of posts) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(el("b", null, p.title || "Untitled post"), el("small", null, (p.body || "").slice(0, 120)));
      copy.append(el("small", null, "State: " + (p.state || "draft") + ((p.platforms || []).length ? " · " + p.platforms.join(", ") : "") + (p.scheduled_for ? " · Scheduled for " + String(p.scheduled_for).slice(0, 16).replace("T", " ") : "") + (p.state === "failed" && p.failure_reason ? " · " + p.failure_reason : "")));
      row.appendChild(copy);
      const acts = el("span", "inline-actions");
      if (p.state !== "published") {
        acts.appendChild(btn("btn btn-sm btn-primary", "Publish now", async () => {
          try {
            if (demo) {
              p.state = "failed";
              p.failure_reason = "No social account is connected for this business, so nothing was posted.";
              studioSave(activeDemo().code, posts);
            } else {
              const r = await writeJson("/studio/posts/" + encodeURIComponent(p.id) + "/publish", "POST", {});
              let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
              if (!r || !r.ok) throw new Error((j && j.detail && j.detail.message) || "Publishing could not be completed.");
              const i = posts.findIndex((x) => String(x.id) === String(p.id));
              if (i >= 0 && j) posts[i] = j;
            }
            paintList();
          } catch (err) { status.textContent = err.message || "Publishing could not be completed."; }
        }));
        acts.appendChild(btn("btn btn-sm", "Schedule", () => {
          const form = el("form", "form-grid");
          const when = el("input"); when.type = "datetime-local";
          const f = el("div", "field full"); f.append(el("label", null, "Schedule for"), when); form.appendChild(f);
          // FIX ROUND 2 (checker area 10): showFormModal(title, contentEl)
          // takes no actions argument — this caller was the only one that
          // passed one, and modal.js silently dropped it, leaving the
          // Schedule modal with no confirm button. The buttons now live
          // inside the form content, like every other modal caller.
          const modalActs = el("div", "heading-actions");
          modalActs.append(
            btn("btn", "Cancel", () => closeFormModal()),
            btn("btn btn-primary", "Schedule", async () => {
              if (!when.value) { status.textContent = "Choose a date and time first."; return; }
              try {
                if (demo) { p.state = "scheduled"; p.scheduled_for = when.value; studioSave(activeDemo().code, posts); }
                else {
                  const r = await writeJson("/studio/posts/" + encodeURIComponent(p.id) + "/schedule", "POST", { scheduled_for: when.value });
                  if (r && !r.ok) { let j = null; try { j = await r.json(); } catch { j = null; } throw new Error((j && j.detail && j.detail.message) || "Scheduling could not be completed."); }
                  const j = r ? await r.json().catch(() => null) : null;
                  const i = posts.findIndex((x) => String(x.id) === String(p.id));
                  if (i >= 0 && j) posts[i] = j; else { p.state = "scheduled"; p.scheduled_for = when.value; }
                }
                closeFormModal();
                paintList();
              } catch (err) { status.textContent = err.message || "Scheduling could not be completed."; }
            }),
          );
          form.appendChild(modalActs);
          showFormModal("Schedule post", form);
        }));
      }
      row.appendChild(acts);
      listHost.appendChild(row);
    }
  };
  // compose form
  const form = el("form", "form-grid");
  const titleIn = el("input"); titleIn.type = "text"; titleIn.placeholder = "Post title";
  const bodyIn = el("textarea"); bodyIn.placeholder = "Write the post…";
  const platWrap = el("div");
  const platBoxes = [];
  for (const name of ["Instagram", "Facebook", "TikTok", "YouTube", "LinkedIn"]) {
    const lab = el("label", "gia-consent-row");
    const box = el("input"); box.type = "checkbox"; box.value = name;
    const sp = el("span"); sp.appendChild(el("b", null, name));
    lab.append(box, sp);
    platWrap.appendChild(lab);
    platBoxes.push(box);
  }
  const mkF = (label, control, full) => { const f = el("div", "field" + (full ? " full" : "")); f.append(el("label", null, label), control); return f; };
  form.append(mkF("Title", titleIn, true), mkF("Post", bodyIn, true), mkF("Platforms", platWrap, true));
  const acts = el("div", "heading-actions");
  const saveDraft = btn("btn btn-primary", "Save draft"); saveDraft.type = "submit";
  acts.appendChild(saveDraft);
  form.appendChild(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const payload = { title: titleIn.value.trim(), body: bodyIn.value.trim(), platforms: platBoxes.filter((b) => b.checked).map((b) => b.value) };
    if (!payload.title && !payload.body) { status.textContent = "Write the post first."; return; }
    try {
      if (demo) {
        posts = [{ id: "post-local-" + Date.now(), ...payload, state: "draft", scheduled_for: null, failure_reason: null, created_at: new Date().toISOString() }, ...posts];
        studioSave(activeDemo().code, posts);
        status.textContent = "Draft saved. (Demo: saved in this browser only.)";
      } else {
        const r = await writeJson("/studio/posts", "POST", payload);
        let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
        if (!r || !r.ok) throw new Error((j && j.detail && j.detail.message) || "The draft could not be saved.");
        if (j) posts = [j, ...posts];
        status.textContent = "Draft saved.";
      }
      titleIn.value = ""; bodyIn.value = "";
      paintList();
    } catch (err) { status.textContent = err.message || "The draft could not be saved."; }
  });
  body.append(form, listHost, status);
  paintList();
}
