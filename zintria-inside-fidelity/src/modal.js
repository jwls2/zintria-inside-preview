// modal.js — THE shared centred form modal for the inside app
// (ROUND-13, 24 Dec 2026). The reference presents every Add / Create /
// Review form in a centred dark modal (its showModal: .modal-backdrop
// rgba(0,0,0,.733) + blur, .modal panel min(560px,100%), radius 17px,
// head / content / actions). Ours already had that exact surface in
// the .b2-modal family (Contacts / Clients / Calendar / Gia /
// Marketing, inspector-verified identical field values) but the other
// pages expanded inline forms instead. This module is the ONE
// mechanism every converted flow now uses — no per-page hand-rolled
// modals. It presents the SAME form element the page already built
// (same fields, same submit handler, same outcome); only the
// presentation changed. Escape, backdrop click and the × close it.
//
// APPOINTMENTS BUILD (SPEC §13.3 task 1, 24 Dec 2026): focus work added
// ONCE here, in the shared component — Tab is trapped within the open
// modal, initial focus moves to the modal heading when the form has no
// field (otherwise the first field, as before), and focus RETURNS to
// the element that invoked the modal on close. Existing callers keep
// the same API (showFormModal(title, el) -> modal element;
// closeFormModal()); the trap is a document-level keydown handler that
// only acts while a .b2-modal-backdrop is open, so pages that never
// open a modal are untouched.

let lastInvoker = null;

// WhatsApp Connection Part A (24 Dec 2026, DESIGN §3.6; merged Phase 11):
// showFormModal gains two OPTIONAL hooks, used only by the WhatsApp
// connect form — guardClose() returning true blocks USER-initiated
// closes (×, backdrop, Escape) while a connect request is in flight;
// onClose() runs on every close path (secret clearing + focus return).
// Programmatic closeFormModal() always closes. No other caller passes
// either hook, so every existing modal behaves exactly as before.
let closeGuard = null;
let modalOnClose = null;
function userClose() {
  if (closeGuard && closeGuard()) return;
  closeFormModal();
}

function focusableIn(modal) {
  return [...modal.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((n) => n.offsetParent !== null || n === document.activeElement);
}

export function showFormModal(title, contentEl, opts = {}) {
  // Remember who opened this modal BEFORE closeFormModal() drops the
  // previous one (a modal opened from inside another modal returns
  // focus to that modal's control where possible, else the original).
  const invoker = document.activeElement && document.activeElement !== document.body ? document.activeElement : lastInvoker;
  closeFormModal();
  lastInvoker = invoker;
  closeGuard = typeof opts.guardClose === "function" ? opts.guardClose : null;
  modalOnClose = typeof opts.onClose === "function" ? opts.onClose : null;
  const backdrop = document.createElement("div");
  backdrop.className = "b2-modal-backdrop";
  const modal = document.createElement("div");
  modal.className = "b2-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", title);
  const head = document.createElement("div");
  head.className = "b2-modal-head";
  const h = document.createElement("h2");
  h.className = "b2-modal-title";
  h.textContent = title;
  h.tabIndex = -1; // initial-focus target when the form has no field (SPEC §13.3)
  const close = document.createElement("button");
  close.type = "button";
  close.className = "b2-modal-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => userClose());
  head.append(h, close);
  const content = document.createElement("div");
  content.className = "b2-modal-content";
  content.appendChild(contentEl);
  modal.append(head, content);
  backdrop.appendChild(modal);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) userClose(); });
  document.body.appendChild(backdrop);
  const first = modal.querySelector("input, select, textarea");
  if (first) first.focus();
  else h.focus();
  return modal;
}

export function closeFormModal() {
  const had = document.querySelector(".b2-modal-backdrop");
  const cb = modalOnClose;
  modalOnClose = null;
  closeGuard = null;
  document.querySelectorAll(".b2-modal-backdrop").forEach((n) => n.remove());
  if (had && lastInvoker && document.contains(lastInvoker)) {
    try { lastInvoker.focus(); } catch { /* element gone — nothing to return to */ }
  }
  if (had) lastInvoker = null;
  if (cb) cb();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { userClose(); return; }
  if (e.key !== "Tab") return;
  const modal = document.querySelector(".b2-modal-backdrop .b2-modal");
  if (!modal) return;
  const items = focusableIn(modal);
  if (!items.length) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey) {
    if (active === first || !modal.contains(active)) { e.preventDefault(); last.focus(); }
  } else if (active === last || !modal.contains(active)) {
    e.preventDefault(); first.focus();
  }
});
