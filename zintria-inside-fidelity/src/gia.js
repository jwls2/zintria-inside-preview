// gia.js — the ONE Gia surface (Phase 2 Wave 5; spec:
// research/wave5-spec-2026-12-19.md). A shell-level module, not a router
// section: the floating Talk-to-Gia panel + voice session + agent actions,
// initialised once by app.js at boot. It owns, in one file: the panel, the
// ask path (always POST /gia/ask through api.js — never /gia/agent or
// /gia/agent/stream directly), agent cards + Yes/No confirms, sources +
// the one follow-up (the giaAfter handler), voice input (recognition
// first, /gia/hear recorded fallback), read-aloud via the server Sonia
// clip route (the product's ONE read-aloud implementation — no device
// synthesis anywhere in this file), dictation notes (§7), and
// prefs honouring. The guard phrase tables are data + pure functions.
// No DOM-scraped context is ever sent (giafab's context() is NOT ported)
// and no client-invented topic text is ever printed: the pending line is
// the topic-free "Gia is checking…".

import { apiFetch, authHeaders, setApiHandlers } from "./api.js";
import { getState } from "./state.js";
import { activeDemo } from "./domain.js";

// ------------------------------------------------------------ copy (§9.2 — the complete inventory)
export const GIA_STRINGS = Object.freeze({
  fab: "Ask Gia",
  fabMode: "Tap to talk",
  heading: "Gia",
  askLabel: "Ask Gia",
  checking: "Gia is checking…",
  askFailed: "Gia could not answer just now.",
  clear: "Clear",
  cleared: "Conversation cleared.",
  confirmFailed: "That didn't go through — please try again.",
  listen: "Tap to listen",
  talk: "Tap to talk",
  stop: "Tap to stop",
  pause: "Tap to pause",
  resume: "Tap to continue", // Julie's name for the third control (24 Dec 2026), in tap wording (SOLUTIONS item 1, 24 Dec 2026)
  stopListening: "Tap to stop listening",
  endConversation: "End",
  voicePaused: "Paused.",
  conversationEnded: "Conversation ended.",
  readAloudDown: "Read-aloud is not available just now.",
  micNotAllowed: "Microphone is not allowed. You can type instead.",
  noMic: "No microphone was found. You can type instead.",
  noSpeech: "I didn't hear anything. Try again or type it.",
  netNeeded: "Listening needs a connection. You can type instead.",
  listenStopped: "Listening stopped. You can type instead.",
  noteHeading: "Your note",
  saveNote: "Save note",
  cancel: "Cancel",
  noteSaveFailed: "That didn't save. Your words are still here — try again.",
  scoutEmpty: "Nothing new this month.",
});

// ------------------------------------------------------------ voice guard (§1.7: phrase tables as data + pure functions)
export const GUARD = Object.freeze({
  ownGreetings: ["how can i help you", "how can i help", "what can i do for you"],
  wakeWords: ["gia", "jia", "gee uh", "jeea"],
  pausePhrases: ["not you", "one sec", "one second", "i am talking to someone", "im talking to someone", "wait a moment"],
  stopPhrases: ["stop", "hold on", "stop talking", "be quiet"],
  // Spoken voice commands (Julie, 24 Dec 2026: "It should take spoken
  // commands"). The command set theirs honours, in tap-to-talk form:
  // pause PAUSES playback (it is not a stop), resume, stop listening
  // (microphone off) and end conversation each do exactly what they say.
  playbackPausePhrases: ["pause"],
  resumePhrases: ["resume", "carry on", "continue"],
  stopListeningPhrases: ["stop listening", "turn off the microphone", "turn off microphone", "mute", "mute the microphone", "go to sleep"],
  endPhrases: ["end conversation", "end the conversation", "goodbye gia"],
  repeatPhrases: ["say that again", "read it back to me", "repeat that", "say it again"],
});
function normText(t) {
  return String(t || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
// classifyTranscript(text, { handsFree }) -> one of:
//   {action:"own"} {action:"pause"} {action:"stop"} {action:"repeat"}
//   {action:"cmd-pause"} {action:"cmd-resume"} {action:"cmd-stop-listening"}
//   {action:"cmd-end"}
//   {action:"ignore"} (hands-free, no wake word) {action:"ask", text}
// Voice commands are classified BEFORE the hands-free wake-word gate:
// like theirs, a command is honoured whenever listening is live.
export function classifyTranscript(text, { handsFree = false } = {}) {
  const n = normText(text);
  if (!n) return { action: "ignore" };
  if (GUARD.ownGreetings.some((g) => n === g || n.startsWith(g + " "))) return { action: "own" };
  // In hands-free, commands are also honoured after the wake word
  // ("Gia, pause") — theirs parses control commands out of the
  // wake-word transcript the same way.
  let cmd = n;
  if (handsFree) {
    for (const w of GUARD.wakeWords) {
      if (n.startsWith(w + " ")) { cmd = n.slice(w.length + 1); break; }
    }
  }
  if (GUARD.endPhrases.includes(cmd)) return { action: "cmd-end" };
  if (GUARD.stopListeningPhrases.includes(cmd)) return { action: "cmd-stop-listening" };
  if (GUARD.resumePhrases.includes(cmd)) return { action: "cmd-resume" };
  if (GUARD.playbackPausePhrases.includes(cmd)) return { action: "cmd-pause" };
  if (GUARD.stopPhrases.includes(cmd)) return { action: "stop" };
  if (GUARD.pausePhrases.some((p) => n === p || n.startsWith(p + " ") || n.endsWith(" " + p))) return { action: "pause" };
  if (GUARD.repeatPhrases.includes(n)) return { action: "repeat" };
  if (handsFree) {
    for (const w of GUARD.wakeWords) {
      if (n === w) return { action: "ignore" };
      if (n.startsWith(w + " ")) return { action: "ask", text: String(text).trim().split(/\s+/).slice(1).join(" ") || String(text).trim() };
    }
    return { action: "ignore" };
  }
  return { action: "ask", text: String(text).trim() };
}
// Recognition error codes -> their own plain lines (§6.3/§9.2, MDN code set).
export function recognitionErrorLine(code) {
  switch (code) {
    case "not-allowed": case "service-not-allowed": return GIA_STRINGS.micNotAllowed;
    case "audio-capture": return GIA_STRINGS.noMic;
    case "no-speech": return GIA_STRINGS.noSpeech;
    case "network": return GIA_STRINGS.netNeeded;
    case "aborted": return null; // user stopped — silent
    default: return GIA_STRINGS.listenStopped;
  }
}
export function gumErrorLine(name) {
  if (name === "NotAllowedError") return GIA_STRINGS.micNotAllowed;
  if (name === "NotFoundError") return GIA_STRINGS.noMic;
  if (name === "NotReadableError") return GIA_STRINGS.noSpeech;
  return GIA_STRINGS.listenStopped;
}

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
function tenantBase() { return "/tenants/" + getState().tenantId; }
async function sendJson(path, method, body) {
  const r = await apiFetch(tenantBase() + path, {
    method, headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* non-JSON reply */ }
  return { r, data };
}
function serverMsg(data, fallback) {
  return (data && data.message) || (data && data.detail && data.detail.message) ||
    (data && typeof data.detail === "string" && data.detail) || fallback;
}

// ------------------------------------------------------------ voice capability (§6.3)
function recognitionCtor() {
  return (typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
}
function recorderCapable() {
  return !!(typeof navigator !== "undefined" && navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function" &&
    typeof window !== "undefined" && window.MediaRecorder);
}
export function voiceCapable() { return !!recognitionCtor() || recorderCapable(); }

// ------------------------------------------------------------ module state
let ctx = null; // the panel context, built once per document
const prefs = { button: true, speak: true, listen: false };
let lastReplyText = "";
let capture = null; // the active capture session, if any

function setStatus(text) { if (ctx) ctx.status.textContent = text; }

// ------------------------------------------------------------ read-aloud (§6.4 — the ONE implementation)
function ensureAudio() {
  if (!ctx.audio) {
    ctx.audio = document.createElement("audio");
    ctx.audio.className = "gia-audio";
    ctx.audio.addEventListener("ended", () => syncVoiceControls());
    ctx.panel.appendChild(ctx.audio);
  }
  return ctx.audio;
}
function synth() { try { return window.speechSynthesis || null; } catch { return null; } }
function clipActive() { return !!(ctx && ctx.audio && ctx.audio.src && !ctx.audio.ended); }
function clipPlaying() { return clipActive() && !ctx.audio.paused; }
export function stopReadAloud() {
  if (ctx && ctx.audio) {
    try { ctx.audio.pause(); ctx.audio.currentTime = 0; } catch { /* element state only */ }
  }
  syncVoiceControls();
}
export function pauseReadAloud() { if (ctx && ctx.audio) { try { ctx.audio.pause(); } catch { /* ignore */ } } syncVoiceControls(); }
export function resumeReadAloud() {
  if (ctx && ctx.audio) { try { const p = ctx.audio.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
  syncVoiceControls();
}
// Pause/resume/stop across EVERY read-aloud path (24 Dec 2026): the Gia
// reply clip, and the device-synthesis paths (page read-aloud in app.js,
// the reports fallback in reports.js) which share the one synthesiser.
// The Any-functions report whether they acted, so a spoken command never
// claims a state that did not happen.
export function pauseAnyReadAloud() {
  if (clipPlaying()) { pauseReadAloud(); return true; }
  const s = synth();
  if (s && s.speaking && !s.paused) { try { s.pause(); } catch { /* ignore */ } syncVoiceControls(); return true; }
  return false;
}
export function resumeAnyReadAloud() {
  if (clipActive() && ctx.audio.paused && ctx.audio.currentTime > 0) { resumeReadAloud(); return true; }
  const s = synth();
  if (s && s.paused) { try { s.resume(); } catch { /* ignore */ } syncVoiceControls(); return true; }
  return false;
}
export function stopAnyReadAloud() {
  stopReadAloud();
  const s = synth();
  if (s) { try { s.cancel(); } catch { /* ignore */ } }
  syncVoiceControls();
}
// The voice control row's honest state: a control is only enabled while
// it has something to act on; Pause and Continue are separate buttons.
// Exported so the OTHER read-aloud owners (app.js page read-aloud,
// reports.js fallback) can re-sync the row at their own state changes —
// synthesis speech starts and ends outside this module (checker D1).
// The sync runs BOTH ways (final skeptic S1/S2): every call also
// broadcasts "zintria:voice-state" so the topbar bar and the reports
// bar re-sync when the change came from THIS surface (Gia row buttons,
// spoken commands, clip end) — no surface may be left showing states
// for a playback it no longer matches.
export function syncVoiceControls() {
  try { document.dispatchEvent(new CustomEvent("zintria:voice-state")); } catch { /* no DOM yet */ }
  if (!ctx || !ctx.vcPause) return;
  const s = synth();
  const active = clipActive();
  const playing = clipPlaying();
  const pausedMid = active && ctx.audio.paused && ctx.audio.currentTime > 0;
  const synthActive = !!(s && (s.speaking || s.paused));
  const synthPaused = !!(s && s.paused);
  const synthPlaying = !!(s && s.speaking && !s.paused);
  // Pause only while something is audibly playing; Continue only
  // while something is paused mid-way (it resumes, never restarts).
  ctx.vcPause.disabled = !(playing || synthPlaying);
  ctx.vcContinue.disabled = !(pausedMid || synthPaused);
  ctx.vcStop.disabled = !(playing || pausedMid || synthActive || capture);
  ctx.vcStopListening.disabled = !capture;
  ctx.vcEnd.disabled = !(playing || pausedMid || synthActive || capture);
}
// End (theirs' End, tap-to-talk form): stops playback AND listening in
// one act; the conversation history stays where it is.
function endConversation() {
  stopAnyReadAloud();
  endCapture({ cancel: true });
  setStatus(GIA_STRINGS.conversationEnded);
  syncVoiceControls();
}
// Spoken commands land here (and the row's buttons call the same acts).
// A command only announces the state it actually caused (checker D2).
function runVoiceCommand(action) {
  if (action === "cmd-pause") { if (pauseAnyReadAloud()) setStatus(GIA_STRINGS.voicePaused); }
  else if (action === "cmd-resume") { if (resumeAnyReadAloud()) setStatus(""); }
  else if (action === "cmd-stop-listening") { endCapture(); setStatus(GIA_STRINGS.listenStopped); }
  else if (action === "cmd-end") { endConversation(); return; }
  syncVoiceControls();
}
// readAloud(text): the server Sonia clip, or nothing (§1.4/§6.4). The clip
// route is probed through the one pipeline; on any failure the words stay
// on screen and the status line says so — no device voice is substituted.
export async function readAloud(text) {
  const t = String(text || "").trim().slice(0, 1200);
  if (!t || !ctx) return false;
  const url = "/ui/read-aloud.wav?q=" + encodeURIComponent(t) + "&nofb=1";
  let r = null;
  try { r = await apiFetch(url, { headers: authHeaders() }); } catch { r = null; }
  if (!r || !r.ok) {
    stopReadAloud();
    setStatus(GIA_STRINGS.readAloudDown);
    return false;
  }
  const audio = ensureAudio();
  try { audio.pause(); } catch { /* ignore */ }
  audio.src = url; // a new clip replaces the old — there is no queue (§0.2)
  ctx.nowPlaying = t;
  try { const p = audio.play(); if (p && p.catch) p.catch(() => { syncVoiceControls(); }); } catch { /* jsdom/headless: element state is the contract */ }
  syncVoiceControls();
  return true;
}

// ------------------------------------------------------------ agent cards (§1.2)
function renderCard(card) {
  if (!ctx || !card) return;
  const c = el("article", "gia-card");
  c.appendChild(el("h3", "gia-card-title", card.title || "Gia"));
  for (const row of Array.isArray(card.rows) ? card.rows : []) {
    if (!Array.isArray(row)) continue;
    const line = el("p", "gia-card-row");
    line.appendChild(el("span", "gia-card-label", String(row[0] ?? "")));
    line.appendChild(el("span", "gia-card-value", String(row[1] ?? "")));
    c.appendChild(line);
  }
  for (const link of Array.isArray(card.links) ? card.links : []) {
    const url = link && link.url;
    if (typeof url !== "string" || !url.startsWith("https://")) continue; // https-only (gaagent's rule)
    const a = el("a", "gia-card-link", link.label || url);
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    c.appendChild(a);
  }
  const displayOnly = card.info === true || !card.id;
  if (!displayOnly) {
    const acts = el("div", "gia-card-acts");
    let inFlight = false;
    const yes = btn("gia-yes", "Yes");
    const no = btn("gia-no", "No");
    const decide = async (isYes) => {
      if (inFlight) return; // exactly-once dispatch (double-click guard)
      inFlight = true;
      yes.disabled = true; no.disabled = true;
      try {
        let out;
        if (card.voice_token) {
          out = await sendJson("/gia/voice/confirm", "POST", { token: card.voice_token, yes: isYes ? "yes" : "no" });
        } else {
          out = await sendJson("/gia/agent/confirm", "POST", { id: card.id, yes: isYes, token: card.confirm_token || null });
        }
        const { r, data } = out;
        const mismatch = card.voice_token && data && data.sent === false;
        if (r.ok && !mismatch) {
          acts.textContent = "";
          const line = (data && (data.reply || data.message)) || "";
          if (line) acts.appendChild(el("p", "gia-card-done", line));
          if (isYes) { try { sessionStorage.setItem("zga_last_task", card.title || ""); } catch { /* ignore */ } }
        } else if (mismatch) {
          // The server's own mismatch sentence, verbatim; the card is NOT marked sent.
          acts.appendChild(el("p", "gia-card-note", (data && data.reply) || ""));
          yes.disabled = false; no.disabled = false; inFlight = false;
        } else {
          throw new Error("confirm failed");
        }
      } catch {
        yes.disabled = false; no.disabled = false; inFlight = false;
        const alert = el("p", "gia-alert", GIA_STRINGS.confirmFailed);
        alert.setAttribute("role", "alert"); // the panel's ONLY role=alert (§0.3)
        c.appendChild(alert);
      }
    };
    yes.addEventListener("click", () => decide(true));
    no.addEventListener("click", () => decide(false));
    acts.append(yes, no);
    c.appendChild(acts);
  }
  // Restyle (20 Dec 2026): confirm-before-action cards live in their
  // OWN region of the panel (ctx.confirms), not interleaved in the
  // conversation log — the comparison panel pattern, fixed panel order.
  ctx.confirms.appendChild(c);
  return c;
}

// ------------------------------------------------------------ sources + the one follow-up (§3 item 4)
function renderAfter(d) {
  if (!ctx || !d) return;
  const host = ctx.lastAnswerEl;
  const docSources = Array.isArray(d.document_sources) ? d.document_sources : [];
  const sources = Array.isArray(d.sources) ? d.sources : [];
  if (host && (docSources.length || sources.length)) {
    const box = el("div", "gia-sources");
    for (const s of docSources) {
      const label = typeof s === "string" ? s : (s && (s.title || s.name || s.label)) || "";
      if (label) box.appendChild(el("p", "gia-source", String(label)));
    }
    for (const s of sources) {
      const url = typeof s === "string" ? s : s && s.url;
      const label = (s && (s.label || s.title)) || url;
      if (typeof url !== "string" || !url.startsWith("https://")) continue; // https-only
      const a = el("a", "gia-source-link", String(label || url));
      a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
      box.appendChild(a);
    }
    if (box.children.length) host.appendChild(box);
  }
  const nextText = typeof d.next === "string" ? d.next :
    (d.next && (d.next.question || d.next.message || d.next.label)) || "";
  if (nextText) {
    const b = btn("gia-next", String(nextText), () => { ask(String((d.next && (d.next.question || d.next.message)) || nextText)); });
    (host || ctx.log).appendChild(b);
  }
}

// ------------------------------------------------------------ the ask path (§6.1/§6.2)
// FIX ROUND (tester F1) — demo-mode Gia, matching theirs: theirs' demo Gia is a
// LOCAL, rule-based reply over the sample records in the browser
// (their domain.js buildDemoGiaReply; inventory-theirs Gia §3). Ours reads the
// same demo records through the existing demo pipeline (dashboard / tasks /
// approvals / calendar / finance / inbox — all answered locally by
// demo-data.js) and answers from those records only. No backend is called in
// demo mode; the live AI service in demo is a NAMED GAP (traceability inventory).
const GIA_DEMO_GREETING = "Hello. I'm Gia. In this demonstration I can talk through the sample tasks, diary, invoices and approvals. Choose Speak or type a question. My demo replies use only records stored in this browser; the live AI service is a separate connection.";
// REPLY FORMAT (Julie's ruling, 24 Dec 2026 — ruling-only item #4): the
// demo replies follow theirs' buildDemoGiaReply pattern branch for branch —
// ITEMISED entries (each item named, with its due/time where it has one)
// plus a suggested first step — in place of the old counts-only summary,
// which is deleted below, not layered over. Every item and figure is read
// from the demo records themselves through the demo pipeline; nothing is
// invented. (The LIVE reply format does not originate here — see the
// fidelity report: it is composed server-side in the Gia agent,
// app-src packages/gia_agent/better_plan.py spoken_summary() and
// diagnosis.py diagnosis_reply(); this renderer displays data.reply
// verbatim, so the live format change belongs to the agent, not this file.)
export async function demoGiaReply(q) {
  const base = "/tenants/" + (getState().tenantId || "demo");
  const get = async (path) => {
    try { const r = await apiFetch(base + path, { headers: authHeaders() }); if (!r.ok) return null; return await r.json().catch(() => null); }
    catch { return null; }
  };
  const itemsOf = (r) => (r && (r.items || r.documents)) || [];
  const text = String(q || "").toLowerCase();
  const dash = await get("/dashboard");
  const counts = (dash && dash.counts) || {};
  const company = (dash && dash.workspace && dash.workspace.display_name) || "your sample business";
  const now = new Date();
  const isoOf = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const todayIso = isoOf(now);
  const dueLabel = (isoDate) => {
    if (!isoDate) return "";
    if (isoDate === todayIso) return "Today";
    const tmr = new Date(todayIso + "T12:00:00"); tmr.setDate(tmr.getDate() + 1);
    if (isoDate === isoOf(tmr)) return "Tomorrow";
    const d = new Date(isoDate + "T12:00:00");
    return isNaN(d) ? String(isoDate) : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  };
  const money = (n) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(n) || 0);

  if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(text)) {
    return "Hello. I'm Gia. We're in the Zintria demonstration workspace for " + company + ". You can speak to me or type a question. I can summarise the sample tasks, diary, invoices and approvals. This is a local demo assistant, not the live Anthropic service.";
  }
  if (/\b(help|what can you do|how do i use|examples)\b/.test(text)) {
    return "In this demo, ask me things like: \"What needs my attention?\", \"What meetings have I got today?\", \"Which approvals are waiting?\", \"How much is overdue?\" or \"Give me an end-of-day summary.\" I use the sample records in this browser only. Live research and the full AI assistant need the secure Zintria service to be connected.";
  }
  if (/\b(what needs|priorit|tackle first|important today|attention|to do|todo|tasks?)\b/.test(text)) {
    const all = itemsOf(await get("/tasks"));
    const open = all.filter((t) => !t.done && t.status !== "completed");
    if (!open.length) return "Your sample workspace has no open tasks. That is a clear runway in this demonstration.";
    const byPriority = (a, b) => (String(a.priority).toLowerCase() === "high" ? -1 : 0) - (String(b.priority).toLowerCase() === "high" ? -1 : 0);
    const ordered = [...open].sort(byPriority);
    const high = open.filter((t) => String(t.priority || "").toLowerCase() === "high");
    const list = ordered.slice(0, 3).map((t, i) => (i + 1) + ". " + t.title + (t.due_at ? " — " + dueLabel(t.due_at) : "")).join("\n");
    return "I'd start with " + (high.length ? high.length + " high-priority task" + (high.length === 1 ? "" : "s") : "the next open task") + ". You have " + open.length + " open task" + (open.length === 1 ? "" : "s") + " in the demo records.\n" + list + "\nMy suggested first step is to review \"" + ordered[0].title + "\". These are sample records, so check the details before acting.";
  }
  if (/\b(approvals?|approve|waiting for me|sign.?off)\b/.test(text)) {
    const pending = itemsOf(await get("/approvals?status=pending"));
    if (!pending.length) return "There are no pending approvals in the sample workspace at the moment.";
    const list = pending.slice(0, 5).map((a, i) => (i + 1) + ". " + (a.action_summary || a.title || "Approval")).join("\n");
    return "There " + (pending.length === 1 ? "is" : "are") + " " + pending.length + " approval" + (pending.length === 1 ? "" : "s") + " waiting for review:\n" + list + "\nYou can review these in Approvals. Approving a demo item only updates the local sample record; it does not send or publish anything.";
  }
  if (/\b(overdue|invoice|finance|money owed|outstanding)\b/.test(text)) {
    const rows = itemsOf(await get("/finance/documents"));
    const overdue = rows.filter((d) => String(d.status_label || "").toLowerCase() === "overdue");
    const unpaid = rows.filter((d) => String(d.desk_status || "").toLowerCase() === "unpaid");
    const sum = (arr) => arr.reduce((s, d) => s + (Number(d.amount_inc_vat) || 0), 0);
    let out = "The sample workspace has " + rows.length + " invoice records. " + overdue.length + " " + (overdue.length === 1 ? "is" : "are") + " marked overdue, totalling " + money(sum(overdue)) + ". Total unpaid invoices are " + money(sum(unpaid)) + ". ";
    out += overdue.length ? "The overdue items are: " + overdue.slice(0, 4).map((d) => d.reference + " for " + d.party_name + " (" + money(d.amount_inc_vat) + ")").join("; ") + "." : "There are no invoices marked overdue.";
    return out + " These figures are calculated from the local demo records, not a live accounting or bank connection.";
  }
  if (/\b(meeting|diary|calendar|appointment|schedule)\b/.test(text)) {
    const evs = itemsOf(await get("/calendar/events"));
    const asksToday = /\b(today|tonight)\b/.test(text);
    const rel = evs.filter((e) => !asksToday || String(e.starts_at || "").slice(0, 10) === todayIso);
    if (!rel.length) return asksToday ? "You have no diary entries recorded for today in the Zintria sample workspace." : "There are no diary entries in the current sample records.";
    const ordered = [...rel].sort((a, b) => String(a.starts_at || "").localeCompare(String(b.starts_at || "")));
    const entries = ordered.slice(0, 6).map((e) => (String(e.starts_at || "").slice(11, 16) || "Time not set") + " — " + e.title + (e.location ? ", " + e.location : "")).join("\n");
    return (asksToday ? "You have " + ordered.length + " diary entr" + (ordered.length === 1 ? "y" : "ies") + " today." : "I can see " + ordered.length + " diary entr" + (ordered.length === 1 ? "y" : "ies") + " in the sample workspace.") + "\n" + entries + "\nThis is the Zintria diary, not a connected Google or Microsoft calendar.";
  }
  if (/\b(inbox|email|mail|draft|unread)\b/.test(text)) {
    const msgs = itemsOf(await get("/messages/inbox"));
    const drafts = itemsOf(await get("/drafts"));
    const unread = msgs.filter((m) => m.read === false || m.unread).length;
    return "The sample inbox contains " + msgs.length + " example messages, with " + unread + " unread. There " + (drafts.length === 1 ? "is" : "are") + " " + drafts.length + " saved workspace draft" + (drafts.length === 1 ? "" : "s") + ". The real mailbox is not connected, and no email can be sent from this demo.";
  }
  if (/\b(report|end.of.day|summary|recap)\b/.test(text)) {
    const all = itemsOf(await get("/tasks"));
    const open = all.filter((t) => !t.done && t.status !== "completed");
    const rows = itemsOf(await get("/finance/documents"));
    const unpaidTotal = rows.filter((d) => String(d.desk_status || "").toLowerCase() === "unpaid").reduce((s, d) => s + (Number(d.amount_inc_vat) || 0), 0);
    const done = all.length - open.length;
    return "Here is the sample business summary for " + company + ". " + done + " task" + (done === 1 ? "" : "s") + " completed and " + open.length + " remain open. " + (counts.pending_approvals || 0) + " approval" + ((counts.pending_approvals || 0) === 1 ? "" : "s") + " are waiting. Outstanding invoices total " + money(unpaidTotal) + ". This is calculated from the local demonstration records only.";
  }
  if (/\b(thank you|thanks)\b/.test(text)) return "You're welcome. I'm here to help you see what matters and prepare the next step. Remember, this is the sample-data demo of Gia.";
  return "I can't answer that one from the sample records yet. This demonstration is not connected to the live AI service. Try asking about today's diary, tasks, priorities, approvals, invoices or an end-of-day summary.";
}
export async function ask(message) {
  if (!ctx) return;
  const q = String(message || "");
  if (!q.trim() || ctx.asking) return;
  ctx.asking = true;
  ctx.sendBtn.disabled = true;
  const mine = el("div", "gia-entry gia-user");
  mine.appendChild(el("p", "gia-text", q));
  ctx.log.appendChild(mine);
  setStatus(GIA_STRINGS.checking); // topic-free, every time (§6.1 item 3)
  try {
    if (activeDemo()) {
      const reply = await demoGiaReply(q);
      const entry = el("div", "gia-entry gia-answer");
      entry.appendChild(el("p", "gia-text", reply));
      ctx.log.appendChild(entry);
      ctx.lastAnswerEl = entry;
      lastReplyText = reply;
      setStatus("");
      return;
    }
    const { r, data } = await sendJson("/gia/ask", "POST", { message: q }); // verbatim; pipeline reroutes to the agent
    if (!r.ok) { setStatus(GIA_STRINGS.askFailed); return; }
    const reply = (data && (data.reply || data.message)) || "";
    const entry = el("div", "gia-entry gia-answer");
    entry.appendChild(el("p", "gia-text", reply));
    const listenBtn = btn("gia-listen", GIA_STRINGS.listen, () => {
      if (ctx.nowPlaying === reply && ctx.audio && !ctx.audio.paused) stopReadAloud();
      else readAloud(reply);
    });
    entry.appendChild(listenBtn);
    ctx.log.appendChild(entry);
    ctx.lastAnswerEl = entry;
    lastReplyText = reply;
    setStatus("");
    if (data && data.ok && prefs.speak && reply) readAloud(reply);
  } catch {
    setStatus(GIA_STRINGS.askFailed);
  } finally {
    ctx.asking = false;
    ctx.sendBtn.disabled = false;
  }
}

// ------------------------------------------------------------ voice capture (§6.3)
// One code path, two landings (ask input / note review). Capture is only
// ever started from a user gesture on a labelled control.
function endCapture({ cancel = false } = {}) {
  if (!capture) return;
  const cap = capture; capture = null;
  // cancel=true (Note Cancel, panel close): a late async completion (hear
  // conversion) must not resurrect the capture. A plain stop (mic toggle,
  // Note Stop) still processes what was recorded.
  cap.cancelled = cancel;
  try { if (cap.stop) cap.stop(); } catch { /* ignore */ }
  if (ctx && ctx.micBtn) { ctx.micBtn.classList.remove("is-on"); }
  if (ctx && ctx.handsBtn) ctx.handsBtn.textContent = GIA_STRINGS.talk; // however capture ended, the toggle tells the truth
  syncVoiceControls();
}
function startRecognitionCapture({ onText, onLine, continuous = false, commands = true, onEnded = null }) {
  const SR = recognitionCtor();
  if (!SR) return false;
  let rec;
  try { rec = new SR(); } catch { return false; }
  rec.lang = "en-GB";
  rec.interimResults = false;
  rec.continuous = !!continuous;
  let settled = false;
  const session = { kind: "rec", stop: () => { try { rec.stop(); } catch { /* ignore */ } } };
  capture = session;
  rec.onresult = (event) => {
    if (capture !== session) return; // a stopped session delivers nothing more
    const results = (event && event.results) || [];
    const from = (event && event.resultIndex) || 0;
    for (let i = from; i < results.length; i++) {
      const res = results[i];
      if (!res || !res.isFinal) continue; // act only on final results (§0.1)
      const transcript = (res[0] && res[0].transcript || "").trim();
      if (!transcript) continue;
      if (!commands) {
        // Dictation landing (notes, checker D3): words are words, taken
        // literally — control commands belong to the ask landing only,
        // on BOTH capture engines (the hear fallback never classified).
        settled = true;
        if (!continuous) endCapture();
        onText(transcript);
        continue;
      }
      const verdict = classifyTranscript(transcript, { handsFree: continuous });
      if (verdict.action === "own" || verdict.action === "ignore" || verdict.action === "pause") continue;
      if (verdict.action === "cmd-pause" || verdict.action === "cmd-resume" ||
          verdict.action === "cmd-stop-listening" || verdict.action === "cmd-end") { runVoiceCommand(verdict.action); continue; }
      if (verdict.action === "stop") { stopAnyReadAloud(); if (continuous) endCapture(); continue; }
      if (verdict.action === "repeat") { if (lastReplyText) readAloud(lastReplyText); continue; }
      // Interrupt (hands-free, 24 Dec 2026): words arriving while a reply
      // clip plays stop the clip first, then land as the new input —
      // theirs' barge-in, in tap-to-talk form.
      if (continuous && clipPlaying()) stopReadAloud();
      settled = true;
      if (!continuous) endCapture();
      onText(verdict.text);
    }
  };
  rec.onerror = (event) => {
    if (capture !== session) return;
    const line = recognitionErrorLine(event && event.error);
    endCapture();
    if (line) onLine(line);
  };
  rec.onend = () => {
    if (capture === session) {
      capture = null;
      if (ctx && ctx.micBtn) ctx.micBtn.classList.remove("is-on");
      if (ctx && ctx.handsBtn) ctx.handsBtn.textContent = GIA_STRINGS.talk;
      syncVoiceControls();
      // The session ended on its own (no endCapture ran): the landing
      // is told, so no screen is left showing a dead capture (checker D4).
      if (onEnded) onEnded();
    }
  };
  try { rec.start(); } catch { capture = null; return false; }
  if (ctx && ctx.micBtn) ctx.micBtn.classList.add("is-on");
  syncVoiceControls();
  return true;
}

// --- recorded-audio fallback: record -> WAV 16 kHz mono -> POST /gia/hear
const HEAR_MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg", ""];
function encodeWav(buffer) {
  const n = buffer.length;
  const samples = buffer.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const wstr = (off, s) => { for (let i = 0; i < s.length; i++) out.setUint8(off + i, s.charCodeAt(i)); };
  wstr(0, "RIFF"); out.setUint32(4, 36 + n * 2, true); wstr(8, "WAVE"); wstr(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true);
  out.setUint16(34, 16, true); wstr(36, "data"); out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([out.buffer], { type: "audio/wav" });
}
async function convertToWav(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const arrayBuf = await blob.arrayBuffer();
  const decodeCtx = new AC();
  const decoded = await decodeCtx.decodeAudioData(arrayBuf);
  const offline = new window.OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return encodeWav(rendered);
}
async function startHearCapture({ onText, onLine }) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true }); // user gesture only (§0.4)
  } catch (err) {
    onLine(gumErrorLine(err && err.name));
    return false;
  }
  const mime = HEAR_MIMES.find((m) => !m || (window.MediaRecorder && window.MediaRecorder.isTypeSupported(m))) || "";
  let recorder;
  try {
    recorder = mime ? new window.MediaRecorder(stream, { mimeType: mime }) : new window.MediaRecorder(stream);
  } catch {
    for (const t of stream.getTracks()) { try { t.stop(); } catch { /* ignore */ } }
    onLine(GIA_STRINGS.listenStopped);
    return false;
  }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e && e.data && e.data.size) chunks.push(e.data); };
  const stopAll = () => { for (const t of stream.getTracks()) { try { t.stop(); } catch { /* ignore */ } } };
  const cap = {
    kind: "hear", cancelled: false,
    stop: () => { try { if (recorder.state !== "inactive") recorder.stop(); } catch { /* ignore */ } stopAll(); },
  };
  capture = cap;
  recorder.onstop = async () => {
    stopAll(); // every track stopped when recording ends (§0.4)
    if (capture === cap) capture = null;
    syncVoiceControls();
    if (cap.cancelled) return; // cancelled while converting: dispatch nothing, paint nothing
    const blob = new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" });
    try {
      const wav = await convertToWav(blob);
      const fd = new FormData();
      fd.append("audio", wav, "hear.wav");
      const r = await apiFetch(tenantBase() + "/gia/hear", { method: "POST", headers: authHeaders(), body: fd });
      const data = await r.json().catch(() => null);
      if (!r.ok) {
        const line = (data && data.error && data.error.message) || (data && data.message) || GIA_STRINGS.listenStopped;
        onLine(line); // the server's message, verbatim (§1.3)
        return;
      }
      if (data && data.text) onText(String(data.text));
    } catch {
      onLine(GIA_STRINGS.listenStopped);
    }
  };
  try { recorder.start(); } catch { stopAll(); capture = null; onLine(GIA_STRINGS.listenStopped); return false; }
  if (ctx && ctx.micBtn) ctx.micBtn.classList.add("is-on");
  syncVoiceControls();
  return true;
}
function startCapture(opts) {
  if (capture) { endCapture(); return true; } // a second tap stops
  // Interrupt (24 Dec 2026): tapping the microphone while a reply clip
  // plays stops the clip first, then listening starts.
  if (clipPlaying()) stopReadAloud();
  if (recognitionCtor()) return startRecognitionCapture(opts);
  if (recorderCapable()) { startHearCapture(opts); return true; }
  return false;
}

// ------------------------------------------------------------ dictation notes (§7)
function showNote(state) {
  // state: "capture" | "review" | null (back to ask state)
  if (!ctx) return;
  ctx.noteBox.hidden = !state;
  ctx.askRow.hidden = !!state;
  ctx.noteCapture.hidden = state !== "capture";
  ctx.noteReview.hidden = state !== "review";
}
function beginNote() {
  showNote("capture");
  const ok = startCapture({
    commands: false, // dictation is literal (checker D3)
    onEnded: () => showNote(null), // capture died on its own: leave the capture view (checker D4)
    onText: (text) => {
      ctx.noteText.value = text;
      ctx.noteSave.disabled = !text.trim();
      showNote("review");
    },
    onLine: (line) => { showNote(null); setStatus(line); },
  });
  if (!ok) { showNote(null); setStatus(GIA_STRINGS.listenStopped); }
}
async function saveNote() {
  if (!ctx || ctx.noteSaving) return;
  const text = ctx.noteText.value;
  if (!text.trim()) return; // empty save is impossible from the client (§7 step 4)
  ctx.noteSaving = true;
  ctx.noteSave.disabled = true;
  try {
    const { r, data } = await sendJson("/notes", "POST", { text, destination: "other" });
    if (r.ok && data) {
      setStatus(serverMsg(data, "")); // the server's message, verbatim
      ctx.noteText.value = "";
      showNote(null);
    } else {
      // Stay in review with the words intact — no fake success, no lost words.
      setStatus(serverMsg(data, GIA_STRINGS.noteSaveFailed) || GIA_STRINGS.noteSaveFailed);
    }
  } catch {
    setStatus(GIA_STRINGS.noteSaveFailed);
  } finally {
    ctx.noteSaving = false;
    ctx.noteSave.disabled = !ctx.noteText.value.trim();
  }
}

// ------------------------------------------------------------ panel construction (§6.2)
export function openGiaPanel() {
  if (!ctx) return;
  ctx.panel.hidden = false;
  ctx.fab.setAttribute("aria-expanded", "true");
  syncVoiceControls(); // the row reflects any read-aloud already in flight
  ctx.input.focus();
}
export function closeGiaPanel() {
  if (!ctx) return;
  endCapture({ cancel: true });
  stopReadAloud(); // a playing clip never outlives the panel (24 Dec 2026)
  ctx.panel.hidden = true;
  ctx.fab.setAttribute("aria-expanded", "false");
  ctx.fab.focus();
}
export function giaPanelOpen() { return !!(ctx && !ctx.panel.hidden); }

export function initGia() {
  if (ctx && document.contains(ctx.fab)) return ctx; // exactly once per document
  const { token, tenantId } = getState();
  // FIX ROUND (tester F1): demo mode builds the panel too — theirs' Gia works
  // in demo mode (renderGia L663; local demo replies from sample records).
  // Only a signed-out, non-demo shell has no panel.
  if ((!token || !tenantId) && !activeDemo()) { ctx = null; return null; }

  const root = el("div", "gia-root");
  const fab = btn("gia-fab", "", () => { giaPanelOpen() ? closeGiaPanel() : openGiaPanel(); });
  // Round 8 (cold inspector, shell): the FAB carries the reference
  // launcher's full structure — pearl ✧ mark, the two-line copy block
  // ("Ask Gia" / "Tap to talk") and the status dot — replacing the
  // earlier single-line "Talk to Gia" label and its named deviation.
  const fabMark = el("span", "gia-fab-mark", "✧");
  fabMark.setAttribute("aria-hidden", "true");
  const fabCopy = el("span", "gia-fab-copy");
  const fabMode = el("small", null, GIA_STRINGS.fabMode);
  fabMode.id = "gia-fab-mode";
  fabMode.setAttribute("role", "status");
  fabMode.setAttribute("aria-live", "polite");
  fabCopy.append(el("b", null, GIA_STRINGS.fab), fabMode);
  const fabStatus = el("span", "gia-fab-status");
  fabStatus.setAttribute("aria-hidden", "true");
  fab.append(fabMark, fabCopy, fabStatus);
  fab.setAttribute("aria-expanded", "false");
  fab.setAttribute("aria-controls", "gia-panel");

  const panel = el("section", "gia-panel");
  panel.id = "gia-panel";
  panel.hidden = true;
  panel.setAttribute("aria-labelledby", "gia-heading");
  const head = el("div", "gia-head");
  // Fix round 2 (20 Dec 2026, skeptic Correction 9): the head is the
  // demo's IDENTITY BLOCK — pearl avatar disc (✧, aria-hidden as in
  // the demo) + the name "Gia" + the sub-line "Your executive
  // assistant" (the demo's own spec text; an identity title, not
  // explanatory copy — skeptic re-verification §5a) — identity left,
  // Clear/Close keep their places and jobs on the right.
  const identity = el("div", "gia-identity");
  const avatar = el("span", "gia-avatar", "✧");
  avatar.setAttribute("aria-hidden", "true");
  const idText = el("div", "gia-id-text");
  const heading = el("h2", "gia-heading", GIA_STRINGS.heading);
  heading.id = "gia-heading";
  const subline = el("small", "gia-subline", "Your executive assistant");
  idText.append(heading, subline);
  identity.append(avatar, idText);
  const clearBtn = btn("gia-clear", GIA_STRINGS.clear, () => {
    ctx.log.textContent = "";
    ctx.confirms.textContent = "";
    if (ctx.input) ctx.input.value = ""; // GIA-011: Clear empties the typed input too
    ctx.lastAnswerEl = null;
    lastReplyText = "";
    try { sessionStorage.removeItem("zga_hist"); } catch { /* ignore */ }
    setStatus(GIA_STRINGS.cleared); // client act only — nothing server-side exists (§1.9)
  });
  const closeBtn = btn("gia-close", "Close", () => closeGiaPanel());
  head.append(identity, clearBtn, closeBtn);

  // Confirm region: a distinct, fixed slot in the panel order (head ->
  // confirms -> log -> status -> voice row -> ask -> note). Empty when no
  // card is waiting; it carries no heading or text of its own.
  const confirms = el("div", "gia-confirms");

  const log = el("div", "gia-log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-label", "Conversation with Gia");
  const status = el("p", "gia-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true"); // rendered EMPTY at mount (§0.3)

  // Voice control row (Julie, 24 Dec 2026): every control works BOTH
  // ways — the spoken command and this click — and the buttons are
  // SMALL, at the comparison build's measured geometry (their
  // .gia-panel-voice-button: min-height 32px, padding 6px 10px,
  // radius 8px, 600 9px labels, row gap 6px). The row is always
  // visible; each button is disabled until it has something to act
  // on (syncVoiceControls). This REPLACES the old playback-only
  // player row — one row, no layering. No wake-word button: Gia is
  // tap-to-talk (product truth).
  const voiceRow = el("div", "gia-voice-actions");
  // The three read-aloud controls are separate buttons (Julie, 24 Dec
  // 2026): Pause, Continue, Stop — Continue resumes from where Pause
  // left off, never a restart. Each also works by spoken command.
  const vcPause = btn("gia-vc-btn gia-vc-pause", GIA_STRINGS.pause, () => { pauseAnyReadAloud(); });
  const vcContinue = btn("gia-vc-btn gia-vc-continue", GIA_STRINGS.resume, () => { resumeAnyReadAloud(); });
  const vcStop = btn("gia-vc-btn gia-vc-stop", GIA_STRINGS.stop, () => {
    stopAnyReadAloud(); // playback AND any capture (24 Dec 2026)
    endCapture();
    syncVoiceControls();
  });
  const vcStopListening = btn("gia-vc-btn gia-vc-stoplisten", GIA_STRINGS.stopListening, () => {
    endCapture(); // microphone off; the status line says so plainly
    setStatus(GIA_STRINGS.listenStopped);
    syncVoiceControls();
  });
  const vcEnd = btn("gia-vc-btn gia-vc-end", GIA_STRINGS.endConversation, () => endConversation());
  vcPause.disabled = true; vcContinue.disabled = true; vcStop.disabled = true; vcStopListening.disabled = true; vcEnd.disabled = true;
  voiceRow.append(vcPause, vcContinue, vcStop, vcStopListening, vcEnd);

  // Ask row
  const askRow = el("form", "gia-ask");
  const input = el("input", "gia-input");
  input.type = "text";
  input.setAttribute("aria-label", GIA_STRINGS.askLabel);
  input.placeholder = GIA_STRINGS.askLabel;
  const sendBtn = btn("gia-send", "Send");
  sendBtn.type = "submit";
  askRow.append(input, sendBtn);
  let micBtn = null, noteBtn = null, handsBtn = null;
  if (voiceCapable()) {
    micBtn = btn("gia-mic", GIA_STRINGS.talk, () => {
      startCapture({
        onText: (text) => {
          // Recognition results arrive pre-classified and never reach
          // this branch as commands; the recorded fallback returns raw
          // text, so spoken commands are classified here too — the same
          // commands work on both capture paths.
          const v = classifyTranscript(text, { handsFree: false });
          if (v.action === "cmd-pause" || v.action === "cmd-resume" ||
              v.action === "cmd-stop-listening" || v.action === "cmd-end") { runVoiceCommand(v.action); return; }
          if (v.action === "stop") { stopAnyReadAloud(); return; }
          if (v.action === "repeat") { if (lastReplyText) readAloud(lastReplyText); return; }
          input.value = text; input.focus(); // lands in the input, unsubmitted (§6.3)
        },
        onLine: (line) => setStatus(line),
      });
    });
    askRow.appendChild(micBtn);
    noteBtn = btn("gia-note-btn", "Note", () => beginNote());
    askRow.appendChild(noteBtn);
  }
  askRow.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value;
    if (!q.trim()) return;
    input.value = "";
    ask(q);
  });

  // Dictation-note box (§7)
  const noteBox = el("div", "gia-note");
  noteBox.hidden = true;
  noteBox.appendChild(el("h3", "gia-note-h", GIA_STRINGS.noteHeading));
  const noteCapture = el("div", "gia-note-capture");
  const noteStop = btn("gia-note-stop", GIA_STRINGS.stop, () => endCapture());
  const noteCancelCap = btn("gia-note-cancel", GIA_STRINGS.cancel, () => { endCapture({ cancel: true }); showNote(null); });
  noteCapture.append(noteStop, noteCancelCap);
  const noteReview = el("div", "gia-note-review");
  const noteText = el("textarea", "gia-note-text");
  noteText.rows = 4;
  noteText.setAttribute("aria-label", GIA_STRINGS.noteHeading);
  const noteSave = btn("gia-save", GIA_STRINGS.saveNote, () => saveNote());
  noteSave.disabled = true;
  const noteClear = btn("gia-note-clear", GIA_STRINGS.clear, () => {
    noteText.value = "";
    noteSave.disabled = true; // stays in review; dispatches nothing
  });
  const noteCancel = btn("gia-note-cancel2", GIA_STRINGS.cancel, () => {
    noteText.value = "";
    showNote(null); // discards; dispatches nothing
  });
  noteText.addEventListener("input", () => { noteSave.disabled = !noteText.value.trim(); });
  noteReview.append(noteText, noteSave, noteClear, noteCancel);
  noteBox.append(noteCapture, noteReview);

  panel.append(head, confirms, log, status, voiceRow, askRow, noteBox);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") closeGiaPanel(); });
  root.append(fab, panel);
  document.body.appendChild(root);

  ctx = {
    root, fab, panel, confirms, log, status, voiceRow, vcPause, vcContinue, vcStop, vcStopListening, vcEnd, askRow, input, sendBtn,
    micBtn, noteBtn, noteBox, noteCapture, noteReview,
    noteText, noteSave, audio: null, nowPlaying: "", lastAnswerEl: null, asking: false, noteSaving: false,
  };
  syncVoiceControls();

  if (activeDemo() && !log.childElementCount) {
    const g = el("div", "gia-entry gia-answer");
    g.appendChild(el("p", "gia-text", GIA_DEMO_GREETING));
    log.appendChild(g);
  }
  // The ONE registration of the pipeline's Gia handlers (§2 item 3).
  setApiHandlers({ giaCard: (card) => renderCard(card), giaAfter: (d) => renderAfter(d) });

  // Prefs honouring (§6.6): read once at init; failure leaves the defaults.
  (async () => {
    try {
      const r = await apiFetch(tenantBase() + "/gia/prefs", { headers: authHeaders() });
      if (!r.ok) return;
      const p = await r.json().catch(() => null);
      if (!p) return;
      if (typeof p.button === "boolean") prefs.button = p.button;
      if (typeof p.speak === "boolean") prefs.speak = p.speak;
      if (typeof p.listen === "boolean") prefs.listen = p.listen;
      if (!prefs.button) fab.remove(); // button:false -> no FAB is rendered (§6.6)
      if (prefs.listen && micBtn && !handsBtn) {
        handsBtn = btn("gia-handsfree", GIA_STRINGS.talk, () => {
          if (capture && capture.kind === "rec") { endCapture(); handsBtn.textContent = GIA_STRINGS.talk; return; }
          const started = startRecognitionCapture({
            continuous: true,
            onText: (text) => ask(text),
            onLine: (line) => { setStatus(line); handsBtn.textContent = GIA_STRINGS.talk; },
          });
          if (started) {
            handsBtn.textContent = GIA_STRINGS.stop;
            try { sessionStorage.setItem("zgia_listen:" + (getState().myUserId || "me"), "1"); } catch { /* ignore */ }
          }
        });
        askRow.appendChild(handsBtn);
        ctx.handsBtn = handsBtn;
      }
    } catch { /* defaults stand; nothing is painted about it (§6.6) */ }
  })();

  return ctx;
}

export default initGia;
