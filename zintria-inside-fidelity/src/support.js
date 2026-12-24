// support.js — Support (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderSupport (theirs app.js L528-546)
// + openSupportCreateForm (L547-553): page head "Support, kept in the right
// place." with "＋ Zintria help" / "＋ Customer case", the two desks
// ("Help with Zintria" platform cases + "Support your customers" cases),
// the "Approved support knowledge" section, and theirs' demo-data notice.
// REPLACED AND DELETED (replace-don't-layer): the "Your data / Download my
// data / Erase my account" block (buildYourData), business-data
// download/delete (buildBusinessData), the Support access toggle
// (buildSupportAccess / paintSupportAccess), and the old Help-article
// browser + "Your requests" list (buildHelp / buildRequests) — none of
// them is on theirs' Support page. In demo mode, cases and articles act on
// a local store, exactly as theirs' supportDemoData does. Article CONTENT
// from a backend remains a named gap (see B3 report); the demo-mode form
// and structure match theirs.

import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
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
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }
function statusLine() { const p = el("p", "w7-status"); p.setAttribute("role", "status"); return p; }

// Theirs' demo store shape (supportDemoData): platformCases / tenantCases /
// knowledge, persisted in the browser in demo mode.
const DEMO_KEY = "zintria-support-demo-b3";
function demoStore() {
  try {
    const v = JSON.parse(localStorage.getItem(DEMO_KEY) || "null");
    if (v && Array.isArray(v.platformCases) && Array.isArray(v.tenantCases) && Array.isArray(v.knowledge)) return v;
  } catch { /* fresh store */ }
  return { platformCases: [], tenantCases: [], knowledge: [] };
}
function saveDemoStore(store) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(store)); } catch { /* storage blocked */ }
}
function supportDate(v) {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function statusLabel(s) {
  const map = { open: "Open", in_progress: "In progress", waiting: "Waiting", resolved: "Resolved", closed: "Closed", draft: "Draft", pending_approval: "Pending approval", approved: "Approved", archived: "Archived" };
  return map[String(s || "open")] || String(s || "Open");
}
function statusTone(s) {
  const v = String(s || "");
  if (["approved", "resolved", "closed"].includes(v)) return "";
  if (["pending_approval", "waiting", "in_progress"].includes(v)) return " pending";
  if (v === "draft") return " draft";
  return " pending";
}

export function mountSupport(root) {
  root.textContent = "";
  root.classList.add("support");
  const ctx = { root, data: activeDemo() ? demoStore() : { platformCases: [], tenantCases: [], knowledge: [] }, openId: null };
  ctx.ctx = ctx;

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Support, kept in the right place."), el("p", "w6-sub", "Two separate support desks: get help with Zintria, and manage the support your business gives its own customers."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.append(
    btn("btn", "＋ Zintria help", () => openCaseForm(ctx, "platform")),
    btn("btn btn-primary", "＋ Customer case", () => openCaseForm(ctx, "tenant")),
  );
  heading.appendChild(headActs);
  root.appendChild(heading);

  ctx.status = statusLine();
  root.appendChild(ctx.status);
  ctx.desks = el("div", "grid grid-2 section-spacer");
  root.appendChild(ctx.desks);
  ctx.knowledgeHost = el("div", "b3-knowledge-host");
  root.appendChild(ctx.knowledgeHost);
  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);
  ctx.detailHost = el("div", "b3-detail-host");
  root.appendChild(ctx.detailHost);

  const demoNote = el("div", "notice section-spacer", activeDemo()
    ? "DEMO · sample data only. New support cases and articles are saved only in this browser. Connect an authenticated Zintria workspace to use encrypted server-side records."
    : "Connected workspace · Support records are stored in the selected business account. Your Zintria support requests are held in a separate platform queue.");
  root.appendChild(demoNote);
  const tail = el("div", "notice section-spacer", "External customer messages are not sent from this screen. Staff see only cases they raised or are assigned; owner, admin, manager and executive-assistant roles have wider workspace support access. Finance-only roles do not have support access.");
  root.appendChild(tail);

  if (!activeDemo()) loadSupport(ctx); else seedDemoSupport(ctx);
  return ctx;
}

// Demo mode: theirs' demo store starts empty, but Builder 1's demo
// resolver seeds one platform case at GET /support-requests — merge any
// seeded rows the local store does not already hold, then paint.
async function seedDemoSupport(ctx) {
  try {
    const rows = itemsOf(await req("/support-requests"));
    const have = new Set(ctx.data.platformCases.map((c) => String(c.id)));
    for (const r of rows) {
      if (!r || r.id == null || have.has(String(r.id))) continue;
      ctx.data.platformCases.push({
        id: r.id, subject: r.subject || "Support request", category: r.category || "account",
        priority: r.priority || "normal", status: r.status || "Open",
        created_at: r.created_at || null, updated_at: r.updated_at || r.created_at || null,
        body: r.body || r.detail || "", replies: Array.isArray(r.replies) ? r.replies : [],
      });
    }
  } catch { /* seeded rows are an enhancement; the desks still paint */ }
  paint(ctx);
}

async function loadSupport(ctx) {
  const soft = async (p) => { try { return itemsOf(await req(p)); } catch { return []; } };
  const [platform, tenant, knowledge] = await Promise.all([
    soft("/support/platform-cases"), soft("/support/cases"), soft("/support/knowledge"),
  ]);
  ctx.data = { platformCases: platform, tenantCases: tenant, knowledge };
  paint(ctx);
}

function persist(ctx) { if (activeDemo()) saveDemoStore(ctx.data); }

function caseList(ctx, items, kind) {
  const host = el("div");
  if (!items.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No cases yet"), el("p", null, "New cases will appear here when they are created."));
    host.appendChild(empty);
    return host;
  }
  for (const item of items) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(
      el("b", null, item.subject || "Support request"),
      el("small", null, (item.category || "other") + " · " + (item.priority || "normal") + " · " + supportDate(item.updated_at || item.created_at)),
    );
    row.appendChild(copy);
    const acts = el("div", "inline-actions");
    acts.appendChild(el("span", "status" + statusTone(item.status), statusLabel(item.status)));
    acts.appendChild(btn("btn btn-sm", "Open", () => openCase(ctx, kind, item)));
    row.appendChild(acts);
    host.appendChild(row);
  }
  return host;
}

function deskCard(ctx, title, subtitle, helper, items, kind) {
  const card = el("section", "card");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", title), el("div", "card-subtitle", subtitle));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  body.appendChild(el("div", "helper-text", helper));
  const listWrap = el("div", "section-spacer");
  listWrap.appendChild(caseList(ctx, items, kind));
  body.appendChild(listWrap);
  card.appendChild(body);
  return card;
}

function paint(ctx) {
  ctx.desks.textContent = "";
  const platform = ctx.data.platformCases || [];
  const tenant = ctx.data.tenantCases || [];
  ctx.desks.append(
    deskCard(ctx, "Help with Zintria", platform.length + " platform case(s) · separate from your business support",
      "Account, billing, technical, security or data questions for the Zintria service team.", platform, "platform"),
    deskCard(ctx, "Support your customers", tenant.length + " customer case(s) · this workspace only",
      "Track customer enquiries and complaints for this business. Reply tools create drafts or internal notes only.", tenant, "tenant"),
  );
  paintKnowledge(ctx);
}

function paintKnowledge(ctx) {
  const host = ctx.knowledgeHost;
  host.textContent = "";
  const knowledge = ctx.data.knowledge || [];
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Approved support knowledge"), el("div", "card-subtitle", "Knowledge stays inside this workspace · " + knowledge.length + " article(s)"));
  head.appendChild(titles);
  head.appendChild(btn("btn btn-sm btn-primary", "＋ New article", () => openKnowledgeForm(ctx, null)));
  card.appendChild(head);
  const body = el("div", "card-body");
  if (!knowledge.length) {
    const empty = el("div", "empty-state");
    empty.append(el("b", null, "No articles yet"), el("p", null, "Approved guidance can help Gia answer consistently. Articles require owner/admin approval before Gia can use them."));
    body.appendChild(empty);
  }
  for (const article of knowledge) {
    const row = el("div", "settings-row");
    const copy = el("div");
    copy.append(el("b", null, article.title || "Knowledge article"), el("small", null, statusLabel(article.status) + " · " + (article.version ? "Version " + article.version : "Draft")));
    row.appendChild(copy);
    const acts = el("div", "inline-actions");
    if (article.status === "pending_approval") acts.appendChild(btn("btn btn-sm btn-primary", "Approve", () => decideKnowledge(ctx, article, "approved")));
    if (article.status === "approved") acts.appendChild(btn("btn btn-sm", "Archive", () => decideKnowledge(ctx, article, "archived")));
    if (["draft", "pending_approval"].includes(article.status)) acts.appendChild(btn("btn btn-sm", "Edit", () => openKnowledgeForm(ctx, article)));
    row.appendChild(acts);
    body.appendChild(row);
  }
  card.appendChild(body);
  host.appendChild(card);
}

function decideKnowledge(ctx, article, next) {
  article.status = next;
  if (next === "approved" && !article.version) article.version = 1;
  persist(ctx);
  ctx.status.textContent = next === "approved" ? "Article approved. Gia can use it." : "Article archived.";
  paint(ctx);
}

function openCase(ctx, kind, item) {
  ctx.openId = item.id;
  const body = el("div");
  body.appendChild(el("p", "helper-text", (kind === "platform" ? "Zintria platform case" : "Customer case") + " · " + (item.category || "other") + " · " + (item.priority || "normal") + " · " + statusLabel(item.status)));
  if (item.customer_name) body.appendChild(el("p", "helper-text", "Customer: " + item.customer_name + (item.customer_email ? " · " + item.customer_email : "")));
  body.appendChild(el("p", "helper-text", item.description || ""));
  const form = el("form", "form-grid");
  const statusSel = el("select");
  for (const s of ["open", "in_progress", "waiting", "resolved", "closed"]) {
    const o = el("option", null, statusLabel(s)); o.value = s;
    if (String(item.status || "open") === s) o.selected = true;
    statusSel.appendChild(o);
  }
  const f = el("div", "field");
  f.append(el("label", null, "Case status"), statusSel);
  form.appendChild(f);
  const noteIn = el("textarea");
  noteIn.placeholder = "Add an internal note or a reply draft…";
  const nf = el("div", "field full");
  nf.append(el("label", null, "Note / reply draft (not sent)"), noteIn);
  form.appendChild(nf);
  const status = statusLine();
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Save case update"); save.type = "submit";
  acts.append(btn("btn", "Close", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    item.status = statusSel.value;
    item.updated_at = new Date().toISOString();
    if (noteIn.value.trim()) {
      item.notes = [...(item.notes || []), { text: noteIn.value.trim(), at: item.updated_at }];
    }
    try {
      if (!activeDemo()) await req("/support/" + (kind === "platform" ? "platform-cases" : "cases") + "/" + encodeURIComponent(item.id), { method: "PATCH", body: { status: item.status, note: noteIn.value.trim() } });
      persist(ctx);
      ctx.status.textContent = "Case updated. No message was sent.";
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  if ((item.notes || []).length) {
    const notes = el("div", "section-spacer");
    for (const n of item.notes) notes.appendChild(el("p", "helper-text", supportDate(n.at) + " — " + n.text));
    body.appendChild(notes);
  }
  showFormModal(item.subject || "Support request", body);
}

function openCaseForm(ctx, kind) {
  const body = el("div");
  const form = el("form", "form-grid");
  form.id = "support-create-form";
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const catSel = el("select");
  const cats = kind === "platform"
    ? [["account", "Account"], ["billing", "Billing"], ["technical", "Technical"], ["security", "Security"], ["data", "Data"], ["other", "Other"]]
    : [["service", "Service"], ["product", "Product"], ["delivery", "Delivery"], ["billing", "Billing"], ["complaint", "Complaint"], ["other", "Other"]];
  for (const [v, l] of cats) { const o = el("option", null, l); o.value = v; catSel.appendChild(o); }
  const priSel = el("select");
  for (const [v, l] of [["normal", "Normal"], ["low", "Low"], ["high", "High"], ["urgent", "Urgent"]]) { const o = el("option", null, l); o.value = v; priSel.appendChild(o); }
  form.append(mkField(kind === "platform" ? "Area" : "Category", catSel), mkField("Priority", priSel));
  let custIn = null, emailIn = null, chanSel = null;
  if (kind === "tenant") {
    chanSel = el("select");
    for (const [v, l] of [["manual", "Manual"], ["email", "Email"], ["phone", "Phone"], ["web", "Web"], ["social", "Social"]]) { const o = el("option", null, l); o.value = v; chanSel.appendChild(o); }
    custIn = el("input"); custIn.type = "text"; custIn.placeholder = "Customer or organisation";
    emailIn = el("input"); emailIn.type = "email"; emailIn.placeholder = "name@example.com";
    form.append(mkField("Contact channel", chanSel), mkField("Customer name", custIn), mkField("Customer email (optional)", emailIn));
  }
  const subjIn = el("input"); subjIn.type = "text"; subjIn.placeholder = kind === "platform" ? "A short description" : "What is the enquiry about?";
  const descIn = el("textarea"); descIn.placeholder = kind === "platform" ? "Include the relevant details…" : "Record the customer's issue and relevant context…";
  form.append(mkField("Subject", subjIn, true), mkField(kind === "platform" ? "What happened?" : "Case details", descIn, true));
  body.appendChild(el("p", "helper-text", kind === "platform"
    ? "This goes to Zintria platform support, not to your own customers."
    : "Customer details are encrypted at rest in a connected workspace. No email or message is sent."));
  const status = statusLine();
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", kind === "platform" ? "Create support case" : "Create customer case");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const subject = subjIn.value.trim();
    const description = descIn.value.trim();
    const minDesc = kind === "platform" ? 10 : 5;
    if (subject.length < 3 || description.length < minDesc || (kind === "tenant" && !custIn.value.trim())) {
      status.textContent = kind === "platform"
        ? "Subject must be at least 3 characters and the description at least 10."
        : "Subject must be at least 3 characters, the customer name is required, and the case details at least 5.";
      return;
    }
    const rec = {
      id: "case-local-" + Date.now(),
      category: catSel.value, priority: priSel.value, subject, description,
      status: "open", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      ...(kind === "tenant" ? { customer_name: custIn.value.trim(), customer_email: emailIn.value.trim(), channel: chanSel.value } : {}),
    };
    try {
      if (!activeDemo()) await req("/support/" + (kind === "platform" ? "platform-cases" : "cases"), { method: "POST", body: rec });
      const list = kind === "platform" ? ctx.data.platformCases : ctx.data.tenantCases;
      list.unshift(rec);
      persist(ctx);
      ctx.status.textContent = (kind === "platform" ? "Support case created." : "Customer case created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(kind === "platform" ? "Contact Zintria support" : "Create customer-support case", body);
}

function openKnowledgeForm(ctx, article) {
  const body = el("div");
  const form = el("form", "form-grid");
  const titleIn = el("input"); titleIn.type = "text"; titleIn.value = article ? (article.title || "") : ""; titleIn.placeholder = "Article title";
  const bodyIn = el("textarea"); bodyIn.value = article ? (article.body || "") : ""; bodyIn.placeholder = "Approved guidance text…";
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  form.append(mkField("Title", titleIn, true), mkField("Guidance", bodyIn, true));
  const status = statusLine();
  const acts = el("div", "heading-actions");
  const saveDraft = btn("btn", "Save draft");
  const submit = btn("btn btn-primary", "Submit for approval");
  submit.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), saveDraft, submit);
  form.append(acts);
  const saveAs = async (nextStatus) => {
    if (!titleIn.value.trim()) { status.textContent = "Give the article a title first."; return; }
    const rec = { ...(article || {}), id: article ? article.id : "kb-local-" + Date.now(), title: titleIn.value.trim(), body: bodyIn.value, status: nextStatus };
    try {
      if (!activeDemo()) await req("/support/knowledge", { method: "POST", body: rec });
      if (article) ctx.data.knowledge = ctx.data.knowledge.map((x) => (x.id === article.id ? rec : x));
      else ctx.data.knowledge.unshift(rec);
      persist(ctx);
      ctx.status.textContent = nextStatus === "pending_approval" ? "Article submitted for approval." : "Article saved as a draft.";
      closeFormModal();
      paint(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  };
  saveDraft.addEventListener("click", () => saveAs("draft"));
  form.addEventListener("submit", (ev) => { ev.preventDefault(); saveAs("pending_approval"); });
  body.append(form, status);
  showFormModal(article ? "Edit support knowledge article" : "New support knowledge article", body);
}

// Retained small helpers (previously exported from this module).
export function supportLogSentence(action) {
  const words = { view: "Viewed", download: "Downloaded", erase: "Erased", grant: "Granted", stop: "Stopped" };
  return (words[action] || "Updated") + " support record.";
}
export function humanWhen(isoValue) { return supportDate(isoValue); }
