// demo-data.js — the demo data layer (fix programme Group C, spec items 1, 2, 3, 5;
// research/phase3-gates-g2g4-skeptic-results-2026-12-21.md §§4–5).
//
// The product's own original design, restored: the three try-demos are CLIENT-SIDE
// SEEDED DATASETS, ported from the canonical legacy seed functions in the old
// app.js (zSeedDayNurseryDemo / zSeedRestaurantDemo / zSeedConstructionDemo) with
// identities exactly as catalogued in packages/demo_identities.py (spec item 11 —
// every person/business name used here appears in that catalogue; the two names
// the catalogue deliberately EXCLUDES, "Parish Council" and "Elite Electrics",
// appear only inside record text exactly as the legacy seeds wrote them, never
// as dataset identities of their own).
//
// api.js answers every demo-session content read from these datasets (its demo
// read step) and dispatches NOTHING to the user's tenant — isolation is a
// property of the pipeline, not of each screen (spec item 3). Dates are
// computed relative to today at load, exactly as the legacy seeds did, so the
// demos stay populated on any day they are opened.
//
// Internal consistency (spec item 5): each dataset's My Day dashboard is BUILT
// from the dataset itself below — counts.pending_approvals is the dataset's
// approvals length, the Tackle lists are its blocked/reminder rows, and the
// invoice ring total is the sum of its finance rows (paid subtotal stated in
// the build report).

// ------------------------------------------------------------ dates (legacy helpers, ported)
function iso(d) {
  const x = new Date(d); x.setHours(12, 0, 0, 0);
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}
function addDays(isoStr, n) {
  const d = new Date(isoStr + "T12:00:00"); d.setDate(d.getDate() + n);
  return iso(d);
}
function nextWeekday(isoStr, n) { // advance n days, skipping Sat/Sun (legacy "soon")
  let s = addDays(isoStr, n);
  while ([0, 6].includes(new Date(s + "T12:00:00").getDay())) s = addDays(s, 1);
  return s;
}
function prevWeekday(isoStr) {
  let s = isoStr;
  while ([0, 6].includes(new Date(s + "T12:00:00").getDay())) s = addDays(s, -1);
  return s;
}
function nextMonday(isoStr) {
  const d = new Date(isoStr + "T12:00:00");
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return iso(d);
}
const TODAY = iso(new Date());
const SOON = nextWeekday(TODAY, 1);
const OVERDUE = addDays(TODAY, -5);
const YEST = prevWeekday(addDays(TODAY, -1));
const NEXTMON = nextMonday(TODAY);
const at = (dayIso, hhmm) => dayIso + "T" + hhmm + ":00";

// ------------------------------------------------------------ shared builders
function finRow(id, reference, party, amount, dueIso, status, clientProfileId = null) {
  const paid = status === "paid";
  return {
    id, tenant_id: "demo", kind: "invoice",
    status: paid ? "paid" : "sent", desk_status: paid ? "paid" : "unpaid",
    status_label: paid ? "Paid" : (dueIso < TODAY ? "Overdue" : (dueIso === TODAY ? "Due today" : "Due soon")),
    party_id: null, party_name: party, reference, currency: "GBP",
    amount_ex_vat: amount, vat_amount: 0, amount_inc_vat: amount,
    description: reference + " · " + party, due_at: dueIso,
    sent_to: null, sent_at: null, local_link: null,
    paid_at: paid ? dueIso : null, paid_amount: paid ? amount : null, paid_by: paid ? "Sample payment" : null,
    invented_by_ai: false, email_sent: false, card_charged: false, sandbox: true, live_connector: false,
    clientProfileId, client_profile_id: clientProfileId,
  };
}
function approval(id, summary, reason, requestedById = null) {
  return {
    id, tenant_id: "demo", status: "pending", action_summary: summary, reason,
    evidence: [], amount_ex_vat: null, currency: null, risk: null, deadline_at: null,
    prepared: {}, autonomy_level: "approve", action_type: "demo", requested_by_type: "demo",
    requested_by_id: requestedById, decided_by: null, decided_at: null, decision_note: null,
    created_at: at(TODAY, "08:00"),
  };
}
// GAP-CLOSING (B1, 23 Dec 2026): proper task/contact/client/draft/travel/
// activity/support shapes — the pages consume these field names (reminders.js
// reads title/completed_at, messages.js reads subject/body/recipient_name/
// updated_at, gap-pages reads name/company/status, travel.js reads
// origin/destination/date). One shape per entity, used by every route below.
function taskRec(id, title, dueIso, priority, source, extra = {}) {
  return {
    id, tenant_id: "demo", title, status: "open", done: false,
    due_at: dueIso, due_on: dueIso, due: dueIso, priority, source,
    completed_at: null, created_at: at(TODAY, "08:00"), ...extra,
  };
}
function doneTask(id, title, priority, source) {
  return taskRec(id, title, TODAY, priority, source, { status: "completed", done: true, completed_at: at(TODAY, "09:00") });
}
function contactRec(id, name, company, role, relationship, status, daysAgo, notes, clientProfileId = null) {
  return {
    id, tenant_id: "demo", name, full_name: name, company, role, job_role: role,
    relationship, status, email: "", phone: "",
    last_contacted: addDays(TODAY, -daysAgo), lastContacted: addDays(TODAY, -daysAgo), notes,
    clientProfileId, client_profile_id: clientProfileId,
  };
}
function clientRec(id, code, displayName, status, notes) {
  return {
    id, tenant_id: "demo", clientCode: code, code, displayName, name: displayName, title: displayName,
    clientType: "business", countryCode: "GB", currency: "GBP", timezone: "Europe/London",
    language: "en-GB", privateNotes: notes, notes, status, linked: 0,
  };
}
function draftRec(id, subject, recipient, body) {
  return {
    id, tenant_id: "demo", subject, title: subject, body, recipient_name: recipient,
    recipient_email: "", status: "draft", shared: false, can_edit: true,
    created_at: at(TODAY, "08:30"), updated_at: at(TODAY, "08:30"),
  };
}
function marketingRec(id, fields) {
  return {
    id, tenant_id: "demo", kind: "marketing", record_type: "marketing_campaign",
    title: fields.campaign, campaign: fields.campaign, name: fields.campaign,
    channel: fields.channel, audience: fields.audience, hook: fields.hook,
    goal: fields.goal, script: fields.script, caption: fields.caption,
    status: "Draft", example: true,
    created_at: at(TODAY, "08:00"), updated_at: at(TODAY, "08:00"),
  };
}
function ownerMember() { return member("demo-owner", "Business Owner", "", "owner"); }
function member(id, name, email, role) {
  return { id, name, email, role, status: "active", last_working_day: null, left_at: null, handover_id: null };
}
function staffRec(id, company, name, role, extra = {}) {
  return {
    id, company, full_name: name, job_role: role, start_on: "2024-09-02", dbs_checked_on: "2024-09-02",
    first_aid_on: null, training_on: null, notes: "", created_by: "demo", created_at: at(TODAY, "08:00"),
    updated_by: "demo", updated_at: at(TODAY, "08:00"), last_working_day: null, left_at: null,
    login_email: "", access_role: "staff", demo_key: "", is_senco: false, dbs_number: "",
    dbs_update_service: false, dbs_renew_on: null, first_aid_expires_on: null, safeguarding_on: null,
    pay_kind: null, pay_amount: null, contracted_hours: 37.5, is_dsl: false, room: null,
    is_compliance_officer: false, created_by_email: "", updated_by_email: "", created_by_name: "Demo", created_by_left: null,
    ...extra,
  };
}
function meetingRec(id, company, title, dayIso, time, place, attendees, notes) {
  return {
    id, company, title, meets_on: dayIso, starts_at: at(dayIso, time), place,
    attendees, notes, created_by: "demo", created_at: at(TODAY, "08:00"), updated_by: "demo",
    updated_at: at(TODAY, "08:00"), created_by_email: "", updated_by_email: "", created_by_name: "Demo", created_by_left: null,
  };
}
function calEvent(id, title, dayIso, start, end, location, description) {
  return {
    id, tenant_id: "demo", title, starts_at: at(dayIso, start), ends_at: at(dayIso, end),
    location, attendees: [], source: "demo", external_ref: null, all_day: false,
    description, created_at: at(TODAY, "08:00"), updated_at: at(TODAY, "08:00"),
    external_sync_locked: false, cancelled_at: null, join_url: null,
  };
}
function doc(id, title, kind, about, text, when = "Updated this week") {
  return {
    id, kind: "file", title, status: "ready", source: "demo", version: 1,
    structured: { about, text }, offers: [], filename: title,
    created_at: at(TODAY, "08:00"), updated_at: at(TODAY, "08:00"), demo_text: text,
  };
}
function buildDashboard(ds) {
  // GAP-CLOSING (B1): the Tackle/attention lists are the dataset's TASKS
  // (theirs renderDay: open tasks sorted high-priority first), not its
  // invoices — the old build derived "tasks" from finance rows, so My Day
  // counted invoice chases as tasks and the Tasks page disagreed with it.
  const openTasks = (ds.tasks || []).filter((t) => !t.done && t.status !== "completed");
  const overdue = openTasks.filter((t) => (t.due_at || "") < TODAY);
  const dueSoon = openTasks.filter((t) => (t.due_at || "") >= TODAY);
  const byPriority = (a, b) => (b.priority === "High" ? 1 : 0) - (a.priority === "High" ? 1 : 0);
  return {
    tenant_id: "demo",
    workspace: { display_name: ds.company, industry: ds.trade },
    attention: {
      exceptions: [],
      overdue_tasks: [...overdue].sort(byPriority).map((t) => ({ id: t.id, title: t.title, due_at: t.due_at })),
      due_soon_tasks: [...dueSoon].sort(byPriority).map((t) => ({ id: t.id, title: t.title, due_at: t.due_at })),
      blocked_tasks: ds.blocked.map((b) => ({ id: b.id, title: b.title, meta: b.meta, blocked_reason: b.meta })),
      pending_approvals: ds.approvals.map((a) => ({ id: a.id, action_summary: a.action_summary, reason: a.reason })),
    },
    gia_scout: null,
    counts: {
      exceptions_open: 0,
      open_tasks: openTasks.length,
      high_priority: openTasks.filter((t) => t.priority === "High").length,
      overdue: overdue.length,
      due_soon: dueSoon.length,
      blocked: ds.blocked.length,
      pending_approvals: ds.approvals.length,
    },
  };
}

// ------------------------------------------------------------ lh — Little Horizons (nursery)
// Ported from zSeedDayNurseryDemo (legacy app.js:192). People: Priya Shah,
// Tom Pell, Grace Lowe (try-demo nursery set); children Ava Quinn, Isla Brooks,
// Yusuf Jackson, Mia Lang; parent Helen Ellis / Nia Brooks (server LH set).
const LH = {
  code: "lh", name: "Little Horizons", trade: "Nursery", company: "Little Horizons Nursery", pack: "nursery",
  attentionItems: [
    "Approve cover while Tom Pell is off sick",
    "Chase overdue parent fees · Helen Ellis",
    "Grace Lowe holiday request waiting",
  ],
  blocked: [
    { id: "blk-ly-rota", title: "Little Horizons Nursery rota · Tom Pell sick", meta: "Toddlers is one short at lunch until cover is approved", tag: "Rota", tone: "risk", when: "Today" },
  ],
  approvals: [
    approval("ap-lh-cover", "Little Horizons Nursery · cover while Tom Pell is off", "Sample · Priya Shah covers Toddlers at lunch while Tom is off sick", "person-priya-shah"),
    approval("ap-lh-holiday", "Holiday · Grace Lowe · " + NEXTMON + " to " + addDays(NEXTMON, 3), "Sample · EYTS probation week · waiting for your yes", "person-grace-lowe"),
  ],
  tasks: [
    taskRec("task-lh-cover", "Confirm lunch cover for Toddlers while Tom Pell is off", TODAY, "High", "Rota"),
    taskRec("task-lh-fees", "Chase overdue parent fees · Helen Ellis · LY-P-1041", OVERDUE, "High", "Finance admin", { clientProfileId: "cl-lh-quinn", client_profile_id: "cl-lh-quinn" }),
    taskRec("task-lh-settling", "Prepare the settling-in visit for the new family", TODAY, "Normal", "Admissions", { clientProfileId: "cl-lh-brooks", client_profile_id: "cl-lh-brooks" }),
    taskRec("task-lh-supplies", "Order nappies, wipes and milk for the Babies room", SOON, "Normal", "Room lead · Babies"),
    doneTask("task-lh-register", "File this morning's attendance register", "Normal", "Office"),
  ],
  contacts: [
    contactRec("ct-lh-helen", "Helen Ellis", "Little Horizons Nursery", "Parent · Ava Quinn", "Parent", "Active", 2, "Fees for Ava · invoice LY-P-1041 overdue.", "cl-lh-quinn"),
    contactRec("ct-lh-nia", "Nia Brooks", "Little Horizons Nursery", "Parent · Isla Brooks", "Parent", "Active", 1, "Isla off sick today — mum rang at 07:45.", "cl-lh-brooks"),
    contactRec("ct-lh-june", "June Lang", "Little Horizons Nursery", "Parent · Mia Lang", "Parent", "Active", 4, "Mia in Pre-school, Mon–Fri.", "cl-lh-lang"),
    contactRec("ct-lh-sam", "Sam Patel", "Fresh Start Supplies", "Supplier · consumables", "Supplier", "Prospect", 9, "Quote for nappies and wipes requested."),
  ],
  clients: [
    clientRec("cl-lh-quinn", "LH-FAM-001", "Quinn Family", "active", "Ava Quinn · Babies room · Mon–Fri mornings."),
    clientRec("cl-lh-brooks", "LH-FAM-002", "Brooks Family", "active", "Isla Brooks · Toddlers · Mon–Thu."),
    clientRec("cl-lh-lang", "LH-FAM-003", "Lang Family", "active", "Mia Lang · Pre-school · Mon–Fri."),
  ],
  drafts: [
    draftRec("dr-lh-1", "Isla's settling-in visit on Wednesday", "Nia Brooks", "Hi Nia,\n\nWednesday afternoon works well for Isla's settling-in visit. Priya will show you the Toddlers room and talk through her routine.\n\nBest wishes,\nLittle Horizons"),
    draftRec("dr-lh-2", "December fees · a gentle reminder", "Helen Ellis", "Hi Helen,\n\nA gentle reminder that invoice LY-P-1041 is now overdue. A copy is attached to your parent account if you need it.\n\nThank you,\nLittle Horizons"),
  ],
  travelRequests: [
    { id: "tr-lh-1", destination: "Manchester", purpose: "Early years training day for Priya Shah", dates: NEXTMON, date: NEXTMON, status: "Options needed", budget: 120, budgetPence: 12000, origin: "Little Horizons Nursery" },
  ],
  activity: [
    { id: "act-lh-1", title: "Attendance register filed for Babies, Toddlers and Pre-school", when: at(TODAY, "09:05"), detail: "Sample activity · demo data" },
    { id: "act-lh-2", title: "Invoice LY-P-1048 sent to Nia Brooks", when: at(YEST, "15:40"), detail: "Sample activity · demo data" },
    { id: "act-lh-3", title: "Grace Lowe asked for holiday next week", when: at(YEST, "11:15"), detail: "Waiting in Approvals · demo data" },
  ],
  supportCases: [
    { id: "sup-lh-1", subject: "Help with parent fee statements", status: "Open", status_label: "Open", created_at: at(YEST, "10:20"), replies: [] },
  ],
  finance: [
    finRow("inv-ly-p-1041", "LY-P-1041", "Helen Ellis · Little Horizons Nursery", 186, OVERDUE, "unpaid", "cl-lh-quinn"),
    finRow("inv-ly-p-1048", "LY-P-1048", "Nia Brooks · Little Horizons Nursery", 410, SOON, "unpaid", "cl-lh-brooks"),
    finRow("inv-ly-p-1039", "LY-P-1039", "Mina Brooks · Little Horizons Nursery", 410, addDays(TODAY, -9), "paid", "cl-lh-brooks"),
  ],
  documents: [
    doc("doc-lh-fees", "Parent fees · December.pdf", "Fees", "LY-P-1041 · LY-P-1048 · LY-P-1039", "Sample parent fee statement for Little Horizons Nursery."),
    doc("doc-lh-menu", "Example: Winter menu.pdf", "Menu", "Babies · Toddlers · Pre-school", "Sample winter menu for Little Horizons Nursery."),
    doc("doc-lh-policy", "Safeguarding policy.pdf", "Policy", "Reviewed this term", "Sample safeguarding policy for Little Horizons Nursery."),
  ],
  members: [
    ownerMember(),
    member("person-priya-shah", "Priya Shah", "", "Room lead · Babies"),
    member("person-tom-pell", "Tom Pell", "", "Practitioner · Toddlers"),
    member("person-grace-lowe", "Grace Lowe", "", "EYTS · Pre-school"),
  ],
  staff: [
    staffRec("person-priya-shah", "Little Horizons Nursery", "Priya Shah", "Room lead · Babies", { room: "Babies" }),
    staffRec("person-tom-pell", "Little Horizons Nursery", "Tom Pell", "Practitioner · Toddlers", { room: "Toddlers" }),
    staffRec("person-grace-lowe", "Little Horizons Nursery", "Grace Lowe", "Early years teacher (EYTS) · Pre-school", { room: "Pre-school" }),
  ],
  meetings: [
    meetingRec("meet-lh-settling", "Little Horizons Nursery", "Settling-in call with the new family", TODAY, "13:00", "Office", "Priya Shah", "Wednesday visit · questions about Toddlers places"),
    meetingRec("meet-ly-open-day", "Little Horizons Nursery", "Little Horizons Open Day", SOON, "10:00", "Little Horizons Nursery", "Priya Shah, Grace Lowe", "Show round · Priya leads · Grace on Pre-school"),
  ],
  events: [
    calEvent("ev-lh-settling", "Settling-in call with the new family", TODAY, "13:00", "13:30", "Office", "Wednesday visit · Priya Shah"),
    calEvent("ev-lh-open-day", "Little Horizons Open Day", SOON, "10:00", "12:00", "Little Horizons Nursery", "Show round · Priya leads · Grace on Pre-school"),
    calEvent("ev-lh-rota", "Little Horizons Nursery rota check", SOON, "09:00", "09:30", "Office", "Confirm next-week cover while Priya is on holiday"),
  ],
  messages: [
    { id: "msg-lh-1", title: "Parent · Isla Brooks absence", meta: "Mum rang: temperature, keeping Isla home today", sender: "Nia Brooks", from_name: "Nia Brooks", subject: "Isla off today", body: "Mum rang at 07:45: Isla has a temperature and is staying home today. Toddlers register updated.", when: "Today 07:45", created_at: at(TODAY, "07:45"), priority: "Important", unread: true, read: false },
    { id: "msg-lh-2", title: "Parent request · settling-in visit", meta: "New family asking for a Wednesday afternoon visit", sender: "New family enquiry", from_name: "New family enquiry", subject: "Settling-in visit", body: "A new family has asked for a Wednesday afternoon settling-in visit for their toddler. A draft reply is saved in Drafts.", when: "Yesterday 16:20", created_at: at(YEST, "16:20"), priority: "Normal", unread: true, read: false },
    { id: "msg-lh-3", title: "Supplier · Fresh Start Supplies quote", meta: "Quote received for nappies, wipes and milk", sender: "Sam Patel", from_name: "Sam Patel", subject: "Your consumables quote", body: "Sam Patel at Fresh Start Supplies has sent the quote for nappies, wipes and milk for the Babies room.", when: "Yesterday 11:05", created_at: at(YEST, "11:05"), priority: "Normal", unread: false, read: true },
  ],
  reminders: [
    { id: "rem-ly-med-noah", title: "Medication · Example: Noah · Calpol 2.5ml at 12:00", due_on: TODAY, meta: "Babies room · parent consent on file" },
    { id: "rem-ly-rota", title: "Little Horizons Nursery rota check", due_on: SOON, meta: "Confirm next-week cover while Priya is on holiday" },
  ],
  leave: [
    { id: "lv-lh-1", person_name: "Tom Pell", kind: "sick", start_on: YEST, end_on: YEST, status: "recorded", note: "Called in with a temperature. Cover from Priya across Toddlers at lunch." },
    { id: "lv-lh-2", person_name: "Priya Shah", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 1), status: "approved", note: "Booked. Tom covers Babies handover with Grace." },
    { id: "lv-lh-3", person_name: "Grace Lowe", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 3), status: "requested", note: "Asked in the app · EYTS probation week." },
  ],
  nursery: {
    children: [
      { id: "child-ava-quinn", company: "Little Horizons Nursery", child_name: "Ava Quinn", born_on: "2024-03-14", room: "Babies", key_person: "Priya Shah", contact_name: "Ada Quinn", contact_phone: "", allergies: "None recorded", notes: "", immunisation: "", dietary: "", safeguarding_flag: false, preferred_name: "Ava", sessions: "Mon–Fri mornings", funding_type: "", medical_notes: "" },
      { id: "child-isla-brooks", company: "Little Horizons Nursery", child_name: "Isla Brooks", born_on: "2023-06-02", room: "Toddlers", key_person: "Tom Pell", contact_name: "Nia Brooks", contact_phone: "", allergies: "None recorded", notes: "Off sick today — temperature (mum rang 07:45).", immunisation: "", dietary: "", safeguarding_flag: false, preferred_name: "Isla", sessions: "Mon–Thu", funding_type: "", medical_notes: "" },
      { id: "child-yusuf-jackson", company: "Little Horizons Nursery", child_name: "Yusuf Jackson", born_on: "2023-09-19", room: "Toddlers", key_person: "Tom Pell", contact_name: "", contact_phone: "", allergies: "None recorded", notes: "", immunisation: "", dietary: "", safeguarding_flag: false, preferred_name: "Yusuf", sessions: "Tue–Fri", funding_type: "", medical_notes: "" },
      { id: "child-mia-lang", company: "Little Horizons Nursery", child_name: "Mia Lang", born_on: "2022-11-25", room: "Pre-school", key_person: "Grace Lowe", contact_name: "June Lang", contact_phone: "", allergies: "None recorded", notes: "", immunisation: "", dietary: "", safeguarding_flag: false, preferred_name: "Mia", sessions: "Mon–Fri", funding_type: "", medical_notes: "" },
    ],
    attendance: [
      { id: "att-lh-1", company: "Little Horizons Nursery", person_kind: "child", person_name: "Ava Quinn", att_on: TODAY, room: "Babies", status: "in", signed_in_at: at(TODAY, "08:05"), signed_in_by: "Priya Shah", signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "", qualified: false, notes: "" },
      { id: "att-lh-2", company: "Little Horizons Nursery", person_kind: "child", person_name: "Isla Brooks", att_on: TODAY, room: "Toddlers", status: "absent", signed_in_at: null, signed_in_by: null, signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "Temperature — mum rang 07:45", qualified: false, notes: "" },
      { id: "att-lh-3", company: "Little Horizons Nursery", person_kind: "child", person_name: "Yusuf Jackson", att_on: TODAY, room: "Toddlers", status: "in", signed_in_at: at(TODAY, "08:20"), signed_in_by: "Tom Pell", signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "", qualified: false, notes: "" },
      { id: "att-lh-4", company: "Little Horizons Nursery", person_kind: "child", person_name: "Mia Lang", att_on: TODAY, room: "Pre-school", status: "in", signed_in_at: at(TODAY, "08:12"), signed_in_by: "Grace Lowe", signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "", qualified: false, notes: "" },
      { id: "att-lh-5", company: "Little Horizons Nursery", person_kind: "staff", person_name: "Priya Shah", att_on: TODAY, room: "Babies", status: "in", signed_in_at: at(TODAY, "07:28"), signed_in_by: "Priya Shah", signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "", qualified: true, notes: "" },
      { id: "att-lh-6", company: "Little Horizons Nursery", person_kind: "staff", person_name: "Grace Lowe", att_on: TODAY, room: "Pre-school", status: "in", signed_in_at: at(TODAY, "08:58"), signed_in_by: "Grace Lowe", signed_out_at: null, signed_out_by: null, collected_by: null, absence_reason: "", qualified: true, notes: "" },
    ],
    meals: [
      { id: "meal-lh-today", company: "Little Horizons Nursery", day_key: TODAY, breakfast: "Porridge and fruit", lunch: "Example: Vegetable pasta bake", snacks: "Rice cakes and milk", notes: "Nut-free setting · allergens checked at serving" },
    ],
    rooms: [
      { room: "Babies", allowed: 3, children: ["Ava Quinn"], staff: ["Priya Shah"] },
      { room: "Toddlers", allowed: 5, children: ["Isla Brooks", "Yusuf Jackson"], staff: ["Tom Pell"] },
      { room: "Pre-school", allowed: 8, children: ["Mia Lang"], staff: ["Grace Lowe"] },
    ],
  },
  trade: { label: "Nursery", items: [
      { id: "tr-lh-1", kind: "CHILD", title: "Ava Quinn", detail: "Babies room · Settled · Started September 2026", status: "Active" },
      { id: "tr-lh-2", kind: "CHILD", title: "Isla Brooks", detail: "Toddlers room · Settling in · Started December 2026", status: "In progress" },
      { id: "tr-lh-3", kind: "GUARDIAN", title: "Nia Brooks", detail: "Parent record · Isla's settling-in visit booked", status: "Awaiting reply" },
    ] },
};

// ------------------------------------------------------------ rt — The Local Table (restaurant)
// Ported from zSeedRestaurantDemo (legacy app.js:535). People: Sam Rivera,
// Jordan Blake, Alex Chen; guests Kim Shaw, Pat Evans; suppliers Harbour
// Produce, Northwick Wines, Millside Dairy (all in demo_identities).
const RT = {
  code: "rt", name: "The Local Table", trade: "Restaurant", company: "The Local Table", pack: "restaurant",
  attentionItems: [
    "Approve cover while Alex Chen is off",
    "Confirm Saturday 20:00 party booking · Kim Shaw",
    "Chase overdue supplier bill · Harbour Produce",
    "Challenge 25 spot check before evening service",
  ],
  blocked: [
    { id: "blk-rt-cover", title: "The Local Table rota · Alex Chen sick", meta: "Kitchen is one short on the pass until cover is approved", tag: "Rota", tone: "risk", when: "Today" },
    { id: "blk-rt-greens", title: "Lunch prep · Harbour Produce late", meta: "Salad and greens board waits on the delayed delivery", tag: "Kitchen", tone: "watch", when: "Today" },
  ],
  approvals: [
    approval("ap-rt-cover", "The Local Table · cover while Alex Chen is off", "Sample · Jordan Blake covers pass while Alex is off sick", "person-jordan-blake"),
    approval("ap-rt-overtime", "Overtime · Sam Rivera · Friday late service", "Sample · head chef stayed for the 20-cover party", "person-sam-rivera"),
    approval("ap-rt-holiday", "Holiday · Sam Rivera · two days after the party", "Sample · asked in the app · waiting for approval", "person-sam-rivera"),
  ],
  tasks: [
    taskRec("task-rt-party", "Confirm Saturday party menu and allergens · Kim Shaw", TODAY, "High", "Front of house", { clientProfileId: "cl-rt-shaw", client_profile_id: "cl-rt-shaw" }),
    taskRec("task-rt-bill", "Chase overdue supplier bill · Harbour Produce · RT-SUP-220", OVERDUE, "High", "Finance admin"),
    taskRec("task-rt-fridge", "Log walk-in fridge temperatures before service", TODAY, "Normal", "Kitchen"),
    taskRec("task-rt-menu", "Print the Saturday set menu for the Shaw party", SOON, "Normal", "Front of house", { clientProfileId: "cl-rt-shaw", client_profile_id: "cl-rt-shaw" }),
    doneTask("task-rt-opening", "Complete opening checks and fridge logs", "Normal", "Kitchen"),
  ],
  contacts: [
    contactRec("ct-rt-kim", "Kim Shaw", "The Local Table", "Guest · Saturday party of 12", "Client", "Active", 1, "Two nut allergies · set menu to confirm.", "cl-rt-shaw"),
    contactRec("ct-rt-pat", "Pat Evans", "The Local Table", "Guest · Friday Table 4", "Client", "Active", 3, "Window table if free · one vegetarian main.", "cl-rt-evans"),
    contactRec("ct-rt-harbour", "Harbour Produce", "Harbour Produce", "Supplier · produce", "Supplier", "Active", 2, "Greens delivery delayed until after 11:00."),
    contactRec("ct-rt-wines", "Northwick Wines", "Northwick Wines", "Supplier · wines", "Supplier", "Prospect", 8, "December wine list quote requested."),
  ],
  clients: [
    clientRec("cl-rt-shaw", "RT-EVT-001", "Shaw Party Booking", "active", "12 covers · Saturday 20:00 · two nut allergies."),
    clientRec("cl-rt-evans", "RT-EVT-002", "Evans Table Booking", "active", "Friday Table 4 · window table if free."),
    clientRec("cl-rt-regulars", "RT-EVT-003", "Weekend Regulars", "archived", "Sample archived booking group."),
  ],
  drafts: [
    draftRec("dr-rt-1", "Saturday party menu — confirmation", "Kim Shaw", "Hi Kim,\n\nConfirming Saturday's set menu for 12, with a nut-free dessert tray for your two guests with allergies.\n\nBest wishes,\nThe Local Table"),
    draftRec("dr-rt-2", "Delivery window on Tuesday", "Harbour Produce", "Hello,\n\nPlease can Tuesday's greens arrive in the 08:30 window? Late delivery holds up lunch prep.\n\nThank you,\nThe Local Table"),
  ],
  travelRequests: [
    { id: "tr-rt-1", destination: "London", purpose: "Supplier tasting for the spring menu", dates: NEXTMON, date: NEXTMON, status: "Options needed", budget: 180, budgetPence: 18000, origin: "The Local Table" },
  ],
  activity: [
    { id: "act-rt-1", title: "Opening checks completed and fridge logs filed", when: at(TODAY, "09:05"), detail: "Sample activity · demo data" },
    { id: "act-rt-2", title: "Harbour Produce reported a delivery delay", when: at(YEST, "18:40"), detail: "Sample activity · demo data" },
    { id: "act-rt-3", title: "Sam Rivera asked for holiday after the party weekend", when: at(YEST, "12:10"), detail: "Waiting in Approvals · demo data" },
  ],
  supportCases: [
    { id: "sup-rt-1", subject: "Help with supplier invoice records", status: "Open", status_label: "Open", created_at: at(YEST, "09:30"), replies: [] },
  ],
  finance: [
    finRow("inv-rt-hp-220", "RT-SUP-220", "Harbour Produce · The Local Table", 312, OVERDUE, "unpaid"),
    finRow("inv-rt-wine-88", "RT-SUP-88", "Northwick Wines · The Local Table", 186, SOON, "unpaid"),
    finRow("inv-rt-dairy-41", "RT-SUP-41", "Millside Dairy · standing order", 94, TODAY, "paid"),
  ],
  documents: [
    doc("doc-rt-premises", "Premises licence PL-LOCAL-1041.pdf", "Licence", "On-sales · Challenge 25", "Sample premises licence for The Local Table."),
    doc("doc-rt-allergen", "Allergen matrix · Autumn menu.pdf", "Matrix", "Risotto dairy · brownie gluten · nut-free tray", "Sample allergen matrix for The Local Table autumn menu."),
    doc("doc-rt-sfbb", "Safer Food Better Business.pdf", "Procedure", "Opening checks and fridge logs", "Sample food safety pack."),
    doc("doc-rt-menu", "Saturday set menu · Shaw party.pdf", "Menu", "12 covers · two nut allergies", "Sample set menu draft for the Kim Shaw booking."),
    doc("doc-rt-hp", "Harbour Produce invoice RT-SUP-220.pdf", "Invoice", "Overdue · £312", "Sample supplier invoice awaiting payment."),
  ],
  members: [
    ownerMember(),
    member("person-sam-rivera", "Sam Rivera", "", "Head chef"),
    member("person-jordan-blake", "Jordan Blake", "", "Front of house lead"),
    member("person-alex-chen", "Alex Chen", "", "Sous chef"),
  ],
  staff: [
    staffRec("person-sam-rivera", "The Local Table", "Sam Rivera", "Head chef"),
    staffRec("person-jordan-blake", "The Local Table", "Jordan Blake", "Front of house lead"),
    staffRec("person-alex-chen", "The Local Table", "Alex Chen", "Sous chef"),
  ],
  meetings: [
    meetingRec("meet-rt-briefing", "The Local Table", "Pre-service briefing", TODAY, "16:00", "Pass", "Sam Rivera, Jordan Blake", "Saturday party notes · Alex off"),
    meetingRec("meet-rt-supplier", "The Local Table", "Supplier catch-up · Harbour Produce", SOON, "10:00", "Office", "Sam Rivera", "Greens delay and Tuesday window"),
  ],
  events: [
    calEvent("ev-rt-briefing", "Pre-service briefing", TODAY, "16:00", "16:30", "The Local Table", "Pass · Saturday party notes · Alex off"),
    calEvent("ev-rt-supplier", "Supplier catch-up · Harbour Produce", SOON, "10:00", "10:30", "Office", "Greens delay and Tuesday window"),
  ],
  messages: [
    { id: "msg-rt-1", title: "Guest · Kim Shaw · Saturday private room for 12", meta: "Unread · two nut allergies · confirm set menu and nut-free dessert tray", sender: "Kim Shaw", subject: "Saturday private room for 12", when: "Today 09:10", unread: true },
    { id: "msg-rt-2", title: "Supplier · Harbour Produce delivery delay", meta: "Unread · greens arrive after 11:00 instead of 08:30", sender: "Harbour Produce", subject: "Delivery delay", when: "Yesterday 18:40", unread: true },
    { id: "msg-rt-3", title: "Guest · Pat Evans · Friday Table 4", meta: "Read · window table if free · one vegetarian main", sender: "Pat Evans", subject: "Friday Table 4", when: "Yesterday 11:20", unread: false },
  ],
  reminders: [
    { id: "rem-rt-fridge", title: "Walk-in fridge temperature check", due_on: TODAY, meta: "Kitchen opening checklist · log before 09:00" },
    { id: "rem-rt-party", title: "Confirm Saturday party menu and allergens", due_on: SOON, meta: "Kim Shaw · 12 covers · Jordan Blake" },
    { id: "rem-rt-c25", title: "Challenge 25 spot check", due_on: TODAY, meta: "Bar and table service before evening rush" },
  ],
  leave: [
    { id: "lv-rt-1", person_name: "Alex Chen", kind: "sick", start_on: YEST, end_on: TODAY, status: "recorded", note: "Called in with a temperature. Jordan covers the pass." },
    { id: "lv-rt-2", person_name: "Jordan Blake", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 1), status: "approved", note: "Booked. Sam covers front of house." },
    { id: "lv-rt-3", person_name: "Sam Rivera", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 2), status: "requested", note: "Asked in the app · two days after the party weekend." },
  ],
  nursery: null,
  trade: {
    label: "Bookings",
    items: [
      { id: "bk-rt-shaw", title: "Kim Shaw · Saturday private room", detail: "12 covers · 20:00 · two nut allergies · set menu and nut-free dessert tray", when: "Saturday 20:00" },
      { id: "bk-rt-evans", title: "Pat Evans · Friday Table 4", detail: "Window table if free · one vegetarian main", when: "Friday 19:00" },
    ],
  },
};

// ------------------------------------------------------------ cn — Hartley Builders (construction)
// Ported from zSeedConstructionDemo (legacy app.js:761). People: Dan Hartley,
// Tom Ellis, Lee Ng, J. Morgan; site supervisor Priya Shah appears in the legacy
// cn seed in that role (catalogued in demo_identities via the nursery set).
// Clients/businesses: Sample Homes Ltd, ClearSpan Scaffolding (catalogued).
const CN = {
  code: "cn", name: "Hartley Builders", trade: "Construction", company: "Hartley Builders", pack: "construction",
  attentionItems: [
    "Approve scaffold variation · Riverside mews",
    "Chase overdue invoice · Sample Homes Ltd · HB-2207",
    "CSCS card due soon · Priya Shah",
    "Site induction · Elite Electrics at Oak Street",
  ],
  blocked: [
    { id: "blk-cn-scaffold", title: "Hartley Builders · Riverside mews scaffold", meta: "Brickwork waits on the ClearSpan variation approval", tag: "Site", tone: "risk", when: "Today" },
    { id: "blk-cn-tom", title: "Oak Street · Tom Ellis off sick", meta: "First-fix carpentry waits on cover · Elite Electrics still booked", tag: "Site", tone: "watch", when: "Today" },
  ],
  approvals: [
    approval("ap-cn-scaffold", "Hartley Builders · scaffold variation · Riverside mews", "Sample · ClearSpan Scaffolding · extra week of hire while brickwork finishes", "person-priya-shah-cn"),
    approval("ap-cn-po", "Purchase order · timber · Oak Street extension", "Sample · Tom Ellis needs carcassing for first fix", "person-tom-ellis"),
    approval("ap-cn-holiday", "Holiday · Dan Hartley · two days", "Sample · asked in the app · waiting for approval", "person-dan-hartley"),
  ],
  tasks: [
    taskRec("task-cn-scaffold", "Confirm the Riverside mews scaffold variation", TODAY, "High", "Site", { clientProfileId: "cl-cn-homes", client_profile_id: "cl-cn-homes" }),
    taskRec("task-cn-invoice", "Chase overdue invoice HB-2207 · Sample Homes Ltd", OVERDUE, "High", "Finance admin", { clientProfileId: "cl-cn-homes", client_profile_id: "cl-cn-homes" }),
    taskRec("task-cn-induction", "Run the Oak Street site induction for Lee Ng", TODAY, "Normal", "Site", { clientProfileId: "cl-cn-morgan", client_profile_id: "cl-cn-morgan" }),
    taskRec("task-cn-cscs", "Check Priya Shah's CSCS card renewal date", SOON, "Normal", "Compliance"),
    doneTask("task-cn-briefing", "Hold the Riverside mews morning briefing", "Normal", "Site"),
  ],
  contacts: [
    contactRec("ct-cn-homes", "Sample Homes Ltd", "Sample Homes Ltd", "Client · Riverside mews", "Client", "Active", 1, "Snag list progress note asked for by Friday.", "cl-cn-homes"),
    contactRec("ct-cn-morgan", "J. Morgan", "Oak Street", "Client · rear extension", "Client", "Active", 2, "First-fix walk-through before plasterboard.", "cl-cn-morgan"),
    contactRec("ct-cn-clearspan", "ClearSpan Scaffolding", "ClearSpan Scaffolding", "Supplier · scaffolding", "Supplier", "Active", 1, "Thursday morning elevation drop confirmed."),
    contactRec("ct-cn-parish", "Parish Council", "Parish Council", "Client · hall roof", "Prospect", "Prospect", 6, "Hall roof quote £24,000 awaiting decision.", "cl-cn-parish"),
  ],
  clients: [
    clientRec("cl-cn-homes", "HB-CL-001", "Sample Homes Ltd", "active", "Riverside mews phase 2 · brickwork under way."),
    clientRec("cl-cn-morgan", "HB-CL-002", "J. Morgan", "active", "Oak Street rear extension · first fix under way."),
    clientRec("cl-cn-parish", "HB-CL-003", "Parish Council", "archived", "Hall roof recover · quote awaiting decision."),
  ],
  drafts: [
    draftRec("dr-cn-1", "Riverside mews — progress note", "Sample Homes Ltd", "Hello,\n\nHere is this week's progress note for Riverside mews phase 2, including the scaffold variation waiting for approval.\n\nRegards,\nHartley Builders"),
    draftRec("dr-cn-2", "Oak Street first-fix walk-through", "J. Morgan", "Hello,\n\nConfirming the first-fix walk-through at Oak Street, so you can see the electrics before plasterboard.\n\nRegards,\nHartley Builders"),
  ],
  travelRequests: [
    { id: "tr-cn-1", destination: "Leeds", purpose: "Materials supplier meeting for Oak Street", dates: NEXTMON, date: NEXTMON, status: "Options needed", budget: 150, budgetPence: 15000, origin: "Hartley Builders" },
  ],
  activity: [
    { id: "act-cn-1", title: "Riverside mews morning briefing held", when: at(TODAY, "08:05"), detail: "Sample activity · demo data" },
    { id: "act-cn-2", title: "ClearSpan confirmed Thursday's delivery window", when: at(YEST, "15:50"), detail: "Sample activity · demo data" },
    { id: "act-cn-3", title: "Dan Hartley asked for two days' holiday", when: at(YEST, "09:20"), detail: "Waiting in Approvals · demo data" },
  ],
  supportCases: [
    { id: "sup-cn-1", subject: "Help with site record templates", status: "Open", status_label: "Open", created_at: at(YEST, "08:45"), replies: [] },
  ],
  finance: [
    finRow("inv-cn-hb-2207", "HB-2207", "Sample Homes Ltd · Riverside mews phase 2", 48500, OVERDUE, "unpaid", "cl-cn-homes"),
    finRow("inv-cn-hb-2208", "HB-2208", "J. Morgan · Oak Street rear extension", 12500, SOON, "unpaid", "cl-cn-morgan"),
    finRow("inv-cn-hb-2209", "HB-2209", "Parish Council · Hall roof deposit", 2000, TODAY, "paid", "cl-cn-parish"),
  ],
  documents: [
    doc("doc-cn-rams-riv", "RAMS · Brickwork Riverside.pdf", "Risk assessment", "Scaffold and exclusion zones · Riverside mews", "Sample RAMS for Hartley Builders · Riverside mews brickwork."),
    doc("doc-cn-rams-oak", "RAMS · Roof work Oak Street.pdf", "Method statement", "Edge protection sign-off outstanding", "Sample RAMS for Oak Street roof recover."),
    doc("doc-cn-el", "Employers liability EL-HB-9012.pdf", "Certificate", "Displayed in the yard office", "Sample employers liability certificate."),
    doc("doc-cn-cscs", "CSCS register.xlsx", "Register", "Priya Shah · Tom Ellis · Dan Hartley", "Sample CSCS cards register for Hartley Builders."),
    doc("doc-cn-quote-hall", "Hall roof recover quote.pdf", "Quote", "Parish Council · £24,000", "Sample quote awaiting decision."),
  ],
  members: [
    ownerMember(),
    member("person-dan-hartley", "Dan Hartley", "", "Contracts manager"),
    member("person-priya-shah-cn", "Priya Shah", "", "Site supervisor"),
    member("person-tom-ellis", "Tom Ellis", "", "Carpenter"),
    member("person-lee-ng", "Lee Ng", "", "Electrician · subcontractor"),
  ],
  staff: [
    staffRec("person-dan-hartley", "Hartley Builders", "Dan Hartley", "Contracts manager"),
    staffRec("person-priya-shah-cn", "Hartley Builders", "Priya Shah", "Site supervisor", { notes: "CSCS Gold Supervisor · card due soon" }),
    staffRec("person-tom-ellis", "Hartley Builders", "Tom Ellis", "Carpenter"),
    staffRec("person-lee-ng", "Hartley Builders", "Lee Ng", "Electrician · subcontractor"),
  ],
  meetings: [
    meetingRec("meet-cn-site", "Hartley Builders", "Riverside mews morning briefing", TODAY, "07:30", "Riverside mews", "Dan Hartley, Priya Shah", "Scaffold plan"),
    meetingRec("meet-cn-oak", "Hartley Builders", "Oak Street progress with client", TODAY, "14:00", "Oak Street", "Tom Ellis, Dan Hartley", "First fix walk-through · J. Morgan"),
  ],
  events: [
    calEvent("ev-cn-site", "Riverside mews morning briefing", TODAY, "07:30", "08:00", "Riverside mews", "Dan Hartley · Priya Shah · scaffold plan"),
    calEvent("ev-cn-oak", "Oak Street progress with client", TODAY, "14:00", "15:00", "Oak Street", "First fix walk-through · J. Morgan"),
  ],
  messages: [
    { id: "msg-cn-1", title: "Client · Sample Homes Ltd · Riverside snag list", meta: "Unread · asks for a progress note by Friday", sender: "Sample Homes Ltd", subject: "Riverside snag list", when: "Today 08:25", unread: true },
    { id: "msg-cn-2", title: "Supplier · ClearSpan Scaffolding · delivery window", meta: "Unread · confirming Thursday morning elevation drop at Riverside mews", sender: "ClearSpan Scaffolding", subject: "Delivery window", when: "Yesterday 15:50", unread: true },
    { id: "msg-cn-3", title: "Client · J. Morgan · Oak Street first-fix walk-through", meta: "Read · wants to see electrics before plasterboard", sender: "J. Morgan", subject: "Oak Street first-fix walk-through", when: "Yesterday 16:10", unread: false },
  ],
  reminders: [
    { id: "rem-cn-induct", title: "Site induction · Oak Street extension", due_on: TODAY, meta: "Elite Electrics · Lee Ng starting this afternoon" },
    { id: "rem-cn-cscs", title: "CSCS check · Priya Shah card due soon", due_on: SOON, meta: "Gold Supervisor · Riverside mews" },
    { id: "rem-cn-gen", title: "Generator G-4 service booking", due_on: TODAY, meta: "Yard · before next hire-out" },
  ],
  leave: [
    { id: "lv-cn-1", person_name: "Tom Ellis", kind: "sick", start_on: YEST, end_on: TODAY, status: "recorded", note: "Called in from Oak Street with a temperature." },
    { id: "lv-cn-2", person_name: "Priya Shah", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 1), status: "approved", note: "Booked. Dan covers Riverside briefing." },
    { id: "lv-cn-3", person_name: "Dan Hartley", kind: "holiday", start_on: NEXTMON, end_on: addDays(NEXTMON, 2), status: "requested", note: "Asked in the app." },
  ],
  nursery: null,
  trade: {
    label: "Sites",
    items: [
      { id: "site-cn-riverside", title: "Riverside mews", detail: "Phase 2 brickwork · Sample Homes Ltd · scaffold variation waiting", when: "Live site" },
      { id: "site-cn-oak", title: "Oak Street extension", detail: "Rear extension · J. Morgan · first fix under way", when: "Live site" },
      { id: "site-cn-hall", title: "Hall roof recover", detail: "Parish Council · quote £24,000 awaiting decision", when: "Quoted" },
    ],
  },
};

export const DEMO_DATASETS = Object.freeze({ lh: LH, rt: RT, cn: CN });
export function demoDataset(code) { return DEMO_DATASETS[code] || null; }

// ------------------------------------------------------------ demo approval decisions overlay
// (Follow-up fix, 23 Dec 2026.) The Approvals page (approvals.js, unchanged)
// records an owner's demo decision in sessionStorage under this key as
// { "<approval id>": "Approved" | "Rejected" } and dispatches
// zintria:records-changed. This layer is the one reader of that overlay:
// every demo surface that lists or counts PENDING approvals (the /approvals
// resolver, the /dashboard payload, demoShellCounts) excludes decided rows,
// so My Day, the HR queue painter and the sidebar pill agree with the
// Approvals page. The unfiltered /approvals read returns decided rows with
// their decision as the status, so the Approvals page's Decision history
// still paints. Nothing here decides anything — it only hides rows the
// owner already decided. Approval ids are demo-prefixed (ap-lh-*, ap-rt-*,
// ap-cn-*) and a read only ever filters the ACTIVE demo's own rows by id,
// so a decision recorded in one demo cannot match a row in another.
const DEMO_APPROVAL_DECISIONS_KEY = "zintria_demo_approval_decisions";
export function demoApprovalDecisions() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DEMO_APPROVAL_DECISIONS_KEY) || "{}");
    const out = {};
    if (raw && typeof raw === "object") {
      for (const [id, v] of Object.entries(raw)) {
        const s = String(v || "").toLowerCase();
        if (s === "approved") out[id] = "Approved";
        else if (s === "rejected") out[id] = "Rejected";
      }
    }
    return out;
  } catch { return {}; }
}
// Pair-19: approvals CREATED inside a demo (today: Launch & Growth's
// "Request approval") are stored per demo code in sessionStorage — the
// demo equivalent of theirs' state.approvals.unshift — and merged into
// every approvals read for that demo only, so a campaign submitted in lh
// can never appear in rt/cn. Decisions on them ride the existing
// decisions overlay above (ids are unique per demo).
const DEMO_ADDED_APPROVALS_KEY = "zintria_demo_added_approvals";
export function demoAddedApprovals(code) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DEMO_ADDED_APPROVALS_KEY) || "{}");
    const rows = raw && Array.isArray(raw[code]) ? raw[code] : [];
    return rows.filter((a) => a && a.id);
  } catch { return []; }
}
export function demoAddApproval(code, approvalRow) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DEMO_ADDED_APPROVALS_KEY) || "{}");
    const rows = Array.isArray(raw[code]) ? raw[code] : [];
    rows.unshift(approvalRow);
    raw[code] = rows;
    sessionStorage.setItem(DEMO_ADDED_APPROVALS_KEY, JSON.stringify(raw));
  } catch { /* storage blocked */ }
  try { document.dispatchEvent(new CustomEvent("zintria:records-changed")); } catch { /* no document */ }
}
function pendingDemoApprovals(ds) {
  const decided = demoApprovalDecisions();
  return [...demoAddedApprovals(ds.code), ...(ds.approvals || [])].filter((a) => a.status === "pending" && !decided[String(a.id)]);
}
function approvalsWithDemoDecisions(ds) {
  const decided = demoApprovalDecisions();
  return [...demoAddedApprovals(ds.code), ...(ds.approvals || [])].map((a) => (decided[String(a.id)] ? { ...a, status: decided[String(a.id)] } : a));
}
// Shell counts (B1 item C): every badge/pill in the shell is computed from
// the dataset itself — never a hard-coded number.
export function demoShellCounts(code) {
  const ds = DEMO_DATASETS[code];
  if (!ds) return null;
  const openTasks = (ds.tasks || []).filter((t) => !t.done && t.status !== "completed");
  return {
    openTasks: openTasks.length,
    highPriority: openTasks.filter((t) => t.priority === "High").length,
    unread: (ds.messages || []).filter((m) => m.unread || m.read === false).length,
    approvals: pendingDemoApprovals(ds).length,
    overdueInvoices: (ds.finance || []).filter((r) => r.desk_status === "unpaid" && r.due_at < TODAY).length,
  };
}
for (const ds of [LH, RT, CN]) ds.dashboard = buildDashboard(ds);

// ------------------------------------------------------------ Launch & Growth seeds (pair-19, 23 Dec 2026)
// Each demo's OWN example campaign, brand story and Creative Lab concepts —
// in that business's voice, never Zintria's marketing. The campaign is an
// ordinary record (example: true) served by the records/marketing route
// below; the page's session overlay makes it deletable like any record.
LH.marketing = [marketingRec("mkt-lh-open-morning", {
  campaign: "Little Horizons Open Morning", channel: "Instagram", audience: "Parents choosing a nursery",
  hook: "FIRST MORNING. NO TEARS AT THE GATE.",
  goal: "Help local parents picture their child's first settled morning at Little Horizons and book a show-round.",
  script: "The gate opens. A small hand lets go, waves, and runs straight to the water tray. Settling in does not have to start with tears. Come and see a Little Horizons morning for yourself — show-rounds this week.",
  caption: "The first morning matters. At Little Horizons, settling-in starts with a familiar face, a favourite corner and time to say goodbye properly. Book a show-round and see the Babies, Toddlers and Pre-school rooms in action. #LittleHorizons #NurseryPlaces",
})];
LH.marketingStory = {
  eyebrow: "LITTLE HORIZONS NURSERY · OUR STORY",
  headline: "Where first mornings feel easy.",
  body: "Do not begin with a list of rooms and ratios. Put a parent at the gate on the first morning: the wobble, the wave, then the relief of a child who runs in happily. Only after they can picture that morning do we talk about places, sessions and fees.",
  mockLabel: "FIRST MORNING · SHOW-ROUND DAY", mockLines: ["SETTLE IN.", "JOIN IN.", "GROW."], mockFoot: "LITTLE HORIZONS NURSERY",
};
LH.marketingConcepts = {
  a: { audience: "Parents choosing a nursery", tab: "I am choosing a nursery",
    hook: "FIRST MORNING. NO TEARS AT THE GATE.",
    opening: "Open at the gate: a parent crouches for one last hug while the room beyond is already busy and calm.",
    reveal: "Show the real settling-in routine: the key person's welcome, the child's peg and photo, and the parent update sent before lunch. Use genuine nursery captures, clearly labelled as demo material here.",
    payoff: "The parent leaves knowing who is caring for their child, what the morning looks like and when they will hear how it went.",
    cta: "Book a show-round", goal: "Help parents picture a settled first morning at Little Horizons.",
    script: "The gate opens. A small hand lets go, waves, and runs straight to the water tray. Settling in does not have to start with tears. Come and see a Little Horizons morning for yourself.",
    caption: "The first morning matters. Book a show-round at Little Horizons and see settling-in done gently. #LittleHorizons #NurseryPlaces" },
  b: { audience: "Nursery practitioners", tab: "I work in early years",
    hook: "A TEAM THAT COVERS FOR EACH OTHER.",
    opening: "Open at lunch cover: a practitioner is off sick and the rota still works, because cover was arranged before the children noticed anything.",
    reveal: "Show the real rota and room ratios for Babies, Toddlers and Pre-school on a normal busy day. Label demo figures as demo figures.",
    payoff: "Practitioners see a setting where ratios hold, breaks happen and nobody is left alone with too many children.",
    cta: "See current roles", goal: "Show early-years practitioners a nursery where the rota is planned, not improvised.",
    script: "Someone is off sick. The rota still works. Ratios hold, breaks happen, and the children never feel the scramble. That is a Little Horizons day — come and work in one.",
    caption: "Planned rotas, held ratios, proper breaks. See the roles open at Little Horizons. #EarlyYearsJobs #LittleHorizons" },
};
RT.marketing = [marketingRec("mkt-rt-saturday-table", {
  campaign: "Saturday at The Local Table", channel: "Instagram", audience: "Guests booking a table",
  hook: "SATURDAY. TWELVE SEATS. ONE LONG LUNCH.",
  goal: "Help guests picture a Saturday party lunch at The Local Table and book the table before the weekend fills.",
  script: "Twelve seats. The set menu is on the table, the nut-free desserts are ready, and nobody has to ask what is safe to eat. Book your Saturday at The Local Table.",
  caption: "Saturday, sorted. Set menus for parties of twelve, allergens checked before you sit down, and the good table by the window if you ask early. Book at The Local Table. #TheLocalTable #SaturdayLunch",
})];
RT.marketingStory = {
  eyebrow: "THE LOCAL TABLE · OUR STORY",
  headline: "The table everyone gathers round.",
  body: "Do not begin with a menu list. Put a guest at the door on Saturday: the room already warm, their table ready, dietary needs handled before anyone sits down. Only after they can picture that lunch do we talk about set menus and bookings.",
  mockLabel: "SATURDAY · PARTY OF TWELVE", mockLines: ["SIT DOWN.", "PASS IT ROUND.", "STAY LONGER."], mockFoot: "THE LOCAL TABLE",
};
RT.marketingConcepts = {
  a: { audience: "Guests booking a table", tab: "I am booking a table",
    hook: "SATURDAY. TWELVE SEATS. ONE LONG LUNCH.",
    opening: "Open mid-service: a party of twelve sits down and the first plates land while the room is still laughing about the journey.",
    reveal: "Show the real Saturday set menu and the allergen matrix the kitchen works from. Label demo dishes as demo dishes.",
    payoff: "Guests see a booking where numbers, allergies and timing were sorted before they arrived.",
    cta: "Book a table", goal: "Help guests picture an easy Saturday party lunch at The Local Table.",
    script: "Twelve seats. The set menu is on the table and the allergen checks are done. Book your Saturday at The Local Table.",
    caption: "Saturday, sorted. Book the party table at The Local Table. #TheLocalTable #SaturdayLunch" },
  b: { audience: "Event organisers", tab: "I organise events",
    hook: "ONE BOOKING. EVERY DETAIL CONFIRMED.",
    opening: "Open on the confirmation: covers, set menu, allergies and timings agreed in one message, days before the event.",
    reveal: "Show the real booking record for a party: covers, menu choices and the two nut allergies flagged for the kitchen.",
    payoff: "The organiser arrives to a room that is ready, instead of re-explaining the booking at the door.",
    cta: "Plan your event", goal: "Show organisers that a Local Table booking is confirmed properly, once.",
    script: "Covers confirmed. Menu confirmed. Allergens flagged for the kitchen. One booking, every detail in place — plan your event at The Local Table.",
    caption: "Parties and events, confirmed properly. Plan yours at The Local Table. #TheLocalTable #Events" },
};
CN.marketing = [marketingRec("mkt-cn-finished-properly", {
  campaign: "Finished Properly — Hartley Builders", channel: "Facebook", audience: "Homeowners planning work",
  hook: "NO SURPRISES. JUST A FINISHED JOB.",
  goal: "Help homeowners picture building work that is quoted clearly, staged fairly and finished properly, and ask for a quote.",
  script: "The scaffold variation was agreed before the brickwork waited. The stage payment followed finished work, not promises. That is how Hartley Builders runs a job — ask us for a quote.",
  caption: "Building work without the surprises: clear quotes, variations agreed in writing before work starts, and payments tied to finished stages. Hartley Builders, Riverside mews and Oak Street. #HartleyBuilders #FinishedProperly",
})];
CN.marketingStory = {
  eyebrow: "HARTLEY BUILDERS · OUR STORY",
  headline: "Finished properly, agreed in writing.",
  body: "Do not begin with a list of trades. Put a homeowner at the site gate: the variation they already agreed in writing, the stage that is actually finished, then the relief of a job moving without surprises. Only after they can picture that do we talk about quotes and start dates.",
  mockLabel: "RIVERSIDE MEWS · PHASE 2", mockLines: ["AGREED FIRST.", "BUILT PROPERLY.", "FINISHED."], mockFoot: "HARTLEY BUILDERS",
};
CN.marketingConcepts = {
  a: { audience: "Homeowners planning work", tab: "I am planning building work",
    hook: "NO SURPRISES. JUST A FINISHED JOB.",
    opening: "Open on site at the morning briefing: today's stage, who is on it, and the one decision the homeowner has already seen in writing.",
    reveal: "Show the real job record: the scaffold variation agreed before brickwork, and the stage payment tied to finished work.",
    payoff: "The homeowner sees work that moves in agreed stages, with nothing extra appearing unannounced.",
    cta: "Ask for a quote", goal: "Help homeowners picture building work run in clear, agreed stages.",
    script: "The variation was agreed before the work. The payment followed the finished stage. Ask Hartley Builders for a quote.",
    caption: "Clear quotes, written variations, staged payments. Ask Hartley Builders for a quote. #HartleyBuilders" },
  b: { audience: "Site tradespeople", tab: "I work on site",
    hook: "KNOW THE JOB BEFORE YOU REACH THE GATE.",
    opening: "Open at the gate: an induction done, cards checked, and the day's briefing already clear before tools come out.",
    reveal: "Show the real site routine: induction records, CSCS checks and the morning briefing for Riverside mews.",
    payoff: "Tradespeople see a site that is organised before they arrive, not sorted out around them.",
    cta: "See site roles", goal: "Show tradespeople a builder whose sites are planned and properly run.",
    script: "Induction done. Cards checked. Briefing clear. Hartley Builders sites are ready before you are — see the roles open.",
    caption: "Organised sites, proper inductions, clear briefings. See roles at Hartley Builders. #HartleyBuilders #ConstructionJobs" },
};


// ------------------------------------------------------------ search (spec item 3: in-demo search
// searches ONLY the active demo's dataset)
function searchEntries(ds) {
  const out = [];
  const push = (type, id, title, snippet) => out.push({ entity_type: type, entity_id: id, title, snippet: snippet || "", rank: 1 });
  for (const d of ds.documents) push("document", d.id, d.title, (d.structured && d.structured.about) || "");
  for (const f of ds.finance) push("invoice", f.id, f.reference + " · " + f.party_name, f.status_label);
  for (const m of ds.meetings) push("meeting", m.id, m.title, m.notes || "");
  for (const s of ds.staff) push("person", s.id, s.full_name, s.job_role);
  for (const msg of ds.messages) push("message", msg.id, msg.title, msg.meta || "");
  for (const t of ds.tasks || []) push("task", t.id, t.title, (t.priority || "") + " · " + (t.source || ""));
  for (const c of ds.contacts || []) push("contact", c.id, c.name, (c.role || "") + " · " + (c.company || ""));
  for (const c of ds.clients || []) push("client", c.id, c.displayName, c.privateNotes || "");
  for (const d of ds.drafts || []) push("draft", d.id, d.subject, d.recipient_name || "");
  for (const ev of ds.events || []) push("event", ev.id, ev.title, ev.location || "");
  for (const tr of ds.travelRequests || []) push("travel", tr.id, tr.destination + " · " + tr.purpose, tr.status || "");
  for (const a of ds.approvals || []) push("approval", a.id, a.action_summary, a.reason || "");
  if (ds.nursery) for (const c of ds.nursery.children) push("child", c.id, c.child_name, c.room + " · key person " + c.key_person);
  for (const t of (ds.trade && ds.trade.items) || []) push("record", t.id, t.title, t.detail || "");
  push("workspace", ds.code, ds.company, ds.trade + " · Demo workspace");
  return out;
}

// ------------------------------------------------------------ nursery payloads (lh; honest empties elsewhere)
function nurserySummary(ds) {
  if (!ds.nursery) return { date: TODAY, totals: { children: 0, in: 0, gone_home: 0, absent: 0, staff_signed_in: 0, accidents: 0, medicine: 0, observations: 0 }, children: [], lists: { children: [], in: [], gone_home: [], absent: [], staff_signed_in: [], accidents: [], medicine: [], observations: [] } };
  const att = ds.nursery.attendance;
  const kids = att.filter((a) => a.person_kind === "child");
  const inNow = kids.filter((a) => a.status === "in");
  const absent = kids.filter((a) => a.status === "absent");
  return {
    date: TODAY,
    totals: { children: ds.nursery.children.length, in: inNow.length, gone_home: 0, absent: absent.length, staff_signed_in: att.filter((a) => a.person_kind === "staff" && a.status === "in").length, accidents: 0, medicine: 1, observations: 0 },
    children: ds.nursery.children.map((c) => ({ child_name: c.child_name, date: TODAY, lines: [c.room + " · key person " + c.key_person], facts: {} })),
    lists: { children: ds.nursery.children.map((c) => ({ child_name: c.child_name })), in: inNow.map((a) => ({ child_name: a.person_name })), gone_home: [], absent: absent.map((a) => ({ child_name: a.person_name, reason: a.absence_reason })), staff_signed_in: att.filter((a) => a.person_kind === "staff" && a.status === "in").map((a) => ({ staff_name: a.person_name })), accidents: [], medicine: [{ title: "Medication · Example: Noah · Calpol 2.5ml at 12:00" }], observations: [] },
  };
}
function nurseryRegister(ds) {
  if (!ds.nursery) return { date: TODAY, company: ds.company, items: [], ratios: null, summary: { date: TODAY, company: ds.company, children_in: 0, children_out: 0, children_absent: 0, staff_in: 0, staff_out: 0, staff_absent: 0, rooms_open: 0, rooms: [], latest: [], children_on_roll: 0 } };
  const att = ds.nursery.attendance;
  const kids = att.filter((a) => a.person_kind === "child");
  const staff = att.filter((a) => a.person_kind === "staff");
  return {
    date: TODAY, company: ds.company, items: att,
    ratios: { date: TODAY, company: ds.company, rooms: ds.nursery.rooms.map((r) => ({ room: r.room, children: r.children.length, staff: r.staff.length })), setting: {}, ratios: {}, legal_two_year_ratio: 5, rule: "Sample register · demo data only" },
    summary: { date: TODAY, company: ds.company, children_in: kids.filter((a) => a.status === "in").length, children_out: 0, children_absent: kids.filter((a) => a.status === "absent").length, staff_in: staff.filter((a) => a.status === "in").length, staff_out: 0, staff_absent: staff.filter((a) => a.status === "absent").length, rooms_open: ds.nursery.rooms.length, rooms: ds.nursery.rooms.map((r) => r.room), latest: att.slice(0, 3), children_on_roll: ds.nursery.children.length },
  };
}

// ------------------------------------------------------------ the resolver (api.js demo read step)
// Returns a Response for a demo-session content read, or null when the path is
// NOT a content read (shell/identity paths the pipeline must pass through:
// /auth/* never carries /tenants/; /permissions/me, /view-as and /pack are
// shell state, and the demo pack rail is phase-2 shell work — see report).
const SHELL_EXEMPT = [/^\/permissions\/me(\?|$)/, /^\/view-as(\?|$)/, /^\/pack(\?|$)/];
// Account/config reads (not workspace content): the caller's own settings and
// preferences, which the shell needs to function and which carry no workspace
// records. Named here so the exemption is explicit and auditable — the same
// philosophy as the write guard's verbatim exemption set (spec item 7).
const CONFIG_EXEMPT = [
  /^\/onboarding\/state(\?|$)/, /^\/country(\?|$)/, /^\/me\//, /^\/business-language(\?|$)/,
  /^\/my-notification-preferences(\?|$)/, /^\/settings\//, /^\/two-step(\?|$)/, /^\/billing\//,
  /^\/transcribe\/usage(\?|$)/, /^\/mail-calendar(\?|$)/, /^\/late-payments\/settings(\?|$)/,
  /^\/gia\/prefs(\?|$)/, /^\/roles\//,
];

export function demoResolve(code, url) {
  const ds = DEMO_DATASETS[code];
  if (!ds) return null;
  // GAP-CLOSING (B1): bare tenant-less paths (gap-pages.js calls
  // "/records/contact", "/calendar/events" with no tenant prefix) are the
  // same demo reads — normalise them here instead of letting them fall
  // through to the network. /auth/me is the demo identity (below).
  if (url === "/auth/me" || url.startsWith("/auth/me?")) {
    return new Response(JSON.stringify({ user_id: "demo-owner", id: "demo-owner", name: "Business Owner", display_name: "Business Owner", email: "", demo_dismissed_companies: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url === "/help/articles" || url.startsWith("/help/articles?")) {
    return new Response(JSON.stringify({ categories: [{ category: "Getting started", articles: [{ id: "help-demo-1", title: "Working in the demo workspace", body: "This demo workspace holds sample information only. Nothing here sends, books or pays anything." }] }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  const m = /^\/tenants\/[^/]+(\/.*)$/.exec(url);
  const bare = !m && /^\/(records|calendar|contacts|clients|tasks|messages|drafts|travel|support-requests|activity|approvals|members|people|finance|office-files|dashboard|search|notes|connections|inbox|cover-requests|handovers|team-board|nursery|children|late-payments|debt-actions|day-lists|capture|intake)(\/|$|\?)/.test(url);
  if (!m && !bare) return null;
  const path = m ? m[1] : url;
  const clean = path.split("?")[0];
  if (SHELL_EXEMPT.some((rx) => rx.test(path))) return null;
  if (CONFIG_EXEMPT.some((rx) => rx.test(clean))) return null;
  const seg = clean.split("/").filter(Boolean);
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
  const ok = (obj) => json(200, obj);
  const items = (arr) => ok({ items: arr });
  const byId = (arr, id) => arr.find((x) => x.id === id) || null;

  if (clean === "/dashboard") {
    // Pending approvals follow the decisions overlay (see above): My Day's
    // Tackle list and approval count drop a decided item.
    const pend = pendingDemoApprovals(ds);
    return ok({
      ...ds.dashboard,
      attention: { ...ds.dashboard.attention, pending_approvals: pend.map((a) => ({ id: a.id, action_summary: a.action_summary, reason: a.reason })) },
      counts: { ...ds.dashboard.counts, pending_approvals: pend.length },
    });
  }
  if (clean === "/search") {
    const q = (new URLSearchParams(path.split("?")[1] || "").get("q") || "").toLowerCase();
    const all = searchEntries(ds);
    const hits = q ? all.filter((e) => (e.title + " " + e.snippet).toLowerCase().includes(q)) : all;
    return ok({ q, items: hits });
  }
  if (clean === "/finance/documents") return items(ds.finance);
  if (seg[0] === "finance" && seg[1] === "documents" && seg[2]) { const r = byId(ds.finance, decodeURIComponent(seg[2])); return r ? ok(r) : json(404, { code: "not_found", message: "Not in this demo." }); }
  if (clean === "/finance/spending") return items([]);
  if (clean === "/debt-actions") return items([]);
  if (clean === "/late-payments/overdue") return items(ds.finance.filter((r) => r.desk_status === "unpaid" && r.due_at < TODAY).map((r) => ({ ...r, days_late: Math.max(1, Math.round((Date.parse(TODAY) - Date.parse(r.due_at)) / 86400000)) })));
  if (clean === "/late-payments/nursery/overdue") {
    if (!ds.nursery) return ok({ items: [], waiting: [] });
    return ok({ items: ds.finance.filter((r) => r.desk_status === "unpaid" && r.due_at < TODAY).map((r) => ({ id: r.id, invoice_no: r.reference, child_name: "Isla Brooks", days_late: 5 })), waiting: [] });
  }
  if (clean === "/office-files") return items(ds.documents);
  if (seg[0] === "office-files" && seg[1]) { const d = byId(ds.documents, decodeURIComponent(seg[1])); return d ? ok(d) : json(404, { code: "not_found", message: "Not in this demo." }); }
  if (clean === "/members") return items(ds.members);
  if (clean === "/approvals") {
    // ?status=pending is the queue read (My Day, HR queue painter): decided
    // rows are filtered OUT. The unfiltered read keeps decided rows with
    // their decision as status, for the Approvals page's Decision history.
    const want = (new URLSearchParams(path.split("?")[1] || "").get("status") || "").toLowerCase();
    if (want === "pending") return items(pendingDemoApprovals(ds));
    return items(approvalsWithDemoDecisions(ds));
  }
  if (clean === "/calendar/events") return ok({ items: ds.events, count: ds.events.length, external_sync_locked: false, live_calendar_write: false });
  if (clean === "/team-board") return ok({ items: [], teammates: ds.members.map((x) => ({ id: x.id, name: x.name })), records: { invoices: ds.finance, tasks: ds.reminders, documents: ds.documents } });
  if (clean === "/notes") return items(ds.messages.map((x) => ({ id: x.id, title: x.title, body: x.meta || "", destination: "notes", where: ds.company })));
  if (clean === "/tasks") {
    const qs = new URLSearchParams(path.split("?")[1] || "");
    const want = (qs.get("status") || "").toLowerCase();
    let rows = ds.tasks || [];
    if (want === "completed") rows = rows.filter((t) => t.done || t.status === "completed");
    else if (want === "open") rows = rows.filter((t) => !t.done && t.status !== "completed");
    return items(rows);
  }
  if (clean === "/contacts") return items(ds.contacts || []);
  if (clean === "/clients") return items(ds.clients || []);
  if (clean === "/drafts") return items(ds.drafts || []);
  if (clean === "/drafts/recipients") return items((ds.contacts || []).map((c) => ({ id: c.id, name: c.name })));
  if (clean === "/travel") return ok({ recent: (ds.travelRequests || []).map((t) => ({ id: t.id, origin: t.origin || ds.company, destination: t.destination, date: t.date || t.dates })), places: [], bookings: [], requests: ds.travelRequests || [], items: ds.travelRequests || [] });
  if (clean === "/travel/requests") return items(ds.travelRequests || []);
  if (clean === "/travel/fare-watches") return ok({ items: [], watches: [] });
  if (clean === "/activity" || clean === "/audit-events" || clean === "/activity-history") return items(ds.activity || []);
  if (clean === "/support-requests") return items(ds.supportCases || []);
  if (clean === "/people") return items(ds.members);
  if (clean === "/connections") return items([]);
  if (clean === "/intake") return items([]);
  if (clean === "/day-lists/mine" || clean === "/day-lists/team") return ok({ items: ds.reminders.map((r) => ({ id: r.id, title: r.title, done: false })) });
  if (clean === "/capture/directory") return ok({ people: ds.members.map((x) => ({ id: x.id, name: x.name, role: x.role })), items: ds.members.map((x) => ({ id: x.id, name: x.name })) });
  if (clean === "/return-on-time") return ok({ rules: [], items: [], period: "month" });
  if (clean === "/travel/fare-alerts") return items([]);
  if (clean === "/inbox/threads") return ok({ items: ds.messages.map((x) => ({ id: x.id, subject: x.subject || x.title, from: x.sender || "", snippet: x.meta || "", unread: !!x.unread, updated_at: at(TODAY, "09:00") })), live_mail: false });
  if (clean === "/messages/inbox") return items(ds.messages.map((x) => ({
    ...x,
    from_name: x.from_name || x.sender || "",
    body: x.body || x.meta || "",
    read: x.read != null ? x.read : !x.unread,
    created_at: x.created_at || at(TODAY, "09:00"),
  })));
  if (clean === "/cover-requests") return items(ds.blocked.map((b) => ({ id: b.id, title: b.title, meta: b.meta, status: "open" })));
  if (clean === "/handovers") return items([]);
  if (clean === "/nursery/summary") return ok(nurserySummary(ds));
  if (clean === "/nursery/register") return ok(nurseryRegister(ds));
  if (clean === "/nursery/ratios") return ok(nurseryRegister(ds).ratios || {});
  if (seg[0] === "records") {
    const kind = seg[1] || "";
    if (seg[2]) {
      const pools = { staff: ds.staff, meeting: ds.meetings, child: ds.nursery ? ds.nursery.children : [], attendance: ds.nursery ? ds.nursery.attendance : [], meal: ds.nursery ? ds.nursery.meals : [], reminder: ds.reminders, trade: (ds.trade && ds.trade.items) || [], contact: ds.contacts || [], client: ds.clients || [], task: ds.tasks || [], travel: ds.travelRequests || [] };
      const row = byId(pools[kind] || [], decodeURIComponent(seg[2]));
      return row ? ok(row) : json(404, { code: "not_found", message: "Not in this demo." });
    }
    switch (kind) {
      case "staff": return ok({ kind, items: ds.staff, role: "owner" });
      case "meeting": return ok({ kind, items: ds.meetings, role: "owner" });
      case "child": return ok({ kind, items: ds.nursery ? ds.nursery.children : [], role: "owner" });
      case "attendance": return ok({ kind, items: ds.nursery ? ds.nursery.attendance : [], role: "owner" });
      case "meal": return ok({ kind, items: ds.nursery ? ds.nursery.meals : [], role: "owner" });
      case "reminder": return ok({ kind, items: ds.reminders, role: "owner" });
      case "trade": return ok({ kind, items: (ds.trade && ds.trade.items) || [], role: "owner", label: (ds.trade && ds.trade.label) || "", company: ds.company });
      case "template": return ok({ kind, items: ds.documents, role: "owner" });
      case "contact": return ok({ kind, items: ds.contacts || [], role: "owner" });
      case "client": return ok({ kind, items: ds.clients || [], role: "owner" });
      case "task": return ok({ kind, items: ds.tasks || [], role: "owner" });
      case "travel": return ok({ kind, items: ds.travelRequests || [], role: "owner" });
      case "marketing": return ok({ kind, items: ds.marketing || [], role: "owner", story: ds.marketingStory || null, concepts: ds.marketingConcepts || null });
      case "marketing-post": return ok({ kind, items: [], role: "owner" });
      default: return ok({ kind, items: [], role: "owner" });
    }
  }
  if (seg[0] === "children" && seg[1]) { const c = ds.nursery ? byId(ds.nursery.children, decodeURIComponent(seg[1])) : null; return c ? ok(c) : json(404, { code: "not_found", message: "Not in this demo." }); }
  // Honest demo empty state for every other tenant content read (spec item 2:
  // an uncovered surface paints the demo's own empty state — it NEVER falls
  // through to the real API).
  return items([]);
}
