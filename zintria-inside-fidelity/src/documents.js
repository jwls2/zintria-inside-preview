// documents.js — Documents (GAP-CLOSING B3, 23 Dec 2026).
// Rebuilt to the comparison build's renderDocuments (theirs app.js L747):
// page head "Documents" + "＋ Create document", toolbar with the
// "Find a document…" search filter and the "N saved documents" count, the
// documents TABLE (Document / Type / Last updated / Status, Open / Delete),
// and the prototype storage note.
// REPLACED AND DELETED (replace-don't-layer): the Google Docs/Sheets/Slides
// card + save-to-Google form (buildGoogleSave / loadGoogle /
// googleReturnParams / stripGoogleReturn), the Templates card + template
// form (buildTemplates / loadTemplates / paintTemplates / buildSignArea /
// TEMPLATE_TYPES), the Upload control, the Ask-Gia-to-draft form, and the
// grouped chip list + docx/xlsx/pptx editor machinery (paintDoc / paintSheet
// / paintDeck / loadVersions / persist). Data comes through the existing
// /office-files read (demo-data.js serves the demo datasets through it);
// in a demo session, creates/edits/deletes act on the page's local copy of
// that data, exactly as theirs' local demo acts on its own state.

import { apiFetch, authHeaders } from "./api.js";
import { getState, consumeDirty, subscribe } from "./state.js";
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
function itemsOf(j) { return Array.isArray(j) ? j : ((j && j.items) || []); }

// ---- row mapping: our file records -> theirs' document row shape ----
function docType(d) {
  if (d && d.doc_type) return String(d.doc_type);
  if (d && d.category) return String(d.category);
  const about = d && d.structured && d.structured.about;
  if (about) return String(about).split("·")[0].trim();
  const k = String((d && d.kind) || "");
  if (k && k !== "file") return k.charAt(0).toUpperCase() + k.slice(1);
  const t = String((d && d.title) || "");
  const ext = t.includes(".") ? t.split(".").pop().toUpperCase() : "";
  return ext || "Document";
}
function docUpdated(d) {
  if (d && d.updated_label) return String(d.updated_label);
  if (d && d.when) return String(d.when);
  const raw = (d && (d.updated_at || d.created_at)) || "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw));
  return m ? m[3] + "/" + m[2] + "/" + m[1] : String(raw).slice(0, 10);
}
function docStatus(d) {
  const s = String((d && d.status) || "").toLowerCase();
  if (s === "draft") return "Draft";
  if (s === "in review" || s === "review") return "In review";
  if (s === "approved") return "Approved";
  return "Saved";
}
function docText(d) {
  return (d && ((d.structured && d.structured.text) || d.demo_text || d.body)) || "";
}

// Kept pure helpers (previously exported; retained for compatibility).
export function structuredText(structured) {
  if (!structured) return "";
  if (typeof structured === "string") return structured;
  const parts = [];
  if (structured.about) parts.push(String(structured.about));
  if (structured.text) parts.push(String(structured.text));
  if (Array.isArray(structured.blocks)) {
    for (const b of structured.blocks) {
      if (b && b.text) parts.push(String(b.text));
      if (b && Array.isArray(b.rows)) for (const r of b.rows) parts.push((r || []).join(" · "));
    }
  }
  return parts.join("\n");
}
export function groupDocuments(items) {
  const groups = new Map();
  for (const d of items || []) {
    const key = docType(d);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  return groups;
}

export function mountDocuments(root) {
  root.textContent = "";
  root.classList.add("docs");
  const ctx = { root, items: [], search: "", stale: true, onSection: true, editing: null };

  const heading = el("div", "page-heading");
  const headCopy = el("div", "page-head-copy");
  headCopy.append(el("div", "page-eyebrow", workspaceEyebrow()), el("h1", null, "Documents"), el("p", "w6-sub", "A single home for proposals, policies, letters and working files."));
  heading.appendChild(headCopy);
  const headActs = el("div", "heading-actions");
  headActs.appendChild(btn("btn btn-primary", "＋ Create document", () => openDocForm(ctx, null)));
  heading.appendChild(headActs);
  root.appendChild(heading);

  const toolbar = el("div", "toolbar");
  const search = el("input", "search-input");
  search.type = "search"; search.id = "doc-search";
  search.setAttribute("aria-label", "Find a document");
  search.placeholder = "Find a document…";
  search.style.maxWidth = "260px";
  search.addEventListener("input", () => { ctx.search = search.value.trim().toLowerCase(); paintTable(ctx); });
  ctx.countEl = el("span", "muted", "0 saved documents");
  ctx.countEl.style.fontSize = "9px";
  toolbar.append(search, ctx.countEl);
  root.appendChild(toolbar);

  ctx.status = el("p", "w6-status"); ctx.status.setAttribute("role", "status");
  root.appendChild(ctx.status);

  const card = el("section", "card");
  const wrap = el("div", "table-wrap");
  ctx.tableHost = wrap;
  card.appendChild(wrap);
  root.appendChild(card);

  ctx.formHost = el("div", "b3-form-host");
  root.appendChild(ctx.formHost);

  const note = el("div", "notice section-spacer",
    activeDemo()
      ? "Demo note: document records and drafts are stored in this browser. Secure file attachments require a connected workspace and private storage."
      : "Document records and summaries save to your workspace. Secure file attachments require private storage to be connected and verified.");
  root.appendChild(note);

  subscribe((key) => { if (key === "roleApplied") ctx.stale = true; });
  onNavigate(() => {
    const here = currentSection() === "docs";
    if (here && !ctx.onSection) { ctx.stale = false; consumeDirty("docs"); loadFiles(ctx); }
    ctx.onSection = here;
  });
  ctx.onSection = currentSection() === "docs";
  loadFiles(ctx);
  return ctx;
}

async function loadFiles(ctx) {
  try {
    const j = await req("/office-files");
    ctx.items = itemsOf(j);
    ctx.status.textContent = "";
  } catch (err) {
    ctx.items = [];
    ctx.status.textContent = err.message || FALLBACK_MSG;
  }
  paintTable(ctx);
}

function statusPill(status) {
  const tone = status === "Approved" || status === "Saved" ? "" : status === "In review" ? " pending" : " draft";
  return el("span", "status" + tone, status);
}

function paintTable(ctx) {
  const host = ctx.tableHost;
  host.textContent = "";
  ctx.countEl.textContent = ctx.items.length + " saved documents";
  const table = el("table", "data-table");
  const thead = el("thead");
  const htr = el("tr");
  for (const h of ["Document", "Type", "Last updated", "Status", ""]) htr.appendChild(el("th", null, h));
  thead.appendChild(htr);
  table.appendChild(thead);
  const tbody = el("tbody");
  const shown = ctx.items.filter((d) => !ctx.search || String(d.title || d.filename || "").toLowerCase().includes(ctx.search));
  if (!shown.length) {
    const tr = el("tr"); const td = el("td", null, ctx.items.length ? "No documents match your search." : "No documents saved.");
    td.colSpan = 5; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const d of shown) {
    const tr = el("tr");
    const nameTd = el("td"); nameTd.appendChild(el("b", null, d.title || d.filename || "Untitled document"));
    tr.append(nameTd, el("td", null, docType(d)), el("td", null, docUpdated(d)));
    const stTd = el("td"); stTd.appendChild(statusPill(docStatus(d))); tr.appendChild(stTd);
    const actTd = el("td");
    const acts = el("div", "inline-actions");
    acts.append(
      btn("btn btn-sm", "Open", () => openDocForm(ctx, d)),
      twoStepDelete(ctx, d),
    );
    actTd.appendChild(acts); tr.appendChild(actTd);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  host.appendChild(table);
}

function twoStepDelete(ctx, d) {
  const b = btn("btn btn-sm btn-danger", "Delete", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Press again to delete"; return; }
    b.disabled = true;
    try {
      if (!activeDemo()) await req("/office-files/" + encodeURIComponent(d.id), { method: "DELETE" });
      ctx.items = ctx.items.filter((x) => x.id !== d.id);
      if (ctx.editing === d) closeDocForm(ctx);
      ctx.status.textContent = "Document deleted" + (activeDemo() ? " from the local demo workspace." : ".");
      paintTable(ctx);
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = "Delete";
      ctx.status.textContent = err.message || FALLBACK_MSG;
    }
  });
  return b;
}

function closeDocForm(ctx) { ctx.editing = null; closeFormModal(); }

// Theirs' document form (openDocumentForm): name / type / status / text.
// Save updates the record (demo: local copy; live: PATCH, or a create POST
// for a brand-new record).
function openDocForm(ctx, d) {
  ctx.editing = d || null;
  const body = el("div");
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const nameIn = el("input"); nameIn.type = "text"; nameIn.value = d ? (d.title || d.filename || "") : "";
  nameIn.placeholder = "Document name"; nameIn.required = true;
  const typeIn = el("input"); typeIn.type = "text"; typeIn.value = d ? docType(d) : "";
  typeIn.placeholder = "Proposal, policy, letter…";
  const statusSel = el("select");
  for (const s of ["Draft", "In review", "Approved", "Saved"]) {
    const o = el("option", null, s); o.value = s;
    if (d && docStatus(d) === s) o.selected = true;
    statusSel.appendChild(o);
  }
  const textIn = el("textarea"); textIn.value = d ? docText(d) : "";
  textIn.placeholder = "Document text or summary…";
  form.append(
    mkField("Document name", nameIn),
    mkField("Type", typeIn),
    mkField("Status", statusSel),
    mkField("Text", textIn, true),
  );
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", d ? "Save document" : "Create document");
  save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeDocForm(ctx)), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = nameIn.value.trim();
    if (!name) { status.textContent = "Give the document a name first."; return; }
    const rec = {
      ...(d || {}),
      id: d ? d.id : "doc-local-" + Date.now(),
      title: name, filename: name,
      doc_type: typeIn.value.trim() || "Document",
      status: statusSel.value === "Saved" ? "ready" : statusSel.value.toLowerCase(),
      structured: { ...((d && d.structured) || {}), about: typeIn.value.trim(), text: textIn.value },
      demo_text: textIn.value,
      updated_label: "Today",
    };
    try {
      if (!activeDemo()) {
        if (d) await req("/office-files/" + encodeURIComponent(d.id), { method: "PATCH", body: { title: name, structured: rec.structured, status: rec.status } });
        else await req("/office-files", { method: "POST", body: { kind: "docx", title: name } });
      }
      if (d) ctx.items = ctx.items.map((x) => (x.id === d.id ? rec : x));
      else ctx.items = [rec, ...ctx.items];
      ctx.status.textContent = (d ? "Document saved." : "Document created.") + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      closeDocForm(ctx);
      paintTable(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(d ? "Edit document record" : "Create a document record", body);
}
