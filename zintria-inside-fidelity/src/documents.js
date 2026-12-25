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
  // Item P: upload an existing file (office-files upload route).
  const uploadIn = el("input"); uploadIn.type = "file"; uploadIn.hidden = true;
  uploadIn.setAttribute("aria-label", "Upload a file");
  uploadIn.addEventListener("change", () => uploadFile(ctx, uploadIn));
  const uploadBtn = btn("btn", "Upload a file", () => uploadIn.click());
  toolbar.append(uploadBtn, uploadIn);
  ctx.countEl = el("span", "muted", "0 saved documents");
  ctx.countEl.style.fontSize = "13px";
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

  // WS15 (24 Dec 2026): the renewals & expiry watch lives here —
  // Documents is where the business already keeps its document
  // records and review dates. ONE watch: the renewals register plus
  // expiry dates read in place from the records themselves (staff
  // training/certificates among them) — nothing is copied into a
  // second list.
  ctx.renewHost = el("div");
  root.appendChild(ctx.renewHost);
  loadRenewals(ctx);
  ctx.tplHost = el("div");
  root.appendChild(ctx.tplHost);
  loadTemplates(ctx);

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
  const table = el("table", "data-table tbl-docs");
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
      btn("btn btn-sm", "Versions", () => openVersions(ctx, d)),
      btn("btn btn-sm", "Download", () => downloadFile(ctx, d)),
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

// ------------------------------------------------------------ WS15 renewals & expiry watch
function watchState(expiresOn, warnDays) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((Date.parse(String(expiresOn).slice(0, 10)) - today.getTime()) / 86400000);
  return { days, state: isNaN(days) ? "ok" : days < 0 ? "lapsed" : days <= (warnDays || 30) ? "due" : "ok" };
}
async function loadRenewals(ctx) {
  try {
    const [reg, watch] = await Promise.all([req("/renewals"), req("/renewals/watch")]);
    ctx.renewals = itemsOf(reg);
    ctx.watch = (watch && watch.items) || [];
    ctx.warnDays = (watch && watch.warn_days) || 30;
  } catch { ctx.renewals = []; ctx.watch = []; ctx.warnDays = 30; }
  paintRenewals(ctx);
}

function paintRenewals(ctx) {
  const host = ctx.renewHost;
  if (!host) return;
  host.textContent = "";
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Renewals & expiry watch"), el("div", "card-subtitle", "Everything that expires, in one watch: the renewals register plus expiry dates on the records themselves (training and certificates included). Gia flags anything lapsed or due within " + (ctx.warnDays || 30) + " days."));
  head.appendChild(titles);
  head.appendChild(btn("btn btn-sm btn-primary", "＋ Add renewal", () => openRenewalForm(ctx, null)));
  card.appendChild(head);
  const body = el("div", "card-body");
  const wrap = el("div", "table-wrap");
  const table = el("table", "data-table tbl-renewals");
  const thead = el("thead"); const htr = el("tr");
  for (const h of ["What expires", "Kind", "Expires", "State", "Owner", ""]) htr.appendChild(el("th", null, h));
  thead.appendChild(htr); table.appendChild(thead);
  const tbody = el("tbody");
  const items = ctx.watch || [];
  if (!items.length) {
    const tr = el("tr"); const td = el("td", null, "Nothing on the watch yet. Add a renewal — insurance, a licence, a certificate, a contract — and it will be watched here.");
    td.colSpan = 6; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const it of items) {
    const tr = el("tr");
    const nameTd = el("td");
    nameTd.appendChild(el("b", null, it.name || "Renewal"));
    const hist = (it.history || []).map((h) => (h.was || h.from || "") + " → " + (h.now || h.to || "")).filter((s) => s.trim() !== "→");
    if (it.source === "record") nameTd.appendChild(el("small", null, "From a record — renew it on that record"));
    else if (hist.length) nameTd.appendChild(el("small", null, "Renewed before: " + hist.join("; ")));
    tr.append(nameTd, el("td", null, it.kind_label || ""), el("td", null, String(it.expires_on || "").slice(0, 10)));
    const stTd = el("td");
    const label = it.state === "lapsed" ? "Lapsed" : it.state === "due" ? "Due in " + it.days + " day" + (it.days === 1 ? "" : "s") : "In date";
    stTd.appendChild(el("span", "status" + (it.state === "lapsed" ? " blocked" : it.state === "due" ? " pending" : ""), label));
    tr.appendChild(stTd);
    tr.appendChild(el("td", null, it.owner_name || ""));
    const actTd = el("td");
    const acts = el("div", "inline-actions");
    if (it.source !== "record") acts.appendChild(btn("btn btn-sm", "Record renewal", () => openRenewalForm(ctx, it)));
    actTd.appendChild(acts); tr.appendChild(actTd);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); body.appendChild(wrap);
  card.appendChild(body);
  host.appendChild(card);
}

function openRenewalForm(ctx, existing) {
  const renewing = !!existing;
  const body = el("div");
  const form = el("form", "form-grid");
  const nameIn = el("input"); nameIn.type = "text"; nameIn.value = renewing ? (existing.name || "") : ""; nameIn.placeholder = "Public liability insurance"; if (renewing) nameIn.disabled = true;
  const kindIn = el("input"); kindIn.type = "text"; kindIn.value = renewing ? (existing.kind_label || "") : ""; kindIn.placeholder = "Insurance, licence, certificate, contract…"; if (renewing) kindIn.disabled = true;
  const dateIn = el("input"); dateIn.type = "date"; dateIn.value = renewing ? "" : "";
  const ownerIn = el("input"); ownerIn.type = "text"; ownerIn.value = renewing ? (existing.owner_name || "") : ""; ownerIn.placeholder = "Who renews it"; if (renewing) ownerIn.disabled = true;
  const noteIn = el("input"); noteIn.type = "text"; noteIn.placeholder = "Note (optional)";
  form.append(
    field2("What expires", nameIn), field2("Kind", kindIn),
    field2(renewing ? "New expiry date" : "Expiry date", dateIn), field2("Owner", ownerIn),
    field2("Note", noteIn, true),
  );
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", renewing ? "Record renewal" : "Add renewal"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!dateIn.value) { status.textContent = "Give it an expiry date first."; return; }
    try {
      if (renewing) {
        if (!activeDemo()) await req("/renewals/" + encodeURIComponent(existing.id) + "/renew", { method: "POST", body: { new_date: dateIn.value, note: noteIn.value.trim() || undefined } });
        else {
          // WS15 fix (checker, 24 Dec 2026): recompute the watch
          // state from the NEW date — the row must not keep the old
          // "due in N days" against a date months away.
          const apply = (it) => { if (it.id === existing.id) { it.history = [...(it.history || []), { was: it.expires_on, now: dateIn.value }]; it.expires_on = dateIn.value; Object.assign(it, watchState(dateIn.value, ctx.warnDays)); } };
          (ctx.renewals || []).forEach(apply); (ctx.watch || []).forEach(apply);
          (ctx.watch || []).sort((a, b) => (a.days != null ? a.days : 9999) - (b.days != null ? b.days : 9999));
        }
        ctx.status.textContent = "Renewal recorded — the old date stays in the history." + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
      } else {
        if (!nameIn.value.trim()) { status.textContent = "Name what expires first."; return; }
        const rec = { id: "ren-local-" + Date.now(), name: nameIn.value.trim(), kind_label: kindIn.value.trim() || "Renewal", expires_on: dateIn.value, owner_name: ownerIn.value.trim(), note: noteIn.value.trim(), doc_link: "", history: [], source: "register" };
        if (!activeDemo()) await req("/renewals", { method: "POST", body: { name: rec.name, kind_label: rec.kind_label, expires_on: rec.expires_on, owner_name: rec.owner_name || undefined, note: rec.note || undefined } });
        ctx.status.textContent = "Renewal added to the watch." + (activeDemo() ? " (Demo: saved in this browser only.)" : "");
        if (activeDemo()) {
          // WS15 fix (checker, 24 Dec 2026): the watch list is what
          // the card paints — the new renewal must join IT (with its
          // computed state), not only the register list.
          ctx.renewals = [rec, ...(ctx.renewals || [])];
          ctx.watch = [...(ctx.watch || []), { ...rec, ...watchState(rec.expires_on, ctx.warnDays) }]
            .sort((a, b) => (a.days != null ? a.days : 9999) - (b.days != null ? b.days : 9999));
        }
      }
      closeFormModal();
      if (activeDemo()) paintRenewals(ctx); else loadRenewals(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  body.append(form, status);
  showFormModal(renewing ? "Record a renewal" : "Add a renewal", body);
}
function field2(label, control, full) {
  const f = el("div", "field" + (full ? " full" : ""));
  f.append(el("label", null, label), control);
  return f;
}


// ------------------------------------------------------------ item P (24 Dec 2026): upload, versions, download, templates, signing
async function uploadFile(ctx, input) {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  try {
    if (activeDemo()) {
      ctx.items = [{ id: "file-local-" + Date.now(), kind: "upload", title: file.name, filename: file.name, status: "draft", source: "upload", version: 1, structured: { text: "" }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, ...ctx.items];
      ctx.status.textContent = "“" + file.name + "” added to the demo list. (Demo: the file itself is not stored.)";
      paintTable(ctx);
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    const r = await apiFetch(tenantBase() + "/office-files/upload", { method: "POST", headers: authHeaders(), body: fd });
    if (!r.ok) { let j = null; try { j = await r.json(); } catch { j = null; } throw new Error((j && j.detail && j.detail.message) || "The upload could not be completed."); }
    ctx.status.textContent = "File uploaded.";
    loadFiles(ctx);
  } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
}
async function downloadFile(ctx, d) {
  try {
    if (activeDemo()) {
      const blob = new Blob([docText(d) || (d.title || "Document")], { type: "text/plain" });
      const a = el("a"); a.href = URL.createObjectURL(blob); a.download = (d.filename || d.title || "document") + (d.filename ? "" : ".txt"); document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    const r = await apiFetch(tenantBase() + "/office-files/" + encodeURIComponent(d.id) + "/download", { headers: authHeaders() });
    if (!r.ok) throw new Error("The download could not be completed.");
    const blob = await r.blob();
    const a = el("a"); a.href = URL.createObjectURL(blob); a.download = d.filename || d.title || "document"; document.body.appendChild(a); a.click(); a.remove();
  } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
}
async function openVersions(ctx, d) {
  const bodyEl = el("div");
  bodyEl.appendChild(el("p", "helper-text", "Loading…"));
  showFormModal("Versions — " + (d.title || d.filename || "document"), bodyEl);
  let versions = [];
  try {
    if (activeDemo()) {
      const j = await req("/office-files/" + encodeURIComponent(d.id) + "/versions");
      versions = Array.isArray(j) ? j : ((j && j.items) || []);
    } else {
      const j = await req("/office-files/" + encodeURIComponent(d.id) + "/versions");
      versions = Array.isArray(j) ? j : ((j && j.items) || []);
    }
  } catch (err) { bodyEl.textContent = ""; bodyEl.appendChild(el("p", "helper-text", err.message || FALLBACK_MSG)); return; }
  bodyEl.textContent = "";
  if (!versions.length) bodyEl.appendChild(el("p", "helper-text", "Only the current version exists."));
  for (const v of versions) {
    const row = el("div", "tm-person");
    row.append(el("span", "tm-person-name", "Version " + v.version + (v.bytes != null ? " · " + v.bytes + " bytes" : "")), el("span", "tm-person-sub", String(v.created_at || "").slice(0, 10)));
    if (Number(v.version) !== Number(d.version || 1)) {
      row.appendChild(btn("btn btn-sm", "Restore", async () => {
        try {
          if (!activeDemo()) await req("/office-files/" + encodeURIComponent(d.id) + "/versions/" + encodeURIComponent(v.version) + "/restore", { method: "POST", body: {} });
          closeFormModal();
          ctx.status.textContent = activeDemo() ? "Version " + v.version + " restored. (Demo: the restore is shown, not stored.)" : "Version " + v.version + " restored.";
          if (!activeDemo()) loadFiles(ctx);
        } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
      }));
    }
    bodyEl.appendChild(row);
  }
}

// Templates (records kind "template") + signing panel per template.
function tplKey(name) { const d = activeDemo(); return "zintria-batch-" + (d ? d.code : "live") + "-" + name; }
function tplLoad(name, fallback) { try { const v = localStorage.getItem(tplKey(name)); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function tplSave(name, v) { try { localStorage.setItem(tplKey(name), JSON.stringify(v)); } catch { /* session only */ } }
async function loadTemplates(ctx) {
  const host = ctx.tplHost;
  if (!host) return;
  host.textContent = "";
  const demo = !!activeDemo();
  const card = el("section", "card section-spacer");
  const head = el("div", "card-header");
  const titles = el("div");
  titles.append(el("div", "card-title", "Templates"), el("div", "card-subtitle", "Reusable documents — contracts, policies and letters. Start a new file from one, keep its versions, and send it for signing."));
  head.appendChild(titles);
  card.appendChild(head);
  const body = el("div", "card-body");
  card.appendChild(body);
  host.appendChild(card);
  let templates = [];
  if (demo) templates = tplLoad("records-template", []);
  else { try { templates = itemsOf(await req("/records/template")); } catch { templates = []; } }
  ctx.templates = templates;
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const listHost = el("div");
  const paintList = () => {
    listHost.textContent = "";
    if (!templates.length) listHost.appendChild(el("p", "helper-text", "No templates yet."));
    for (const t of templates) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(el("b", null, t.title || "Template"), el("small", null, (t.doc_type || "other") + (t.needs_signature ? " · Needs a signature" : "")));
      row.appendChild(copy);
      const acts = el("span", "inline-actions");
      acts.append(
        btn("btn btn-sm", "Edit", () => openTemplateForm(ctx, t, paintList)),
        btn("btn btn-sm", "Start from this template", async () => {
          try {
            if (demo) {
              ctx.items = [{ id: "file-local-" + Date.now(), kind: "docx", title: t.title || "Document", status: "draft", source: "template", version: 1, structured: { text: t.body || "" }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, ...ctx.items];
              paintTable(ctx);
              status.textContent = "New file started from “" + (t.title || "the template") + "” — see the documents list above.";
            } else {
              const created = await req("/office-files", { method: "POST", body: { kind: "docx", title: t.title || "Document" } });
              if (created && created.id) await req("/office-files/" + encodeURIComponent(created.id), { method: "PATCH", body: { structured: { text: t.body || "" } } });
              status.textContent = "New file started from “" + (t.title || "the template") + "”.";
              loadFiles(ctx);
            }
          } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
        }),
        btn("btn btn-sm", "Versions", () => openTemplateVersions(ctx, t)),
        btn("btn btn-sm", "Signing", () => openSigningPanel(ctx, t)),
      );
      row.appendChild(acts);
      listHost.appendChild(row);
    }
  };
  const addBtn = btn("btn btn-sm btn-primary", "＋ New template", () => openTemplateForm(ctx, null, paintList));
  body.append(listHost, addBtn, status);
  paintList();
}
function openTemplateForm(ctx, t, refresh) {
  const demo = !!activeDemo();
  const bodyEl = el("div");
  const form = el("form", "form-grid");
  const titleIn = el("input"); titleIn.type = "text"; titleIn.value = t ? (t.title || "") : "";
  const typeSel = el("select");
  for (const v of ["policy", "contract", "letter", "form", "handbook", "other"]) { const o = el("option", null, v); o.value = v; if (t && t.doc_type === v) o.selected = true; typeSel.appendChild(o); }
  const sigBox = el("input"); sigBox.type = "checkbox"; sigBox.checked = !!(t && t.needs_signature);
  const bodyIn = el("textarea"); bodyIn.value = t ? (t.body || "") : "";
  form.append(field2("Title", titleIn, true), field2("Type", typeSel), field2("Needs a signature", sigBox), field2("Template text", bodyIn, true));
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Save template"); save.type = "submit";
  acts.append(btn("btn", "Cancel", () => closeFormModal()), save);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!titleIn.value.trim()) { status.textContent = "Give the template a title first."; return; }
    const rec = { title: titleIn.value.trim(), doc_type: typeSel.value, needs_signature: sigBox.checked, body: bodyIn.value };
    try {
      if (demo) {
        const all = tplLoad("records-template", []);
        if (t) { const i = all.findIndex((x) => String(x.id) === String(t.id)); if (i >= 0) all[i] = { ...all[i], ...rec }; }
        else all.unshift({ id: "tpl-" + Date.now(), ...rec });
        tplSave("records-template", all);
        ctx.templates = all;
      } else if (t) await req("/records/template/" + encodeURIComponent(t.id), { method: "PATCH", body: rec });
      else await req("/records/template", { method: "POST", body: rec });
      closeFormModal();
      loadTemplates(ctx);
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  bodyEl.append(form, status);
  showFormModal(t ? "Edit template" : "New template", bodyEl);
}
async function openTemplateVersions(ctx, t) {
  const bodyEl = el("div");
  bodyEl.appendChild(el("p", "helper-text", "Loading…"));
  showFormModal("Versions — " + (t.title || "template"), bodyEl);
  let versions = [];
  try { const j = await req("/records/template/" + encodeURIComponent(t.id) + "/versions"); versions = itemsOf(j); } catch (err) { bodyEl.textContent = ""; bodyEl.appendChild(el("p", "helper-text", err.message || FALLBACK_MSG)); return; }
  bodyEl.textContent = "";
  if (!versions.length) bodyEl.appendChild(el("p", "helper-text", "Only the current version exists."));
  for (const v of versions) {
    const row = el("div", "tm-person");
    row.append(el("span", "tm-person-name", "Version " + (v.version != null ? v.version : v.id)), el("span", "tm-person-sub", String(v.created_at || "").slice(0, 10)));
    row.appendChild(btn("btn btn-sm", "Restore", async () => {
      try {
        if (!activeDemo()) await req("/records/template/" + encodeURIComponent(t.id) + "/versions/" + encodeURIComponent(v.id != null ? v.id : v.version) + "/restore", { method: "POST", body: {} });
        closeFormModal();
        ctx.status.textContent = "Template version restored." + (activeDemo() ? " (Demo: shown, not stored.)" : "");
        if (!activeDemo()) loadTemplates(ctx);
      } catch (err) { ctx.status.textContent = err.message || FALLBACK_MSG; }
    }));
    bodyEl.appendChild(row);
  }
}
function openSigningPanel(ctx, t) {
  const demo = !!activeDemo();
  const bodyEl = el("div");
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const listHost = el("div");
  bodyEl.appendChild(el("p", "helper-text", demo ? "Nothing is emailed from the demo — sending records the request here so you can see the states it moves through." : "The person is emailed a link to view and sign. You see each state here as it happens."));
  const paintReqs = async () => {
    listHost.textContent = "";
    let requests = [];
    if (demo) requests = (tplLoad("signreqs", {}))[t.id] || [];
    else { try { const j = await req("/documents/" + encodeURIComponent(t.id) + "/sign-requests"); requests = (j && j.requests) || []; } catch { requests = []; } }
    if (!requests.length) listHost.appendChild(el("p", "helper-text", "No signing requests yet."));
    for (const r of requests) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(
        el("b", null, (r.recipient_name || "") + " · " + (r.status || "")),
        el("small", null, (r.recipient_email || "") + (r.viewed_at ? " · Viewed " + String(r.viewed_at).slice(0, 10) : "") + (r.signed_at ? " · Signed " + String(r.signed_at).slice(0, 10) + (r.signer_name ? " by " + r.signer_name : "") : "") + (r.decline_reason ? " · Declined: " + r.decline_reason : "") + (r.expires_at ? " · Expires " + String(r.expires_at).slice(0, 10) : "")),
      );
      row.appendChild(copy);
      const acts = el("span", "inline-actions");
      if (r.status === "sent" || r.status === "viewed") {
        acts.appendChild(btn("btn btn-sm", "Cancel request", async () => {
          try {
            if (demo) {
              const all = tplLoad("signreqs", {});
              const mine = all[t.id] || [];
              const one = mine.find((x) => String(x.id) === String(r.id));
              if (one) one.status = "cancelled";
              tplSave("signreqs", all);
            } else await req("/documents/sign-requests/" + encodeURIComponent(r.id) + "/cancel", { method: "POST", body: {} });
            paintReqs();
          } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
        }));
      }
      if (r.status === "signed") {
        acts.appendChild(btn("btn btn-sm btn-primary", "Download signed copy", async () => {
          try {
            if (demo) {
              const blob = new Blob(["SIGNED COPY (demo)\n\n" + (t.body || "") + "\n\nSigned by " + (r.signer_name || r.recipient_name || "") + " on " + String(r.signed_at || "").slice(0, 10)], { type: "text/plain" });
              const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "signed-copy.txt"; document.body.appendChild(a); a.click(); a.remove();
              return;
            }
            const resp = await apiFetch(tenantBase() + "/documents/sign-requests/" + encodeURIComponent(r.id) + "/signed-copy", { headers: authHeaders() });
            if (!resp.ok) throw new Error("The signed copy could not be downloaded.");
            const blob = await resp.blob();
            const a = el("a"); a.href = URL.createObjectURL(blob); a.download = "signed-copy.txt"; document.body.appendChild(a); a.click(); a.remove();
          } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
        }));
      }
      row.appendChild(acts);
      listHost.appendChild(row);
    }
  };
  const form = el("form", "form-grid");
  const nameIn = el("input"); nameIn.type = "text"; nameIn.placeholder = "Recipient name";
  const emailIn = el("input"); emailIn.type = "email"; emailIn.placeholder = "name@example.com";
  const daysIn = el("input"); daysIn.type = "number"; daysIn.value = "14";
  form.append(field2("Recipient name", nameIn), field2("Recipient email", emailIn), field2("Link expires after (days)", daysIn));
  const acts = el("div", "heading-actions");
  const send = btn("btn btn-primary", "Send for signing"); send.type = "submit";
  acts.append(btn("btn", "Close", () => closeFormModal()), send);
  form.append(acts);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!nameIn.value.trim() || !emailIn.value.trim()) { status.textContent = "Name the recipient and their email first."; return; }
    try {
      if (demo) {
        const all = tplLoad("signreqs", {});
        const mine = all[t.id] || [];
        mine.unshift({ id: "sr-" + Date.now(), recipient_name: nameIn.value.trim(), recipient_email: emailIn.value.trim(), status: "sent", expires_at: new Date(Date.now() + (Number(daysIn.value) || 14) * 86400000).toISOString(), signed_at: null, signer_name: null, viewed_at: null, decline_reason: null, created_at: new Date().toISOString() });
        all[t.id] = mine;
        tplSave("signreqs", all);
        status.textContent = "Request recorded. Nothing is emailed from the demo.";
      } else {
        await req("/documents/" + encodeURIComponent(t.id) + "/sign-requests", { method: "POST", body: { recipient_name: nameIn.value.trim(), recipient_email: emailIn.value.trim(), expires_days: Number(daysIn.value) || 14 } });
        status.textContent = "Sent for signing.";
      }
      nameIn.value = ""; emailIn.value = "";
      paintReqs();
    } catch (err) { status.textContent = err.message || FALLBACK_MSG; }
  });
  bodyEl.append(form, listHost, status);
  showFormModal("Signing — " + (t.title || "template"), bodyEl);
  paintReqs();
}
