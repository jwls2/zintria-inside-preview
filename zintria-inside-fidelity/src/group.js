// group.js — Head-Office (Group) View (24 Dec 2026; SPEC + DESIGN in
// head-office-view-build-2026-12-24/work/). One read-only screen above
// the workspaces for a login that OWNS two or more of them: group
// totals, Gia's nudges across the group, one card per site, and a
// combined return-on-time block with the page's ONE period tab group.
//
// Data: signed-in mode reads GET /auth/group (the server aggregates by
// calling each workspace's own machinery — this module contains no
// figure logic for that path beyond painting). Demo mode aggregates
// client-side over demoResolve(code, url) for every non-dismissed demo
// code, using the same five reads and the screens' own money rules
// (reports.js invStatus/rowAmount, ported below and named as such).
//
// The page performs NO action in any workspace: every tappable element
// is a click-through that asks the shell to switch workspace via the
// "zintria:switch-workspace" event (app.js switchToWorkspace owns the
// switch+reload mechanism — the Control Panel event precedent). The
// group's only write is its own name (PUT /auth/group/name), hidden in
// demo. NO POLLING: loads on mount, on navigation arrival, on
// records-changed while current, on period change and on Try again —
// never on a timer.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty } from "./state.js";
import { onNavigate, currentSection } from "./router.js";
import { activeDemo, DEMOS } from "./domain.js";
import { demoResolve } from "./demo-data.js";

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
function fmtMoney(n) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(n) || 0);
}
function fmtInt(n) { return String(Math.round(Number(n) || 0)); }
function hm(mins) {
  const m = Number(mins) || 0;
  const h = m / 60;
  if (h >= 1) { const r = Math.round(h * 10) / 10; return r + " hour" + (r !== 1 ? "s" : ""); }
  return Math.round(m) + " minutes";
}
const PERIOD_WORD = { today: "today", week: "this week", month: "this month" };
const PERIODS = [["today", "Today"], ["week", "This week"], ["month", "This month"]];

// Figure definitions, in the totals-strip order (SPEC §7.2). `dest` is
// the canonical section a site row click-through opens; in signed-in
// mode the response's own dest wins (SPEC §5.4) and this table only
// supplies labels/subs/formats.
const FIGS = [
  { key: "money_outstanding", label: "Money outstanding", sub: "Finance · unpaid invoices", money: true, dest: "finance", destName: "Finance" },
  { key: "money_due_7d", label: "Due in the next 7 days", sub: "Finance · due dates", money: true, dest: "finance", destName: "Finance" },
  { key: "overdue_tasks", label: "Overdue tasks", sub: "Tasks · past their date", money: false, dest: "reminders", destName: "Tasks" },
  // Fix-worker D2 (24 Dec 2026): dest is "myday", not "blocked" — `blocked`
  // is not a live route in this build (router.js SECTIONS, round-10 removal);
  // blocked tasks genuinely surface on My Day's "Tackle first" card. The sub
  // names that real destination; it must not promise a Blocked page.
  { key: "blocked_tasks", label: "Blocked tasks", sub: "My Day · Tackle first — waiting on something", money: false, dest: "myday", destName: "My Day" },
  { key: "approvals_waiting", label: "Approvals waiting", sub: "Approvals · waiting for a decision", money: false, dest: "approvals", destName: "Approvals" },
  { key: "cover_gaps_today", label: "Cover gaps today", sub: "Team · cover requests", money: false, dest: "team", destName: "Team & roles" },
  { key: "cover_gaps_week", label: "Cover gaps this week", sub: "Team · cover requests", money: false, dest: "team", destName: "Team & roles" },
];
// Demo only (SPEC §9.2/C6 + DESIGN §4.9): demo cover rows carry no
// date, so the two cover figures merge into ONE combined figure. It is
// labelled combined everywhere it appears — never split.
const DEMO_COVER_FIG = { key: "cover_gaps", label: "Cover gaps", sub: "Team · cover requests", money: false, dest: "team", destName: "Team & roles" };
const HOW_TEXT = "Every figure is worked out inside its own workspace, by the same sums that workspace's own pages use, then added up here. Money outstanding and money due come from each workspace's Finance records. Overdue and blocked tasks and approvals waiting come from each workspace's dashboard counts. Cover gaps come from each workspace's cover requests. Return on time is each workspace's own estimate from its Return on time counter; where a workspace's pay figures aren't shown, that workspace adds its time but not its money, and the £ total says so. Gia's nudges and Scout headlines are each workspace's own. Nothing is moved, shared or changed between workspaces by this page.";

function requestSwitch(target, section) {
  document.dispatchEvent(new CustomEvent("zintria:switch-workspace", { detail: { target, section } }));
}

// --- Money rules: the screens' own (reports.js rowAmount + invStatus,
// finance.js outstanding rule) — the demo twin of SPEC §5.3.1. ---
function rowAmount(row) {
  const a = row.amount_inc_vat ?? row.amount_ex_vat ?? row.amount;
  return a != null && a !== "" ? Number(a) : 0;
}
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function invStatus(r) {
  const s = String(r.status || "").toLowerCase();
  if (s === "paid" || r.paid_at || String(r.desk_status || "").toLowerCase() === "paid") return "Paid";
  if (s === "draft") return "Draft";
  if (s === "void") return "Void";
  const due = String(r.due_at || r.due || "").slice(0, 10);
  if (due && due < todayStr()) return "Overdue";
  return "Due soon";
}
function plusDaysStr(base, n) {
  const d = new Date(base + "T12:00:00"); d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function scoutHeadline(report) {
  if (!report || typeof report !== "object") return null;
  const f = Array.isArray(report.findings) ? report.findings[0] : null;
  const fromFinding = typeof f === "string" ? f : (f && (f.title || f.summary || f.text)) || "";
  const fromBody = typeof report.body === "string" ? report.body.split("\n").map((s) => s.trim()).find(Boolean) || "" : "";
  const headline = fromFinding || fromBody;
  if (!headline) return null;
  return { headline, period: report.period || "" };
}

export function mountGroup(root) {
  root.textContent = "";
  root.classList.add("group", "finrep");
  const ctx = {
    root, period: "today", busy: false, onSection: currentSection() === "group",
    model: null, view: "loading", demo: !!activeDemo(),
  };
  ctx.headHost = el("div", "group-head-host");
  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  ctx.body = el("div", "group-body");
  root.append(ctx.headHost, ctx.status, ctx.body);
  onNavigate(() => {
    const here = currentSection() === "group";
    if (here && !ctx.onSection) { consumeDirty("group"); load(ctx); }
    ctx.onSection = here;
  });
  document.addEventListener("zintria:records-changed", () => { if (currentSection() === "group") load(ctx); });
  load(ctx);
  return ctx;
}

// ------------------------------------------------------------ loading
async function load(ctx, statusText) {
  if (ctx.busy) return;
  ctx.busy = true;
  ctx.demo = !!activeDemo();
  if (!ctx.model) { ctx.view = "loading"; paint(ctx); }
  ctx.status.textContent = statusText || (ctx.model ? "" : "Loading your group…");
  try {
    const model = ctx.demo ? await loadDemo(ctx) : await loadReal(ctx);
    if (model === "noteligible") { ctx.view = "noteligible"; ctx.model = null; }
    else { ctx.view = "data"; ctx.model = model; }
  } catch {
    ctx.view = ctx.model ? "data" : "error";
    if (ctx.view === "error") ctx.model = null;
    ctx.status.textContent = "Could not load your group.";
  } finally {
    ctx.busy = false;
    paint(ctx);
    if (ctx.view === "data") ctx.status.textContent = "";
    else if (ctx.view === "noteligible") ctx.status.textContent = "";
  }
}

async function loadReal(ctx) {
  const r = await apiFetch("/auth/group?period=" + ctx.period, { headers: authHeaders() });
  if (r.status === 404) return "noteligible"; // SPEC §7.6: no_group and every other 404 paint the one honest line
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  const t = j.totals || {};
  const sites = (j.sites || []).map((s) => {
    const figs = {};
    for (const f of FIGS) {
      const src = (s.figures || {})[f.key];
      figs[f.key] = src ? { value: src.value, dest: src.dest || f.dest } : { value: null, dest: f.dest };
    }
    return {
      id: s.tenant_id, name: s.name || "Workspace", industry: s.industry || "",
      status: s.status || "ok", money_visible: s.money_visible !== false,
      figures: figs,
      roi: s.return_on_time ? { minutes: s.return_on_time.minutes || 0, time: s.return_on_time.time || hm(s.return_on_time.minutes), money: s.return_on_time.money ?? null, dest: s.return_on_time.dest || "myday" } : null,
      scout: s.scout ? { headline: s.scout.headline, period: s.scout.period || "", dest: s.scout.dest || "scout" } : null,
    };
  });
  const totalsFigs = {};
  for (const f of FIGS) {
    const src = t[f.key];
    totalsFigs[f.key] = src ? { value: src.value, sites_included: src.sites_included } : { value: 0, sites_included: t.sites_included || 0 };
  }
  const rt = t.return_on_time || {};
  return {
    demo: false,
    name: (j.group && j.group.name) || "Head office",
    sites_total: (j.group && j.group.workspace_count) || sites.length,
    complete: t.complete !== false,
    totals_sites_included: t.sites_included,
    totals: totalsFigs,
    roi: { minutes: rt.minutes || 0, time: rt.time || hm(rt.minutes), money: rt.money ?? null, money_partial: !!rt.money_partial, money_sites: rt.money_sites },
    sites,
    nudges: (j.nudges || []).map((n) => ({ site_id: n.tenant_id, site_name: n.site_name || "", index: n.index || 0, card: n.card || {} })),
  };
}

async function demoJson(code, url) {
  const r = demoResolve(code, url);
  if (!r || !r.ok) return null;
  return r.json().catch(() => null);
}
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }

async function loadDemo(ctx) {
  const dismissed = getState().demoDismissed || [];
  const codes = DEMOS.map((d) => d.code).filter((c) => !dismissed.includes(c));
  const today = todayStr();
  const weekEnd = plusDaysStr(today, 7);
  const sites = [];
  const flatNudges = [];
  for (const code of codes) {
    const [dash, fin, cover, noticed, roi] = await Promise.all([
      demoJson(code, "/tenants/demo/dashboard"),
      demoJson(code, "/tenants/demo/finance/documents"),
      demoJson(code, "/tenants/demo/cover-requests"),
      demoJson(code, "/tenants/demo/gia/noticed"),
      demoJson(code, "/tenants/demo/return-on-time?period=" + ctx.period),
    ]);
    const dsMeta = DEMOS.find((d) => d.code === code);
    const counts = (dash && dash.counts) || {};
    const rows = itemsOf(fin).filter((r) => String(r.kind || "invoice").toLowerCase() === "invoice");
    const outstandingRows = rows.filter((r) => !["Paid", "Void", "Draft"].includes(invStatus(r)));
    const moneyOutstanding = outstandingRows.reduce((a, r) => a + rowAmount(r), 0);
    const moneyDue = outstandingRows.filter((r) => {
      const due = String(r.due_at || r.due || "").slice(0, 10);
      return due && due > today && due <= weekEnd;
    }).reduce((a, r) => a + rowAmount(r), 0);
    const roiBlock = roi ? (roi.team || roi.me || null) : null;
    const site = {
      id: code,
      name: (dash && dash.workspace && dash.workspace.display_name) || dsMeta.name,
      // Industry from the DEMOS catalogue, not the dashboard payload:
      // the demo datasets' own `trade` field is the trade-records
      // OBJECT (demo-data.js reuses the key), so dashboard.workspace.
      // industry is that object in demo — painting it would print
      // "[object Object]". The catalogue's trade string is the name.
      industry: dsMeta.trade,
      status: "ok", money_visible: true,
      figures: {
        money_outstanding: { value: moneyOutstanding, dest: "finance" },
        money_due_7d: { value: moneyDue, dest: "finance" },
        overdue_tasks: { value: counts.overdue || 0, dest: "reminders" },
        blocked_tasks: { value: counts.blocked || 0, dest: "myday" }, // D2: see FIGS note above
        approvals_waiting: { value: counts.pending_approvals || 0, dest: "approvals" },
        cover_gaps: { value: itemsOf(cover).length, dest: "team" },
      },
      roi: roiBlock ? { minutes: roiBlock.minutes || 0, time: roiBlock.time || hm(roiBlock.minutes), money: roiBlock.money ?? null, dest: "myday" } : null,
      scout: scoutHeadline(dash && dash.gia_scout),
    };
    if (site.scout) site.scout.dest = "scout";
    sites.push(site);
    // The demo "We've noticed" box (noticed.js) hides cards the owner
    // already decided in this session and the invoices finding when
    // Finance is closed to the viewed role — the group list reads the
    // same pending set, so it applies the same two filters.
    let decided = [];
    try { decided = JSON.parse(sessionStorage.getItem("zintria_noticed_demo_decided") || "[]"); } catch { /* none */ }
    const cards = (noticed && Array.isArray(noticed.cards) ? noticed.cards : [])
      .filter((c) => !decided.includes(c.key));
    cards.forEach((card, index) => flatNudges.push({ site_id: code, site_name: site.name, index, card }));
  }
  flatNudges.sort((a, b) => (a.index - b.index) || String(a.site_name).localeCompare(String(b.site_name)));
  const figKeys = ["money_outstanding", "money_due_7d", "overdue_tasks", "blocked_tasks", "approvals_waiting", "cover_gaps"];
  const totals = {};
  for (const k of figKeys) totals[k] = { value: sites.reduce((a, s) => a + (Number(s.figures[k].value) || 0), 0), sites_included: sites.length };
  const minutes = sites.reduce((a, s) => a + (s.roi ? s.roi.minutes || 0 : 0), 0);
  const moneySites = sites.filter((s) => s.roi && s.roi.money != null);
  const money = moneySites.length ? moneySites.reduce((a, s) => a + Number(s.roi.money), 0) : null;
  return {
    demo: true, name: "Head office", sites_total: sites.length, complete: true,
    totals_sites_included: sites.length, totals,
    roi: { minutes, time: hm(minutes), money, money_partial: moneySites.length > 0 && moneySites.length < sites.length, money_sites: moneySites.length },
    sites, nudges: flatNudges,
  };
}

// ------------------------------------------------------------ painting
function paint(ctx) {
  paintHeading(ctx);
  const body = ctx.body;
  body.textContent = "";
  if (ctx.view === "loading") {
    const card = el("section", "card");
    card.appendChild(el("p", "group-empty", "Loading…"));
    body.appendChild(card);
    return;
  }
  if (ctx.view === "noteligible") {
    const card = el("section", "card");
    card.appendChild(el("p", "group-line", "This view is for owners of more than one workspace. When one login owns two or more workspaces, their group picture appears here."));
    body.appendChild(card);
    return;
  }
  if (ctx.view === "error") {
    const card = el("section", "card");
    const cb = el("div", "card-body");
    cb.append(el("p", "group-line", "Could not load. Try again."), btn("btn btn-quiet", "Try again", () => load(ctx)));
    card.appendChild(cb);
    body.appendChild(card);
    return;
  }
  const m = ctx.model;
  body.appendChild(totalsSection(ctx, m));
  body.appendChild(nudgesSection(ctx, m));
  body.appendChild(sitesSection(ctx, m));
  const how = el("details", "group-how md-roi-how");
  how.append(el("summary", "", "How this is worked out"), el("p", "group-how-body", HOW_TEXT));
  body.appendChild(how);
}

function paintHeading(ctx) {
  const host = ctx.headHost;
  host.textContent = "";
  const m = ctx.model;
  const heading = el("div", "page-heading");
  const copy = el("div", "page-head-copy");
  copy.append(
    el("div", "page-eyebrow", "Zintria · All your workspaces"),
    el("h1", null, m ? m.name : "Head office"),
    el("p", "w6-sub", "Every workspace you own, in one picture. Nothing here changes anything — tap a site to work in it."),
  );
  if (ctx.demo) copy.appendChild(el("p", "group-demo-note", "Sample workspaces — these are the demo businesses, with sample figures. Add them up from each demo's own screens to check."));
  heading.appendChild(copy);
  if (m && !ctx.demo && ctx.view === "data") {
    const acts = el("div", "heading-actions");
    const rename = btn("btn btn-sm", "Rename", () => openRename(ctx, heading, copy));
    rename.setAttribute("aria-label", "Rename group");
    acts.appendChild(rename);
    heading.appendChild(acts);
  }
  host.appendChild(heading);
}

function openRename(ctx, heading, copy) {
  const current = ctx.model.name;
  const form = el("form", "group-rename-form");
  const label = el("label", "", "Group name");
  label.htmlFor = "group-name-input";
  const input = el("input");
  input.id = "group-name-input"; input.type = "text"; input.value = current; input.maxLength = 60;
  input.setAttribute("aria-label", "Group name");
  const acts = el("div", "heading-actions group-rename-acts");
  const save = btn("btn btn-primary btn-sm", "Save name");
  save.type = "submit";
  const cancel = btn("btn btn-quiet btn-sm", "Cancel", () => { paint(ctx); const b = ctx.headHost.querySelector("button"); if (b) b.focus(); });
  acts.append(save, cancel);
  form.append(label, input, acts);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name || name.length > 60) { ctx.status.textContent = "Give the group a name (up to 60 characters)."; input.focus(); return; }
    save.disabled = true; cancel.disabled = true;
    try {
      const r = await apiFetch("/auth/group/name", {
        method: "PUT",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json().catch(() => null);
      ctx.model.name = (j && j.group && j.group.name) || (j && j.name) || name;
      paint(ctx);
      ctx.status.textContent = "Group name saved.";
    } catch {
      save.disabled = false; cancel.disabled = false;
      ctx.status.textContent = "That name couldn't be saved — try again.";
    }
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); paint(ctx); } });
  copy.textContent = "";
  copy.appendChild(form);
  input.focus(); input.select();
}

function sectionHead(eyebrow, title) {
  const wrap = el("div", "finrep-visual-heading group-section-head");
  const copy = el("div");
  copy.append(el("div", "finrep-eyebrow", eyebrow), el("h2", "finrep-visual-title", title));
  wrap.appendChild(copy);
  return wrap;
}

function totalsFigDefs(m) { return m.demo ? [...FIGS.slice(0, 5), DEMO_COVER_FIG] : FIGS; }

function totalsSection(ctx, m) {
  const sec = el("section", "group-totals-section");
  sec.appendChild(sectionHead("GROUP TOTALS", "The whole group"));
  const grid = el("div", "group-totals-grid");
  const moneyHidden = m.sites.some((s) => s.status === "ok" && !s.money_visible);
  for (const f of totalsFigDefs(m)) {
    const t = m.totals[f.key] || { value: 0, sites_included: m.sites_total };
    const card = el("section", "card stat-card");
    let foot;
    if (t.sites_included != null && t.sites_included < m.sites_total) {
      foot = "Across " + t.sites_included + " of " + m.sites_total + " workspaces" + (f.money && moneyHidden ? " — money isn't shown for the rest" : "");
    } else {
      foot = "Across " + m.sites_total + " workspaces";
    }
    if (m.demo && f.key === "cover_gaps") foot += " · today and this week combined in the demo";
    card.append(
      el("span", "stat-label", f.label),
      el("div", "stat-value", f.money ? fmtMoney(t.value) : fmtInt(t.value)),
      el("span", "stat-foot", foot),
    );
    grid.appendChild(card);
  }
  sec.appendChild(grid);
  // Partial-total warning line (DESIGN §2.3): directly under the strip,
  // never dismissible while the state holds.
  const failed = m.sites.filter((s) => s.status === "error");
  const moneyPartialOnly = !failed.length && moneyHidden && FIGS.filter((f) => f.money).some((f) => (m.totals[f.key] || {}).sites_included < m.sites_total);
  if (!m.complete || failed.length || moneyPartialOnly) {
    const warn = el("div", "group-coverage finrep-hidden-note");
    warn.setAttribute("role", "status");
    const parts = [];
    if (failed.length) {
      const names = failed.map((s) => s.name).join(" and ");
      parts.push("Totals cover " + (m.totals_sites_included != null ? m.totals_sites_included : m.sites_total - failed.length) + " of " + m.sites_total + " workspaces — " + names + " could not be loaded.");
    }
    if (moneyPartialOnly || (failed.length && moneyHidden)) {
      const mf = m.totals.money_outstanding || {};
      parts.push("Totals cover " + (mf.sites_included != null ? mf.sites_included : m.sites_total) + " of " + m.sites_total + " workspaces for money — money isn't shown for the rest.");
    }
    if (!parts.length) parts.push("Totals cover " + (m.totals_sites_included != null ? m.totals_sites_included : m.sites_total) + " of " + m.sites_total + " workspaces.");
    warn.appendChild(el("span", "", parts.join(" ")));
    if (failed.length) warn.appendChild(btn("btn btn-sm", "Try again", () => load(ctx)));
    sec.appendChild(warn);
  }
  sec.appendChild(roiBlock(ctx, m));
  return sec;
}

function roiBlock(ctx, m) {
  const card = el("section", "card group-roi-block");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Return on time"), el("p", "card-subtitle", "Estimated — added up from each workspace's own counter"));
  head.appendChild(titles);
  const body = el("div", "card-body");
  const tabs = el("div", "group-tabs");
  for (const [p, label] of PERIODS) {
    const b = btn("chip" + (p === ctx.period ? " active" : ""), label, () => {
      if (ctx.period === p || ctx.busy) return;
      ctx.period = p;
      load(ctx, "Updating return on time…");
    });
    b.setAttribute("aria-pressed", p === ctx.period ? "true" : "false");
    if (ctx.busy) b.disabled = true;
    tabs.appendChild(b);
  }
  body.appendChild(tabs);
  body.appendChild(el("div", "md-roi-big group-roi-big", m.roi.time || hm(m.roi.minutes)));
  body.appendChild(el("p", "group-roi-line", "saved " + (PERIOD_WORD[ctx.period] || "today") + " (estimated)"));
  if (m.roi.money != null && !m.roi.money_partial) {
    body.appendChild(el("p", "group-roi-sub", "About " + fmtMoney(m.roi.money) + " across the group"));
  }
  if (m.roi.money_partial) {
    // Fix-worker D1 denominator (24 Dec 2026): money_sites is counted by
    // the server over OK sites only (build_group sums ROI over ok_sites),
    // so the denominator is the sites the totals actually cover
    // (totals_sites_included), not sites_total — with a failed site the
    // old wording said e.g. "1 of 3 sites" while the totals covered 2.
    // (The tester's observed "0 of 3" instance is removed server-side:
    // money_partial is now false when money_sites == 0.)
    const roiSites = m.totals_sites_included != null ? m.totals_sites_included : m.sites_total;
    body.appendChild(el("p", "group-roi-partial", "£ total from " + m.roi.money_sites + " of " + roiSites + " sites — the rest show time only"));
    if (m.roi.money != null) body.appendChild(el("p", "group-roi-sub", "About " + fmtMoney(m.roi.money) + " across the group"));
  }
  card.append(head, body);
  return card;
}

function nudgesSection(ctx, m) {
  const sec = el("section", "group-nudges-section");
  sec.appendChild(sectionHead("GIA'S NUDGES", "We've noticed across your group"));
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Most urgent first"), el("p", "card-subtitle", "Prepared by Gia in each workspace. Nothing happens until you say Yes — in that workspace."));
  head.appendChild(titles);
  const body = el("div", "card-body group-nudge-list");
  if (!m.nudges.length) {
    body.appendChild(el("p", "group-empty", "Nothing needs you across the group just now."));
  }
  for (const n of m.nudges) {
    const cardData = n.card || {};
    const b = btn("group-nudge", null, () => requestSwitch(n.site_id, "myday"));
    b.setAttribute("aria-label", (cardData.title || "Gia finding") + " — " + n.site_name + ". Open in " + n.site_name + "'s My Day.");
    const top = el("div", "group-nudge-top");
    const chip = el("span", "status pending group-site-chip", n.site_name);
    top.append(chip, el("span", "group-nudge-title", cardData.title || ""));
    b.appendChild(top);
    for (const row of cardData.rows || []) {
      const line = el("p", "gia-card-row");
      line.append(el("span", "gia-card-label", String(row[0] ?? "")), el("span", "gia-card-value", String(row[1] ?? "")));
      b.appendChild(line);
    }
    b.appendChild(el("span", "group-nudge-open", "Open in " + n.site_name + " →"));
    body.appendChild(b);
  }
  card.append(head, body);
  sec.appendChild(card);
  return sec;
}

function sitesSection(ctx, m) {
  const sec = el("section", "group-sites-section");
  sec.appendChild(sectionHead("YOUR SITES", "Each workspace, on its own"));
  for (const s of m.sites) sec.appendChild(siteCard(ctx, m, s));
  return sec;
}

function siteCard(ctx, m, s) {
  const card = el("section", "card group-site-card");
  const head = el("div", "card-header");
  const titles = el("div");
  const h = el("h3", "card-title", s.name);
  titles.appendChild(h);
  if (s.industry) titles.appendChild(el("p", "card-subtitle", s.industry));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  if (s.status === "error") {
    body.appendChild(el("p", "group-line-strong", "Could not be loaded"));
    body.appendChild(el("p", "group-line-sub", "This site's figures aren't in the totals above."));
    body.appendChild(btn("btn btn-sm", "Try again", () => load(ctx)));
    card.appendChild(body);
    return card;
  }
  // Scout headline line — a button only when a report exists.
  if (s.scout) {
    const sb = btn("group-scout-line", null, () => requestSwitch(s.id, s.scout.dest || "scout"));
    sb.setAttribute("aria-label", "Scout, " + (s.scout.period || "") + ": " + s.scout.headline + ". Open Scout in " + s.name + ".");
    const lab = el("span", "group-scout-label", "Scout" + (s.scout.period ? ", " + s.scout.period : "") + ": ");
    sb.append(lab, el("span", "group-scout-headline", s.scout.headline));
    body.appendChild(sb);
  } else {
    body.appendChild(el("p", "group-scout-none", "No Scout report yet"));
  }
  const defs = m.demo ? [...FIGS.slice(0, 5), DEMO_COVER_FIG] : FIGS;
  for (const f of defs) {
    const fig = s.figures[f.key] || { value: null, dest: f.dest };
    if (f.money && !s.money_visible) {
      const row = el("div", "settings-row group-fig-static");
      const copy = el("div", "settings-main");
      copy.append(el("b", null, f.label), el("small", null, "Pay figures aren't shown for this workspace"));
      row.append(copy, el("strong", "group-not-shown", "Not shown"));
      body.appendChild(row);
      continue;
    }
    const value = f.money ? fmtMoney(fig.value) : fmtInt(fig.value);
    const row = btn("group-fig-row settings-row", null, () => requestSwitch(s.id, fig.dest || f.dest));
    row.setAttribute("aria-label", f.label + " at " + s.name + ": " + value + ". Open " + f.destName + " in " + s.name + ".");
    const copy = el("div", "settings-main");
    copy.append(el("b", null, f.label), el("small", null, f.sub));
    const val = el("span", "group-fig-value");
    val.append(el("strong", null, value), el("span", "group-chev", "›"));
    row.append(copy, val);
    body.appendChild(row);
  }
  // Return-on-time row — the same period as the page's one tab group.
  if (s.roi) {
    const timeOnly = s.roi.money == null;
    const value = s.roi.time + (timeOnly ? "" : ", about " + fmtMoney(s.roi.money));
    const row = btn("group-fig-row settings-row", null, () => requestSwitch(s.id, s.roi.dest || "myday"));
    row.setAttribute("aria-label", "Return on time at " + s.name + ": " + value + ". Open My Day in " + s.name + ".");
    const copy = el("div", "settings-main");
    copy.append(
      el("b", null, "Return on time"),
      el("small", null, "Estimated · " + (PERIOD_WORD[ctx.period] || "today") + (timeOnly ? " (time only — pay figures aren't shown for this workspace)" : "")),
    );
    const val = el("span", "group-fig-value");
    val.append(el("strong", null, value), el("span", "group-chev", "›"));
    row.append(copy, val);
    body.appendChild(row);
  }
  card.appendChild(body);
  return card;
}
