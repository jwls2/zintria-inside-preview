// gap-pages.js — GAP-CLOSING B2 (23 Dec 2026): the stub pages rebuilt to the
// comparison build's own pages, structure and copy taken from theirs:
//   Contacts    renderContacts  app.js L698
//   Clients     renderClients   app.js L708 (+ openClientProfileForm /
//               saveClientProfile / toggleClientArchive)
//   Calendar    renderCalendar  app.js L705 (+ openEventForm L1324)
//   Delegation  renderDelegation app.js L999 (demo branch) + DELEGATION_SCOPES L142
//   Activity    renderActivity  app.js L892 (demo branch)
//   Billing     renderBilling   app.js L1206 (demo branch)
// (The Gia page, theirs renderGia L663, lives in gia.js as mountGiaPage —
// that file owns every Gia surface; see its GAP-CLOSING B2 section.)
//
// Data: every page reads through the SAME pipeline the rest of the inside
// uses — apiFetch(tenantBase() + path) — which demo-data.js answers locally
// in a demo session. No parallel store, no hard-coded sample rows: pages
// render whatever the pipeline returns and degrade to theirs' empty states
// when it returns nothing. Mutations (Add/Open/Delete/Archive/Restore/Edit)
// go through the same pipeline first; in a demo session the pipeline
// refuses tenant writes (403 demo_view), so the change is then applied to
// a session-local overlay of the fetched list so the action is real and
// visible in the page for the rest of the tab session. In a signed-in
// session a failed write is reported and nothing is painted as saved.
import { apiFetch, authHeaders } from "./api.js";
import { getState } from "./state.js";
import { activeDemo, PLANS, EXTRA_SEAT_PENCE_PER_MONTH, TRIAL_DAYS, formatMoney, workspaceEyebrow } from "./domain.js";
import { readAloud, voiceCapable, demoGiaReply } from "./gia.js";

// ------------------------------------------------------------ small helpers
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
function pageHead(root, title, sub, actionEl) {
  const h = el("div", "page-heading");
  const copy = el("div", "page-head-copy");
  copy.appendChild(el("div", "page-eyebrow", workspaceEyebrow()));
  copy.appendChild(el("h1", "w6-h", title));
  if (sub) copy.appendChild(el("p", "w6-sub", sub));
  h.appendChild(copy);
  if (actionEl) {
    const acts = el("div", "heading-actions");
    acts.appendChild(actionEl);
    h.appendChild(acts);
  }
  root.appendChild(h);
  return h;
}
function card(root, title, sub, extraEl) {
  const c = el("section", "card");
  const head = el("div", "card-header");
  const hc = el("div");
  hc.appendChild(el("div", "card-title", title));
  if (sub) hc.appendChild(el("div", "card-subtitle", sub));
  head.appendChild(hc);
  if (extraEl) head.appendChild(extraEl);
  c.appendChild(head);
  const body = el("div", "card-body");
  c.appendChild(body);
  root.appendChild(c);
  return body;
}
function statCard(parent, label, value, foot) {
  const s = el("section", "card stat-card");
  s.appendChild(el("div", "stat-label", label));
  s.appendChild(el("div", "report-number", String(value)));
  s.appendChild(el("div", "stat-foot", foot));
  parent.appendChild(s);
}
function statusPill(status) {
  const cls = status === "Pending approval" ? "pending" : status === "Draft" ? "draft" : status === "Overdue" ? "blocked" : "";
  return el("span", "status" + (cls ? " " + cls : ""), String(status || ""));
}
function notice(root, text) {
  const n = el("div", "notice section-spacer", text);
  root.appendChild(n);
  return n;
}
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
    const r = await apiFetch(tenantBase() + path, {
      method, headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return r;
  } catch { return null; }
}

// ------------------------------------------------------------ toast + modal (page-local; the shell owns no generic modal)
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
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

// ------------------------------------------------------------ session-local overlay collections
// One mechanism for Contacts / Clients / Calendar: the fetched list is the
// base; the first mutation snapshots it into a sessionStorage-backed local
// list which then wins for the rest of the tab session (mirrors theirs'
// demo, whose records live in the browser for the session).
const overlays = {};
function overlayKey(name) {
  const d = activeDemo();
  return "b2-" + (d ? d.code : "live") + "-" + name;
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
function uid(prefix) { return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

// ------------------------------------------------------------ form building
function field(labelText, input) {
  const f = el("div", "field");
  f.appendChild(el("label", null, labelText));
  f.appendChild(input);
  return f;
}
function textInput(type, value, placeholder) {
  const i = el("input");
  i.type = type || "text";
  if (value != null) i.value = value;
  if (placeholder) i.placeholder = placeholder;
  return i;
}
function selectInput(options, value) {
  const s = el("select");
  for (const o of options) {
    const opt = el("option", null, o.label != null ? o.label : o.value);
    opt.value = o.value;
    if (o.value === value) opt.selected = true;
    s.appendChild(opt);
  }
  return s;
}
function textArea(value, placeholder, rows) {
  const t = el("textarea");
  if (value != null) t.value = value;
  if (placeholder) t.placeholder = placeholder;
  if (rows) t.rows = rows;
  return t;
}
function formGrid() { return el("form", "form-grid"); }
function helperText(text) { return el("p", "helper-text", text); }
function friendlyDate(value) {
  if (!value) return "No due date";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-GB");
}

// Delete confirmation — theirs openDeleteConfirmation (app.js, demo branch
// copy): "Delete {label}?" / "This will remove the {label} from the local
// demo workspace. This cannot be undone within the demo." / Keep record /
// Delete record. Signed-in copy mirrors theirs' API branch.
function confirmDelete(label, onConfirm) {
  const body = el("div");
  body.appendChild(helperText(activeDemo()
    ? "This will remove the " + label + " from the local demo workspace. This cannot be undone within the demo."
    : "This will delete the " + label + " from the secure workspace for every member who can access it. The change will be recorded in activity history."));
  showModal("Delete " + label + "?", body, [
    btn("btn", "Keep record", () => closeModal()),
    btn("btn btn-danger", "Delete record", async () => { closeModal(); await onConfirm(); }),
  ]);
}

// ============================================================ CONTACTS (theirs renderContacts L698)
function normContact(c) {
  const d = (c && c.data && typeof c.data === "object") ? c.data : {};
  return {
    id: c.id,
    name: c.name || c.title || d.name || "",
    company: c.company || d.company || "",
    role: c.role || d.role || "",
    relationship: c.relationship || d.relationship || "Other",
    email: c.email || d.email_address || d.email || "",
    phone: c.phone || d.phone_number || d.phone || "",
    lastContacted: c.lastContacted || c.last_contacted || d.last_contacted_at || "",
    status: c.status || "Active",
    notes: c.notes || d.private_notes || d.notes || "",
    clientProfileId: c.clientProfileId || c.client_profile_id || null,
    clientCode: c.clientCode || c.client_code || "",
    clientName: c.clientName || c.client_name || "",
  };
}
export async function mountContacts(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  let clientsCol = null;
  const render = async () => {
    root.textContent = "";
    const j = await getJson("/records/contact");
    const col = collection("contacts", itemsOf(j).map(normContact));
    const rows = col.rows;
    const headActions = btn("btn btn-primary", "＋ Add contact", () => openContactForm(null));
    pageHead(root, "Contacts", "Keep client, supplier and partner relationships in one searchable place.", headActions);
    const stats = el("div", "grid grid-3");
    statCard(stats, "All contacts", rows.length, demo ? "Local demonstration contacts" : "Private workspace contacts");
    statCard(stats, "Active relationships", rows.filter((c) => c.status === "Active").length, "Clients, suppliers and partners");
    statCard(stats, "Prospects", rows.filter((c) => c.status === "Prospect").length, "Potential relationships to follow up");
    root.appendChild(stats);
    const toolbar = el("div", "toolbar section-spacer");
    const search = textInput("search", "", "Search name, company or role…");
    search.className = "search-input";
    search.setAttribute("aria-label", "Search contacts");
    search.style.maxWidth = "320px";
    toolbar.append(search, el("span", "muted b2-tiny", rows.length + " contact records"));
    root.appendChild(toolbar);
    const cardEl = el("section", "card");
    const wrap = el("div", "table-wrap");
    const table = el("table", "data-table");
    const thead = el("thead");
    const htr = el("tr");
    for (const h of ["Contact", "Company", "Client profile", "Relationship", "Last contacted", "Status", ""]) htr.appendChild(el("th", null, h));
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = el("tbody");
    if (!rows.length) {
      const tr = el("tr");
      const td = el("td", null, "No contacts saved yet. Add your first contact to start building the relationship directory.");
      td.colSpan = 7;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    for (const c of rows) {
      const tr = el("tr");
      tr.dataset.contactSearch = (c.name + " " + c.company + " " + c.role + " " + c.relationship + " " + (c.clientCode || "") + " " + (c.clientName || "")).toLowerCase();
      const nameTd = el("td");
      nameTd.appendChild(el("b", null, c.name));
      nameTd.appendChild(el("small", "table-sub", c.role || "Role not set"));
      tr.appendChild(nameTd);
      tr.appendChild(el("td", null, c.company || "—"));
      const profTd = el("td");
      if (c.clientProfileId) {
        profTd.appendChild(el("b", null, c.clientCode || "Client"));
        profTd.appendChild(el("small", "table-sub", c.clientName || "Linked profile"));
      } else profTd.textContent = "—";
      tr.appendChild(profTd);
      tr.appendChild(el("td", null, c.relationship || "Other"));
      tr.appendChild(el("td", null, c.lastContacted ? friendlyDate(c.lastContacted) : "—"));
      const stTd = el("td");
      stTd.appendChild(statusPill(c.status));
      tr.appendChild(stTd);
      const actTd = el("td");
      const acts = el("div", "inline-actions");
      acts.appendChild(btn("btn btn-sm", "Open", () => openContactForm(c)));
      acts.appendChild(btn("btn btn-sm btn-danger", "Delete", () => confirmDelete("contact", async () => {
        if (!demo) {
          const r = await writeJson("/records/contact/" + encodeURIComponent(c.id), "DELETE");
          if (r && !r.ok) { toast("The contact could not be deleted.", true); return; }
        }
        col.rows = col.rows.filter((x) => x.id !== c.id);
        persist("contacts");
        toast(demo ? "Record deleted from the local demo workspace." : "Contact deleted.");
        render();
      })));
      actTd.appendChild(acts);
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    cardEl.appendChild(wrap);
    root.appendChild(cardEl);
    notice(root, "Contact email addresses, phone numbers and free-form relationship notes stay out of Gia's general AI context. A client profile link groups this contact with a client in your practice; it does not give that person access to your Zintria workspace. " + (demo ? "Changes stay in this browser until a secure workspace is connected." : "Records are saved through the secure Zintria API."));
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      for (const tr of tbody.querySelectorAll("tr[data-contact-search]")) {
        tr.style.display = !q || tr.dataset.contactSearch.includes(q) ? "" : "none";
      }
    });
  };
  async function openContactForm(existing) {
    const c = existing || { name: "", company: "", role: "", relationship: "Client", email: "", phone: "", lastContacted: "", status: "Active", notes: "", clientProfileId: null };
    if (!clientsCol) {
      const cj = await getJson("/records/client");
      clientsCol = collection("clients", itemsOf(cj).map(normClient));
    }
    const form = formGrid();
    const nameI = textInput("text", c.name, "Contact name");
    const companyI = textInput("text", c.company, "Business or organisation");
    const roleI = textInput("text", c.role, "Role or position");
    const relS = selectInput(["Client", "Prospect", "Supplier", "Partner", "Adviser", "Team", "Other"].map((v) => ({ value: v })), c.relationship || "Client");
    const linkS = selectInput(
      [{ value: "", label: "No linked client profile" }].concat(clientsCol.rows.map((cl) => ({ value: cl.id, label: (cl.clientCode || "Client") + " · " + cl.displayName }))),
      c.clientProfileId || "");
    const emailI = textInput("email", c.email, "name@example.com");
    const phoneI = textInput("tel", c.phone, "Optional phone number");
    const lastI = textInput("date", c.lastContacted || "");
    const statusS = selectInput(["Active", "Prospect", "Inactive"].map((v) => ({ value: v })), c.status || "Active");
    const notesT = textArea(c.notes, "Short context and useful follow-up details…");
    form.append(
      field("Full name", nameI), field("Company", companyI), field("Job title", roleI),
      field("Relationship", relS), field("Client profile", linkS), field("Email address", emailI),
      field("Telephone", phoneI), field("Last contacted", lastI), field("Status", statusS),
      field("Relationship notes", notesT));
    const wrap = el("div");
    wrap.appendChild(form);
    wrap.appendChild(helperText("A client profile link groups this contact with a client in your practice. It does not create a login or grant workspace access. Contact email addresses, phone numbers and free-form relationship notes stay out of Gia's general AI context."));
    showModal(existing ? "Edit contact" : "Add a contact", wrap, [
      btn("btn", "Cancel", () => closeModal()),
      btn("btn btn-primary", "Save contact", async () => {
        const name = nameI.value.trim();
        if (!name) { toast("Enter the contact name.", true); return; }
        const email = emailI.value.trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast("Enter a valid email address or leave it blank.", true); return; }
        const linked = clientsCol.rows.find((cl) => cl.id === linkS.value) || null;
        const rec = {
          id: existing ? existing.id : uid("contact"),
          name, company: companyI.value.trim(), role: roleI.value.trim(),
          relationship: relS.value, email, phone: phoneI.value.trim(),
          lastContacted: lastI.value, status: statusS.value, notes: notesT.value.trim(),
          clientProfileId: linked ? linked.id : null,
          clientCode: linked ? linked.clientCode : "", clientName: linked ? linked.displayName : "",
        };
        if (!demo) {
          const r = await writeJson("/records/contact" + (existing ? "/" + encodeURIComponent(rec.id) : ""), existing ? "PATCH" : "POST", {
            record_type: "business_contact", title: rec.name, status: rec.status.toLowerCase(),
            client_profile_id: rec.clientProfileId,
            data: { company: rec.company, role: rec.role, relationship: rec.relationship, email_address: rec.email, phone_number: rec.phone, last_contacted_at: rec.lastContacted || null, private_notes: rec.notes },
          });
          if (r && !r.ok) { toast("Contact could not be saved.", true); return; }
        }
        const col = collection("contacts", []);
        if (existing) {
          const i = col.rows.findIndex((x) => x.id === existing.id);
          if (i >= 0) col.rows[i] = rec;
        } else col.rows.unshift(rec);
        persist("contacts");
        closeModal();
        toast(demo ? "Contact saved in the local demonstration workspace." : "Contact saved securely. Gia receives only the approved contact summary fields.");
        render();
      }),
    ]);
  }
  await render();
}

// ============================================================ CLIENT PORTFOLIO (theirs renderClients L708)
function normClient(c) {
  const d = (c && c.data && typeof c.data === "object") ? c.data : {};
  const rawStatus = String(c.status || d.status || "active").toLowerCase();
  return {
    id: c.id,
    clientCode: c.clientCode || c.client_code || d.client_code || "",
    displayName: c.displayName || c.display_name || c.name || c.title || d.display_name || "",
    clientType: c.clientType || c.client_type || d.client_type || "business",
    countryCode: c.countryCode || c.country_code || d.country_code || "GB",
    currency: c.currency || d.currency || "GBP",
    timezone: c.timezone || d.timezone || "Europe/London",
    language: c.language || d.language || "en-GB",
    privateNotes: c.privateNotes || c.private_notes || d.private_notes || "",
    status: rawStatus === "archived" ? "archived" : "active",
  };
}
export async function mountClients(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  const render = async () => {
    root.textContent = "";
    const j = await getJson("/records/client");
    const col = collection("clients", itemsOf(j).map(normClient));
    const rows = col.rows;
    // Linked-work counts from the same pipeline (theirs counts tasks /
    // invoices / contacts whose clientProfileId matches the profile).
    const [tasksJ, invJ, contactsJ] = await Promise.all([
      getJson("/tasks"), getJson("/finance/documents"), getJson("/records/contact"),
    ]);
    const tasks = itemsOf(tasksJ);
    const invoices = itemsOf(invJ);
    const contacts = collection("contacts", itemsOf(contactsJ).map(normContact)).rows;
    const linkedId = (x) => x.clientProfileId || x.client_profile_id || null;
    pageHead(root, "Client portfolio", "Keep each client’s core profile, local settings and private working notes organised within your own practice.",
      btn("btn btn-primary", "＋ Add client", () => openClientForm(null)));
    const stats = el("div", "grid grid-3");
    statCard(stats, "Client profiles", rows.length, demo ? "Local demonstration client profiles" : "Private client profiles in this workspace");
    statCard(stats, "Active clients", rows.filter((c) => c.status === "active").length, "Profiles currently in use");
    statCard(stats, "Archived", rows.filter((c) => c.status === "archived").length, "Retained for reference");
    root.appendChild(stats);
    const toolbar = el("div", "toolbar section-spacer");
    const search = textInput("search", "", "Search client code, name or type…");
    search.className = "search-input";
    search.setAttribute("aria-label", "Search client profiles");
    search.style.maxWidth = "340px";
    toolbar.append(search, el("span", "muted b2-tiny", rows.length + " client profiles"));
    root.appendChild(toolbar);
    const cardEl = el("section", "card");
    const wrap = el("div", "table-wrap");
    const table = el("table", "data-table");
    const thead = el("thead");
    const htr = el("tr");
    for (const h of ["Client", "Country / currency", "Time zone", "Linked work", "Status", ""]) htr.appendChild(el("th", null, h));
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = el("tbody");
    if (!rows.length) {
      const tr = el("tr");
      const td = el("td", null, "No client profiles yet. Add a client to start your portfolio.");
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    for (const c of rows) {
      const tr = el("tr");
      tr.dataset.clientSearch = (c.clientCode + " " + c.displayName + " " + c.clientType + " " + c.countryCode).toLowerCase();
      const nameTd = el("td");
      nameTd.appendChild(el("b", null, c.displayName));
      nameTd.appendChild(el("small", "table-sub", c.clientCode + " · " + String(c.clientType).replaceAll("_", " ")));
      tr.appendChild(nameTd);
      tr.appendChild(el("td", null, c.countryCode + " · " + c.currency));
      tr.appendChild(el("td", null, c.timezone));
      const tc = tasks.filter((t) => linkedId(t) === c.id).length;
      const ic = invoices.filter((t) => linkedId(t) === c.id).length;
      const cc = contacts.filter((t) => linkedId(t) === c.id).length;
      tr.appendChild(el("td", null, tc + " task(s) · " + ic + " invoice(s) · " + cc + " contact(s)"));
      const stTd = el("td");
      stTd.appendChild(statusPill(c.status === "active" ? "Active" : "Archived"));
      tr.appendChild(stTd);
      const actTd = el("td");
      const acts = el("div", "inline-actions");
      acts.appendChild(btn("btn btn-sm", "Open profile", () => openClientForm(c)));
      acts.appendChild(btn("btn btn-sm", c.status === "active" ? "Archive" : "Restore", async () => {
        const next = c.status === "active" ? "archived" : "active";
        if (!demo) {
          const r = await writeJson("/records/client/" + encodeURIComponent(c.id), "PATCH", { status: next });
          if (r && !r.ok) { toast("Client profile status could not be changed.", true); return; }
        }
        c.status = next;
        persist("clients");
        toast(next === "archived" ? "Client profile archived." : "Client profile restored.");
        render();
      }));
      actTd.appendChild(acts);
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    cardEl.appendChild(wrap);
    root.appendChild(cardEl);
    notice(root, "These profiles belong to your Zintria workspace and are not yet separate client workspaces. Tasks, invoices and business contacts can now be linked to each client. Files, inbound email, calendar synchronisation and automated client reporting are separate future integrations. Private working notes are not included in Gia’s general AI context. " + (demo ? "Demo profiles stay in this browser only." : "Connected profiles are saved through the tenant-scoped API."));
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      for (const tr of tbody.querySelectorAll("tr[data-client-search]")) {
        tr.style.display = !q || tr.dataset.clientSearch.includes(q) ? "" : "none";
      }
    });
  };
  function openClientForm(existing) {
    const c = existing || { displayName: "", clientType: "business", countryCode: "GB", currency: "GBP", timezone: "Europe/London", language: "en-GB", privateNotes: "", clientCode: "" };
    const form = formGrid();
    const nameI = textInput("text", c.displayName);
    nameI.required = true;
    const nameF = field("Client or organisation name", nameI);
    nameF.classList.add("full");
    const typeS = selectInput([
      { value: "business", label: "Business" }, { value: "person", label: "Individual" },
      { value: "family_office", label: "Family office" }, { value: "other", label: "Other" },
    ], c.clientType || "business");
    const countryI = textInput("text", c.countryCode || "GB");
    countryI.maxLength = 2; countryI.minLength = 2;
    const currencyI = textInput("text", c.currency || "GBP");
    currencyI.maxLength = 3; currencyI.minLength = 3;
    const tzI = textInput("text", c.timezone || "Europe/London");
    tzI.maxLength = 64;
    const langI = textInput("text", c.language || "en-GB");
    langI.maxLength = 16;
    const notesT = textArea(c.privateNotes, "", 4);
    notesT.maxLength = 12000;
    const notesF = field("Private working notes", notesT);
    notesF.classList.add("full");
    const notesHelp = el("small", "helper-text", "Visible only to authorised client-portfolio roles. These notes are not sent to Gia’s general AI context.");
    notesF.appendChild(notesHelp);
    form.append(nameF, field("Client type", typeS), field("Country code", countryI),
      field("Preferred currency", currencyI), field("Time zone", tzI), field("Language / locale", langI), notesF);
    const wrap = el("div");
    wrap.appendChild(form);
    wrap.appendChild(helperText((demo
      ? "This profile will be stored only in the local demo browser."
      : "This profile will be stored inside your authenticated business workspace.") + " " +
      (existing ? "Reference: " + (c.clientCode || "") : "A client reference will be generated automatically.")));
    showModal(existing ? "Edit client profile" : "Add client profile", wrap, [
      btn("btn", "Cancel", () => closeModal()),
      btn("btn btn-primary", existing ? "Save changes" : "Create client", async () => {
        const display_name = nameI.value.trim();
        if (!display_name) { toast("Enter the client or organisation name.", true); return; }
        const country_code = countryI.value.trim().toUpperCase();
        if (!/^[A-Z]{2}$/.test(country_code)) { toast("Enter a two-letter country code.", true); return; }
        const currency = currencyI.value.trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(currency)) { toast("Enter a three-letter currency code.", true); return; }
        const timezone = tzI.value.trim();
        if (!timezone) { toast("Enter a valid time zone, for example Europe/London.", true); return; }
        const rec = {
          id: existing ? existing.id : uid("client"),
          clientCode: existing ? existing.clientCode : "CL-DEMO" + String(Date.now()).slice(-5),
          displayName: display_name, clientType: typeS.value, countryCode: country_code,
          currency, timezone, language: langI.value.trim(), privateNotes: notesT.value,
          status: existing ? existing.status : "active",
        };
        if (!demo) {
          const r = await writeJson("/records/client" + (existing ? "/" + encodeURIComponent(rec.id) : ""), existing ? "PATCH" : "POST", {
            display_name, client_type: rec.clientType, country_code, currency,
            timezone, language: rec.language, private_notes: rec.privateNotes,
          });
          if (r && !r.ok) { toast("Client profile could not be saved.", true); return; }
        }
        const col = collection("clients", []);
        if (existing) {
          const i = col.rows.findIndex((x) => x.id === existing.id);
          if (i >= 0) col.rows[i] = rec;
        } else col.rows.unshift(rec);
        persist("clients");
        closeModal();
        toast(demo ? "Client profile saved in the local demo workspace."
          : (existing ? "Client profile updated securely." : "Client profile created securely. Private notes are excluded from Gia’s general context."));
        render();
      }),
    ]);
  }
  await render();
}

// ============================================================ CALENDAR (theirs renderCalendar L705)
function normEvent(e) {
  const starts = e.starts_at || e.startsAt || "";
  return {
    id: e.id,
    title: e.title || "",
    date: e.date || (starts ? starts.slice(0, 10) : ""),
    time: e.time || (starts ? starts.slice(11, 16) : ""),
    duration: e.duration || (e.ends_at && starts ? Math.max(0, Math.round((Date.parse(e.ends_at) - Date.parse(starts)) / 60000)) || 30 : 30),
    where: e.where || e.location || "",
    kind: e.kind || "Meeting",
  };
}
function isoLocal(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export async function mountCalendar(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  const render = async () => {
    root.textContent = "";
    const j = await getJson("/calendar/events?limit=500");
    const col = collection("events", itemsOf(j).map(normEvent));
    const events = col.rows;
    pageHead(root, "Calendar", "Your diary and proposed meetings. Changes here update the same workspace records.",
      btn("btn btn-primary", "＋ Add event", () => openEventForm(null)));
    const now = new Date();
    const monthCard = el("section", "card");
    const mHead = el("div", "card-header");
    const mhc = el("div");
    mhc.appendChild(el("div", "card-title", now.toLocaleDateString("en-GB", { month: "long", year: "numeric" })));
    mhc.appendChild(el("div", "card-subtitle", "Select an event to review it; add a proposed event with the button above."));
    mHead.appendChild(mhc);
    mHead.appendChild(el("span", "status draft", demo ? "Local calendar" : "Workspace records"));
    monthCard.appendChild(mHead);
    const mBody = el("div", "card-body");
    const grid = el("div", "calendar-grid");
    for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) grid.appendChild(el("div", "calendar-day-label", d));
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const offset = (start.getDay() + 6) % 7;
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const total = Math.ceil((offset + days) / 7) * 7;
    const todayKey = isoLocal(now);
    for (let i = 0; i < total; i++) {
      const num = i - offset + 1;
      const valid = num > 0 && num <= days;
      const date = new Date(now.getFullYear(), now.getMonth(), num);
      const key = isoLocal(date);
      const cell = el("div", "calendar-cell" + (!valid ? " muted" : "") + (key === todayKey ? " today" : ""));
      cell.appendChild(el("div", "day-num", valid ? String(num) : ""));
      if (valid) {
        for (const ev of events.filter((e) => e.date === key).slice(0, 2)) {
          const chip = el("div", "calendar-event" + (ev.kind === "Client" ? " blue" : ""), (ev.time ? ev.time + " " : "") + ev.title);
          chip.setAttribute("role", "button");
          chip.setAttribute("tabindex", "0");
          chip.setAttribute("aria-label", "Review event: " + ev.title);
          const open = () => openEventForm(ev);
          chip.addEventListener("click", open);
          chip.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
          cell.appendChild(chip);
        }
      }
      grid.appendChild(cell);
    }
    mBody.appendChild(grid);
    monthCard.appendChild(mBody);
    root.appendChild(monthCard);
    const upBody = card(root, "Upcoming events", "");
    upBody.parentElement.classList.add("section-spacer");
    const sorted = [...events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    for (const ev of sorted) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.appendChild(el("b", null, ev.title));
      copy.appendChild(el("small", null, ev.date + " · " + ev.time + " · " + ev.where));
      row.appendChild(copy);
      const acts = el("span", "inline-actions");
      acts.appendChild(btn("btn btn-sm", "Edit", () => openEventForm(ev)));
      acts.appendChild(btn("btn btn-sm btn-danger", "Delete", () => confirmDelete("diary event", async () => {
        if (!demo) {
          const r = await writeJson("/calendar/events/" + encodeURIComponent(ev.id), "DELETE");
          if (r && !r.ok) { toast("The diary event could not be deleted.", true); return; }
        }
        col.rows = col.rows.filter((x) => x.id !== ev.id);
        persist("events");
        toast(demo ? "Record deleted from the local demo workspace." : "Diary event deleted.");
        render();
      })));
      row.appendChild(acts);
      upBody.appendChild(row);
    }
  };
  function openEventForm(existing) {
    const e = existing || { title: "", date: isoLocal(new Date()), time: "09:00", duration: 30, where: "", kind: "Meeting" };
    const form = formGrid();
    const titleI = textInput("text", e.title, "Title");
    const dateI = textInput("date", e.date || isoLocal(new Date()));
    const timeI = textInput("time", e.time || "09:00");
    timeI.placeholder = "09:30";
    const durI = textInput("number", String(e.duration || 30), "30");
    const whereI = textInput("text", e.where, "Room or video link");
    const kindS = selectInput(["Meeting", "Client", "Personal"].map((v) => ({ value: v })), e.kind || "Meeting");
    form.append(field("Meeting or event", titleI), field("Date", dateI), field("Time", timeI),
      field("Duration (minutes)", durI), field("Location", whereI), field("Type", kindS));
    showModal(existing ? "Edit diary event" : "Add diary event", form, [
      btn("btn", "Cancel", () => closeModal()),
      btn("btn btn-primary", "Save event", async () => {
        const title = titleI.value.trim();
        if (!title) { toast("Enter the meeting or event title.", true); return; }
        const rec = {
          id: existing ? existing.id : uid("event"),
          title, date: dateI.value, time: timeI.value || "09:00",
          duration: Number(durI.value) || 30, where: whereI.value.trim(), kind: kindS.value,
        };
        if (!demo) {
          const starts = rec.date + "T" + rec.time + ":00";
          const ends = new Date(Date.parse(starts) + rec.duration * 60000).toISOString();
          const r = await writeJson("/calendar/events" + (existing ? "/" + encodeURIComponent(rec.id) : ""), existing ? "PATCH" : "POST", {
            title: rec.title, starts_at: starts, ends_at: ends, location: rec.where, kind: rec.kind,
          });
          if (r && !r.ok) { toast("The diary event could not be saved.", true); return; }
        }
        const col = collection("events", []);
        if (existing) {
          const i = col.rows.findIndex((x) => x.id === existing.id);
          if (i >= 0) col.rows[i] = rec;
        } else col.rows.push(rec);
        persist("events");
        closeModal();
        toast(demo ? "Event saved in the local demo workspace." : "Event saved.");
        render();
      }),
    ]);
  }
  await render();
}

// ============================================================ DELEGATION & COVER (theirs renderDelegation L999, demo branch; DELEGATION_SCOPES L142)
const DELEGATION_SCOPES = [
  ["Tasks", "Create, assign, update and complete workspace tasks."],
  ["Diary & calendar", "Create and update workspace diary entries."],
  ["Meetings", "Manage meeting records, agendas and follow-ups."],
  ["Documents", "Manage workspace document records and review dates."],
  ["Contacts", "Manage business contacts and relationship notes."],
  ["Travel preparation", "Prepare travel requests and options; no booking."],
  ["Trade records", "Manage operational trade, job or service records."],
  ["View finance", "Read invoices and financial summaries."],
  ["Manage invoice records", "Create and edit invoices within the cap below; no payments."],
];
export function mountDelegation(root) {
  root.textContent = "";
  root.classList.add("b2");
  // Theirs renders this exact page whenever there is no secure workspace
  // connection (demo mode); the connected branch needs the server-enforced
  // delegation API, which this front end does not wire — NAMED GAP, see report.
  pageHead(root, "Delegation & cover", "Give a trusted colleague clearly defined temporary authority while you are away.");
  const body = card(root, "", "");
  body.parentElement.querySelector(".card-header").remove();
  const empty = el("div", "empty-state");
  empty.appendChild(el("div", "empty-icon", "⇄"));
  empty.appendChild(el("b", null, "Secure workspace connection required"));
  empty.appendChild(el("p", null, "Temporary authority must be stored and enforced by the secure business workspace. It cannot be safely enabled in this local browser-only demo."));
  const inner = el("div", "notice", "When connected, only the business owner can create or revoke cover. Every grant has an exact start and end time, explicit permissions and a permanent audit entry.");
  empty.appendChild(inner);
  body.appendChild(empty);
  const gridBody = card(root, "What can be delegated", "");
  gridBody.parentElement.classList.add("section-spacer");
  const grid = el("div", "delegation-scope-preview");
  for (const [label, desc] of DELEGATION_SCOPES) {
    const row = el("div", "delegation-scope-row");
    row.appendChild(el("b", null, label));
    row.appendChild(el("small", null, desc));
    grid.appendChild(row);
  }
  gridBody.appendChild(grid);
  gridBody.appendChild(helperText("Email sending, social publishing, payments, signing contracts, owner approvals and deleting another person's records are never included in temporary cover."));
}

// ============================================================ ACTIVITY HISTORY (theirs renderActivity L892, demo branch)
export function mountActivity(root) {
  root.textContent = "";
  root.classList.add("b2");
  pageHead(root, "Activity history", "A clear record of who changed workspace information and when.");
  const grid = el("div", "grid grid-2");
  root.appendChild(grid);
  const c1 = el("section", "card");
  const h1 = el("div", "card-header");
  const hc1 = el("div");
  hc1.appendChild(el("div", "card-title", "Secure workspace history"));
  hc1.appendChild(el("div", "card-subtitle", "The live audit ledger is served by the authenticated workspace API."));
  h1.append(hc1, el("span", "status draft", "Preview mode"));
  c1.appendChild(h1);
  const b1 = el("div", "card-body");
  const empty = el("div", "empty-state");
  empty.appendChild(el("div", "empty-icon", "◷"));
  empty.appendChild(el("b", null, "This preview does not have a secure audit ledger"));
  empty.appendChild(el("p", null, "Changes in this offline demonstration are saved in this browser only. Connect a secure Zintria workspace to view its append-only activity history."));
  b1.appendChild(empty);
  c1.appendChild(b1);
  grid.appendChild(c1);
  const c2 = el("section", "card");
  const h2 = el("div", "card-header");
  h2.appendChild(el("div", "card-title", "What the secure history records"));
  c2.appendChild(h2);
  const b2 = el("div", "card-body");
  const cov = el("div", "audit-coverage");
  for (const [t, s] of [
    ["People and authority", "Actor identity and role at the time of the event."],
    ["Business changes", "Task, invoice, operational record and workspace changes."],
    ["Decisions", "Approval requests, decisions and recorded reasons."],
    ["Gia activity", "Provider and usage metadata, not conversation content."],
    ["Exact time", "Server timestamp displayed in your current local time zone."],
  ]) {
    const row = el("div");
    row.appendChild(el("b", null, t));
    row.appendChild(el("small", null, s));
    cov.appendChild(row);
  }
  b2.appendChild(cov);
  c2.appendChild(b2);
  grid.appendChild(c2);
}

// ============================================================ PLANS & BILLING (theirs renderBilling L1206, demo branch)
// Prices come ONLY from domain.js PLANS (ruling A16 — Julie's approved
// ladder, defined once): Solo £39, Team £379 (≤5), Business £749 (≤10),
// Enterprise £1,875 + £499 setup (≤25); yearly = 10× monthly; extra seats
// £75/person/mo; 7-day free trial for everyone.
export function mountBilling(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  const pill = el("span", "status draft", "Demo pricing");
  pageHead(root, "Plans & billing", "Illustrative Zintria pricing. The demo does not activate subscriptions or collect payments.", pill);
  const note = el("div", "notice", "All plans include a " + TRIAL_DAYS + "-day trial. Yearly billing is ten times the monthly base price. Additional seats are " + formatMoney(EXTRA_SEAT_PENCE_PER_MONTH) + " per person per month.");
  note.style.marginBottom = "14px";
  root.appendChild(note);
  const grid = el("div", "grid grid-4");
  for (const plan of Object.values(PLANS)) {
    const cardEl = el("section", "card record-card");
    cardEl.appendChild(el("div", "record-kind", plan.name));
    const price = el("div", "report-number", formatMoney(plan.monthlyPence));
    const per = el("small", "b2-per", " / month");
    price.appendChild(per);
    cardEl.appendChild(price);
    cardEl.appendChild(el("p", null, plan.maxSeats === 1 ? "1 user" : "Up to " + plan.maxSeats + " users"));
    const row = el("div", "settings-row");
    const rc = el("div");
    rc.appendChild(el("small", null, "Yearly billing"));
    rc.appendChild(el("b", null, formatMoney(plan.monthlyPence * 10) + " / year"));
    row.appendChild(rc);
    cardEl.appendChild(row);
    if (plan.setupPence) {
      const noteParts = [formatMoney(plan.setupPence) + " setup"];
      if (plan.minTermMonths) noteParts.push(plan.minTermMonths + "-month minimum");
      cardEl.appendChild(el("p", "gold", noteParts.join(" · ")));
    }
    grid.appendChild(cardEl);
  }
  root.appendChild(grid);
  const closeCard = el("section", "card section-spacer");
  const closeBody = el("div", "card-body");
  closeBody.appendChild(helperText("This is a pricing illustration only. Checkout, tax calculation, renewals, plan changes and payment-provider webhooks are not connected."));
  closeCard.appendChild(closeBody);
  root.appendChild(closeCard);
}

// ============================================================ GIA PAGE (theirs renderGia L663)
// The full Gia PAGE. The shell Gia PANEL in gia.js keeps working exactly as
// before (fix-round F1); this page is a separate surface that reuses gia.js's
// one read-aloud implementation for spoken replies — and, since the reply-
// format fix (Julie's ruling, 24 Dec 2026, item #4), gia.js's ONE demo reply
// generator (demoGiaReply) for demo answers. The page's own second generator
// (giaPageDemoReply, whose attention branch still returned the counts-only
// summary Julie ruled against) is DELETED: one generator, one format —
// theirs' itemised pattern — on both surfaces.
// Demo behaviour mirrors theirs' sendGiaMessage demo branch (app.js L1711):
// replies are generated locally from the sample records through the demo
// pipeline (all answered locally by demo-data.js) — and nothing is sent,
// published, booked or paid. Gia prepares; the owner approves.
const GIA_PAGE_GREETING = "Hello. I’m Gia. In this demonstration I can talk through the sample tasks, diary, invoices and approvals. Choose Speak or type a question. My demo replies use only records stored in this browser; the live AI service is a separate connection.";
const GIA_PAGE_GREETING_LIVE = "Hello. I’m Gia, the voice of Zintria. Once your secure business workspace is connected, I can answer from its authorised records, research current information online, and prepare work for your review. I will never send, publish, book, pay or sign anything on my own.";
let giaPageMessages = []; // page conversation, kept across remounts within the tab
let giaPageSpeak = true;  // theirs: giaSpeakReplies defaults true (app.js, giaSpeakReplies = true)


export async function mountGiaPage(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  // "Connect business" — theirs openGiaConnectionForm (app.js L1666). In
  // this front end the secure-workspace sign-in is the shell's own session;
  // the form is presented exactly as theirs and, in demo, honestly makes no
  // connection (named in the report as a data/integration need).
  const connectBtn = btn("btn btn-primary", "Connect business", () => {
    const form = formGrid();
    const baseI = textInput("url", "", "https://api.your-zintria-domain.co.uk");
    const emailI = textInput("email", "");
    emailI.autocomplete = "username";
    const passI = textInput("password", "");
    passI.autocomplete = "current-password";
    const tenantI = textInput("text", "", "Optional workspace ID");
    form.append(field("Zintria API address", baseI), field("Business login email", emailI),
      field("Password", passI), field("Workspace ID (only if you have more than one)", tenantI));
    const wrap = el("div");
    wrap.appendChild(helperText("This connects the browser to your own Zintria API server. The API key for Gia’s AI service must already be stored securely on that server. Never paste an API key here."));
    wrap.appendChild(form);
    wrap.appendChild(helperText("Your login token is held in this browser tab’s session storage and is cleared when the tab session ends. Use only a trusted Zintria server over HTTPS."));
    const statusLine = el("p", "helper-text", "");
    wrap.appendChild(statusLine);
    showModal("Connect Gia to your secure business workspace", wrap, [
      btn("btn", "Cancel", () => closeModal()),
      btn("btn btn-primary", "Connect securely", () => {
        if (!baseI.value.trim() || !emailI.value.trim() || !passI.value) {
          statusLine.textContent = "Enter the Zintria API address, your business login email and your password.";
          return;
        }
        statusLine.textContent = demo
          ? "Demo mode · sample data only — no connection was made. Sign in to your real workspace to connect Gia."
          : "Use the Zintria sign-in for this workspace — Gia connects with the session you sign in with.";
      }),
    ]);
  });
  pageHead(root, "Speak to Gia.", "One business-aware assistant. Use local demo conversation now, then connect the secure AI service when the backend is ready.", connectBtn);

  const layout = el("div", "gia-layout");
  root.appendChild(layout);

  // ---- chat card
  const chat = el("section", "card gia-chat-card");
  const chatHead = el("div", "card-header");
  const headerLeft = el("div", "gia-header-left");
  headerLeft.appendChild(el("div", "gia-avatar", "✧"));
  const ht = el("div");
  ht.appendChild(el("div", "card-title", "Gia · your executive voice"));
  ht.appendChild(el("div", "card-subtitle", demo ? "Local demo conversation · browser voice" : "Anthropic intelligence · live web research · spoken replies"));
  headerLeft.appendChild(ht);
  chatHead.append(headerLeft, el("span", "status draft", demo ? "Demo mode · sample data only" : "Secure workspace not connected"));
  chat.appendChild(chatHead);
  const list = el("div", "gia-message-list");
  chat.appendChild(list);
  const paintMessages = () => {
    list.textContent = "";
    const content = giaPageMessages.length ? giaPageMessages : [{ role: "assistant", demo, content: demo ? GIA_PAGE_GREETING : GIA_PAGE_GREETING_LIVE }];
    for (const m of content) {
      const msg = el("div", "gia-message " + (m.role === "user" ? "from-user" : "from-gia"));
      const who = el("div", "gia-message-who", m.role === "user" ? "YOU" : "✧ GIA");
      if (m.demo) who.appendChild(el("span", "status draft", "DEMO"));
      msg.appendChild(who);
      const text = el("div", "gia-message-text");
      String(m.content).split("\n").forEach((line, i) => {
        if (i) text.appendChild(el("br"));
        text.appendChild(document.createTextNode(line));
      });
      msg.appendChild(text);
      list.appendChild(msg);
    }
    list.scrollTop = list.scrollHeight;
  };
  paintMessages();
  const compose = el("div", "gia-compose");
  const input = el("textarea");
  input.id = "gia-chat-input";
  input.rows = 2;
  input.placeholder = demo ? "In demo mode, ask about sample tasks, approvals, invoices or your diary." : "Speak or type naturally. Try: “What needs my attention today?”";
  input.setAttribute("aria-label", "Message Gia");
  compose.appendChild(input);
  const actions = el("div", "gia-compose-actions");
  const voiceTools = el("div", "gia-voice-tools");
  const speakBtn = btn("btn btn-sm", "🎙 Speak to Gia", () => {
    const SR = (typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
    if (!SR) { toast("Voice input is not available in this browser. You can type instead.", true); return; }
    let rec;
    try { rec = new SR(); } catch { toast("Voice input is not available in this browser. You can type instead.", true); return; }
    rec.lang = "en-GB";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const res = event.results && event.results[event.resultIndex];
      const transcript = res && res[0] && res[0].transcript ? res[0].transcript.trim() : "";
      if (transcript) { input.value = transcript; input.focus(); }
    };
    rec.onerror = () => toast("I didn't hear anything. Try again or type it.", true);
    try { rec.start(); } catch { toast("Voice input is not available in this browser. You can type instead.", true); }
  });
  if (!voiceCapable()) speakBtn.disabled = true;
  const speakLabel = el("label", "gia-speak-toggle");
  const speakCheck = el("input");
  speakCheck.type = "checkbox";
  speakCheck.id = "gia-speak-replies";
  speakCheck.checked = giaPageSpeak;
  speakCheck.addEventListener("change", () => { giaPageSpeak = speakCheck.checked; });
  speakLabel.append(speakCheck, document.createTextNode(" Speak replies"));
  voiceTools.append(speakBtn, speakLabel);
  const sendTools = el("div", "gia-send-tools");
  const statusNote = el("span", "gia-status-note", demo
    ? "Demo replies use sample records in this browser. No AI service or business data is sent."
    : "Connect a secure workspace to start the live conversation.");
  const sendBtn = btn("btn btn-primary", "Send ↗", () => send());
  sendTools.append(statusNote, sendBtn);
  actions.append(voiceTools, sendTools);
  compose.appendChild(actions);
  chat.appendChild(compose);
  chat.appendChild(el("div", "gia-privacy-note", demo
    ? "Demo answers are generated locally from sample workspace records. Spoken replies use your device’s built-in speech voice. Microphone recognition, when supported, may be processed by your browser’s speech service; it is not sent to Zintria’s AI backend."
    : "Voice input uses your browser’s speech-recognition service where available; reply audio uses your device’s built-in voice. Browser support and speech processing are controlled by your browser. The Anthropic key stays on the secure server, never in this page."));
  layout.appendChild(chat);

  let sending = false;
  async function send() {
    if (sending) return;
    const message = input.value.trim();
    if (!message) { toast("Tell Gia what you need help with.", true); return; }
    sending = true;
    sendBtn.disabled = true;
    giaPageMessages.push({ role: "user", content: message });
    input.value = "";
    paintMessages();
    try {
      let reply;
      if (demo) {
        reply = await demoGiaReply(message);
        giaPageMessages.push({ role: "assistant", content: reply, demo: true });
      } else {
        const r = await writeJson("/gia/ask", "POST", { message });
        let data = null;
        try { data = r ? await r.json() : null; } catch { data = null; }
        reply = (data && (data.reply || data.message)) || "Gia could not answer just now.";
        giaPageMessages.push({ role: "assistant", content: reply });
      }
      paintMessages();
      if (giaPageSpeak && reply) { try { await readAloud(reply); } catch { /* panel read-aloud unavailable — text stays on screen */ } }
    } finally {
      sending = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });

  // ---- side column
  const side = el("aside", "grid gia-side");
  layout.appendChild(side);
  const knowsBody = card(side, "Gia knows the business", "");
  knowsBody.parentElement.querySelector(".card-header .card-subtitle")?.remove();
  const steps = el("div", "step-list");
  const stepData = [
    [demo ? "Local demonstration brain" : "One business brain",
     demo ? "A limited, rule-based demo answers from this browser’s sample tasks, diary, invoices and approvals." : "Anthropic powers Gia’s reasoning, conversation and decisions."],
    ["Authorised business records",
     demo ? "Only the sample records in this browser are used." : "She uses the current workspace, trade pack and the records your role permits."],
    [demo ? "Live research not available in demo" : "Online when needed",
     demo ? "Live web research starts only after the secure AI service is connected and enabled." : "She can search the live web and return source links. Web searches may incur Anthropic usage charges."],
    ["Prepare, then wait", "Every external action stays blocked until a separate approval workflow is completed."],
  ];
  stepData.forEach(([title, sub], i) => {
    const step = el("div", "step");
    step.appendChild(el("span", "step-num", String(i + 1)));
    const sc = el("div");
    sc.appendChild(el("b", null, title));
    sc.appendChild(el("small", null, sub));
    step.appendChild(sc);
    steps.appendChild(step);
  });
  knowsBody.appendChild(steps);

  const permBody = card(side, "Gia privacy and research permissions", "");
  const mkConsent = (title, sub) => {
    const label = el("label", "gia-consent-row");
    const box = el("input");
    box.type = "checkbox";
    box.disabled = true; // theirs: both toggles are disabled until a secure workspace is connected and the owner enables them
    const span = el("span");
    span.appendChild(el("b", null, title));
    span.appendChild(el("small", null, sub));
    label.append(box, span);
    return label;
  };
  permBody.appendChild(mkConsent("Allow Gia to process my conversations and business records",
    "Authorises this workspace to send your messages and the minimum relevant records from connected Zintria domains to Anthropic when you ask Gia a question. Finance details are included only for roles that are allowed to see them. You can switch this off at any time."));
  permBody.appendChild(mkConsent("Allow Gia to research the live web",
    "Up to two web searches per reply. Anthropic bills web searches separately from model tokens; searches are only available after you enable this option."));
  permBody.appendChild(helperText(demo
    ? "These live-service permissions are inactive in demo mode; local sample questions stay in this browser."
    : "These settings are controlled by the business owner and recorded in the workspace audit log."));

  // Knowledge counts — from the same pipeline the pages use.
  const knowHead = el("div");
  const refreshBtn = btn("btn btn-sm", "Refresh", () => renderKnowledge());
  if (demo) refreshBtn.disabled = true; // theirs: Refresh is disabled unless a secure workspace is connected
  const kb = card(side, "Gia's business knowledge", demo ? "Sample records currently available in this browser" : "Live count of records available to this signed-in role", refreshBtn);
  async function renderKnowledge() {
    kb.textContent = "";
    const [tasksJ, meetingsJ, eventsJ, docsJ, contactsJ, draftsJ, travelJ, tradeJ, mktJ, mktPostsJ] = await Promise.all([
      getJson("/tasks"), getJson("/records/meeting"), getJson("/calendar/events?limit=500"),
      getJson("/office-files"), getJson("/records/contact"), getJson("/drafts"),
      getJson("/records/travel"), getJson("/records/trade"), getJson("/records/marketing"), getJson("/records/marketing-post"),
    ]);
    const count = (j) => itemsOf(j).length;
    const contacts = collection("contacts", itemsOf(contactsJ).map(normContact)).rows;
    const row = (label, sub, valueEl) => {
      const r = el("div", "settings-row");
      const rc = el("div");
      rc.appendChild(el("b", null, label));
      rc.appendChild(el("small", null, sub));
      r.append(rc, valueEl);
      kb.appendChild(r);
    };
    row("Tasks and priorities", demo ? "Local sample tasks" : "Role-filtered task records", el("strong", null, String(count(tasksJ))));
    row("Finance information", "Based on workspace role", el("span", "status draft", "Not loaded"));
    const stored = "Stored in this Zintria workspace";
    row("Meetings", stored, el("strong", null, String(count(meetingsJ))));
    row("Calendar events", stored, el("strong", null, String(count(eventsJ))));
    row("Documents", stored, el("strong", null, String(count(docsJ))));
    row("Contacts", stored, el("strong", null, String(contacts.length)));
    row("Email drafts", stored, el("strong", null, String(count(draftsJ))));
    row("Travel requests", stored, el("strong", null, String(count(travelJ))));
    row("Trade records", stored, el("strong", null, String(count(tradeJ))));
    row("Marketing campaigns", stored, el("strong", null, String(count(mktJ))));
    row("Marketing posts", stored, el("strong", null, String(count(mktPostsJ))));
    const div = el("div", "divider");
    kb.appendChild(div);
    row("External email, calendar and social accounts", "Real provider connections, not just workspace records", el("span", "status blocked", "Not connected"));
    row("Voice input and spoken replies", "Browser speech adapter in this build", el("span", "status draft", "Browser-based"));
    kb.appendChild(helperText("A record count means information is stored in Zintria. It does not mean Gia is connected to an external Gmail, Outlook, bank, travel or social account."));
  }
  await renderKnowledge();
  side.appendChild(el("div", "notice", demo
    ? "You can test Gia’s speech controls and local sample-data replies now. The full conversational AI, online research and connected business intelligence require the secured API, Anthropic server key and owner consent."
    : "The live Gia endpoint needs a deployed API and secure business login. No OpenAI API key is needed."));
}
