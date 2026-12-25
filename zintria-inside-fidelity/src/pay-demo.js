// pay-demo.js — the demo sample checkout page (Invoice card payments build,
// 24 Dec 2026; SPEC §2.7, DESIGN §5.4). A plain in-app payment page in the
// DEMO BUSINESS's name — deliberately NOT a copy of Stripe Checkout's
// layout, trade dress or URL shape, and it never leaves the app. The card
// inputs are inert: Pay never reads them, nothing is stored or sent. The
// banner, not fine print, carries the truth: sample money only.

import { showFormModal, closeFormModal } from "./modal.js";
import { recordDemoCardPayment } from "./demo-data.js";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function fmt(v) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(v) || 0);
}
// Half of a balance, rounded DOWN to the penny — the label is the promise.
export function halfOf(balance) {
  return Math.floor((Number(balance) * 100) / 2) / 100;
}

// Opens the sample checkout for one demo invoice row. `balance` is the
// amount still outstanding. onDone() is called after a payment is recorded
// so the caller can repaint; onCancel(message) after Cancel.
export function openSampleCheckout({ code, businessName, row, balance, onDone, onCancel }) {
  const body = el("div", "paydemo");
  body.appendChild(el("p", "paydemo-biz", businessName));
  body.append(el("p", "paydemo-inv", "Invoice " + (row.reference || "") + " · " + fmt(balance) + " outstanding"));
  const banner = el("p", "paydemo-banner", "SAMPLE PAYMENT PAGE — DEMO ONLY");
  body.appendChild(banner);
  body.appendChild(el("p", "paydemo-note", "No real card is charged and no money moves. Use the sample card 4242 4242 4242 4242."));

  const grid = el("div", "form-grid");
  const mk = (label, value) => {
    const f = el("div", "field");
    const input = el("input");
    input.type = "text";
    input.value = value;
    input.setAttribute("aria-label", label);
    f.append(el("label", null, label), input);
    return f;
  };
  grid.append(mk("Card number", "4242 4242 4242 4242"), mk("Expiry", "12 / 34"), mk("CVC", "123"));
  body.appendChild(grid);

  const acts = el("div", "heading-actions paydemo-acts");
  const payFull = el("button", "btn btn-primary", "Pay " + fmt(balance));
  payFull.type = "button";
  payFull.addEventListener("click", () => {
    recordDemoCardPayment(code, row.id, balance);
    closeFormModal();
    if (onDone) onDone("full");
  });
  const half = halfOf(balance);
  const payPart = el("button", "btn", "Pay part — half (" + fmt(half) + ")");
  payPart.type = "button";
  payPart.addEventListener("click", () => {
    recordDemoCardPayment(code, row.id, half);
    closeFormModal();
    if (onDone) onDone("part");
  });
  const cancel = el("button", "btn", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    closeFormModal();
    if (onCancel) onCancel();
  });
  acts.append(payFull, payPart, cancel);
  body.appendChild(acts);
  showFormModal("Pay by card (demo)", body);
}
