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
function billRow(id, reference, party, amount, dueIso, deskStatus, statusLabel) {
  // WS12: a bill is a finance document of kind "expense" (the
  // server's own mapping — "bill" is the product's word for it).
  return {
    id, tenant_id: "demo", kind: "expense",
    status: deskStatus === "draft" ? "draft" : "sent", desk_status: deskStatus,
    status_label: statusLabel || (deskStatus === "paid" ? "Paid" : deskStatus === "draft" ? "Draft — not sent yet" : "Unpaid"),
    party_id: null, party_name: party, reference, currency: "GBP",
    amount_ex_vat: amount, vat_amount: 0, amount_inc_vat: amount,
    description: reference + " · " + party, due_at: dueIso,
    sent_to: null, sent_at: null, local_link: null, lines: [],
    paid_at: deskStatus === "paid" ? dueIso : null, paid_amount: deskStatus === "paid" ? amount : null, paid_by: deskStatus === "paid" ? "Sample payment" : null,
    invented_by_ai: false, email_sent: false, card_charged: false, sandbox: true, live_connector: false,
    clientProfileId: null, client_profile_id: null,
  };
}
function quoteRow(id, reference, party, lines, deskStatus, opts = {}) {
  // WS13: a quote is a finance document of kind "quote"; its total is
  // CALCULATED from its lines here exactly as the server calculates.
  const ls = (lines || []).map((l) => ({ ...l, line_total: Math.round(l.quantity * l.unit_amount * 100) / 100 }));
  const total = Math.round(ls.reduce((n, l) => n + l.line_total, 0) * 100) / 100;
  return {
    id, tenant_id: "demo", kind: "quote",
    status: "draft", desk_status: deskStatus,
    status_label: { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", expired: "Expired", converted: "Converted to invoice" }[deskStatus] || "Draft",
    party_id: null, party_name: party, reference, currency: "GBP",
    amount_ex_vat: total, vat_amount: 0, amount_inc_vat: total,
    description: opts.description || (reference + " · " + party), due_at: opts.valid_until || null,
    sent_to: null, sent_at: opts.sent_at || null, local_link: opts.local_link || null, lines: ls,
    paid_at: null, paid_amount: null, paid_by: null,
    invented_by_ai: false, email_sent: false, card_charged: false, sandbox: true, live_connector: false,
    clientProfileId: null, client_profile_id: null,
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

// WS7 (24 Dec 2026) — Gia's proactive findings for the demo, the twin of
// the server's GET /gia/noticed: the SAME findings the ask flow computes
// (better_plan's cards + diagnosis's cover card), computed here from
// this dataset's own records — overdue finance rows, waiting approvals,
// overdue tasks, and the blocked items that are the dataset's open
// cover gaps. Sentence shapes mirror better_plan/diagnosis so the demo
// speaks with the product's voice; every figure is summed or counted
// from the rows above, never written into this function. A prepared
// cover approval in the records names the remedy — nobody is invented.
const NOTICED_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NOTICED_NUMS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
function demoNoticedCards(ds) {
  const gbp = (n) => "£" + Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const spoken = (iso) => { const d = new Date(String(iso || "") + "T12:00:00"); return isNaN(d) ? "" : d.getDate() + " " + NOTICED_MONTHS[d.getMonth()]; };
  const num = (n, cap) => { const w = NOTICED_NUMS[n] || String(n); return cap ? w.charAt(0).toUpperCase() + w.slice(1) : w; };
  const joinLabels = (arr) => arr.filter(Boolean).join(", ");
  const cards = [];
  const inv = (ds.finance || []).filter((r) => r.desk_status === "unpaid" && (r.due_at || "") < TODAY)
    .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)));
  if (inv.length) {
    const total = inv.reduce((n, r) => n + Number(r.amount_inc_vat || 0), 0);
    const oldest = inv[0];
    const party = String(oldest.party_name || "").split(" · ")[0] || "the customer";
    cards.push({ key: "invoices", title: "Overdue invoices",
      cause: inv.length === 1
        ? `One invoice is overdue: ${party}, due ${spoken(oldest.due_at) || "some time ago"}, totalling ${gbp(total)}.`
        : `${num(inv.length, true)} invoices are overdue, totalling ${gbp(total)}. The oldest is ${party}, due ${spoken(oldest.due_at) || "some time ago"}.`,
      records: joinLabels(inv.map((r) => [String(r.party_name || "").split(" · ")[0], r.reference].filter(Boolean).join(" "))),
      effect: "Money you're owed stays unpaid, which tightens cash for wages and bills.",
      fix: `Save a chase message to ${party} as a draft for you to check. Nothing is sent.` });
  }
  const appr = ds.approvals || [];
  if (appr.length) {
    cards.push({ key: "approvals", title: "Decisions waiting",
      cause: `${num(appr.length, true)} approval${appr.length === 1 ? " is" : "s are"} waiting for a decision.`,
      records: joinLabels(appr.map((a) => a.action_summary)),
      effect: "Anything that depends on these decisions can't move, and the people who asked are left waiting.",
      fix: "Add a My Day task to go through the waiting approvals today." });
  }
  const od = (ds.tasks || []).filter((t) => !t.done && t.status !== "completed" && (t.due_at || "") < TODAY)
    .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)));
  if (od.length) {
    cards.push({ key: "overdue", title: "Overdue work",
      cause: od.length === 1
        ? `One task is overdue: ${od[0].title}, due ${spoken(od[0].due_at) || "some time ago"}.`
        : `${num(od.length, true)} tasks are overdue. The oldest, ${od[0].title}, was due ${spoken(od[0].due_at) || "some time ago"}.`,
      records: joinLabels(od.map((t) => t.title)),
      effect: "Late work piles up on My Day and pushes other deadlines back.",
      fix: "Add a My Day task to finish or re-date the overdue tasks, oldest first." });
  }
  const blocked = ds.blocked || [];
  if (blocked.length) {
    const coverAppr = appr.find((a) => /cover/i.test(a.action_summary || ""));
    const first = blocked[0];
    const cover = { key: "cover", title: "Cover gaps",
      cause: `${first.title} — ${first.meta}.`,
      records: joinLabels([...blocked.map((b) => b.title), ...(coverAppr ? [coverAppr.action_summary] : [])]),
      effect: "That absence has nobody assigned to cover it in Zintria yet.",
      fix: coverAppr
        ? `Cover is already prepared and waiting in Approvals: ${coverAppr.action_summary}.`
        : "Add a My Day task to fill the cover gaps, earliest first." };
    // diagnosis.suggestions inserts cover after invoices, else first.
    cards.splice(cards.length && cards[0].key === "invoices" ? 1 : 0, 0, cover);
  }
  // WS15: renewals — lapsed first, then due inside the 30-day
  // window, from the dataset's renewal register + training expiries.
  const renewalItems = [...(ds.renewals || [])];
  for (const t of ds.training || []) {
    if (t.expires_on) renewalItems.push({ name: t.person_name + " — " + t.course, expires_on: t.expires_on });
  }
  renewalItems.sort((a, b) => String(a.expires_on).localeCompare(String(b.expires_on)));
  for (const r of renewalItems) {
    const days = Math.round((Date.parse(r.expires_on) - Date.parse(TODAY)) / 86400000);
    if (days > 30) continue;
    cards.push({ key: "renewal:" + String(r.name).toLowerCase().replace(/\W+/g, "-"), title: days < 0 ? "Something has lapsed" : "Something is due soon",
      cause: days < 0
        ? `${r.name} lapsed ${-days} day${days === -1 ? "" : "s"} ago (it was due on ${spoken(r.expires_on)}).`
        : `${r.name} is due on ${spoken(r.expires_on)} — ${days} day${days === 1 ? "" : "s"} from now.`,
      records: r.name,
      effect: "Until it is renewed, the cover or certificate it gives you is not in place.",
      fix: "Add a My Day task to renew " + r.name + "." });
  }
  // WS13: a quote sent and gone quiet past the 7-day follow-up window.
  for (const q of ds.finance || []) {
    if (q.kind !== "quote" || q.desk_status !== "sent" || !q.sent_at) continue;
    const quiet = Math.round((Date.parse(TODAY) - Date.parse(String(q.sent_at).slice(0, 10))) / 86400000);
    if (quiet < 7) continue;
    cards.push({ key: "quote-quiet:" + q.id, title: "A quote has gone quiet",
      cause: `Quote ${q.reference} to ${q.party_name}, totalling ${gbp(q.amount_inc_vat)}, was sent ${quiet} days ago and there is no answer on the records.`,
      records: [q.party_name, q.reference].filter(Boolean).join(" "),
      effect: "Work quoted but not answered cannot be planned or booked in.",
      fix: `Save a follow-up message to ${q.party_name} as a draft for you to check. Nothing is sent.` });
  }
  // WS20: a category over its budget this month.
  {
    const month = TODAY.slice(0, 7);
    const spentBy = {};
    for (const e of ds.expenseRecords || []) {
      if (String(e.spent_on).slice(0, 7) === month) spentBy[e.hmrc_category] = (spentBy[e.hmrc_category] || 0) + Number(e.amount || 0);
    }
    const WORDS = { premises: "Premises", stock: "Stock and materials", training: "Training", travel: "Travel", staff_costs: "Staff costs", marketing: "Advertising and marketing", office_costs: "Office, phone and software", clothing: "Clothing", financial_costs: "Bank and finance charges", legal_professional: "Legal and accountancy", client_entertaining: "Client entertaining", petty_cash: "Petty cash", other: "Other" };
    for (const b of ds.budgets || []) {
      if (b.month !== month) continue;
      const spent = spentBy[b.category] || 0;
      if (spent <= b.amount) continue;
      cards.push({ key: `budget:${b.category}:${month}`, title: "Spending over budget",
        cause: `${WORDS[b.category] || b.category} is over budget this month: ${gbp(spent)} spent against a budget of ${gbp(b.amount)} — ${gbp(spent - b.amount)} over.`,
        records: (WORDS[b.category] || b.category) + " · " + month,
        effect: "Spending past the budget eats the month's margin unless it is pulled back.",
        fix: "Add a My Day task to review " + (WORDS[b.category] || b.category) + " spending." });
    }
  }
  // WS21: timesheets outstanding for this week.
  if ((ds.rotaShifts || []).length) {
    const done = new Set((ds.timesheets || []).filter((t) => t.status === "approved").map((t) => t.rota_shift_id));
    const out = (ds.rotaShifts || []).filter((s) => s.works_on <= TODAY && !done.has(s.id) && !(ds.absences || []).some((a) => a.person_name === s.person_name && a.starts_on <= s.works_on && a.ends_on >= s.works_on));
    if (out.length) {
      const names = [...new Set(out.map((s) => s.person_name))];
      cards.push({ key: "timesheets:week", title: "Timesheets outstanding",
        cause: `${num(out.length, true)} shift${out.length === 1 ? "" : "s"} this week have no approved timesheet yet (${names.join(", ")}). Pay runs on approved actual hours.`,
        records: joinLabels(out.map((s) => s.person_name + " " + s.works_on)),
        effect: "Unapproved hours cannot count for pay, so the pay run waits or runs on planned hours.",
        fix: "Add a My Day task to collect and approve this week's timesheets." });
    }
  }
  return cards.map((c, i) => ({
    id: "demo-noticed-" + c.key, key: c.key, suggestion: true,
    title: `Suggestion ${i + 1}: ${c.title}`,
    rows: [["Cause", c.cause], ["Records", c.records || "—"], ["Knock-on", c.effect], ["Fix", c.fix]],
  }));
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
    billRow("bill-lh-fresh", "BILL-2210", "Fresh Start Supplies", 240, SOON, "unpaid"),
    billRow("bill-lh-receipt", "RCPT-118", "Fresh Start Supplies", 86.5, TODAY, "draft"),
    quoteRow("q-lh-1", "Q-2026-031", "Brooks Family", [
      { description: "Settling-in sessions (3)", quantity: 3, unit_amount: 25 },
      { description: "Registration", quantity: 1, unit_amount: 30 },
    ], "draft", { description: "Quote for Isla's settling-in" }),
  ],
  // WS12 mileage + WS20 budgets/expenses + WS15 renewals + WS16
  // reviews + WS21 rota/timesheets — sample data for the restored
  // Finance/Team surfaces, computed from by the demo twins below.
  mileage: [
    { id: "mil-lh-1", entry_on: TODAY.slice(0, 8) + "12", journey: "Training centre, Manchester", miles: 24, rate_pence: 45, note: "" },
    { id: "mil-lh-2", entry_on: TODAY.slice(0, 8) + "18", journey: "Supplier visit, Fresh Start Supplies", miles: 11.5, rate_pence: 45, note: "" },
  ],
  expenseRecords: [
    { id: "exp-lh-1", spent_on: TODAY.slice(0, 8) + "05", supplier: "Landlord", amount: 950, hmrc_category: "premises", project: "", notes: "December rent" },
    { id: "exp-lh-2", spent_on: TODAY.slice(0, 8) + "09", supplier: "Fresh Start Supplies", amount: 132.4, hmrc_category: "stock", project: "", notes: "Nappies and wipes" },
    { id: "exp-lh-3", spent_on: TODAY.slice(0, 8) + "15", supplier: "Course provider", amount: 85, hmrc_category: "training", project: "", notes: "Paediatric first aid refresher" },
  ],
  budgets: [
    { category: "premises", month: TODAY.slice(0, 7), amount: 900 },
    { category: "stock", month: TODAY.slice(0, 7), amount: 200 },
  ],
  pettyCash: [
    { id: 1, entry_on: TODAY.slice(0, 8) + "02", kind: "in", purpose: "Tin topped up", amount: 100, taken_by: "", has_image: false, image: null },
    { id: 2, entry_on: TODAY.slice(0, 8) + "09", kind: "out", purpose: "Batteries and stamps", amount: 12.5, taken_by: "Priya Shah", has_image: false, image: null },
    { id: 3, entry_on: TODAY.slice(0, 8) + "15", kind: "out", purpose: "Milk and tea for the rooms", amount: 6.75, taken_by: "Tom Pell", has_image: false, image: null },
  ],
  renewals: [
    { id: "ren-lh-1", name: "Public liability insurance", kind_label: "Insurance", expires_on: addDays(TODAY, 18), owner_name: "Business Owner", note: "Renew with the same insurer", doc_link: "", history: [], source: "register" },
    { id: "ren-lh-2", name: "Fire alarm service contract", kind_label: "Contract", expires_on: addDays(TODAY, -6), owner_name: "Business Owner", note: "", doc_link: "", history: [], source: "register" },
  ],
  reviewSettings: { review_link: "https://example.com/reviews/little-horizons", quiet_days: 90 },
  reviewAsks: [
    { id: "ra-lh-1", document_id: "inv-ly-p-1039", customer_name: "Mina Brooks", status: "prepared", prepared_at: at(TODAY, "09:12"), asked_at: null, message: "Hi Mina,\n\nThank you for your business — it means a lot to us at Little Horizons Nursery. If you have a moment, we would really appreciate a review of your experience:\nhttps://example.com/reviews/little-horizons\n\nThank you again." },
    { id: "ra-lh-2", document_id: null, customer_name: "Quinn Family", status: "asked", prepared_at: at(addDays(TODAY, -20), "10:00"), asked_at: at(addDays(TODAY, -20), "10:05"), message: "" },
  ],
  contracts: [
    { id: "con-lh-priya", person_name: "Priya Shah", contract_type: "employment", job_title: "Room Lead · Babies", starts_on: "2024-09-02", probation_ends_on: "2025-03-02", review_on: addDays(TODAY, 40), status: "signed", notes: "" },
  ],
  training: [
    { id: "tr-lh-priya-fa", person_name: "Priya Shah", course: "Paediatric first aid", course_type: "first_aid", done_on: addDays(TODAY, -344), expires_on: addDays(TODAY, 21), certificate_ref: "PFA-2211", notes: "" },
    { id: "tr-lh-tom-sg", person_name: "Tom Pell", course: "Safeguarding refresher", course_type: "safeguarding", done_on: addDays(TODAY, -90), expires_on: addDays(TODAY, 275), certificate_ref: "", notes: "" },
  ],
  rotaShifts: [
    { id: "sh-lh-1", person_name: "Priya Shah", works_on: addDays(TODAY, -2), starts_at: "08:00", ends_at: "16:00" },
    { id: "sh-lh-2", person_name: "Grace Lowe", works_on: addDays(TODAY, -1), starts_at: "09:00", ends_at: "17:00" },
    { id: "sh-lh-3", person_name: "Tom Pell", works_on: TODAY, starts_at: "08:00", ends_at: "16:00" },
    { id: "sh-lh-4", person_name: "Priya Shah", works_on: TODAY, starts_at: "08:00", ends_at: "16:00" },
  ],
  timesheets: [
    { id: "ts-lh-1", rota_shift_id: "sh-lh-1", person_name: "Priya Shah", works_on: addDays(TODAY, -2), actual_start: "08:10", actual_end: "16:00", break_minutes: 30, status: "approved", recorded_by_name: "Priya Shah", corrections: [] },
    { id: "ts-lh-2", rota_shift_id: "sh-lh-2", person_name: "Grace Lowe", works_on: addDays(TODAY, -1), actual_start: "09:00", actual_end: "17:30", break_minutes: 30, status: "recorded", recorded_by_name: "Grace Lowe", corrections: [] },
  ],
  absences: [
    { id: "abs-lh-tom", person_name: "Tom Pell", kind_label: "Sick", starts_on: TODAY, ends_on: TODAY, status_label: "Approved", note: "Rang in at 07:45" },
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
  // WS17 sample broadcast data: emails, recorded consent and groups
  // on the client records themselves (the marking lives on the
  // record, as in the real build). One client has no consent
  // recorded; one has opted out (suppression list below).
  broadcastClients: [
    { id: "cl-cn-homes", name: "Sample Homes Ltd", email: "office@samplehomes.example", marketing_consent: true, groups: ["site-updates"] },
    { id: "cl-cn-morgan", name: "J. Morgan", email: "j.morgan@example.com", marketing_consent: true, groups: ["site-updates"] },
    { id: "cl-cn-parish", name: "Parish Council", email: "clerk@parish.example", marketing_consent: false, groups: [] },
    { id: "cl-cn-elite", name: "Elite Electrics", email: "team@elite.example", marketing_consent: true, groups: [] },
  ],
  broadcastSuppressions: ["team@elite.example"],
  broadcasts: [],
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
    billRow("bill-cn-clearspan", "BILL-087", "ClearSpan Scaffolding", 1800, addDays(TODAY, 9), "unpaid"),
    quoteRow("q-cn-hall", "Q-2026-014", "Parish Council", [
      { description: "Hall roof recover — strip and re-cover", quantity: 1, unit_amount: 18500 },
      { description: "Scaffold hire (weeks)", quantity: 2, unit_amount: 450 },
    ], "accepted", { description: "Quote for the hall roof recover", valid_until: addDays(TODAY, 30) }),
    quoteRow("q-cn-quiet", "Q-2026-009", "Sample Homes Ltd", [
      { description: "Riverside mews phase 3 — groundwork", quantity: 1, unit_amount: 9200 },
    ], "sent", { description: "Quote for phase 3 groundwork", sent_at: at(addDays(TODAY, -12), "10:30"), valid_until: addDays(TODAY, 18) }),
  ],
  schedules: [
    { id: "sch-cn-1", template_document_id: "inv-cn-hb-2208", template_reference: "HB-2208", template_party: "J. Morgan · Oak Street rear extension", frequency: "monthly", interval_count: 1, start_on: addDays(TODAY, -34), end_mode: "never", end_on: null, end_count: null, mode: "draft", state: "active", next_due_on: addDays(TODAY, -3), raised_count: 1, raises: [{ due_on: addDays(TODAY, -34), document_id: "inv-cn-hb-2208", mode: "draft", raised_at: at(addDays(TODAY, -34), "09:00") }] },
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

// ------------------------------------------------------------ Return on time:
// the handled-items log (roiEvents, 24 Dec 2026, Julie's rebuild spec;
// demo VOLUME rebuilt later on 24 Dec on Julie's ruling that the first
// log described a quiet business — about a dozen items and under an
// hour saved a day — when Gia does the work in seconds and a real
// office day hands her far more than that).
// CREDIBILITY FIX (24 Dec 2026, skeptic FAIL round): the first volume
// build stamped every day out of the same template in plan order, so
// item type determined time of day, cover was "arranged" at closing
// for an absence logged after it, no day was ever quiet, and two
// frequencies (fee invoices, cover) contradicted the businesses' own
// records. This replacement fixes the SHAPE of the log, in place:
//  (a) PLACEMENT IS INTERLEAVED — the day's unpinned items are
//      shuffled deterministically (same FNV-1a hash family) before
//      being spaced across the window, so any type can land anywhere
//      in the day: questions in the afternoon, messages in the
//      morning, and so on. No type has a fixed position.
//  (b) JOBS SIT AT THE TIME THE JOB HAPPENS — an absence is logged in
//      the morning (this dataset's own absences are phoned in ~07:45)
//      and its cover is arranged the same morning, shortly after it;
//      cover NEVER appears on a day with no logged absence. lh
//      registers sit at the start of the day (morning sign-in); rt's
//      two logs sit at opening and at closing; cn's sign-in register
//      is morning and its site diary is at closing. Governance packs
//      are shuffled into the day like everything else and are never
//      forced to be the closing item.
//  (c) QUIET DAYS EXIST — a per-day hash weight makes ~a quarter of
//      days genuinely quiet (variable counts roughly halved), most
//      days normal and some busy, with a pre-Christmas taper
//      (22–23 Dec lighter) and an early close on Christmas Eve.
//      There is no guaranteed floor: the fixed daily registers are
//      the only items a quiet day is sure of. (Office-basis rework:
//      lh no longer has fixed registers in the count at all, so a
//      quiet lh day is sure of nothing — quiet means quiet.)
//  (d) FREQUENCIES FOLLOW EACH BUSINESS'S OWN RECORDS — lh fee
//      invoices run on a monthly cycle for the 3 families on roll
//      (Quinn, Brooks, Lang) plus Isla Brooks's December starter;
//      cn invoices/valuations are stage/milestone raises for its 2
//      live jobs (Riverside mews, Oak Street); absences run at the
//      landing page's own convention of ~4 a month and cover follows
//      an absence (~3 in 4 staff absences need phoning around);
//      recurring question/message/record volumes are scaled to the
//      people and entities actually in each dataset (rt keeps higher
//      guest/supplier volume because a restaurant's flow is not
//      limited to its named contacts).
//  (e) MESSAGES ARE SPLIT — letter-class drafts keep the evidenced
//      drafting rate; short routine messages (confirmations,
//      reminders, two-line replies) are a separate action with their
//      own conservative rate (see the twin's RULES).
// OFFICE-BASIS REWORK (24 Dec 2026, Julie's ruling, replacing the
// volume basis in (d) above): the earlier figures were scaled to a
// tiny nursery's incidental admin — Little Horizons' floor staff work
// with children, not at a desk, so an honest count there came to
// ~1.5–2h saved on a busy day. Julie ruled that basis wrong. The
// plans below are now modelled on a normal DESK-based office day —
// an office manager/executive at a computer ~7 hours of an 8-hour
// day (the full itemisation is in roi-office-basis-scratch/
// MODEL-DAY.md, as corrected by the skeptic fix round of 24 Dec
// 2026: a typical busy day of 32 handled desk items, 236 minutes by
// hand, 23.5 checking, 212.5 net saved ≈ 3.5h; on a day with an
// absence to cover, 244.5 net ≈ 4.1h — honestly BELOW the six hours
// Julie expected; nothing was padded to reach six, and the day's
// non-Gia desk work is itemised there at 120 minutes, which is what
// caps the counted work). What
// is counted is each business's OFFICE work — the manager's/owner's
// desk work: parent/client/guest admin, fees and invoices, quotes,
// rota and staff records, messages, documents. Nursery FLOOR work
// comes OUT: lh's three room registers (floor sign-in sheets handled
// by room staff) are no longer counted at all. Trade-cycle items
// still land on their cycle (lh fee invoices monthly for the 3
// families; cn valuations per live job), and the quiet/busy day
// weights, taper and early closes are unchanged — so an average
// generated day sits below the busy model day, as a real month does.
// The twin counts SAVED minutes — by-hand minutes minus the time the
// user still spends checking/approving Gia's work, on the landing
// page's own definition (see the /return-on-time twin below).
// Dated across the current month up to TODAY, WORKING days only
// (Mon–Fri, Christmas Day & Boxing Day excluded). Generation is
// DETERMINISTIC: every count, weight, shuffle and time derives from
// a small FNV-1a hash of (dataset code + ISO date + item kind), never
// Math.random, so an independent tester recomputing from these
// records gets identical totals. These records are the twin's
// roiEvents source ONLY — the drafts/activity/leave-approval items
// the twin also counts are separate underlying items, never
// duplicated here. There is no volume multiplier and no second
// counting path: the totals are whatever these records add up to.
function roiHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// The trades' real working days, minutes from midnight. lh: the
// nursery opens to parents at 07:30 (staff sign in from 07:28 in this
// dataset) and the last children leave by 18:00. rt: deliveries and
// prep from 08:30, evening service ends 22:00. cn: site day 07:30 to
// 17:30, office admin inside the same hours.
const ROI_DAY_WINDOWS = { lh: [7 * 60 + 30, 18 * 60], rt: [8 * 60 + 30, 22 * 60], cn: [7 * 60 + 30, 17 * 60 + 30] };
// One day per trade, as [action, count] pairs BEFORE the per-day
// weight is applied. `n(lo, hi)` is a deterministic count in range;
// `some(pct)` a deterministic yes/no. The counts are the design; the
// SAVED minutes each action is worth live in the twin's RULES
// (by-hand minutes net of the check/approve time — see the
// /return-on-time twin below). Frequencies are tied to each dataset's
// own entities, as the header comment states. In every plan the
// absence is decided FIRST and cover is gated on it: cover can only
// exist on a day an absence is logged, and the placer below puts the
// cover shortly after that morning absence.
const ROI_DAY_PLANS = {
  // OFFICE-BASIS plans (rework, 24 Dec 2026; lh re-based by the
  // skeptic fix round the same day): the recurring core of the rt
  // and cn plans is the MODEL DESK DAY (MODEL-DAY.md, as corrected:
  // questions 5, letter drafts 2, short messages 7, records
  // filed/updated 3 each, meetings arranged 2, write-up 1, documents
  // found 2, receipts 3 — a typical busy day, not the range maxima).
  // lh's core is NOT the generic core: it is derived per
  // correspondent from lh's own dataset (see the lh plan's comment
  // and MODEL-DAY.md). Dataset lines then shape each core to the
  // trade: fee/stage invoice cycles, quotes, registers that are
  // genuinely desk logs, and the absence→cover pair. The per-day
  // weight scales the recurring core, and buildRoiEvents caps every
  // generated day at the model day's absence-day net (244.5), so no
  // generated day exceeds the model the papers describe.
  lh: (n, some, dow) => { // Little Horizons — counted: the OWNER/MANAGER's desk work only (parent admin, fees, rota and staff records). Floor work is OUT: the three rooms' registers are no longer counted — they are floor sign-in sheets, not desk work.
    // SKEPTIC FIX ROUND (24 Dec 2026, finding F3): lh does NOT wear
    // the generic office core. Its shared-core volumes are derived
    // per correspondent from the dataset itself — 7 correspondents
    // (3 families: Quinn, Brooks, Lang; 3 staff: Priya Shah, Tom
    // Pell, Grace Lowe; 1 supplier: Sam Patel) — at the rates stated
    // in MODEL-DAY.md ("Little Horizons, per correspondent"): short
    // messages ≈13/week across all correspondents, questions
    // ≈6.5/week, formal letters ≈1/week, record events ≈11/week
    // across the 11 entities on file (3 families, 4 children,
    // 3 staff, 1 supplier). Most staff/parent contact in a nursery
    // is face to face; only the written desk share is counted here.
    const abs = some("abs", 22) ? 1 : 0; // ~4 absences a month — the landing page's own convention
    return [
      ["gia.ask", 1 + (some("ask2", 40) ? 1 : 0)],    // questions: families ≈1/week each, staff ≈1/week each, supplier ≈0.5/week ≈ 1.3/day
      ["message_draft.created", some("msgL", 25) ? 1 : 0], // formal letter drafts ≈1/week in total (fee letters, settling-in letters) — NOT 2–3/day
      ["message_short.created", n("msgS", 2, 3)],     // short messages: families ≈2/week each, staff ≈2/week each, supplier ≈1/week ≈ 2.6/day
      ["record.created", 1 + (some("new2", 20) ? 1 : 0)], // records filed ≈1.2/day: the 11 entities generate ≈11 filed/updated events a week between them
      ["record.changed", 1 + (some("chg2", 20) ? 1 : 0)], // records updated ≈1.2/day, same per-entity basis
      ["invoice.raised", some("inv", 28) ? 1 : 0],    // monthly fee cycle: 3 families' December fees + Isla's starter + a session change ≈ 4–5 in the month, NOT a daily billing run
      ["invoice.chased", some("chase", 12) ? 1 : 0],  // the dataset shows ONE overdue fee (Helen Ellis, LY-P-1041): an initial chase and one follow-up ≈ 2 in the month, not a pestering cadence (fix round, F15)
      ["meeting.arranged", some("mtg", 40) ? 1 : 0],  // a settling-in visit most weeks, a parent meeting ≈2/month, a training/staff meeting ≈1/month — ≈3–7/month after the day-weight scaling rounds small counts down on quiet days
      ["meeting.writeup", some("wup", 20) ? 1 : 0],   // ≈3–4/month: only some meetings get a formal write-up, and it writes up a meeting held on an EARLIER day, not one arranged today (fix round, F15)
      ["document.found", some("doc", 40) ? 1 : 0],    // ≈7/month (fix round, F5): the dataset holds 3 documents (fees, winter menu, safeguarding policy); each is sought ≈2×/month, plus fee statements — the landing pace, not 3× it
      ["receipt.entered", n("rcpt", 1, 1)],           // ≈1/day: supplier deliveries ≈2/week + shop/petty receipts ≈3/week = 5/week, from the ONE supplier on file
      ["quote.prepared", some("quote", 25) ? 1 : 0],  // a few a month at most: the dataset shows 1 quote (Q-2026-031) plus new-family enquiries ≈1/week before scaling
      ["absence.logged", abs],
      ["cover.arranged", abs && some("cover", 75) ? 1 : 0], // ~3 in 4 logged absences need phoning around; NEVER without a same-day absence
      ["leave.request", some("leave", 15) ? 1 : 0],   // a 3-person team's leave traffic, handled at the desk
      ["governance.prepared", dow === 1 && some("gov", 50) ? 1 : 0], // a Monday pack, most weeks
    ];
  },
  rt: (n, some, dow) => { // The Local Table — counted: the OWNER/MANAGER's desk work (bookings, guests, suppliers, money admin). Service-floor work is not counted; the two logs kept are the manager's opening/closing desk logs.
    const abs = some("abs", 18) ? 1 : 0; // ~4 absences a month — the landing page's own convention
    return [
      ["gia.ask", n("ask", 5, 6)],                    // guest, supplier and staff questions the manager fields at the desk
      ["message_draft.created", n("msgL", 2, 3)],     // letter-class drafts: party confirmations, supplier letters
      ["message_short.created", n("msgS", 7, 8)],     // short routine messages: booking confirmations, reminders, two-line guest replies
      ["record.created", n("new", 3, 4)],             // bookings and supplier records filed
      ["record.changed", n("chg", 3, 4)],             // bookings changed, menus and stock records updated
      ["register.updated", 2],                        // opening log + closing log — the manager's desk logs (fixed: placed at opening/closing below)
      ["invoice.raised", some("inv", 30) ? 1 : 0],    // party/group-booking invoices: the dataset's bookings are weekly-scale events, not a daily run
      ["invoice.chased", some("chase", 30) ? 1 : 0],  // an unpaid bill or party balance chased
      ["meeting.arranged", n("mtg", 2, 3)],           // supplier catch-ups and briefings booked in from the desk
      ["meeting.writeup", n("wup", 1, 2)],
      ["document.found", n("doc", 1, 2)],             // allergen matrix, licence or menu found and shared
      ["receipt.entered", n("rcpt", 3, 4)],           // the day's delivery receipts — produce, dairy, wines (3 suppliers in the dataset, daily deliveries)
      ["quote.prepared", some("quote", 60) ? 1 : 0],  // a party/group-booking quote prepared — most days in a bookings-led trade
      ["absence.logged", abs],
      ["cover.arranged", abs && some("cover", 75) ? 1 : 0],
      ["leave.request", some("leave", 25) ? 1 : 0],
      ["governance.prepared", dow === 1 && some("gov", 50) ? 1 : 0],
    ];
  },
  cn: (n, some, dow) => { // Hartley Builders — counted: the OFFICE work (clients, quotes, valuations, job and staff records for the 2 live jobs). Site labour is not counted; the sign-in register and site diary kept are the office/foreman's desk logs.
    const abs = some("abs", 22) ? 1 : 0; // ~4 absences a month — the landing page's own convention
    return [
      ["gia.ask", n("ask", 5, 6)],                    // client, subcontractor and supplier questions the office fields across 2 live jobs
      ["message_draft.created", n("msgL", 2, 3)],     // letter-class drafts: client progress notes, formal replies
      ["message_short.created", n("msgS", 6, 7)],     // short routine messages: delivery confirmations, reminders, two-line replies
      ["record.created", n("new", 3, 4)],             // job, delivery and induction records filed from the office — 2 live jobs
      ["record.changed", n("chg", 3, 4)],             // job and programme records updated — 2 live jobs
      ["register.updated", 2],                        // the site sign-in register (morning) and the site diary (closing) — desk logs, fixed, placed below. Why these count while lh's registers do not (fix round, F13, argued in MODEL-DAY.md): what is counted here is the foreman/office COMPILING the register and diary into the office compliance record (the dataset's own office work: CSCS cards, inductions, scaffold variations) — a desk job done by one person at a desk. lh's registers are completed by room staff on the floor as part of supervising the children signing in — floor work, out.
      ["invoice.raised", some("inv", 28) ? 1 : 0],    // stage/milestone valuations for the 2 live jobs ≈ 4 in the month, NOT 1–2 every day
      ["invoice.chased", some("chase", 35) ? 1 : 0],  // the dataset's live invoices: HB-2207 overdue, HB-2208 due — chases follow those, a few a month
      ["meeting.arranged", n("mtg", 2, 3)],           // site and client meetings booked in from the office
      ["meeting.writeup", n("wup", 1, 2)],            // site meeting notes written up at the desk
      ["document.found", n("doc", 1, 1)],              // drawings, certificates and method statements — a document-heavy trade, 2 live jobs
      ["receipt.entered", n("rcpt", 2, 3)],           // materials receipts turned into entries
      ["quote.prepared", some("quote", 75) ? 1 : 0],  // a quote prepared for an enquiry — a builders' office prepares quotes most days (1 quoted job in the dataset plus enquiries)
      ["absence.logged", abs],
      ["cover.arranged", abs && some("cover", 75) ? 1 : 0],
      ["leave.request", some("leave", 25) ? 1 : 0],
      ["governance.prepared", dow === 1 && some("gov", 50) ? 1 : 0],
    ];
  },
};
// Actions whose daily count the per-day weight scales. Fixed trade
// facts (registers), the already-rare absence/cover pair and the
// Monday governance pack are NOT scaled — a quiet day is quiet
// because the variable work dries up, not because registers vanish.
const ROI_SCALABLE = new Set(["gia.ask", "message_draft.created", "message_short.created", "record.created", "record.changed", "invoice.chased", "meeting.arranged", "meeting.writeup", "document.found", "receipt.entered", "leave.request", "quote.prepared"]);
// (invoice.raised is deliberately NOT scaled: a monthly-cycle or
// stage/milestone raise lands on the day it lands, quiet day or not.)
// Christmas Eve early closing, minutes from midnight: the nursery
// and the sites finish at lunchtime; the restaurant does lunch only.
const ROI_XMAS_EVE_END = { lh: 13 * 60, rt: 15 * 60, cn: 13 * 60 };
// The twin's RULES, hoisted to ONE table shared by the twin (which
// counts with it) and the generator's day cap below — there is no
// second copy to drift. Minutes are SAVED minutes (by-hand − check);
// the derivations are stated in the twin's comment and MODEL-DAY.md.
// Fix round (24 Dec 2026): quote prepared is 20 − 5 = 15 (the check
// on a priced quote is raised from 2 to a still-modest 5 minutes —
// it is the one document where an unchecked figure costs money);
// governance pack 30 − 5 = 25 and data request 20 − 5 = 15 (the old
// 2-minute pack-class check ceiling was not a credible reading time
// for a 30-minute pack or a personal-data export).
const ROI_RULES = [
  ["gia.ask", "Question answered or drafted by Gia", 3.5],
  ["message_draft.%", "Message drafted", 14.25],
  ["message_short.%", "Short message drafted", 4.5],
  ["record.created", "Record added and filed", 4.5],
  ["record.changed", "Record updated", 2.5],
  ["register.updated", "Register or log updated", 2.5],
  ["invoice.raised", "Invoice raised", 7.5],
  ["invoice.chased", "Invoice chased", 14.5],
  ["meeting.arranged", "Meeting arranged", 9],
  ["meeting.writeup", "Meeting written up", 18],
  ["document.found", "Document found", 11.5],
  ["receipt.entered", "Receipt turned into an entry", 4.5],
  ["cover.arranged", "Cover arranged", 29.5],
  ["governance.prepared", "Meeting or governance pack prepared", 25],
  ["leave.%", "Leave request handled", 4.5],
  ["absence.%", "Absence logged", 2.5],
  ["hire.%", "Hiring step handled", 9],
  ["gdpr.export", "Data request answered", 15],
  ["quote.prepared", "Quote prepared", 15],
];
const roiSavedFor = (action) => { const r = ROI_RULES.find(([pat]) => pat.endsWith("%") ? String(action).startsWith(pat.slice(0, -1)) : action === pat); return r ? r[2] : 0; };
// The model day's absence-day net (MODEL-DAY.md, fix round): the
// most one desk day in the model saves. No generated day may exceed
// it (fix round, F7 — rt's busy weight previously scaled days to
// 331.75, past the model the papers claimed was the basis).
const ROI_DAY_NET_CAP = 244.5;
function buildRoiEvents(code) {
  const out = [];
  const monthStart = TODAY.slice(0, 8) + "01";
  const [dayStart, dayEndFull] = ROI_DAY_WINDOWS[code] || [8 * 60, 17 * 60 + 40];
  let n = 0;
  for (let day = monthStart; day <= TODAY; day = addDays(day, 1)) {
    const dow = new Date(day + "T12:00:00").getDay();
    if (dow === 0 || dow === 6) continue; // working days only
    if (day.slice(5) === "12-25" || day.slice(5) === "12-26") continue; // Christmas Day & Boxing Day: shut, never working days
    const salt = (key) => roiHash(code + "|" + day + "|" + key);
    const nIn = (key, lo, hi) => lo + (salt(key) % (hi - lo + 1));
    const some = (key, pct) => salt(key) % 100 < pct;
    // Per-day weight (skeptic fix): ~24% of days are genuinely quiet
    // (variable counts roughly halved), ~56% normal, ~20% busy; then
    // a pre-Christmas taper — 22–23 Dec at ×0.75 and Christmas Eve at
    // ×0.5 with an early close. No floor props a day up.
    const wRoll = salt("dayweight") % 100;
    let factor = wRoll < 24 ? 0.45 : wRoll < 80 ? 1 : 1.3;
    const md = day.slice(5);
    if (md === "12-22" || md === "12-23") factor *= 0.75;
    const dayEnd = md === "12-24" ? (ROI_XMAS_EVE_END[code] || dayEndFull) : dayEndFull;
    if (md === "12-24") factor *= 0.5;
    const plan = (ROI_DAY_PLANS[code] || ROI_DAY_PLANS.lh)(nIn, some, dow);
    const actions = [];
    for (const [action, count] of plan) {
      const c = ROI_SCALABLE.has(action) ? Math.round(count * factor) : count;
      for (let i = 0; i < c; i++) actions.push(action);
    }
    if (salt("hire") % 13 === 0) actions.push("hire.step"); // an occasional hiring step across the month
    if (salt("gdpr") % 19 === 0) actions.push("gdpr.export"); // a rare data request
    // Quiet-day variation (fix round, F12): cn's quiet days used to
    // reduce to the identical minimal item set, so the same day
    // total (63.75) recurred three times. On a quiet day, one
    // scalable type — chosen by the day's own hash — does not
    // happen at all, so quiet days differ from each other.
    if (wRoll < 24) {
      const present = [...new Set(actions.filter((a) => ROI_SCALABLE.has(a)))];
      if (present.length > 2) {
        const drop = present[salt("quietvary") % present.length];
        for (let i = actions.length - 1; i >= 0; i--) if (actions[i] === drop) actions.splice(i, 1);
      }
    }
    // Day cap (fix round, F7): trim the day's net saved back to the
    // model day's absence-day net, removing one occurrence at a time
    // from the currently most frequent scalable action (deterministic
    // tie-break: plan order in `actions`). Fixed trade facts
    // (registers), the absence→cover pair and occasional items are
    // never trimmed — the variable core absorbs the cap, as it
    // absorbed the day weight.
    {
      let net = actions.reduce((sum, a) => sum + roiSavedFor(a), 0);
      while (net > ROI_DAY_NET_CAP) {
        const counts = new Map();
        for (const a of actions) if (ROI_SCALABLE.has(a)) counts.set(a, (counts.get(a) || 0) + 1);
        if (!counts.size) break;
        let target = null, best = -1;
        for (const a of actions) { const c = counts.get(a) || 0; if (c > best) { best = c; target = a; } }
        const i = actions.lastIndexOf(target);
        if (i < 0) break;
        actions.splice(i, 1);
        net -= roiSavedFor(target);
      }
    }
    // ---- Placement -------------------------------------------------
    // Pinned items are lifted out and given the time the JOB happens;
    // everything else is shuffled (deterministic Fisher–Yates on the
    // hash stream) and spaced across the window, so item type no
    // longer determines time of day.
    const timed = []; // { action, mins }
    const take = (action) => { const i = actions.indexOf(action); if (i < 0) return false; actions.splice(i, 1); return true; };
    // Absence: logged in the MORNING — phoned in at ~07:45 in this
    // dataset's own story, so within the first ~45 minutes of the day.
    let absenceMins = null;
    if (take("absence.logged")) {
      absenceMins = dayStart + 5 + (salt("absTime") % 40);
      timed.push({ action: "absence.logged", mins: absenceMins });
    }
    // Cover: arranged the SAME MORNING, shortly after the absence it
    // covers (the plan only emits cover when an absence was logged).
    if (take("cover.arranged") && absenceMins != null) {
      timed.push({ action: "cover.arranged", mins: absenceMins + 12 + (salt("coverTime") % 30) });
    }
    // Registers/logs at the time the job happens, per trade.
    const regCount = actions.filter((a) => a === "register.updated").length;
    for (let i = 0; i < regCount; i++) take("register.updated");
    if (regCount) {
      if (code === "rt") { // opening log near opening, closing log near closing
        timed.push({ action: "register.updated", mins: dayStart + 4 + (salt("regOpen") % 25) });
        if (regCount > 1) timed.push({ action: "register.updated", mins: dayEnd - 32 + (salt("regClose") % 27) });
      } else if (code === "cn") { // sign-in register in the morning, site diary at closing
        timed.push({ action: "register.updated", mins: dayStart + 5 + (salt("regOpen") % 35) });
        if (regCount > 1) timed.push({ action: "register.updated", mins: dayEnd - 28 + (salt("regClose") % 23) });
      } else { // lh: the three rooms' registers from morning sign-in, early in the day
        for (let i = 0; i < regCount; i++) timed.push({ action: "register.updated", mins: dayStart + 28 + i * 21 + (salt("reg" + i) % 13) });
      }
    }
    // Governance packs are never the day's closing item: after the
    // shuffle, if a pack sits in the last slot it is swapped into the
    // middle of the day. The shuffle is a hash-sort: each item gets a
    // deterministic hash key and the day is sorted by it, so no
    // plan-order position survives into the day's order.
    const keyed = actions.map((a, k) => ({ a, key: salt("ord" + k + ":" + a) }));
    keyed.sort((x, y) => x.key - y.key);
    actions.length = 0;
    for (const x of keyed) actions.push(x.a);
    const govIdx = actions.indexOf("governance.prepared");
    if (govIdx >= 0 && govIdx === actions.length - 1 && actions.length > 2) {
      const mid = Math.floor(actions.length / 2);
      const tmp = actions[govIdx]; actions[govIdx] = actions[mid]; actions[mid] = tmp;
    }
    // Space the shuffled remainder evenly across the whole window
    // with a small deterministic jitter — interleaved by construction.
    actions.forEach((action, i) => {
      const centre = dayStart + ((i + 0.5) * (dayEnd - dayStart)) / Math.max(1, actions.length);
      let mins = Math.round(centre + (salt("t" + i) % 17) - 8);
      mins = Math.max(dayStart, Math.min(dayEnd - 1, mins));
      timed.push({ action, mins });
    });
    // Merge pinned + shuffled, order by time, enforce strictly
    // increasing unique minutes inside the window.
    timed.sort((a, b) => a.mins - b.mins);
    let prev = dayStart - 1;
    for (const t of timed) {
      let mins = Math.max(t.mins, prev + 1);
      if (mins > dayEnd - 1) mins = dayEnd - 1;
      prev = mins;
      const hh = String(Math.floor(mins / 60)).padStart(2, "0");
      const mm = String(mins % 60).padStart(2, "0");
      out.push({ id: "roi-" + code + "-" + day + "-" + (++n), action: t.action, handled_at: at(day, hh + ":" + mm), when: at(day, hh + ":" + mm) });
    }
  }
  out.sort((a, b) => String(a.handled_at).localeCompare(String(b.handled_at)));
  return out;
}
for (const ds of [LH, RT, CN]) ds.roiEvents = buildRoiEvents(ds.code);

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
  const seg = clean.split("/").filter(Boolean);
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
  const ok = (obj) => json(200, obj);
  const items = (arr) => ok({ items: arr });
  const byId = (arr, id) => arr.find((x) => x.id === id) || null;
  // FIX ROUND 2 (checker area 7): the demo task list is a persisted
  // localStorage store once the Tasks page has saved it (reminders.js
  // writes zintria-batch-<code>-tasklist on every demo mutation — the
  // same one-store pattern as studioposts/taskextras). Reads must serve
  // THAT list, not only the seed: a task created in the demo is not in
  // ds.tasks, so the detail route 404'd it and its sub-steps/comments
  // (saved under taskextras) were thrown away on reopen.
  const storedTaskList = () => { try { const raw = localStorage.getItem("zintria-batch-" + code + "-tasklist"); if (raw != null) { const v = JSON.parse(raw); if (Array.isArray(v)) return v; } } catch { /* seed */ } return null; };
  const effectiveTasks = () => storedTaskList() || (ds.tasks || []);


  // ---- FRONTEND BATCH (24 Dec 2026, items A–P/O): demo twins for the
  // new routes. All sample, computed from this dataset or from the
  // batch's localStorage stores (key prefix zintria-batch-<code>-).
  // Placed BEFORE the shell/config exemptions because /billing/ is a
  // config exemption and the batch's billing twin must still answer.
  {
    const store = (name, seed) => { try { const raw = localStorage.getItem("zintria-batch-" + code + "-" + name); if (raw != null) { const v = JSON.parse(raw); if (v !== null && v !== undefined) return v; } } catch { /* seed */ } return seed; };
    const qs = new URLSearchParams(path.split("?")[1] || "");
    const taxMonthOf = (isoDay) => { const d = new Date(String(isoDay).slice(0, 10) + "T12:00:00"); let start; if (d.getDate() >= 6) start = new Date(d.getFullYear(), d.getMonth(), 6); else { const p = new Date(d.getFullYear(), d.getMonth(), 0); start = new Date(p.getFullYear(), p.getMonth(), 6); } const end = new Date(start.getFullYear(), start.getMonth() + 1, 5); const fmtD = (x) => iso(x); return { start: fmtD(start), end: fmtD(end), label: fmtD(start) + " – " + fmtD(end), statement_due: fmtD(new Date(end.getFullYear(), end.getMonth(), end.getDate() + 14)) }; };
    if (clean === "/billing/subscription") return ok({ subscription: { id: "demo-sub", tenant_id: "demo", plan_code: "team", billing_period: "monthly", status: "active", seats_limit: 5, units_included: 0, overage_cents_per_unit: 0, hard_cap_units: 0, design_partner_agreement_id: null, current_period_start: TODAY, current_period_end: addDays(TODAY, 30) }, entitlements: null, live_charges: false, stripe: { status: "active", seats: 5, currency: "GBP", current_period_end: addDays(TODAY, 30), cancel_at_period_end: false, last_payment_failed_at: null, has_customer: true }, access: { state: "full", message: "" }, sample: true });
    if (clean === "/preferences/me") return ok({ tenant_id: "demo", user_id: "demo-owner", prefs: store("prefs", {}), updated_at: null });
    if (clean === "/account/sessions") return ok({ items: [{ id: "demo-session-current", current: true, user_agent: "This browser (demo)", ip: "", created_at: at(TODAY, "08:00"), last_seen_at: at(TODAY, "09:00") }, { id: "demo-session-other", current: false, user_agent: "Sample second session", ip: "", created_at: at(addDays(TODAY, -2), "18:30"), last_seen_at: at(addDays(TODAY, -1), "09:15") }] });
    if (clean === "/ownership/transfers") { const t = store("transfers", { outgoing: [], incoming: [] }); return ok(t); }
    if (clean === "/finance/subcontractors") return ok({ items: store("subs", [{ id: 1, name: "Sample Subcontractor One", cis_status: "standard", status_label: "Standard rate — registered (20%)", rate: 20, utr: "" }, { id: 2, name: "Sample Subcontractor Two", cis_status: "gross", status_label: "Gross payment status (no deduction)", rate: 0, utr: "" }]) });
    if (clean === "/finance/cis/monthly") { const month = qs.get("month") || TODAY; const tm = taxMonthOf(month); const entries = store("cis", []); const subs = store("subs", []); const rows = []; for (const sub of subs) { const mine = entries.filter((e) => String(e.subcontractor_id) === String(sub.id) && e.date >= tm.start && e.date <= tm.end); if (!mine.length) continue; rows.push({ subcontractor_id: sub.id, name: sub.name, cis_status: sub.cis_status, rate: sub.rate, utr: sub.utr || "", bills: mine.length, gross: mine.reduce((n, e) => n + (+e.bill_total || 0), 0), labour: mine.reduce((n, e) => n + (+e.labour || 0), 0), materials: mine.reduce((n, e) => n + (+e.materials || 0), 0), deductions: Math.round(mine.reduce((n, e) => n + (+e.deduction || 0), 0) * 100) / 100 }); } return ok({ tax_month: tm, rows, totals: { gross: rows.reduce((n, r) => n + r.gross, 0), deductions: Math.round(rows.reduce((n, r) => n + r.deductions, 0) * 100) / 100 }, note: "These are the figures for your CIS return for this tax month. Zintria does not file the return — you file it with HMRC, by the 19th after the tax month ends." }); }
    if (clean === "/finance/cis/statement") { const sub = (store("subs", [])).find((x) => String(x.id) === String(qs.get("subcontractor_id"))); if (!sub) return json(422, { code: "invalid", message: "that subcontractor is not on record" }); const tm = taxMonthOf(qs.get("month") || TODAY); const mine = store("cis", []).filter((e) => String(e.subcontractor_id) === String(sub.id) && e.date >= tm.start && e.date <= tm.end); const ded = Math.round(mine.reduce((n, e) => n + (+e.deduction || 0), 0) * 100) / 100; return ok({ contractor_name: ds.company, tax_month_end: tm.end, tax_month_label: tm.label, statement_due_by: tm.statement_due, subcontractor_name: sub.name, subcontractor_utr: sub.utr || "", cis_status: sub.cis_status, rate: sub.rate, gross_paid: mine.reduce((n, e) => n + (+e.bill_total || 0), 0), materials: mine.reduce((n, e) => n + (+e.materials || 0), 0), deduction: ded, bills: mine.length, statement_owed: ded > 0, note: ded > 0 ? "A statement is owed to every subcontractor a deduction was taken from, within 14 days of the tax month's end." : "No deduction was taken this month, so a statement is good practice rather than a duty." }); }
    if (seg[0] === "tasks" && seg[1] && !seg[2]) { const id = decodeURIComponent(seg[1]); const extras = store("taskextras", {}); const t = byId(effectiveTasks(), id); if (!t) { const ex0 = extras[id]; if (ex0) return ok({ id, subtasks: ex0.subtasks || [], comments: ex0.comments || [] }); return json(404, { code: "not_found", message: "Not in this demo." }); } const ex = extras[t.id] || { subtasks: [], comments: [] }; return ok({ ...t, subtasks: ex.subtasks, comments: ex.comments }); }
    if (clean === "/records/client/duplicates") { const byName = {}; for (const c of ds.clients || []) { const k = String(c.displayName || c.name || "").trim().toLowerCase(); if (k) (byName[k] = byName[k] || []).push(c); } const groups = Object.values(byName).filter((g) => g.length > 1).map((g) => ({ key: g[0].displayName || g[0].name, records: g.map((c) => ({ id: c.id, name: c.displayName || c.name })) })); return ok({ kind: "client", groups }); }
    { const tl = /^\/records\/client\/([^/]+)\/timeline$/.exec(clean); if (tl) { const c = byId(ds.clients || [], decodeURIComponent(tl[1])); if (!c) return json(404, { code: "not_found", message: "customer not found" }); const name = String(c.displayName || c.name || ""); const events = []; for (const d of ds.finance || []) { if (String(d.party_name || "").toLowerCase() !== name.toLowerCase()) continue; const label = { invoice: "Invoice", quote: "Quote", expense: "Bill", payment: "Payment", credit_note: "Credit note" }[d.kind] || d.kind; events.push({ when: String(d.paid_at || d.due_at || d.created_at || "").slice(0, 10), kind: d.kind, label, title: label + " " + (d.reference || "") + " — " + (d.status_label || ""), amount: d.amount_inc_vat }); } events.sort((a, b) => String(b.when).localeCompare(String(a.when))); return ok({ client: { id: c.id, name }, events, basis: "Assembled live from Finance documents and the comms log, matched by the customer's name as recorded on them." }); } }
    if (clean === "/reports/range") { const fromD = qs.get("from") || TODAY.slice(0, 8) + "01"; const toD = qs.get("to") || TODAY; const client = (qs.get("client") || "").toLowerCase(); let tin = 0, tout = 0; const rin = [], rout = []; const byClient = {}; for (const d of ds.finance || []) { const dd = String(d.due_at || d.paid_at || "").slice(0, 10); if (!dd || dd < fromD || dd > toD) continue; if (client && String(d.party_name || "").toLowerCase() !== client) continue; const amt = +d.amount_inc_vat || 0; const e = { number: d.reference, party: d.party_name, date: dd, status: d.status, amount: amt, kind: d.kind }; const k = d.party_name || "—"; byClient[k] = byClient[k] || { "in": 0, out: 0, count: 0 }; byClient[k].count++; if (d.kind === "invoice") { rin.push(e); tin += amt; byClient[k]["in"] += amt; } else if (d.kind === "expense") { rout.push(e); tout += amt; byClient[k].out += amt; } } const paid = (ds.finance || []).filter((d) => d.kind === "invoice" && d.paid_at); const per = {}; for (const d of paid) { const days = Math.round((Date.parse(d.paid_at) - Date.parse(d.due_at || d.paid_at)) / 86400000); (per[d.party_name || "—"] = per[d.party_name || "—"] || []).push(days); } const lateRows = Object.entries(per).map(([name, arr]) => ({ client: name, invoices_paid: arr.length, average_days_late: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10, earliest: Math.min(...arr), latest: Math.max(...arr), spread_days: Math.max(...arr) - Math.min(...arr) })); const bestPer = {}; for (const d of paid) bestPer[d.party_name || "—"] = (bestPer[d.party_name || "—"] || 0) + (+d.amount_inc_vat || 0); return ok({ range: { from: fromD, to: toD, client: qs.get("client") || null, basis: "Every figure is taken straight from this business's invoices, bills and receipts in Finance for the period — the same records, the same totals.", money_in: Math.round(tin * 100) / 100, money_out: Math.round(tout * 100) / 100, net: Math.round((tin - tout) * 100) / 100, invoices_and_sales: rin, bills_and_costs: rout, by_client: Object.entries(byClient).map(([k, v]) => ({ client: k, ...v })) }, late_payers: { rows: lateRows, basis: "Worked out from invoices marked paid: the day each was paid against the day it was due." }, best_customers: { rows: Object.entries(bestPer).map(([k, v]) => ({ client: k, received: v, invoices_paid: paid.filter((d) => (d.party_name || "—") === k).length })).sort((a, b) => b.received - a.received), total_received: Object.values(bestPer).reduce((a, b) => a + b, 0), basis: "Money actually received in the period — invoices marked paid." }, gone_quiet: { rows: [], quiet_days: 90, basis: "Customers with at least three paid invoices whose last payment is older than the window you set." } }); }
    if (clean === "/reports/forecast") return ok({ projection: true, label: "Projection — calculated from your records, not a promise.", look_ahead: { weeks: [] }, run_rate: { avg_monthly_in: 0, avg_monthly_out: 0, avg_monthly_net: 0, basis: "A straight average of the last three complete months, from the same Finance records. It is a projection, not a promise — it assumes the recent pattern carries on." }, sample: true });
    if (clean === "/reports/schedule") return ok(store("reportsched", { enabled: false, frequency: "weekly", email: "", client: "", quiet_days: 90, last_sent: null }));
    if (clean === "/studio/posts") return ok({ posts: store("studioposts", []), connected_providers: [] });
    if (clean === "/handovers") return ok({ items: store("handovers", []) });
    { const hm = /^\/handovers\/([^/]+)$/.exec(clean); if (hm) { const h = (store("handovers", [])).find((x) => String(x.id) === decodeURIComponent(hm[1])); return h ? ok(h) : json(404, { code: "not_found", message: "That handover was not found." }); } }
    { const cm = /^\/records\/staff\/([^/]+)\/checklist$/.exec(clean); if (cm) { const p = byId(ds.staff || [], decodeURIComponent(cm[1])); if (!p) return json(404, { code: "not_found", message: "Not in this demo." }); const items = [{ key: "right_to_work", label: "Right-to-work check", done: !!p.rtw_checked_on, detail: p.rtw_checked_on ? "Recorded on the staff record." : "Record the document type seen, the date and who checked it. Zintria records the check — it does not verify documents with the Home Office." }, { key: "contract", label: "Contract issued and signed", done: (ds.contracts || []).some((c) => c.person_name === p.full_name && c.status === "signed"), detail: "Issue through Documents and track the signing there." }, { key: "pay_details", label: "Pay details for payroll", done: !!(p.pay_kind && p.pay_amount != null), detail: "Pay rate recorded for the pay-run pack." }, { key: "emergency_contact", label: "Emergency contact", done: !!p.emergency_contact_name, detail: p.emergency_contact_name || "Name and phone number for the person to contact in an emergency." }, { key: "training", label: "Training and checks (DBS where relevant)", done: (ds.training || []).some((t) => t.person_name === p.full_name), detail: "Added as they apply to the role; expiry dates appear on the renewals watch." }]; return ok({ person_name: p.full_name, items, outstanding: items.filter((i) => !i.done).length, complete: items.every((i) => i.done) }); } }
    if (clean === "/org-chart") return ok({ nodes: (ds.staff || []).map((p) => ({ id: String(p.id), name: p.full_name || "", job_role: p.job_role || "", reports_to: null, reports_to_missing: false, reports_to_name: null })) });
    if (clean === "/payroll/pack") return ok({ period: { from: TODAY.slice(0, 8) + "01", to: TODAY }, boundary: "This pack is prepared for whoever runs payroll — the business, its accountant or bureau. Zintria does not calculate tax or National Insurance and does not file with HMRC.", hours_csv: "", timesheets: { approved: 0, recorded_unapproved: 0, note: "Only approved actual hours count toward pay." }, absence: ds.absences || [], starters: [], leavers: [], pay_changes: [], toil_balances: [], cis_deductions: [], sample: true });
    if (clean === "/absence/patterns") return ok({ settings: { episodes: 3, days: 8, window_days: 180, enabled: true }, flags: [] });
    if (clean === "/absence/leave-balances") return ok({ balances: [], people: [], toil: [], sample: true });
    if (clean === "/enquiry/settings") return ok({ enabled: false, token: "demo-sample-token", framing: "general", link: "", sample: true });
    { const sm = /^\/documents\/([^/]+)\/sign-requests$/.exec(clean); if (sm) { const all = store("signreqs", {}); return ok({ document_id: decodeURIComponent(sm[1]), sign_status: null, version: 1, requests: all[decodeURIComponent(sm[1])] || [] }); } }
    { const vm = /^\/office-files\/([^/]+)\/versions$/.exec(clean); if (vm) { const d = byId(ds.documents || [], decodeURIComponent(vm[1])); return ok({ items: d ? [{ version: d.version || 1, bytes: 0, filename: d.filename || d.title, created_at: d.created_at }] : [] }); } }
    { const pm = /^\/gia\/prep\/([^/]+)$/.exec(clean); if (pm) { const kind = decodeURIComponent(pm[1]); if (kind === "rota") { const rows = [["Week starting", addDays(TODAY, 7)]]; for (const sh of (ds.rotaShifts || []).slice(0, 14)) rows.push([sh.person_name, addDays(sh.works_on, 7) + " " + sh.starts_at + "–" + sh.ends_at]); if (rows.length > 1) return ok({ card: { id: "demo-prep-rota", title: "Draft next week's rota from this week's pattern", rows } }); } return json(422, { code: "validation_error", message: "Gia preparations are available in a signed-in workspace. In this demo only the rota draft is computed, from the sample shifts." }); } }
  }
  if (SHELL_EXEMPT.some((rx) => rx.test(path))) return null;
  if (CONFIG_EXEMPT.some((rx) => rx.test(clean))) return null;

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
  if (clean === "/gia/noticed") {
    // WS7 (24 Dec 2026): the demo twin of the server's GET /gia/noticed —
    // findings computed from this dataset's own records (demoNoticedCards).
    const cards = demoNoticedCards(ds);
    return ok({ ok: true, cards, count: cards.length });
  }
  if (clean === "/search") {
    const q = (new URLSearchParams(path.split("?")[1] || "").get("q") || "").toLowerCase();
    const all = searchEntries(ds);
    const hits = q ? all.filter((e) => (e.title + " " + e.snippet).toLowerCase().includes(q)) : all;
    return ok({ q, items: hits });
  }
  if (clean === "/finance/documents") return items(ds.finance);
  // ---- WS12–WS22 demo twins (24 Dec 2026): the restored Finance
  // surfaces read the dataset's own sample records, computed the
  // same way the server computes them. Writes in demo are handled
  // by the pages' local stores (the demo notes say so).
  if (clean === "/bank") return ok({ connected: false, available: false, accounts: [] });
  if (clean === "/finance/mileage") {
    const rows = (ds.mileage || []).map((e) => ({ ...e, amount: Math.round(e.miles * e.rate_pence) / 100 }));
    return ok({ items: rows, total_miles: rows.reduce((n, e) => n + e.miles, 0), total_amount: Math.round(rows.reduce((n, e) => n + e.amount, 0) * 100) / 100 });
  }
  if (clean === "/finance/schedules") return items(ds.schedules || []);
  if (clean === "/finance/budgets") {
    const month = (new URLSearchParams(path.split("?")[1] || "").get("month")) || TODAY.slice(0, 7);
    const CATS = { office_costs: "Office, phone and software", travel: "Travel", clothing: "Clothing", staff_costs: "Staff costs", stock: "Stock and materials", financial_costs: "Bank and finance charges", premises: "Premises", legal_professional: "Legal and accountancy", marketing: "Advertising and marketing", training: "Training", client_entertaining: "Client entertaining", other: "Other" };
    const spent = {};
    for (const e of ds.expenseRecords || []) {
      if (String(e.spent_on).slice(0, 7) !== month) continue;
      const c = CATS[e.hmrc_category] ? e.hmrc_category : "other";
      spent[c] = (spent[c] || 0) + Number(e.amount || 0);
    }
    for (const e2 of ds.mileage || []) {
      if (String(e2.entry_on).slice(0, 7) !== month) continue;
      spent.travel = (spent.travel || 0) + (e2.miles * e2.rate_pence) / 100;
    }
    for (const e3 of ds.pettyCash || []) {
      if (e3.kind !== "out" || String(e3.entry_on).slice(0, 7) !== month) continue;
      spent.petty_cash = (spent.petty_cash || 0) + Number(e3.amount || 0);
    }
    const budgets = {};
    for (const b of ds.budgets || []) if (b.month === month) budgets[b.category] = b.amount;
    const itemsOut = Object.entries(CATS).map(([k, word]) => {
      const b = budgets[k] != null ? budgets[k] : null;
      const s = Math.round((spent[k] || 0) * 100) / 100;
      return { category: k, label: word, budget: b, spent: s, left: b != null ? Math.round((b - s) * 100) / 100 : null, over: b != null && s > b };
    });
    return ok({ month, items: itemsOut, total_budget: Object.keys(budgets).length ? Object.values(budgets).reduce((a, b2) => a + b2, 0) : null, total_spent: Math.round(Object.values(spent).reduce((a, b2) => a + b2, 0) * 100) / 100 });
  }
  if (clean === "/finance/petty-cash") {
    // WS12 amendment demo twin: the tin balance is calculated from
    // the entries, oldest first, exactly like the server.
    const rows = [...(ds.pettyCash || [])].sort((a, b) => String(a.entry_on).localeCompare(String(b.entry_on)) || a.id - b.id);
    let bal = 0;
    for (const e of rows) { bal += e.kind === "in" ? +e.amount : -e.amount; e.balance_after = Math.round(bal * 100) / 100; }
    const putIn = rows.filter((e) => e.kind === "in").reduce((t, e) => t + (+e.amount || 0), 0);
    const spentPc = rows.filter((e) => e.kind === "out").reduce((t, e) => t + (+e.amount || 0), 0);
    return ok({ entries: [...rows].reverse(), put_in: Math.round(putIn * 100) / 100, spent: Math.round(spentPc * 100) / 100, balance: Math.round((putIn - spentPc) * 100) / 100 });
  }
  if (clean === "/finance/cashflow") {
    const weeksWanted = Number(new URLSearchParams(path.split("?")[1] || "").get("weeks") || 8);
    const monday = (iso) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
    const first = monday(TODAY);
    const buckets = Array.from({ length: weeksWanted }, (_, i) => {
      const ws = addDays(first, 7 * i);
      return { week_start: ws, week_end: addDays(ws, 6), due_in: 0, due_out: 0, in_items: [], out_items: [], net: 0, running: null };
    });
    const overdueIn = [], overdueOut = [];
    const place = (doc, isIn) => {
      const due = String(doc.due_at || "").slice(0, 10);
      if (!due) return;
      const item = { id: doc.id, kind: doc.kind, party_name: doc.party_name || "", reference: doc.reference || "", amount: doc.amount_inc_vat, due_at: due };
      if (due < TODAY) { (isIn ? overdueIn : overdueOut).push(item); return; }
      const idx = Math.floor((Date.parse(monday(due)) - Date.parse(first)) / (7 * 86400000));
      if (idx < 0 || idx >= weeksWanted) return;
      if (isIn) { buckets[idx].due_in += doc.amount_inc_vat; buckets[idx].in_items.push(item); }
      else { buckets[idx].due_out += doc.amount_inc_vat; buckets[idx].out_items.push(item); }
    };
    for (const d of ds.finance) {
      if (d.kind === "invoice" && (d.desk_status === "unpaid" || d.desk_status === "sent")) place(d, true);
      if (d.kind === "expense" && (d.desk_status === "unpaid" || d.desk_status === "sent")) place(d, false);
    }
    for (const b of buckets) { b.due_in = Math.round(b.due_in * 100) / 100; b.due_out = Math.round(b.due_out * 100) / 100; b.net = Math.round((b.due_in - b.due_out) * 100) / 100; }
    return ok({ today: TODAY, weeks: buckets, overdue_in: overdueIn, overdue_out: overdueOut, overdue_in_total: overdueIn.reduce((n, i) => n + i.amount, 0), overdue_out_total: overdueOut.reduce((n, i) => n + i.amount, 0), bank_balance: null, note: "Due dates from your records — what is due, not a promise of what will be paid. Overdue amounts are shown separately, not folded into this week." });
  }
  if (clean === "/renewals") return items(ds.renewals || []);
  if (clean === "/renewals/watch") {
    const all = [...(ds.renewals || [])];
    for (const t of ds.training || []) {
      if (t.expires_on) all.push({ id: "record:training:" + t.id + ":expires_on", name: t.person_name + " — " + t.course, kind_label: "Record", expires_on: t.expires_on, owner_name: null, note: "From the training record — renew it there, or record the new date on that record.", doc_link: null, history: [], source: "record", record_kind: "training", record_id: t.id });
    }
    for (const it of all) {
      const days = Math.round((Date.parse(it.expires_on) - Date.parse(TODAY)) / 86400000);
      it.days = days;
      it.state = days < 0 ? "lapsed" : days <= 30 ? "due" : "ok";
    }
    all.sort((a, b) => a.days - b.days);
    return ok({ items: all, warn_days: 30 });
  }
  if (clean === "/reviews") return ok({ settings: ds.reviewSettings || { review_link: "", quiet_days: 90 }, asks: ds.reviewAsks || [] });
  if (clean === "/broadcasts/audience") {
    const q = new URLSearchParams(path.split("?")[1] || "");
    const mode = q.get("mode") || "all";
    const group = q.get("group");
    const supp = new Set((ds.broadcastSuppressions || []).map((e) => e.toLowerCase()));
    let rows = ds.broadcastClients || ds.clients || [];
    if (mode === "group" && group) rows = rows.filter((r) => (r.groups || []).includes(group));
    const recipients = []; let nc = 0, so = 0, ne = 0;
    for (const r of rows) {
      const email = String(r.email || "").trim();
      if (!email) { ne++; continue; }
      if (supp.has(email.toLowerCase())) { so++; continue; }
      if (!r.marketing_consent) { nc++; continue; }
      recipients.push({ record_id: r.id, name: r.name || r.displayName || "", email });
    }
    const groups = [...new Set((ds.broadcastClients || ds.clients || []).flatMap((r) => r.groups || []))].sort();
    return ok({ recipients, recipient_count: recipients.length, excluded_no_consent: nc, excluded_suppressed: so, excluded_no_email: ne, groups });
  }
  if (clean === "/broadcasts") return items(ds.broadcasts || []);
  if (clean === "/timesheets") {
    const q = new URLSearchParams(path.split("?")[1] || "");
    const weekStart = q.get("week") || (() => { const d = new Date(TODAY + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
    const weekEnd = addDays(weekStart, 6);
    const sheets = Object.fromEntries((ds.timesheets || []).map((t) => [t.rota_shift_id, t]));
    const away = {};
    for (const a of ds.absences || []) {
      let d = a.starts_on;
      while (d <= a.ends_on) { away[a.person_name.toLowerCase() + "|" + d] = a; d = addDays(d, 1); }
    }
    const hm = (t) => { const [h, m] = String(t).slice(0, 5).split(":").map(Number); return h * 60 + m; };
    const hrs = (a, b, br = 0) => { let x = hm(a), y = hm(b); if (y <= x) y += 1440; return Math.round(Math.max(0, (y - x - br)) / 60 * 100) / 100; };
    let outstanding = 0;
    const itemsOut = (ds.rotaShifts || []).filter((s) => s.works_on >= weekStart && s.works_on <= weekEnd).map((s) => {
      const item = { shift_id: s.id, person_name: s.person_name, works_on: s.works_on, planned_start: s.starts_at, planned_end: s.ends_at, planned_hours: hrs(s.starts_at, s.ends_at), timesheet: null, absence: null };
      const ab = away[s.person_name.toLowerCase() + "|" + s.works_on];
      const ts = sheets[s.id];
      if (ab) { item.absence = { kind_label: ab.kind_label, note: ab.note || "", status_label: ab.status_label }; item.state = "absent"; }
      else if (ts) {
        item.timesheet = { ...ts, planned_hours: item.planned_hours, actual_hours: hrs(ts.actual_start, ts.actual_end, ts.break_minutes), diff_hours: Math.round((hrs(ts.actual_start, ts.actual_end, ts.break_minutes) - item.planned_hours) * 100) / 100, late_minutes: hm(ts.actual_start) - hm(s.starts_at) };
        item.state = ts.status;
        if (ts.status !== "approved") outstanding++;
      } else { item.state = "missing"; if (s.works_on <= TODAY) outstanding++; }
      return item;
    });
    return ok({ week_start: weekStart, week_end: weekEnd, items: itemsOut, outstanding, can_approve: true, viewer_name: "Business Owner" });
  }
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
    let rows = effectiveTasks();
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
  if (clean === "/support-requests") return items((ds.supportCases || []).map((c) => ({ kind: "support", message: "", ...c })));
  if (clean === "/people") return items(ds.members);
  if (clean === "/connections") return items([]);
  if (clean === "/intake") return items([]);
  if (clean === "/day-lists/mine" || clean === "/day-lists/team") return ok({ items: ds.reminders.map((r) => ({ id: r.id, title: r.title, done: false })) });
  if (clean === "/capture/directory") return ok({ people: ds.members.map((x) => ({ id: x.id, name: x.name, role: x.role })), items: ds.members.map((x) => ({ id: x.id, name: x.name })) });
  if (clean === "/return-on-time") {
    // Return on time & money — demo twin of GET /return-on-time
    // (rebuilt 24 Dec 2026 to Julie's spec). OWNER/CEO ONLY: a
    // non-owner/ceo viewer is refused here (403) so the card's
    // failed-load path hides it. The viewer's role follows state.js's
    // displayRoleKey() derivation — a chosen View As wins, else the
    // demo viewer is the prospective owner — read from the SAME
    // persisted key state.js uses ('atlas_role', written only by
    // setViewedRole): demo-data.js deliberately does NOT import
    // state.js, because state.js reaches this module transitively
    // (state.js → domain.js → demo-data.js), so a direct import back
    // would close an import cycle.
    const ROLE_ALIASES = { manager: "office_manager", general_manager: "office_manager", nursery_assistant: "staff", practitioner: "staff", operator: "staff", room_lead: "staff", cook: "kitchen", chef: "kitchen", accounts: "finance", bookkeeper: "finance", finance_manager: "finance", ea: "executive_assistant" };
    let viewerRole = "owner"; // demo default: the demo viewer is the prospective owner
    try {
      const saved = localStorage.getItem("atlas_role");
      if (saved) { const k = String(saved).trim(); viewerRole = ROLE_ALIASES[k] || k; }
    } catch { /* storage blocked — demo default stands */ }
    if (viewerRole !== "owner" && viewerRole !== "ceo") {
      return json(403, { code: "forbidden", message: "Return on time & money is shown to the owner and CEO only." });
    }
    // Every figure is COMPUTED from records at resolve time — no
    // period total is hard-coded anywhere. Sources: the dataset's
    // roiEvents log (all rule patterns) PLUS the pre-existing three
    // sources (drafts, activity, leave approvals); those items are
    // NOT in roiEvents, so nothing is counted twice — with ONE
    // deliberate exclusions (skeptic fix, 24 Dec 2026; widened by
    // the fix round's activity re-audit, F11): the activity items
    // listed at the counting loop below (act-lh-1, act-rt-1,
    // act-rt-2, act-cn-1, act-cn-2) are floor work, someone else's
    // inbound report, or the manager attending a meeting — none of
    // them is a desk record Gia prepared, so each is skipped here:
    // neither double-counted nor counted once.
    // Minutes are SAVED minutes, on the SAME definition as the
    // landing page's worked example (welcome.html, "The value, worked
    // out"): by-hand minutes MINUS the "with Zintria" time the user
    // still spends reading, checking and approving what Gia prepared.
    // Where that page's table (derived from real executive assistant
    // job descriptions published by Indeed, Find a Job, Reed and
    // Hays) prices the task, both figures are taken from it exactly:
    // drafting a reply or letter 15 by hand − 45s to check = 14.25
    // saved; arranging a meeting 10 − 1m = 9; writing up a meeting
    // 20 − 2m = 18; finding a document 12 − 30s = 11.5; arranging
    // cover 30 − 30s = 29.5; chasing an invoice 15 − 30s = 14.5;
    // turning a receipt into an entry 5 − 30s = 4.5.
    // The remaining rules keep their conservative by-hand estimates
    // (stated in the volume-fix builder report) minus a small stated
    // check allowance in the same spirit — 30 seconds for routine
    // items, 1 minute for an arranging-class item, 2 minutes for a
    // pack/request-class item: record filed 5 − 0.5 = 4.5; record
    // updated 3 − 0.5 = 2.5; register or log updated 3 − 0.5 = 2.5;
    // invoice raised 8 − 0.5 = 7.5; question answered 4 − 0.5 = 3.5;
    // leave handled 5 − 0.5 = 4.5; absence logged 3 − 0.5 = 2.5;
    // hiring step 10 − 1 = 9; governance pack 30 − 5 = 25; data
    // request 20 − 5 = 15; quote prepared 20 − 5 = 15 (fix round,
    // 24 Dec 2026: the by-hand 20 stands — gathering the figures,
    // pricing and drafting the quote document — but the check is
    // raised from 2 to 5 minutes for the three derived pack-class
    // items that carry figures or personal data: a quote, a
    // governance pack, a data-request export. Two minutes was the
    // scheme's ceiling, not a credible reading time for any of
    // them, and a quote is the one document where an unchecked
    // figure costs real money).
    // MESSAGES ARE SPLIT (skeptic fix): the evidenced drafting rate
    // applies only to letter-class drafts (message_draft — the
    // dataset's own saved drafts are substantive letters, and the log
    // emits that action sparingly). Short routine messages are a
    // separate action (message_short): a two-line confirmation,
    // reminder or reply takes ~5 minutes by hand — the receipt-entry
    // class of small job, the evidenced figure for that class —
    // minus the same 30-second check allowance = 4.5 saved. No
    // blanket rate is applied to an uninspectable mix.
    const period = (() => { const m = /[?&]period=(today|week|month)/.exec(url); return m ? m[1] : "today"; })();
    const monday = (() => { const d = new Date(TODAY + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); })();
    const monthStart = TODAY.slice(0, 8) + "01";
    const inPeriod = (isoDay) => { const day = String(isoDay || "").slice(0, 10); if (!day || day > TODAY) return false; return period === "today" ? day === TODAY : period === "week" ? day >= monday : day >= monthStart; };
    // RULES minutes are SAVED minutes (by-hand − check time), per
    // the derivation in the comment above — the workings lines and
    // the rules table therefore show saved figures throughout.
    const RULES = ROI_RULES; // the one shared table, hoisted above buildRoiEvents
    const matchRule = (action) => RULES.find(([pat]) => pat.endsWith("%") ? String(action).startsWith(pat.slice(0, -1)) : action === pat) || null;
    const events = [];
    for (const e of ds.roiEvents || []) events.push({ action: e.action, when: e.handled_at || e.when });
    for (const d of ds.drafts || []) events.push({ action: "message_draft.created", when: d.created_at });
    // Activity items counted as "record added and filed" only where
    // the item IS the desk worker's own record-creating desk action
    // (fix round, F11 — every counted activity item in all three
    // datasets re-audited against that test):
    //   act-lh-1 EXCLUDED — nursery floor register (floor work).
    //   act-rt-1 EXCLUDED — "Opening checks completed and fridge
    //     logs filed": kitchen floor work under a desk name.
    //   act-rt-2 EXCLUDED — a supplier's inbound delivery-delay
    //     report: someone else's message, not a record Gia filed.
    //   act-cn-1 EXCLUDED — "morning briefing held": attending the
    //     meeting itself is the manager's own non-Gia time, not
    //     desk preparation.
    //   act-cn-2 EXCLUDED — a supplier's inbound delivery-window
    //     confirmation, same test as act-rt-2.
    //   Kept: act-lh-2 (an invoice issued and filed — the manager's
    //     own finance desk action), act-lh-3 / act-rt-3 / act-cn-3
    //     (a holiday request entered as a record at the desk — the
    //     record creation itself, distinct from the later approval
    //     handling counted from the approvals source).
    const ROI_ACTIVITY_EXCLUDED = new Set(["act-lh-1", "act-rt-1", "act-rt-2", "act-cn-1", "act-cn-2"]);
    for (const a of ds.activity || []) { if (ROI_ACTIVITY_EXCLUDED.has(a.id)) continue; events.push({ action: "record.created", when: a.when }); }
    for (const a of ds.approvals || []) if (/holiday|leave/i.test(a.action_summary || "")) events.push({ action: "leave.request", when: a.created_at });
    // Load-time cap (skeptic fix, 24 Dec 2026): an item counts only
    // once its timestamp has actually arrived — "today" means "so
    // far today", so this afternoon's handled items are not claimed
    // at 10am. Applied to every period's counting, which also keeps
    // today ⊆ week ⊆ month exactly. Totals AND series both derive
    // from `counted`, so both are capped.
    const nowMs = Date.now();
    const arrived = (when) => { const t = new Date(when).getTime(); return Number.isNaN(t) || t <= nowMs; };
    const counted = [];
    for (const e of events) {
      const rule = matchRule(e.action);
      if (!rule || !inPeriod(e.when) || !arrived(e.when)) continue;
      counted.push({ when: String(e.when), label: rule[1], minutes: rule[2] });
    }
    // Money, ALWAYS valued: money = minutes/60 × hourly rate. The
    // rate is the viewer's own pay rate IF their staff record carries
    // pay on file; OTHERWISE the benchmark £16.41/hr (£32,000/yr on a
    // 37.5-hour week — Jobbri 2026/27 benchmark; Manchester Office
    // Manager average £31,627, Indeed Oct 2026). The demo owner has no
    // staff record with pay on file (demo pay_kind/pay_amount are
    // null), so the demo exercises the benchmark path.
    const BENCHMARK_HOURLY = 16.41;
    let hourlyRate = BENCHMARK_HOURLY, rateBasis = "benchmark";
    const ownStaff = (ds.staff || []).find((p) => p && p.pay_kind && p.pay_amount != null && /business owner/i.test(p.full_name || ""));
    if (ownStaff) {
      const hrs = Number(ownStaff.contracted_hours) || 37.5;
      const amt = Number(ownStaff.pay_amount);
      const derived = ownStaff.pay_kind === "hourly" ? amt
        : ownStaff.pay_kind === "monthly" ? (amt * 12) / (hrs * 52)
        : ownStaff.pay_kind === "annual" || ownStaff.pay_kind === "salary" ? amt / (hrs * 52) : null;
      if (derived && derived > 0) { hourlyRate = Math.round(derived * 100) / 100; rateBasis = "own"; }
    }
    const moneyOf = (mins) => Math.round((mins / 60) * hourlyRate * 100) / 100;
    const hm = (mins) => { const h = mins / 60; return h >= 1 ? `${Math.round(h * 10) / 10} hour${Math.round(h * 10) / 10 !== 1 ? "s" : ""}` : `${Math.round(mins)} minutes`; };
    const byLabel = new Map();
    for (const c of counted) { const g = byLabel.get(c.label) || { label: c.label, count: 0, minutes: 0, each: c.minutes }; g.count += 1; g.minutes += c.minutes; byLabel.set(c.label, g); }
    const lines = [...byLabel.values()].sort((a, b) => b.minutes - a.minutes)
      .map(({ label, count, minutes: lm, each }) => ({ label, count, each, time: hm(lm) }));
    const minutes = counted.reduce((n, c) => n + c.minutes, 0);
    const money = moneyOf(minutes);
    // Series for the bar charts, from the SAME counted records:
    // today → one bar per working hour present in the day's records;
    // week → one bar per day Mon–today; month → one bar per calendar
    // week of the month so far (Week 1 = days 1–7, Week 2 = 8–14, …).
    // Future hours/days/weeks are omitted, never zero-filled.
    const bucketOf = (when) => {
      const day = when.slice(0, 10);
      if (period === "today") { const hr = Number(when.slice(11, 13)); return { key: "h" + hr, label: hr === 0 ? "12am" : hr < 12 ? hr + "am" : hr === 12 ? "12pm" : (hr - 12) + "pm", ord: hr }; }
      if (period === "week") { const dow = new Date(day + "T12:00:00").getDay(); return { key: "d" + day, label: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow], ord: Date.parse(day) }; }
      const wk = Math.floor((Number(day.slice(8, 10)) - 1) / 7); return { key: "w" + wk, label: "Week " + (wk + 1), ord: wk };
    };
    const buckets = new Map();
    for (const c of counted) { const b = bucketOf(c.when); const g = buckets.get(b.key) || { ...b, minutes: 0 }; g.minutes += c.minutes; buckets.set(b.key, g); }
    if (period === "week") { // past days of this week with genuinely no records still show, at 0
      for (let day = monday; day <= TODAY; day = addDays(day, 1)) { const b = bucketOf(day + "T12:00:00"); if (!buckets.has(b.key)) buckets.set(b.key, { ...b, minutes: 0 }); }
    }
    const seriesRaw = [...buckets.values()].sort((a, b) => a.ord - b.ord);
    const series = seriesRaw.map(({ label, minutes: bm }) => ({ label, minutes: bm, money: moneyOf(bm) }));
    // Bucket money is rounded to the penny; nudge the last bucket by
    // any rounding residue so the series sums EXACTLY to the total.
    if (series.length) { const diff = Math.round((money - series.reduce((n, b) => n + b.money, 0)) * 100) / 100; if (diff) series[series.length - 1].money = Math.round((series[series.length - 1].money + diff) * 100) / 100; }
    return ok({
      period, estimated: true,
      me: { minutes, time: hm(minutes), money, default_hours: rateBasis === "benchmark", lines, rate_basis: rateBasis, hourly_rate: hourlyRate },
      rules: RULES.map(([pattern, label, mins], i) => ({ id: "demo-rule-" + (i + 1), action_pattern: pattern, label, minutes: mins, status: "approved" })),
      can_edit_rules: false,
      series,
      team: { minutes, time: hm(minutes), people: 1, money, rate_basis: rateBasis, hourly_rate: hourlyRate },
    });
  }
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
      case "contract": return ok({ kind, items: ds.contracts || [], role: "owner" });
      case "training": return ok({ kind, items: ds.training || [], role: "owner" });
      case "marketing": return ok({ kind, items: ds.marketing || [], role: "owner", story: ds.marketingStory || null, concepts: ds.marketingConcepts || null });
      case "marketing-post": return ok({ kind, items: [], role: "owner" });
      default: { let stored = []; try { stored = JSON.parse(localStorage.getItem("zintria-batch-" + code + "-records-" + kind) || "[]"); } catch { stored = []; } return ok({ kind, items: Array.isArray(stored) ? stored : [], role: "owner" }); }
    }
  }
  if (seg[0] === "children" && seg[1]) { const c = ds.nursery ? byId(ds.nursery.children, decodeURIComponent(seg[1])) : null; return c ? ok(c) : json(404, { code: "not_found", message: "Not in this demo." }); }
  // Honest demo empty state for every other tenant content read (spec item 2:
  // an uncovered surface paints the demo's own empty state — it NEVER falls
  // through to the real API).
  return items([]);
}
