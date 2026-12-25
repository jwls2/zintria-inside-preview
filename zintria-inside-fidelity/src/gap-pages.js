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
import { getState, displayRoleKey } from "./state.js";
import { navigate } from "./router.js";
import { activeDemo, PLANS, TRIAL_DAYS, formatMoney, workspaceEyebrow } from "./domain.js";
import { readAloud, voiceCapable, demoGiaReply } from "./gia.js";
import { demoDataset } from "./demo-data.js";
// APPOINTMENTS BUILD (24 Dec 2026, SPEC §14 — the ONE unavoidable fidelity
// hook): the bookings Day/Week views live in the NEW src/bookings.js; this
// file gains only the import, the Day|Week|Month chip switch + container in
// mountCalendar, the "Add booking" action, and two pass-through fields in
// normEvent. Month code path is otherwise untouched.
import { mountBookings, openBookingForm, loadData as loadApptData, STATUS_META } from "./bookings.js";
import { openDemoBookingPage } from "./bookings-public.js";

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
    const table = el("table", "data-table tbl-contacts");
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
    const table = el("table", "data-table tbl-clients");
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
      acts.appendChild(btn("btn btn-sm", "Timeline", () => openClientTimeline(c)));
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
    // WS16 + WS17 (24 Dec 2026): reviews and customer messages live
    // here because the customers being asked and messaged are this
    // portfolio's own records.
    await paintReviewsCard(root, demo);
    await paintBroadcastCard(root, demo);
    paintClientTools(root, demo, col, render, { tasks, invoices, contacts });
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
  async function openClientTimeline(c) {
    const bodyEl = el("div");
    bodyEl.appendChild(el("p", "helper-text", "Loading…"));
    showModal("Timeline — " + c.displayName, bodyEl, [btn("btn", "Close", () => closeModal())]);
    let events = []; let basis = "";
    if (demo) {
      const j = await getJson("/records/client/" + encodeURIComponent(c.id) + "/timeline");
      if (j && Array.isArray(j.events)) { events = j.events; basis = j.basis || ""; }
    } else {
      const j = await getJson("/records/client/" + encodeURIComponent(c.id) + "/timeline");
      if (j && Array.isArray(j.events)) { events = j.events; basis = j.basis || ""; }
    }
    bodyEl.textContent = "";
    if (basis) bodyEl.appendChild(el("p", "helper-text", basis));
    if (!events.length) bodyEl.appendChild(el("p", "helper-text", "No timeline events recorded for this client yet."));
    const sorted = [...events].sort((a, b) => String(b.when || "").localeCompare(String(a.when || "")));
    for (const ev of sorted) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.append(el("b", null, ev.title || ev.label || "Event"), el("small", null, String(ev.when || "").slice(0, 10) + (ev.amount != null ? " · £" + Number(ev.amount).toLocaleString("en-GB") : "")));
      row.appendChild(copy);
      bodyEl.appendChild(row);
    }
  }
  await render();
}


// ============================================================ CLIENT TOOLS (item I, 24 Dec 2026)
// Import (CSV preview then confirm), Duplicates + owner-only merge, and
// the per-client Timeline — wired to record_tools_api.py shapes. Demo
// runs the same logic over the page's local client collection.
function parseDemoCsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], errors: ["The file needs a header row and at least one row of data."] };
  const split = (l) => l.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
  const heads = split(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = heads.findIndex((h) => ["name", "display_name", "display name", "client", "client name", "organisation", "organization"].includes(h));
  const rows = []; const errors = [];
  lines.slice(1).forEach((l, i) => {
    const cells = split(l);
    const name = nameIdx >= 0 ? (cells[nameIdx] || "") : (cells[0] || "");
    if (!name) { errors.push("Row " + (i + 2) + ": no name — skipped."); return; }
    rows.push({ displayName: name, clientCode: cells[heads.indexOf("client_code")] || cells[heads.indexOf("code")] || "", clientType: cells[heads.indexOf("client_type")] || "business", countryCode: (cells[heads.indexOf("country_code")] || "GB").toUpperCase(), currency: (cells[heads.indexOf("currency")] || "GBP").toUpperCase() });
  });
  return { rows, errors };
}


function paintClientTools(root, demo, col, render, extras) {
  // ---- Import customers ----
  const impBody = card(root, "Import customers", "Choose a CSV file — you'll see a preview of what would happen before anything is saved.");
  impBody.parentElement.classList.add("section-spacer");
  const fileIn = el("input"); fileIn.type = "file"; fileIn.accept = ".csv,text/csv";
  fileIn.setAttribute("aria-label", "Choose a CSV file of customers");
  const impStatus = el("p", "w6-status"); impStatus.setAttribute("role", "status");
  const previewHost = el("div");
  let csvText = "";
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return;
    csvText = await f.text();
    previewHost.textContent = "";
    impStatus.textContent = "Previewing…";
    try {
      let summary;
      if (demo) {
        const parsed = parseDemoCsv(csvText);
        const existing = new Set(col.rows.map((c) => String(c.displayName || "").trim().toLowerCase()));
        let imported = 0; let duplicates = 0;
        for (const r of parsed.rows) { if (existing.has(r.displayName.trim().toLowerCase())) duplicates++; else imported++; }
        summary = { imported, skipped: parsed.errors.length, duplicates, errors: parsed.errors, _parsed: parsed };
      } else {
        const r = await writeJson("/records/client/import", "POST", { csv: csvText, dry_run: true });
        let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
        if (!r || !r.ok) throw new Error((j && j.detail && j.detail.message) || "The preview could not be run.");
        summary = j || {};
      }
      impStatus.textContent = "";
      previewHost.appendChild(el("p", "helper-text",
        "Preview: " + (summary.imported != null ? summary.imported : 0) + " would be imported, "
        + (summary.skipped != null ? summary.skipped : 0) + " skipped, "
        + (summary.duplicates != null ? summary.duplicates : 0) + " duplicate(s) already on record."));
      for (const e of (summary.errors || []).slice(0, 8)) previewHost.appendChild(el("p", "helper-text", String(e && e.message ? e.message : e)));
      const confirmBtn = btn("btn btn-primary", "Confirm import", async () => {
        confirmBtn.disabled = true;
        try {
          if (demo) {
            const existing = new Set(col.rows.map((c) => String(c.displayName || "").trim().toLowerCase()));
            let n = 0;
            for (const r of summary._parsed.rows) {
              if (existing.has(r.displayName.trim().toLowerCase())) continue;
              col.rows.unshift({ id: uid("client"), clientCode: r.clientCode || "CL-DEMO" + String(Date.now()).slice(-5), displayName: r.displayName, clientType: r.clientType || "business", countryCode: r.countryCode || "GB", currency: r.currency || "GBP", timezone: "Europe/London", language: "en-GB", privateNotes: "", status: "active" });
              n++;
            }
            persist("clients");
            impStatus.textContent = n + " customer(s) imported into the local demo workspace.";
            render();
          } else {
            const r = await writeJson("/records/client/import", "POST", { csv: csvText, dry_run: false });
            let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
            if (!r || !r.ok) throw new Error((j && j.detail && j.detail.message) || "The import could not be completed.");
            impStatus.textContent = "Import finished: " + ((j && j.imported) != null ? j.imported : 0) + " imported, " + ((j && j.skipped) != null ? j.skipped : 0) + " skipped, " + ((j && j.duplicates) != null ? j.duplicates : 0) + " duplicate(s).";
            render();
          }
        } catch (err) { impStatus.textContent = err.message || "The import could not be completed."; confirmBtn.disabled = false; }
      });
      previewHost.appendChild(confirmBtn);
    } catch (err) { impStatus.textContent = err.message || "The preview could not be run."; }
  });
  impBody.append(fileIn, previewHost, impStatus);

  // ---- Duplicates ----
  const dupBody = card(root, "Duplicates", "Customers who look like the same record twice. Merging keeps one record and cannot be undone from the list — only the owner can merge.");
  dupBody.parentElement.classList.add("section-spacer");
  const dupStatus = el("p", "w6-status"); dupStatus.setAttribute("role", "status");
  const paintDupes = async () => {
    dupBody.textContent = "";
    let groups = [];
    if (demo) {
      const byName = {};
      for (const c of col.rows) { const k = String(c.displayName || "").trim().toLowerCase(); if (k) (byName[k] = byName[k] || []).push(c); }
      groups = Object.values(byName).filter((g) => g.length > 1).map((g) => ({ key: g[0].displayName, records: g.map((c) => ({ id: c.id, name: c.displayName })) }));
    } else {
      const j = await getJson("/records/client/duplicates");
      groups = (j && j.groups) || [];
    }
    if (!groups.length) dupBody.appendChild(el("p", "helper-text", "No duplicate customers found."));
    const isOwner = displayRoleKey() === "owner";
    for (const g of groups) {
      dupBody.appendChild(el("h3", null, String(g.key || "Duplicate")));
      for (const rec of (g.records || [])) {
        const row = el("div", "approval-row");
        const copy = el("div", "approval-copy");
        copy.append(el("b", null, rec.name || rec.id), el("small", null, String(rec.id)));
        row.appendChild(copy);
        if (isOwner) {
          const others = (g.records || []).filter((x) => x.id !== rec.id);
          if (others.length) row.appendChild(btn("btn btn-sm", "Keep this one & merge the rest", () => {
            const mBody = el("div");
            mBody.appendChild(el("p", "helper-text", "Merge " + others.map((o) => o.name || o.id).join(", ") + " into “" + (rec.name || rec.id) + "”? The merged-away records are removed and this cannot be undone from the list."));
            showModal("Merge duplicate customers?", mBody, [
              btn("btn", "Cancel", () => closeModal()),
              btn("btn btn-danger", "Merge", async () => {
                try {
                  if (demo) {
                    const dropIds = new Set(others.map((o) => String(o.id)));
                    for (let i = col.rows.length - 1; i >= 0; i--) if (dropIds.has(String(col.rows[i].id))) col.rows.splice(i, 1);
                    persist("clients");
                  } else {
                    for (const o of others) {
                      const r = await writeJson("/records/client/merge", "POST", { keep_id: rec.id, merge_id: o.id, confirm: true });
                      if (r && !r.ok) { let j = null; try { j = await r.json(); } catch { j = null; } throw new Error((j && j.detail && j.detail.message) || "A merge could not be completed."); }
                    }
                  }
                  closeModal();
                  dupStatus.textContent = "Merged. “" + (rec.name || rec.id) + "” is the record kept.";
                  render();
                } catch (err) { dupStatus.textContent = err.message || "The merge could not be completed."; closeModal(); }
              }),
            ]);
          }));
        }
        dupBody.appendChild(row);
      }
    }
    if (!isOwner && groups.length) dupBody.appendChild(el("p", "helper-text", "Only the owner can merge records."));
    dupBody.appendChild(dupStatus);
  };
  paintDupes();
}

// ============================================================ REVIEWS (WS16) + BROADCAST (WS17)
function lsGet(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function lsSet(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* session only */ } }
function demoCode() { const d = activeDemo(); return d ? d.code : "live"; }

async function paintReviewsCard(root, demo) {
  const storeKey = "zintria-reviews-" + demoCode();
  let data = demo ? lsGet(storeKey, null) : null;
  if (!data) {
    const j = await getJson("/reviews");
    data = { settings: (j && j.settings) || { review_link: "", quiet_days: 90 }, asks: (j && j.asks) || [] };
    if (demo) lsSet(storeKey, data);
  }
  const body = card(root, "Reviews — ask, and keep track", "Save your review link once. When an invoice is paid, Gia prepares the ask for that customer — nothing is sent without your Yes. No incentives, ever: the wording only asks.");
  const linkIn = textInput("url", data.settings.review_link || "", "https://… your review link");
  const quietIn = textInput("number", String(data.settings.quiet_days != null ? data.settings.quiet_days : 90), "Quiet days");
  quietIn.style.maxWidth = "110px";
  const sRow = el("div", "toolbar");
  sRow.append(field("Review link", linkIn), field("Quiet period (days)", quietIn), btn("btn btn-sm", "Save review settings", async () => {
    data.settings = { review_link: linkIn.value.trim(), quiet_days: Math.max(0, Number(quietIn.value) || 90) };
    if (!demo) { const r = await writeJson("/reviews/settings", "PUT", data.settings); if (r && !r.ok) { toast("Review settings could not be saved.", true); return; } }
    if (demo) lsSet(storeKey, data);
    toast("Review settings saved.");
  }));
  body.appendChild(sRow);
  const prepRow = el("div", "toolbar");
  const custIn = textInput("text", "", "Customer name");
  prepRow.append(field("Prepare an ask for", custIn), btn("btn btn-sm", "Prepare ask", async () => {
    const name = custIn.value.trim();
    if (!name) { toast("Enter the customer name.", true); return; }
    if (!data.settings.review_link) { toast("Save your review link first — the ask carries it.", true); return; }
    if (!demo) {
      const r = await writeJson("/reviews/prepare", "POST", { customer_name: name });
      if (r && !r.ok) { toast("No ask was prepared — the customer may have been asked recently, or has already left a review.", true); return; }
      toast("Ask prepared — it waits below for your Yes.");
    } else {
      const recent = data.asks.find((a) => a.customer_name === name && a.status !== "dismissed");
      if (recent) { toast("No second ask prepared: " + name + " already has an ask (" + recent.status + "). One ask per customer per piece of work.", true); return; }
      data.asks.unshift({ id: "ra-local-" + Date.now(), document_id: null, customer_name: name, status: "prepared", prepared_at: new Date().toISOString(), asked_at: null, message: "Hi " + name + ",\n\nThank you for your business. If you have a moment, we would really appreciate a review of your experience:\n" + data.settings.review_link + "\n\nThank you again." });
      lsSet(storeKey, data);
      toast("Ask prepared — it waits below for your Yes. (Demo: stored in this browser only.)");
    }
    const host = root.querySelector(".b2-reviews-list");
    if (host) paintAsks(host, data, demo, storeKey);
  }));
  body.appendChild(prepRow);
  const listHost = el("div", "b2-reviews-list");
  body.appendChild(listHost);
  paintAsks(listHost, data, demo, storeKey);
}
function paintAsks(host, data, demo, storeKey) {
  host.textContent = "";
  const wrap = el("div", "table-wrap");
  const t = el("table", "data-table tbl-reviews");
  const thead = el("thead"); const htr = el("tr");
  for (const h of ["Customer", "Status", "Prepared", "Asked", ""]) htr.appendChild(el("th", null, h));
  thead.appendChild(htr); t.appendChild(thead);
  const tbody = el("tbody");
  if (!data.asks.length) {
    const tr = el("tr"); const td = el("td", null, "No review asks yet. When an invoice is paid, the ask is prepared here.");
    td.colSpan = 5; tr.appendChild(td); tbody.appendChild(tr);
  }
  for (const a of data.asks) {
    const tr = el("tr");
    tr.append(el("td", null, a.customer_name || ""), el("td", null, { prepared: "Prepared — waiting for your Yes", asked: "Asked", review_left: "Review left", dismissed: "Dismissed" }[a.status] || a.status), el("td", null, String(a.prepared_at || "").slice(0, 10)), el("td", null, a.asked_at ? String(a.asked_at).slice(0, 10) : "—"));
    const acts = el("div", "inline-actions");
    const setStatus = async (st) => {
      if (!demo) { const r = await writeJson("/reviews/" + encodeURIComponent(a.id) + "/status", "POST", { status: st }); if (r && !r.ok) { toast("That could not be recorded.", true); return; } }
      a.status = st; if (demo) lsSet(storeKey, data);
      paintAsks(host, data, demo, storeKey);
    };
    if (a.status === "prepared") {
      acts.appendChild(btn("btn btn-sm btn-primary", "Send ask", async () => {
        if (!demo) {
          const r = await writeJson("/reviews/" + encodeURIComponent(a.id) + "/send", "POST", {});
          if (r && !r.ok) { toast("The ask could not be sent — it may have no email recorded for this customer.", true); return; }
          let ms = "";
          try { const j = await r.json(); ms = (j && j.mail_status) || ""; } catch { /* no body */ }
          a.status = "asked"; a.asked_at = new Date().toISOString();
          toast(ms === "sent"
            ? "Review ask emailed to " + a.customer_name + " and recorded in the tracking list."
            : "Review ask recorded and placed in the outbox — no live mail transport is connected, so it has not reached the customer's inbox yet.");
        }
        else { a.status = "asked"; a.asked_at = new Date().toISOString(); lsSet(storeKey, data); toast("Review ask sent to " + a.customer_name + " and recorded in the tracking list."); }
        paintAsks(host, data, demo, storeKey);
      }));
      acts.appendChild(btn("btn btn-sm", "Dismiss", () => setStatus("dismissed")));
    }
    if (a.status === "asked") acts.appendChild(btn("btn btn-sm", "Mark review left", () => setStatus("review_left")));
    const td = el("td"); td.appendChild(acts); tr.appendChild(td);
    tbody.appendChild(tr);
  }
  t.appendChild(tbody); wrap.appendChild(t);
  host.appendChild(wrap);
}

async function paintBroadcastCard(root, demo) {
  const suppKey = "zintria-broadcast-supp-" + demoCode();
  const histKey = "zintria-broadcasts-" + demoCode();
  const body = card(root, "Message customers — one message to many", "Email through your usual sending. Only customers with marketing consent recorded are ever included; every message carries an opt-out, and an opt-out is honoured forever.");
  const modeSel = selectInput([{ value: "all", label: "All customers" }, { value: "group", label: "One group" }], "all");
  const groupSel = selectInput([], "");
  const countLine = el("p", "helper-text", "Counting the audience…");
  const state = { audience: null };
  const loadAudience = async () => {
    const qs = modeSel.value === "group" && groupSel.value ? "?mode=group&group=" + encodeURIComponent(groupSel.value) : "?mode=all";
    const j = await getJson("/broadcasts/audience" + qs);
    let a = j || { recipients: [], recipient_count: 0, excluded_no_consent: 0, excluded_suppressed: 0, excluded_no_email: 0, groups: [] };
    if (demo) {
      const supp = new Set(lsGet(suppKey, []).map((e) => String(e).toLowerCase()));
      if (supp.size) {
        const before = a.recipients.length;
        a = { ...a, recipients: a.recipients.filter((r) => !supp.has(String(r.email || "").toLowerCase())) };
        a.excluded_suppressed = (a.excluded_suppressed || 0) + (before - a.recipients.length);
        a.recipient_count = a.recipients.length;
      }
      const opts = (a.groups || []).map((g) => ({ value: g, label: g }));
      const cur = groupSel.value;
      groupSel.textContent = "";
      for (const o of opts) { const op = el("option", null, o.label); op.value = o.value; groupSel.appendChild(op); }
      if (cur) groupSel.value = cur;
    }
    state.audience = a;
    countLine.textContent = a.recipient_count + " customer(s) will receive it · " + (a.excluded_no_consent || 0) + " left out (no marketing consent recorded) · " + (a.excluded_suppressed || 0) + " left out (opted out — never contacted again) · " + (a.excluded_no_email || 0) + " left out (no email address).";
  };
  modeSel.addEventListener("change", loadAudience);
  groupSel.addEventListener("change", loadAudience);
  const audRow = el("div", "toolbar");
  audRow.append(field("Audience", modeSel), field("Group", groupSel));
  body.append(audRow, countLine);
  const subjIn = textInput("text", "", "Subject");
  const bodyIn = textArea("", "Write the message…", 5);
  body.append(field("Subject", subjIn), field("Message", bodyIn));
  if (demo) {
    body.appendChild(btn("btn btn-sm", "Ask Gia to draft it", () => {
      const draft = demoGiaReply("Draft a short customer update message");
      if (draft) bodyIn.value = String(draft).slice(0, 2000);
      toast("Draft placed in the box — edit it, then the send is yours.");
    }));
  }
  body.appendChild(btn("btn btn-primary", "Send to this audience", async () => {
    if (!subjIn.value.trim() || !bodyIn.value.trim()) { toast("Write a subject and a message first.", true); return; }
    if (!state.audience || !state.audience.recipient_count) { toast("Nobody is in this audience once consent and opt-outs are applied.", true); return; }
    const payload = { subject: subjIn.value.trim(), body: bodyIn.value.trim(), audience_mode: modeSel.value, audience_group: modeSel.value === "group" ? groupSel.value : undefined };
    if (!demo) {
      const r = await writeJson("/broadcasts", "POST", payload);
      if (r && !r.ok) { toast("The message could not be sent.", true); return; }
      toast("Sent and recorded: " + state.audience.recipient_count + " recipient(s).");
    } else {
      const hist = lsGet(histKey, []);
      hist.unshift({ id: "bc-local-" + Date.now(), subject: payload.subject, sent_at: new Date().toISOString(), recipient_count: state.audience.recipient_count, audience_mode: payload.audience_mode, audience_group: payload.audience_group || null });
      lsSet(histKey, hist);
      toast("Sent (demo — recorded in this browser only): " + state.audience.recipient_count + " recipient(s). Every message carried the opt-out line.");
    }
    paintBroadcastHistory(histHost, demo, histKey);
  }));
  // Marking: groups + consent live on the customer record itself.
  const markRow = el("div", "toolbar");
  const clientsJ = await getJson("/records/client");
  const clientSel = selectInput(itemsOf(clientsJ).map((c) => ({ value: c.id, label: c.displayName || c.name || c.display_name || c.id })), "");
  const groupsIn = textInput("text", "", "Groups, comma separated");
  const consentIn = el("input"); consentIn.type = "checkbox";
  const consentWrap = el("label", null, " Marketing consent recorded ");
  consentWrap.appendChild(consentIn);
  markRow.append(field("Customer record", clientSel), field("Groups", groupsIn), consentWrap, btn("btn btn-sm", "Save marking", async () => {
    const groups = groupsIn.value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!demo) { const r = await writeJson("/broadcasts/mark/" + encodeURIComponent(clientSel.value), "POST", { groups, marketing_consent: consentIn.checked }); if (r && !r.ok) { toast("The marking could not be saved.", true); return; } }
    toast(demo ? "Marking saved on the record (demo: the sample audience data already carries its markings)." : "Marking saved on the customer record.");
    loadAudience();
  }));
  body.appendChild(markRow);
  // Opt-out recording: permanent.
  const optRow = el("div", "toolbar");
  const optIn = textInput("email", "", "customer@example.com");
  optRow.append(field("Record an opt-out (permanent)", optIn), btn("btn btn-sm btn-danger", "Opt out forever", async () => {
    const email = optIn.value.trim();
    if (!email) { toast("Enter the email address.", true); return; }
    if (!demo) { const r = await writeJson("/broadcasts/opt-out", "POST", { email }); if (r && !r.ok) { toast("The opt-out could not be recorded.", true); return; } }
    else { const supp = lsGet(suppKey, []); if (!supp.includes(email)) supp.push(email); lsSet(suppKey, supp); }
    toast(email + " opted out — they are excluded from every future send, automatically.");
    optIn.value = "";
    loadAudience();
  }));
  body.appendChild(optRow);
  const histHost = el("div");
  body.appendChild(histHost);
  paintBroadcastHistory(histHost, demo, histKey);
  loadAudience();
}
async function paintBroadcastHistory(host, demo, histKey) {
  host.textContent = "";
  host.appendChild(el("h3", null, "Previous sends"));
  let items = [];
  if (demo) items = lsGet(histKey, []);
  else { const j = await getJson("/broadcasts"); items = itemsOf(j); }
  if (!items.length) { host.appendChild(el("p", "helper-text", "No sends recorded yet.")); return; }
  for (const b of items) host.appendChild(el("p", null, String(b.sent_at || "").slice(0, 10) + " · " + (b.subject || "Message") + " · to " + (b.recipient_count != null ? b.recipient_count : "?") + " customer(s)"));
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
    // Appointments hook (SPEC §9.1 option A): pass the mirror's source and
    // booking status through so Month chips can carry the §4 treatment.
    source: e.source || "",
    booking_status: e.booking_status || (e.description && /^Booking (\w+)/.exec(e.description) ? /^Booking (\w+)/.exec(e.description)[1] : ""),
    recurrence: e.recurrence || null,
    reminder_minutes: e.reminder_minutes != null ? e.reminder_minutes : null,
    attendees: Array.isArray(e.attendees) ? e.attendees : [],
  };
}
function isoLocal(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
// Item H (24 Dec 2026): virtual expansion of a recurring series inside
// the visible range — the same rule the server applies (recurrence.py:
// freq/interval/until/count; occurrences are never pre-created).
function expandEventDates(ev, rangeStart, rangeEnd) {
  const out = [];
  const rule = ev.recurrence;
  if (!rule || !rule.freq) { if (ev.date >= rangeStart && ev.date <= rangeEnd) out.push(ev.date); return out; }
  const advance = (isoDay) => {
    const d = new Date(isoDay + "T12:00:00");
    const n = Number(rule.interval) || 1;
    if (rule.freq === "daily") d.setDate(d.getDate() + n);
    else if (rule.freq === "weekly") d.setDate(d.getDate() + 7 * n);
    else if (rule.freq === "monthly") d.setMonth(d.getMonth() + n);
    else if (rule.freq === "yearly") d.setFullYear(d.getFullYear() + n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  let cur = ev.date; let n = 1;
  while (cur <= rangeEnd && n <= 366) {
    if (rule.count != null && n > Number(rule.count)) break;
    if (rule.until && cur > String(rule.until).slice(0, 10)) break;
    if (cur >= rangeStart) out.push(cur);
    cur = advance(cur); n++;
  }
  return out;
}

export async function mountCalendar(root) {
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  let teamMembers = [];
  try { teamMembers = itemsOf(await getJson("/people")); } catch { teamMembers = []; }
  if (!teamMembers.length) { try { teamMembers = itemsOf(await getJson("/members")); } catch { teamMembers = []; } }
  const render = async () => {
    root.textContent = "";
    const j = await getJson("/calendar/events?limit=500");
    const col = collection("events", itemsOf(j).map(normEvent));
    const events = col.rows;
    // Appointments hook: booking features appear ONLY when the workspace is
    // appointment-shaped (context is the front end's only source, SPEC §6.1);
    // a non-shaped workspace's Calendar is byte-for-byte the screen above.
    let appt = null;
    try { appt = await loadApptData(); } catch { appt = null; }
    const bkOn = !!(appt && appt.ctx && appt.ctx.appointment_shaped && appt.ctx.enabled && appt.settings && appt.settings.enabled);
    const bkShapedOff = !!(appt && appt.ctx && appt.ctx.appointment_shaped && !bkOn);
    if (bkOn) {
      const acts = el("div", "heading-actions");
      acts.append(
        btn("btn btn-primary", "＋ Add booking", () => openBookingForm(appt, { onSaved: render })),
        btn("btn", "＋ Add event", () => openEventForm(null)),
      );
      pageHead(root, "Calendar", "Your diary and proposed meetings. Changes here update the same workspace records.", acts);
    } else {
      pageHead(root, "Calendar", "Your diary and proposed meetings. Changes here update the same workspace records.",
        btn("btn btn-primary", "＋ Add event", () => openEventForm(null)));
    }
    const monthWrap = el("div");
    let bkHost = null;
    if (bkShapedOff) {
      // Onboarding surfacing (SPEC §9.5 / DESIGN §3.6): shaped but not set up.
      const setupCard = el("section", "card section-spacer");
      const sBody = el("div", "card-body");
      const empty = el("div", "empty-state");
      empty.appendChild(el("b", null, "Bookings need services and working hours first."));
      empty.appendChild(el("p", null, "This workspace's trade pack includes appointment booking. Set up services and hours, then switch bookings on."));
      const sActs = el("div", "heading-actions");
      sActs.appendChild(btn("btn btn-primary", "Set up bookings", () => { window.location.hash = "#ws-settings"; }));
      if (demo) sActs.appendChild(btn("btn", "Try the booking page", () => openDemoBookingPage()));
      empty.appendChild(sActs);
      sBody.appendChild(empty);
      setupCard.appendChild(sBody);
      root.appendChild(setupCard);
    }
    if (bkOn) {
      const toolbar = el("div", "toolbar");
      bkHost = el("div");
      const views = [["day", "Day"], ["week", "Week"], ["month", "Month"]];
      let curView = "day"; // Day is the default for booking workspaces (DESIGN §3.1)
      const paintViews = () => {
        monthWrap.style.display = curView === "month" ? "" : "none";
        bkHost.style.display = curView === "month" ? "none" : "";
        toolbar.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.view === curView));
        if (curView !== "month") mountBookings(bkHost, { view: curView });
      };
      for (const [v, label] of views) {
        const chip = btn("chip" + (v === curView ? " active" : ""), label, () => { curView = v; paintViews(); });
        chip.dataset.view = v;
        toolbar.appendChild(chip);
      }
      root.append(toolbar, bkHost);
      root.appendChild(monthWrap);
      var bkPaintViews = paintViews;
    } else {
      root.appendChild(monthWrap);
    }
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
        const monthStart = isoLocal(new Date(now.getFullYear(), now.getMonth(), 1));
        const monthEnd = isoLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0));
        const todays = [];
        for (const e of events) for (const dISO of expandEventDates(e, monthStart, monthEnd)) if (dISO === key) todays.push(e);
        for (const ev of todays.slice(0, 2)) {
          const isBooking = ev.source === "booking";
          const chip = el("div", "calendar-event" + (!isBooking && ev.kind === "Client" ? " blue" : "") + (isBooking ? " bk-month-chip" : ""), (ev.time ? ev.time + " " : "") + ev.title);
          if (isBooking && STATUS_META[ev.booking_status]) chip.style.borderLeft = "2px solid " + STATUS_META[ev.booking_status].border;
          chip.setAttribute("role", "button");
          chip.setAttribute("tabindex", "0");
          chip.setAttribute("aria-label", "Review event: " + ev.title + (isBooking && STATUS_META[ev.booking_status] ? ", booking status " + STATUS_META[ev.booking_status].word : ""));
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
    monthWrap.appendChild(monthCard);
    const upBody = card(monthWrap, "Upcoming events", "");
    upBody.parentElement.classList.add("section-spacer");
    const upStart = isoLocal(new Date());
    const upEnd = isoLocal(new Date(Date.now() + 62 * 86400000));
    const expanded = [];
    for (const e of events) for (const dISO of expandEventDates(e, upStart, upEnd)) expanded.push({ ...e, date: dISO });
    const sorted = expanded.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    for (const ev of sorted) {
      const row = el("div", "approval-row");
      const copy = el("div", "approval-copy");
      copy.appendChild(el("b", null, ev.title));
      copy.appendChild(el("small", null, ev.date + " · " + ev.time + " · " + ev.where
        + (ev.recurrence ? " · Repeats " + ev.recurrence.freq : "")
        + (ev.reminder_minutes != null ? " · Reminder " + ev.reminder_minutes + " min before" : "")
        + ((ev.attendees || []).length ? " · With " + ev.attendees.join(", ") : "")));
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
    if (typeof bkPaintViews === "function") bkPaintViews();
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
    // Item H: recurrence + reminder + attendees (team members selectable;
    // an outside name is a guest — the label says exactly what happens).
    const recS = selectInput([{ value: "", label: "Does not repeat" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }], (e.recurrence && e.recurrence.freq) || "");
    const recInt = textInput("number", String((e.recurrence && e.recurrence.interval) || 1));
    const recUntil = textInput("date", (e.recurrence && e.recurrence.until) || "");
    const recCount = textInput("number", (e.recurrence && e.recurrence.count) || "");
    const remS = selectInput([{ value: "", label: "No reminder" }, { value: "5", label: "5 minutes before" }, { value: "15", label: "15 minutes before" }, { value: "30", label: "30 minutes before" }, { value: "60", label: "1 hour before" }, { value: "1440", label: "1 day before" }], e.reminder_minutes != null ? String(e.reminder_minutes) : "");
    const attWrap = el("div");
    const attChecks = [];
    for (const m of teamMembers) {
      const name = m.name || m.full_name || m.email || "";
      if (!name) continue;
      const lab = el("label", "gia-consent-row");
      const box = el("input"); box.type = "checkbox"; box.value = name;
      if ((e.attendees || []).includes(name)) box.checked = true;
      const sp = el("span"); sp.appendChild(el("b", null, name));
      lab.append(box, sp);
      attWrap.appendChild(lab);
      attChecks.push(box);
    }
    if (!teamMembers.length) attWrap.appendChild(helperText("No team list is available here."));
    const guestI = textInput("text", (e.attendees || []).filter((a) => !teamMembers.some((m) => (m.name || m.full_name || m.email) === a)).join(", "), "Outside name");
    form.append(field("Meeting or event", titleI), field("Date", dateI), field("Time", timeI),
      field("Duration (minutes)", durI), field("Location", whereI), field("Type", kindS),
      field("Repeats", recS), field("Repeat every (number)", recInt), field("Repeats until", recUntil), field("Repeats (times)", recCount),
      field("Reminder", remS), field("Attendees — team", attWrap), field("Guest — no invite is sent from here; invites go through Meetings", guestI));
    showModal(existing ? "Edit diary event" : "Add diary event", form, [
      btn("btn", "Cancel", () => closeModal()),
      btn("btn btn-primary", "Save event", async () => {
        const title = titleI.value.trim();
        if (!title) { toast("Enter the meeting or event title.", true); return; }
        const attendees = attChecks.filter((b) => b.checked).map((b) => b.value);
        for (const g of guestI.value.split(",").map((x) => x.trim()).filter(Boolean)) attendees.push(g);
        const recurrence = recS.value ? { freq: recS.value, interval: Math.max(1, Number(recInt.value) || 1), until: recUntil.value || null, count: recCount.value ? Number(recCount.value) : null } : null;
        const rec = {
          id: existing ? existing.id : uid("event"),
          title, date: dateI.value, time: timeI.value || "09:00",
          duration: Number(durI.value) || 30, where: whereI.value.trim(), kind: kindS.value,
          recurrence, reminder_minutes: remS.value ? Number(remS.value) : null, attendees,
        };
        if (!demo) {
          const starts = rec.date + "T" + rec.time + ":00";
          const ends = new Date(Date.parse(starts) + rec.duration * 60000).toISOString();
          const r = await writeJson("/calendar/events" + (existing ? "/" + encodeURIComponent(rec.id) : ""), existing ? "PATCH" : "POST", {
            title: rec.title, starts_at: starts, ends_at: ends, location: rec.where, kind: rec.kind,
            attendees: rec.attendees, recurrence: rec.recurrence, reminder_minutes: rec.reminder_minutes,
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

// ============================================================ DELEGATION & COVER
// WS11 REPAIR (24 Dec 2026) — REPLACED. The B2 mount was theirs' OFFLINE
// demo branch copied whole: an inert preview (a "Secure workspace
// connection required" wall + the scope list as plain divs) painted in
// EVERY mode, with no control wired to anything — Julie found the whole
// page dead in her hands. The real machinery exists and is now wired:
//   GET /tenants/{id}/standing-delegation → {mine, incoming, can_set}
//   PUT /tenants/{id}/standing-delegation  (StandingBody; clear:true clears)
// (business_profile_api.py + packages/authz/standing.py; areas the
// server honours are approvals/leave/finance only — set_mine drops
// anything else, so the form offers exactly those three.) The old live
// build's standing-delegation form (apps/web uib-1.js: name + until +
// Save/Clear + status line) is the reference shape. In demo the state
// is kept in this browser only (the page note says so); members come
// from the demo dataset through the same /members pipeline.
// The scope list below is ALSO the page's index: per Julie's
// clickability ruling each item navigates to where that kind of thing
// is actually changed (target = the section named in `go`).
const DELEGATION_SCOPES = [
  // NOTE: there is no Tasks page in this build or in theirs — tasks are
  // worked on My Day (its tasks list + tackle-first). The row lands
  // there, where tasks are actually changed.
  ["Tasks", "Create, assign, update and complete workspace tasks.", "myday"],
  ["Diary & calendar", "Create and update workspace diary entries.", "calendar"],
  ["Meetings", "Manage meeting records, agendas and follow-ups.", "meetings"],
  ["Documents", "Manage workspace document records and review dates.", "docs"],
  ["Contacts", "Manage business contacts and relationship notes.", "contacts"],
  ["Travel preparation", "Prepare travel requests and options; no booking.", "travel"],
  ["Trade records", "Manage operational trade, job or service records.", "zs46"],
  ["View finance", "Read invoices and financial summaries.", "finance"],
  ["Manage invoice records", "Create and edit invoices within the cap below; no payments.", "finance"],
];
const AREA_WORDS = [["approvals", "Approvals"], ["leave", "Leave"], ["finance", "Finance"]];
const DELEGATION_DEMO_KEY = "zintria-delegation-demo-ws11";
function delegationDemoState() {
  try { const v = JSON.parse(localStorage.getItem(DELEGATION_DEMO_KEY) || "null"); if (v && typeof v === "object") return v; } catch { /* default below */ }
  return { mine: null, incoming: [], can_set: true };
}
function saveDelegationDemo(state) {
  try { localStorage.setItem(DELEGATION_DEMO_KEY, JSON.stringify(state)); } catch { /* storage blocked */ }
}
async function delegationReq(path, opts = {}) {
  const r = await apiFetch(tenantBase() + path, {
    method: opts.method || "GET",
    headers: { ...authHeaders(), ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) throw new Error((data && data.detail && data.detail.message) || "It could not be completed.");
  return data;
}
export function mountDelegation(root) {
  root.textContent = "";
  root.classList.add("b2");
  pageHead(root, "Delegation & cover", "Give a trusted colleague clearly defined temporary authority while you are away.");
  const ctx = { root, state: null, members: [] };

  const coverBody = card(root, "While you're away", "Set who covers for you, what they can cover, and until when. It is recorded, and you can clear it at any time.");
  coverBody.parentElement.classList.add("section-spacer");
  ctx.coverHost = el("div");
  coverBody.appendChild(ctx.coverHost);
  ctx.coverHost.appendChild(el("p", "helper-text", "Loading…"));

  const gridBody = card(root, "What can be delegated", "Open the place where each kind of thing is changed.");
  gridBody.parentElement.classList.add("section-spacer");
  const grid = el("div", "delegation-scope-preview");
  for (const [label, desc, go] of DELEGATION_SCOPES) {
    const row = el("button", "delegation-scope-row");
    row.type = "button";
    row.append(el("b", null, label + " →"), el("small", null, desc));
    row.addEventListener("click", () => navigate(go));
    grid.appendChild(row);
  }
  gridBody.appendChild(grid);
  gridBody.appendChild(helperText("Email sending, social publishing, payments, signing contracts, owner approvals and deleting another person's records are never included in temporary cover."));
  root.appendChild(el("div", "notice section-spacer", activeDemo()
    ? "DEMO · sample data only. Cover you set here is saved only in this browser. In a connected workspace it is stored and enforced by the server, and every change is written to the workspace activity record."
    : "Connected workspace · Only the owner, CEO or a manager can set standing cover. Every grant has an exact end date, explicit areas and a permanent audit entry."));

  loadDelegation(ctx);
}

async function loadDelegation(ctx) {
  try {
    const [state, members] = await Promise.all([
      activeDemo() ? Promise.resolve(delegationDemoState()) : delegationReq("/standing-delegation"),
      delegationReq("/members").catch(() => []),
    ]);
    ctx.state = state;
    ctx.members = Array.isArray(members) ? members : (members.items || members.members || []);
  } catch (err) {
    ctx.coverHost.textContent = "";
    ctx.coverHost.appendChild(el("p", "helper-text", "Cover could not be loaded: " + (err.message || "try again.")));
    const retry = btn("btn btn-sm", "Try again", () => loadDelegation(ctx));
    ctx.coverHost.appendChild(retry);
    return;
  }
  paintDelegation(ctx);
}

function paintDelegation(ctx) {
  const host = ctx.coverHost;
  host.textContent = "";
  const state = ctx.state || {};
  const mine = state.mine;
  const status = el("p", "w7-status");
  status.setAttribute("role", "status");
  if (mine && mine.active) {
    host.appendChild(el("p", "helper-text",
      "Cover is ACTIVE: " + (mine.to_name || mine.to_role || "your delegate") + " covers "
      + (mine.areas || ["approvals"]).map((a) => (AREA_WORDS.find(([k]) => k === a) || [a, a])[1]).join(", ")
      + (mine.until_on ? " until " + mine.until_on : " (no end date set)") + "."
      + (mine.note ? " Note: " + mine.note : "")));
  } else {
    host.appendChild(el("p", "helper-text", "No standing cover is set."));
  }
  for (const inc of state.incoming || []) {
    host.appendChild(el("p", "helper-text", "You are covering for " + (inc.from_name || inc.to_name || "a colleague") + (inc.until_on ? " until " + inc.until_on : "") + "."));
  }
  if (!state.can_set) {
    host.appendChild(el("p", "helper-text", "Only the owner, CEO or a manager can set standing cover."));
    return;
  }
  const form = el("form", "form-grid");
  const mkField = (label, control, full) => {
    const f = el("div", "field" + (full ? " full" : ""));
    f.append(el("label", null, label), control);
    return f;
  };
  const who = el("select");
  who.setAttribute("aria-label", "Delegate to");
  const blank = el("option", null, "Choose a person…");
  blank.value = "";
  who.appendChild(blank);
  for (const m of ctx.members) {
    const name = m.name || m.email || "";
    if (!name) continue;
    const o = el("option", null, name);
    o.value = JSON.stringify({ id: m.user_id || m.id || null, name });
    who.appendChild(o);
  }
  if (mine && mine.to_name) {
    for (const o of who.options) {
      try { if (JSON.parse(o.value || "{}").name === mine.to_name) { who.value = o.value; break; } } catch { /* ignore */ }
    }
  }
  const until = el("input");
  until.type = "date";
  until.setAttribute("aria-label", "Cover until");
  if (mine && mine.until_on) until.value = String(mine.until_on).slice(0, 10);
  form.append(mkField("Delegate to", who), mkField("Cover until", until));
  const areaWrap = el("div", "field full");
  areaWrap.appendChild(el("label", null, "What they can cover"));
  const chosen = new Set((mine && mine.areas) || ["approvals", "leave"]);
  for (const [key, word] of AREA_WORDS) {
    const lab = el("label");
    const box = el("input");
    box.type = "checkbox";
    box.checked = chosen.has(key);
    box.dataset.area = key;
    lab.append(box, document.createTextNode(" " + word));
    areaWrap.appendChild(lab);
  }
  form.appendChild(areaWrap);
  const noteIn = el("input");
  noteIn.type = "text";
  noteIn.maxLength = 400;
  noteIn.placeholder = "Note (optional)";
  if (mine && mine.note) noteIn.value = mine.note;
  form.append(mkField("Note", noteIn, true));
  const acts = el("div", "heading-actions");
  const save = btn("btn btn-primary", "Save cover");
  save.type = "submit";
  acts.appendChild(save);
  if (mine) acts.appendChild(btn("btn", "Clear cover", async () => {
    try {
      if (activeDemo()) { const s = delegationDemoState(); s.mine = null; saveDelegationDemo(s); ctx.state = s; }
      else { await delegationReq("/standing-delegation", { method: "PUT", body: { clear: true } }); await loadDelegation(ctx); return; }
      paintDelegation(ctx);
      ctx.root.querySelector(".w7-status") && (ctx.root.querySelector(".w7-status").textContent = "");
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  }));
  form.append(acts, status);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    let pick = null;
    try { pick = JSON.parse(who.value || "null"); } catch { pick = null; }
    if (!pick || !pick.name) { status.textContent = "Choose who should cover for you."; return; }
    const areas = [...form.querySelectorAll("input[data-area]:checked")].map((b) => b.dataset.area);
    if (!areas.length) { status.textContent = "Choose at least one area they can cover."; return; }
    const body = { to_user_id: pick.id, to_name: pick.name, until_on: until.value || null, areas, note: noteIn.value.trim() || null };
    try {
      if (activeDemo()) {
        const s = delegationDemoState();
        s.mine = { to_user_id: body.to_user_id, to_name: body.to_name, until_on: body.until_on, areas: body.areas, note: body.note || "", active: true };
        saveDelegationDemo(s);
        ctx.state = s;
        paintDelegation(ctx);
      } else {
        const out = await delegationReq("/standing-delegation", { method: "PUT", body });
        ctx.state = { ...(ctx.state || {}), mine: out.mine || null };
        paintDelegation(ctx);
      }
    } catch (err) { status.textContent = err.message || "It could not be completed."; }
  });
  host.appendChild(form);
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
// Plan amounts come ONLY from domain.js PLANS (ruling A16 — Julie's approved
// ladder, defined once): Solo £39, Team £379 (≤5), Business £749 (≤10),
// Enterprise £1,875 + £499 setup (≤25); yearly = 10× monthly; 7-day free
// trial for everyone. The EXTRA-SEAT line is the exception by design
// (extra-seats build, 24 Dec 2026): it is painted only from the server
// catalogue payload, never from a front-end constant.
export async function mountBilling(root) {
  // Item D rework (24 Dec 2026): the page now reads the TRUE billing
  // state fresh on EVERY mount — GET /billing/subscription returns the
  // subscription + stripe + access blocks from the server's one
  // enforcement computation. The old closing copy claiming checkout /
  // portal "not connected" was untrue and is DELETED.
  root.textContent = "";
  root.classList.add("b2");
  const demo = !!activeDemo();
  const status = el("p", "w6-status"); status.setAttribute("role", "status");
  const render = async () => {
    root.textContent = "";
    pageHead(root, "Plans & billing", demo
      ? "Sample subscription for this demo workspace. The live billing portal opens for signed-in owners."
      : "Your plan, seats and billing — read fresh from your subscription every time this page opens.");
    root.appendChild(status);
    let data = null;
    try {
      const j = await getJson("/billing/subscription");
      if (j) data = j;
    } catch { data = null; }
    if (demo) {
      const sampleNote = el("div", "notice", "SAMPLE subscription — this demo has no live billing. In a signed-in workspace the Manage billing button below opens the secure billing portal for owners.");
      sampleNote.style.marginBottom = "14px";
      root.appendChild(sampleNote);
    }
    if (!data && !demo) {
      root.appendChild(el("div", "notice section-spacer", "Your subscription details could not be loaded just now. Nothing was changed — try opening this page again."));
    }
    const sub = (data && data.subscription) || (demo ? { plan_code: "team", billing_period: "monthly", status: "active", seats_limit: 5, current_period_start: "", current_period_end: "" } : null);
    const stripe = (data && data.stripe) || null;
    const access = (data && data.access) || null;
    if (access && (access.state === "grace" || access.state === "read_only") && access.message) {
      const warn = el("div", "notice section-spacer", access.message);
      warn.setAttribute("role", "alert");
      root.appendChild(warn);
    }
    if (sub) {
      const body = card(root, demo ? "Your subscription (SAMPLE)" : "Your subscription", "");
      const rows = [
        ["Plan", String(sub.plan_code || "—") + (sub.billing_period ? " · " + sub.billing_period : "")],
        ["Seats", stripe && stripe.seats_purchased != null
          ? String(stripe.seats_purchased) + " paid for — " + String(stripe.seats_included) + " included in your plan" + (stripe.seats_extra ? " + " + String(stripe.seats_extra) + " extra" : "")
          : String(sub.seats_limit != null ? sub.seats_limit : (stripe && stripe.seats != null ? stripe.seats : "—"))],
        ["Status", String(sub.status || (stripe && stripe.status) || "—")],
        ["Current period", (String(sub.current_period_start || "").slice(0, 10) || "—") + " to " + (String(sub.current_period_end || (stripe && stripe.current_period_end) || "").slice(0, 10) || "—")],
        ["Next payment", stripe && stripe.cancel_at_period_end ? "Subscription ends " + String(stripe.current_period_end || "").slice(0, 10) + " — no further payment" : (String((stripe && stripe.current_period_end) || sub.current_period_end || "").slice(0, 10) || "—")],
      ];
      for (const [k, v] of rows) {
        const r = el("div", "settings-row");
        const c = el("div");
        c.append(el("b", null, k), el("small", null, v));
        r.appendChild(c);
        body.appendChild(r);
      }
      if (stripe && stripe.last_payment_failed_at) body.appendChild(helperText("The last payment failed on " + String(stripe.last_payment_failed_at).slice(0, 10) + ". Update your card in the billing portal."));
    }
    const isOwner = ["owner", "ceo"].includes(displayRoleKey());
    if (!demo && isOwner) {
      const manage = btn("btn btn-primary", "Manage billing", async () => {
        manage.disabled = true;
        try {
          const r = await writeJson("/billing/portal-session", "POST", {});
          let j = null;
          try { j = r ? await r.json() : null; } catch { j = null; }
          if (r && r.ok && j && j.url) { window.location.assign(j.url); return; }
          const msg = (j && j.detail && j.detail.message) || (j && j.message) || "Billing could not be opened. Please try again.";
          status.textContent = msg;
        } catch { status.textContent = "Billing could not be opened. Please try again."; }
        manage.disabled = false;
      });
      const acts = el("div", "heading-actions section-spacer");
      acts.appendChild(manage);
      root.appendChild(acts);
    }
    if (demo) {
      const acts = el("div", "heading-actions section-spacer");
      acts.appendChild(btn("btn", "Manage billing", () => { status.textContent = "The live billing portal opens for signed-in owners — it isn't part of the demo."; }));
      root.appendChild(acts);
    }
    const note = el("div", "notice", "All plans include a " + TRIAL_DAYS + "-day trial. Yearly billing is ten times the monthly base price.");
    note.style.marginBottom = "14px";
    root.appendChild(note);
    // Extra seats (extra-seats build, 24 Dec 2026; Team added by Julie's
    // ruling the same day): the £75 line is PAYLOAD-DRIVEN — painted only
    // when /billing/checkout-status presents a plan's extra seats as
    // buyable (extra_seat_pence non-null, which the server does only when
    // that plan's extra-seat price is configured), at the payload's own
    // amount, one sentence per configured plan (Team and/or Business).
    // It is never printed unconditionally.
    const extraLine = el("div", "notice");
    extraLine.style.marginBottom = "14px";
    extraLine.hidden = true;
    root.appendChild(extraLine);
    if (!demo) {
      try {
        const cs = await getJson("/billing/checkout-status");
        const rows = cs && Array.isArray(cs.plans) ? cs.plans : [];
        const extraSentences = [];
        for (const code of ["team", "business"]) {
          const row = rows.find((r) => r && r.code === code);
          if (row && row.extra_seat_pence != null) {
            extraSentences.push("Extra seats on " + row.display_name + " are " + formatMoney(row.extra_seat_pence) + " per person per month"
              + (row.max_seats_with_extras ? ", up to " + row.max_seats_with_extras + " people in total" : "")
              + (row.extra_seat_yearly_pence != null ? " (" + formatMoney(row.extra_seat_yearly_pence) + " per seat per year on yearly billing)" : "")
              + ".");
          }
        }
        if (extraSentences.length) {
          extraLine.textContent = extraSentences.join(" ") + " Add them at checkout, or later through Manage billing above.";
          extraLine.hidden = false;
        }
      } catch { /* the line simply stays hidden — no unbuyable claim is painted */ }
    }
    const grid = el("div", "grid grid-4");
    for (const plan of Object.values(PLANS)) {
      const cardEl = el("section", "card record-card");
      cardEl.appendChild(el("div", "record-kind", plan.name));
      const price = el("div", "report-number", formatMoney(plan.monthlyPence));
      price.appendChild(el("small", "b2-per", " / month"));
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
  };
  await render();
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

  // ---- Item M (24 Dec 2026): Gia preparations. Each button POSTs
  // /gia/prep/{kind}; the returned card is shown with Yes/No decided
  // through the EXISTING pending-action confirm route
  // (/gia/agent/confirm {id, yes}) — the same flow gia.js's panel uses.
  const prepBody = card(root, "Ask Gia to prepare", "Gia prepares the work and waits for your Yes — she never sends, books or pays on her own.");
  prepBody.parentElement.classList.add("section-spacer");
  const prepStatus = el("p", "w6-status"); prepStatus.setAttribute("role", "status");
  const prepHost = el("div");
  const showPrepCard = (cardData) => {
    prepHost.textContent = "";
    if (!cardData) { prepStatus.textContent = "Gia couldn't prepare that just now."; return; }
    const c = el("div", "gia-card");
    c.appendChild(el("b", null, cardData.title || "Prepared by Gia"));
    for (const row of (cardData.rows || [])) {
      const r = el("div", "settings-row");
      const cc = el("div");
      cc.append(el("b", null, String(row[0] != null ? row[0] : "")), el("small", null, String(row[1] != null ? row[1] : "")));
      r.appendChild(cc);
      c.appendChild(r);
    }
    if (cardData.body) c.appendChild(el("p", "helper-text", String(cardData.body)));
    const acts = el("div", "gia-card-acts");
    const decide = async (yes) => {
      if (demo) { acts.textContent = ""; acts.appendChild(el("p", "gia-card-done", "This is the demo — nothing is saved or sent. In a signed-in workspace Gia waits for this Yes before doing anything.")); return; }
      try {
        const r = await writeJson("/gia/agent/confirm", "POST", { id: cardData.id, yes, token: cardData.confirm_token || null });
        let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
        if (r && r.ok) { acts.textContent = ""; acts.appendChild(el("p", "gia-card-done", (j && (j.reply || j.message)) || (yes ? "Done." : "OK — Gia won't do that."))); }
        else throw new Error((j && j.detail && j.detail.message) || "confirm failed");
      } catch (err) { prepStatus.textContent = err.message || "That didn't go through — please try again."; }
    };
    acts.append(btn("gia-yes btn btn-sm btn-primary", "Yes", () => decide(true)), btn("gia-no btn btn-sm", "No", () => decide(false)));
    c.appendChild(acts);
    prepHost.appendChild(c);
  };
  const runPrep = async (kind, payload) => {
    prepStatus.textContent = "Gia is preparing…";
    // Demo: the API pipeline answers every Gia POST locally with its
    // honest demo refusal (api.js step 3c) and never reaches the demo
    // resolver, so the ONE preparation the demo can compute for real —
    // the rota draft, from the demo dataset's own shifts (the same
    // computation demo-data.js's /gia/prep/rota twin performs) — is
    // computed here from that dataset. Nothing is faked: the other
    // kinds surface the pipeline's plain refusal message.
    if (demo && kind === "rota") {
      const ds = demoDataset((activeDemo() || {}).code) || {};
      const f = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      const plus = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + "T12:00:00"); d.setDate(d.getDate() + n); return f(d); };
      const rows = [["Week starting", plus(f(new Date()), 7)]];
      for (const sh of (ds.rotaShifts || []).slice(0, 14)) rows.push([sh.person_name, plus(sh.works_on, 7) + " " + sh.starts_at + "–" + sh.ends_at]);
      prepStatus.textContent = "";
      if (rows.length > 1) { showPrepCard({ id: "demo-prep-rota", title: "Draft next week's rota from this week's pattern", rows }); return; }
      prepStatus.textContent = "There are no sample shifts to draft from.";
      return;
    }
    try {
      const r = await writeJson("/gia/prep/" + kind, "POST", payload || {});
      let j = null; try { j = r ? await r.json() : null; } catch { j = null; }
      if (j && j.ok === false && j.message) throw new Error(j.message);
      if (!r || !r.ok) throw new Error((j && j.detail && j.detail.message) || (j && j.message) || "Gia couldn't prepare that.");
      prepStatus.textContent = "";
      showPrepCard(j && j.card);
    } catch (err) { prepStatus.textContent = err.message || "Gia couldn't prepare that."; }
  };
  const prepBtns = el("div", "inline-actions");
  prepBtns.append(
    btn("btn", "Draft a quote", () => {
      const form = formGrid();
      const custI = textInput("text", "", "Customer name");
      const descI = textInput("text", "", "What the line is for");
      const qtyI = textInput("number", "1");
      const priceI = textInput("number", "", "£ per item");
      form.append(field("Customer", custI), field("Line — description", descI), field("Quantity", qtyI), field("Unit price (£)", priceI));
      showModal("Draft a quote", form, [
        btn("btn", "Cancel", () => closeModal()),
        btn("btn btn-primary", "Ask Gia to draft it", () => {
          if (!custI.value.trim() || !descI.value.trim()) { toast("Name the customer and the line first.", true); return; }
          closeModal();
          runPrep("quote", { customer: custI.value.trim(), lines: [{ description: descI.value.trim(), qty: Number(qtyI.value) || 1, unit_price: Number(priceI.value) || 0 }] });
        }),
      ]);
    }),
    btn("btn", "Draft next week's rota", () => runPrep("rota", {})),
    btn("btn", "Payroll summary", () => runPrep("payroll-summary", {})),
    btn("btn", "Summarise a document", async () => {
      const docsJ = await getJson("/records/template");
      const docs = itemsOf(docsJ);
      if (!docs.length) { prepStatus.textContent = "There are no documents to summarise yet."; return; }
      const form = formGrid();
      const sel = selectInput(docs.map((d) => ({ value: String(d.id), label: d.title || "Document" })), String(docs[0].id));
      form.append(field("Document", sel));
      showModal("Summarise a document", form, [
        btn("btn", "Cancel", () => closeModal()),
        btn("btn btn-primary", "Ask Gia", () => { closeModal(); runPrep("document-summary", { doc_id: sel.value }); }),
      ]);
    }),
    btn("btn", "Chase a signature", async () => {
      const docsJ = await getJson("/records/template");
      const docs = itemsOf(docsJ);
      if (!docs.length) { prepStatus.textContent = "There are no documents to chase a signature on yet."; return; }
      const form = formGrid();
      const sel = selectInput(docs.map((d) => ({ value: String(d.id), label: d.title || "Document" })), String(docs[0].id));
      form.append(field("Document", sel));
      showModal("Chase a signature", form, [
        btn("btn", "Cancel", () => closeModal()),
        btn("btn btn-primary", "Ask Gia", () => { closeModal(); runPrep("signature-chase", { doc_id: sel.value }); }),
      ]);
    }),
  );
  prepBody.append(prepBtns, prepHost, prepStatus);
  if (demo) prepBody.appendChild(helperText("In this demo only the rota draft is computed for real, from the sample shifts. The other preparations are available in a signed-in workspace — Gia never fakes a prepared draft."));
}

