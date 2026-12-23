import { stampSaleInvoicePrintTime } from "./saleInvoicePrintTime";

const letterWidth = 816;
const letterHeight = 1056;

export async function downloadSaleInvoice(invoice, filename) {
  const template = invoice.cloneNode(true);
  stampSaleInvoicePrintTime(template);
  template.classList.add("sales-invoice-pdf-page");
  template.style.setProperty("width", `${letterWidth}px`, "important");
  template.style.setProperty("box-sizing", "border-box", "important");
  const measure = document.createElement("div");
  measure.style.cssText = `position:fixed;inset:0 auto auto 0;width:${letterWidth}px;visibility:hidden;pointer-events:none`;
  measure.append(template);

  const pages = [];
  const rows = [...template.querySelectorAll("tbody tr")];
  document.body.append(measure);
  try {
    await Promise.all([document.fonts.ready, ...Array.from(template.querySelectorAll("img"), image => image.decode())]);
    const bodyHeight = template.querySelector("tbody").getBoundingClientRect().height;
    const rowBudget = letterHeight - 4 - (template.getBoundingClientRect().height - bodyHeight);
    let start = 0;
    let height = 0;
    rows.forEach((row, index) => {
      const rowHeight = row.getBoundingClientRect().height;
      if (index > start && height + rowHeight > rowBudget) {
        pages.push([start, index]);
        start = index;
        height = 0;
      }
      height += rowHeight;
    });
    pages.push([start, rows.length]);
  } finally {
    measure.remove();
  }

  await downloadDocumentPdf(pages.length, (index) => {
    const page = template.cloneNode(true);
    const [start, end] = pages[index];
    [...page.querySelectorAll("tbody tr")].forEach((row, position) => {
      if (position < start || position >= end) row.remove();
    });
    if (index < pages.length - 1) {
      page.querySelector("tfoot")?.remove();
      page.querySelector(".sales-invoice-summary").remove();
      page.querySelector("footer").remove();
    }
    return page;
  }, filename, { sharp: true });
}

export async function downloadDocumentPdf(pageCount, buildPage, filename, { sharp = false } = {}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const stage = document.createElement("div");
  stage.dataset.salePdfStage = "true";
  stage.style.cssText = `position:fixed;left:0;top:0;width:${letterWidth}px;background:white;z-index:-1;pointer-events:none`;
  const pdf = new jsPDF({ unit: "mm", format: "letter", orientation: "portrait", compress: true });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  document.body.append(stage);
  try {
    await document.fonts?.ready;
    for (let index = 0; index < pageCount; index++) {
      const page = buildPage(index);
      stage.replaceChildren(page);
      const canvas = await html2canvas(page, {
        width: letterWidth, height: Math.ceil(page.getBoundingClientRect().height),
        windowWidth: Math.max(window.innerWidth, letterWidth), scrollX: 0, scrollY: 0,
        foreignObjectRendering: false, scale: sharp ? 4 : 1,
        backgroundColor: "#fff", logging: false,
        onclone(clone) {
          const capture = clone.querySelector("[data-sale-pdf-stage]");
          for (const child of clone.body.children) {
            if (child !== capture) child.style.setProperty("display", "none", "important");
          }
          capture.style.zIndex = "1";
        },
      });
      if (index) pdf.addPage("letter", "portrait");
      const ratio = Math.min(width / canvas.width, height / canvas.height);
      const format = sharp ? "PNG" : "JPEG";
      pdf.addImage(canvas.toDataURL(sharp ? "image/png" : "image/jpeg", 0.9), format, (width - canvas.width * ratio) / 2, 0, canvas.width * ratio, canvas.height * ratio);
      canvas.width = 0;
      canvas.height = 0;
    }
    pdf.save(filename);
  } finally {
    stage.remove();
  }
}
