import { stampSaleInvoicePrintTime } from "./saleInvoicePrintTime";
import invoiceStyles from "../pages/SalesInvoiceReport.css?raw";

export async function printSaleInvoice(invoice, title) {
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;pointer-events:none";
  document.body.append(frame);

  try {
    const printWindow = frame.contentWindow;
    const printDocument = frame.contentDocument;
    printDocument.title = title;
    printDocument.documentElement.lang = "fa";
    const styles = printDocument.createElement("style");
    styles.textContent = `${invoiceStyles}
      @page { size: letter portrait; margin: 5mm 0; }
      @media print {
        body { margin: 0; }
        .sales-invoice-document { page: auto; padding-block: 0; }
        .sales-invoice-summary { break-after: avoid; }
        .sales-invoice-document > footer { break-inside: avoid; }
        .sales-invoice-document > footer:empty { display: none; }
        .sales-invoice-summary:has(+ footer:empty) {
          padding-bottom: 10px;
          border-bottom: 1px solid #222;
        }
      }
    `;
    printDocument.head.append(styles);
    const printCopy = printDocument.importNode(invoice, true);
    stampSaleInvoicePrintTime(printCopy);
    printDocument.body.append(printCopy);
    await Promise.all([printDocument.fonts.ready, ...Array.from(printDocument.images, image => image.decode())]);

    printWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
