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

export function showFormModal(title, contentEl) {
  closeFormModal();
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
  const close = document.createElement("button");
  close.type = "button";
  close.className = "b2-modal-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => closeFormModal());
  head.append(h, close);
  const content = document.createElement("div");
  content.className = "b2-modal-content";
  content.appendChild(contentEl);
  modal.append(head, content);
  backdrop.appendChild(modal);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) closeFormModal(); });
  document.body.appendChild(backdrop);
  const first = modal.querySelector("input, select, textarea");
  if (first) first.focus();
  return modal;
}

export function closeFormModal() {
  document.querySelectorAll(".b2-modal-backdrop").forEach((n) => n.remove());
}

document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeFormModal(); });
