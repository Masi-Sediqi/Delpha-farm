import { formatAfghanDate } from "./afghanDate.js";

const printClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kabul",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

export function saleInvoicePrintTime(now = new Date()) {
  const date = formatAfghanDate(now, { pad: true }).split("/").reverse().join("/");
  return date + " : " + printClock.format(now).replace(/\s+/g, " ");
}

export function stampSaleInvoicePrintTime(invoice, now) {
  const time = invoice.querySelector("[data-sale-invoice-print-time]");
  if (time) time.textContent = saleInvoicePrintTime(now);
}
