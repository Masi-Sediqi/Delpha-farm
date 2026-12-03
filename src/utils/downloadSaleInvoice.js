export async function downloadSaleInvoice(documentNode, filename) {
  const rowsPerPage = 30;
  const rowCount = documentNode.querySelectorAll("tbody tr").length;
  const pageCount = Math.max(1, Math.ceil(rowCount / rowsPerPage));
  await downloadDocumentPdf(pageCount, index => {
    const page = documentNode.cloneNode(true);
    page.classList.add("sales-invoice-pdf-page");
    [...page.querySelectorAll("tbody tr")].forEach((row, position) => {
      if (Math.floor(position / rowsPerPage) !== index) row.remove();
    });
    if (index < pageCount - 1) {
      page.querySelector(".sales-invoice-summary")?.remove();
      page.querySelector("footer")?.remove();
    }
    return page;
  }, filename, { sharp: true });
}

export async function downloadDocumentPdf(pageCount, buildPage, filename, { sharp = false } = {}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const stage = document.createElement("div");
  stage.dataset.salePdfStage = "true";
  stage.style.cssText = "position:fixed;left:0;top:0;width:816px;background:white;z-index:-1;pointer-events:none";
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
        width: 816, height: Math.ceil(page.getBoundingClientRect().height),
        windowWidth: Math.max(window.innerWidth, 816), scrollX: 0, scrollY: 0,
        foreignObjectRendering: true, scale: 1, backgroundColor: "#fff", logging: false,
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
