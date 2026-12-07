import { formatAfghanDate } from "../utils/afghanDate";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays, FileText, Search, Printer, FileDown, FileSpreadsheet } from "lucide-react";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { getProductBatchBalances, stockNumber } from "../utils/stock";
import { changeConsumption, consumptionRows } from "../utils/expiryConsumption";
import { countryNameById } from "../utils/productMasterData";
import "./InventoryExpiry.css";
import "./InventoryExpiryReport.css";
import reportStyles from "./InventoryExpiryReport.css?raw";

const labels = {
  fa: { pdf: "PDF", excel: "دانلود Excel", exportError: "ساخت فایل موفق نشد.", title: "تاریخ انقضا", back: "برگشت به موجودی", search: "جستجوی نام دوا، کمپنی یا نمبر بچ...", all: "همه", inStock: "موجود", consumed: "مصرف شده", range: "مدت انقضا", months: "ماه", report: "چاپ گزارش", medicine: "نام جنس دری", english: "نام جنس انگلیسی", manufacturer: "کمپنی", madeIn: "ساخت", batch: "نمبر بچ", purchase: "تاریخ خرید", expiry: "تاریخ انقضا", days: "روز باقی‌مانده", remainingMonths: "ماه باقی‌مانده", qty: "مقدار باقی‌مانده", status: "وضعیت", expired: "تاریخ گذشته", missing: "بدون تاریخ", soon: "نزدیک انقضا", healthy: "معتبر", none: "هیچ بچ مطابق جستجو پیدا نشد.", total: "تعداد ریکارد" },
  en: { pdf: "PDF", excel: "Export Excel", exportError: "Could not export file.", title: "Expiry Dates", back: "Back to inventory", search: "Search medicine, manufacturer or batch...", all: "All", inStock: "In stock", consumed: "Consumed", range: "Expiry period", months: "months", report: "Print report", medicine: "Medicine", english: "English name", manufacturer: "Manufacturer", madeIn: "Made in", batch: "Batch", purchase: "Purchase date", expiry: "Expiry date", days: "Days remaining", remainingMonths: "Months remaining", qty: "Remaining units", status: "Status", expired: "Expired", missing: "No expiry", soon: "Expiring soon", healthy: "Valid", none: "No matching batches found.", total: "Records" },
  ps: { pdf: "PDF", excel: "Excel", exportError: "فایل جوړ نه شو.", title: "د ختمېدو نېټې", back: "موجودۍ ته ستنېدل", search: "د درمل، کمپنۍ یا بچ لټون...", all: "ټول", inStock: "موجود", consumed: "مصرف شوي", range: "د ختمېدو موده", months: "میاشتې", report: "راپور چاپ", medicine: "د درمل نوم", english: "انګلیسي نوم", manufacturer: "تولیدوونکی", madeIn: "جوړ شوی", batch: "بچ نمبر", purchase: "د پېرود نېټه", expiry: "د ختمېدو نېټه", days: "پاتې ورځې", remainingMonths: "پاتې میاشتې", qty: "پاتې دانې", status: "حالت", expired: "تېر شوی", missing: "نېټه نشته", soon: "ژر ختمېږي", healthy: "معتبر", none: "هیڅ بچ ونه موندل شو.", total: "ریکارډونه" },
};

const midnightUtc = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
const consumedStorageKey = "inventory-expiry-consumed-batches";
const consumedCheckboxLabel = { fa: "مصرف شد", en: "Consumed", ps: "مصرف شو" };


function readConsumedBatches() {
  try {
    const saved = JSON.parse(localStorage.getItem(consumedStorageKey) || "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function parseDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text || ""))) return null;
  const [year, month, day] = text.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day));
  return result.getUTCFullYear() === year && result.getUTCMonth() === month - 1 && result.getUTCDate() === day ? result : null;
}
function formatExpiryDate(value) {
  const date = parseDate(value);
  if (!date) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${String(date.getUTCFullYear()).padStart(4, "0")}`;
}
function dayDifference(expiry) {
  const date = parseDate(expiry);
  if (!date) return null;
  return Math.ceil((date.getTime() - midnightUtc(new Date())) / 86400000);
}
function expiryThreshold(months) {
  const current = new Date();
  return new Date(Date.UTC(current.getFullYear(), current.getMonth() + months, current.getDate()));
}

export default function InventoryExpiry() {
  const navigate = useNavigate();
  const [products] = useJsonCollection("products");
  const [movements, setMovements, , movementsLoaded] = useJsonCollection("stockMovements");
  const [manufacturers] = useJsonCollection("manufacturers");
  const [manufacturerCompanies] = useJsonCollection("manufacturerCompanies");
  const [countries] = useJsonCollection("countries");
  const language = localStorage.getItem("afghan-power-language") || "fa";
  const t = labels[language] || labels.fa;
  const [filter, setFilter] = useState("inStock");
  const [months, setMonths] = useState("all");
  const [query, setQuery] = useState("");
  const [exporting, setExporting] = useState("");
  const [saving, setSaving] = useState(false);
  const [legacyMarks, setLegacyMarks] = useState(readConsumedBatches);
  const consumedLabel = consumedCheckboxLabel[language] || consumedCheckboxLabel.fa;
  const toggleConsumed = async (row, checked) => {
    if (saving || !movementsLoaded) return;
    if (!window.confirm(checked ? "تمام مقدار باقی‌مانده این بچ از موجودی خارج شود؟" : "مقدار خارج‌شده این بچ دوباره به موجودی برگردد؟")) return;
    setSaving(true);
    try {
      const next = changeConsumption(movements, row.productId, row.batchNo, checked);
      if (next !== movements && !(await setMovements(next, { expectedItems: movements, rebase: false }))) return;
      const marks = new Set(legacyMarks); marks.delete(row.key);
      setLegacyMarks(marks);
      try { localStorage.setItem(consumedStorageKey, JSON.stringify([...marks])); } catch { /* server record is authoritative */ }
    } finally { setSaving(false); }
  };

  const rows = useMemo(() => {
    const purchases = new Map();
    for (const movement of movements) {
      if (movement.referenceType !== "purchase" && movement.referenceType !== "opening") continue;
      if (stockNumber(movement.quantityIn) <= 0) continue;
      const key = `${movement.productId}::${String(movement.batchNo || "UNBATCHED").toLowerCase()}`;
      const date = movement.purchaseDate || movement.movementDate || String(movement.createdAt || "").slice(0, 10);
      if (date && (!purchases.has(key) || date < purchases.get(key))) purchases.set(key, date);
    }
    return products.flatMap((product) => {
      const manufacturer = manufacturerCompanies.find((item) => String(item.id) === String(product.manufacturerId)) || manufacturers.find((item) => String(item.id) === String(product.manufacturerId || product.companyId));
      const company = product.manufacturerName || manufacturer?.name || manufacturer?.companyName || product.company || "";
      return getProductBatchBalances(movements, product.id).map((batch) => {
        const days = dayDifference(batch.expiryDate);
        const available = stockNumber(batch.available);
        const status = days === null ? "missing" : days < 0 ? "expired" : days <= 90 ? "soon" : "healthy";
        return {
          key: JSON.stringify([String(product.id), batch.batchNo.toLowerCase()]),
          productId: product.id, productName: product.productName || product.name || "", englishName: product.productNameEn || "", company,
          country: countryNameById(countries, product.countryId, language, product.madeIn || "") || "",
          batchNo: batch.batchNo, expiryDate: batch.expiryDate || "", purchaseDate: purchases.get(`${product.id}::${String(batch.batchNo || "UNBATCHED").toLowerCase()}`) || "",
          available, days, status, consumed: available <= 0 && consumptionRows(movements, product.id, batch.batchNo).length > 0,
        };
      });
    });
  }, [products, movements, manufacturers, manufacturerCompanies, countries, language]);

  const visibleRows = useMemo(() => rows.filter((row) => {
    if (filter !== "consumed" && row.consumed) return false;
    if (filter === "inStock" && row.available <= 0) return false;
    if (filter === "consumed" && row.available > 0) return false;
    if (months !== "all") {
      const parsed = parseDate(row.expiryDate);
      if (!parsed || parsed > expiryThreshold(Number(months))) return false;
    }
    const value = query.trim().toLocaleLowerCase();
    if (value && !`${row.productName} ${row.englishName} ${row.company} ${row.country} ${row.batchNo}`.toLocaleLowerCase().includes(value)) return false;
    return true;
  }).sort((a, b) => (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999") || a.productName.localeCompare(b.productName)), [rows, filter, months, query]);

  const columns = [t.medicine, t.manufacturer, t.madeIn, t.batch, t.purchase, t.expiry, t.days, t.remainingMonths, t.qty, t.status];
  const reportRows = visibleRows.filter((row) => !row.consumed);
  const exportRows = () => reportRows.map((row) => [
    row.productName, row.company, row.country, row.batchNo,
    formatAfghanDate(row.purchaseDate), formatExpiryDate(row.expiryDate), row.days ?? "", row.days === null ? "" : +(row.days / 30.44).toFixed(1),
    row.available, t[row.status],
  ]);
  const exportExcel = async () => {
    if (exporting) return;
    setExporting("excel");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(t.title, { views: [{ rightToLeft: language !== "en" }] });
      worksheet.addRow(columns);
      exportRows().forEach((values) => {
        const row = worksheet.addRow(values);
        const cell = row.getCell(6);
        cell.numFmt = "@";
        cell.alignment = { horizontal: "center", readingOrder: "ltr" };
      });
      worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF095D49" } };
      worksheet.columns.forEach((column) => { column.width = 22; });
      worksheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
      const data = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a"); link.href = url; link.download = "delpha-expiry-report.xlsx"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) { console.error("Expiry Excel export", error); window.alert(t.exportError); }
    finally { setExporting(""); }
  };
  const createReport = (doc) => {
    const report = doc.createElement("section");
    report.className = "expiry-report";
    report.dir = language === "en" ? "ltr" : "rtl";
    const heading = doc.createElement("h2");
    heading.textContent = t.title;
    const count = doc.createElement("p");
    count.textContent = `${t.total}: ${reportRows.length.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

    const table = doc.createElement("table");
    const header = table.createTHead().insertRow();
    columns.forEach((name) => {
      const cell = doc.createElement("th");
      cell.scope = "col";
      cell.textContent = name;
      header.append(cell);
    });
    const body = table.createTBody();
    exportRows().forEach((values) => {
      const row = body.insertRow();
      values.forEach((value, index) => {
        const cell = row.insertCell();
        cell.textContent = String(value ?? "");
        if (index === 5) {
          cell.dir = "ltr";
          cell.style.direction = "ltr";
          cell.style.unicodeBidi = "isolate";
        }
      });
    });
    if (!reportRows.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = columns.length;
      cell.textContent = t.none;
    }
    report.append(heading, count, table);
    return report;
  };

  const printReport = async () => {
    const frame = document.createElement("iframe");
    frame.title = t.title;
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;pointer-events:none";
    document.body.append(frame);
    try {
      const printWindow = frame.contentWindow;
      const printDocument = frame.contentDocument;
      printDocument.title = t.title;
      printDocument.documentElement.lang = language;
      const styles = printDocument.createElement("style");
      styles.textContent = `${reportStyles}
        @page { size:A4 landscape; margin:8mm; }
        body { margin:0; }
      `;
      printDocument.head.append(styles);
      printDocument.body.append(createReport(printDocument));
      await printDocument.fonts.ready;
      printWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
      printWindow.focus();
      printWindow.print();
    } catch (error) {
      frame.remove();
      console.error("Expiry print report", error);
      window.alert(t.exportError);
    }
  };

  const exportPdf = async () => {
    if (exporting) return;
    setExporting("pdf");
    try {
      const { default: html2pdf } = await import("html2pdf.js");
      // html2pdf mounts a clone of this report in its own capture container.
      await html2pdf().set({ margin: 8, filename: "delpha-expiry-report.pdf", image: { type: "jpeg", quality: 0.96 }, html2canvas: { scale: 1.6, backgroundColor: "#ffffff" }, jsPDF: { unit: "mm", format: "a4", orientation: "landscape" }, pagebreak: { mode: ["css", "legacy"] } }).from(createReport(document)).save();
    } catch (error) { console.error("Expiry PDF export", error); window.alert(t.exportError); }
    finally { setExporting(""); }
  };

  return <main className="expiry-page" dir={language === "en" ? "ltr" : "rtl"}>
    <header className="expiry-heading">
      <div><h1><CalendarDays size={25} /> {t.title}</h1><button type="button" className="expiry-back" onClick={() => navigate("/inventory")}><ArrowRight size={16}/>{t.back}</button></div>
      <div className="expiry-actions"><button type="button" className="expiry-print" onClick={printReport}><Printer size={17}/>{t.report}</button><button type="button" className="expiry-export" disabled={!!exporting} onClick={exportPdf}><FileDown size={17}/>{t.pdf}</button><button type="button" className="expiry-export" disabled={!!exporting} onClick={exportExcel}><FileSpreadsheet size={17}/>{t.excel}</button></div>
    </header>
    <div className="expiry-filters">
      <div className="expiry-search"><Search size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search}/></div>
      <div className="expiry-filter-group">{[["inStock", t.inStock], ["consumed", t.consumed], ["all", t.all]].map(([value, label]) => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div>
      <label>{t.range} <select value={months} onChange={(event) => setMonths(event.target.value)}><option value="all">{t.all}</option>{[3, 6, 9, 12, 15, 18, 21, 24].map((n) => <option key={n} value={n}>{n} {t.months}</option>)}</select></label>
    </div>
    {rows.some(row => legacyMarks.has(row.key) && row.available > 0) && <p role="status">تیک‌های قدیمی فقط در مرورگر ذخیره شده بودند؛ برای ثبت خروج واقعی، دوباره بچ موردنظر را تیک بزنید.</p>}
    <div className="expiry-count"><FileText size={16}/> {t.total}: <strong className="expiry-screen-only">{visibleRows.length.toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong><strong className="expiry-print-only">{reportRows.length.toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong></div>
    <div className="expiry-table-scroll"><table className="expiry-table"><thead><tr><th>#</th><th className="expiry-consumed expiry-screen-only" scope="col">{consumedLabel}</th><th>{t.medicine}</th><th>{t.manufacturer}</th><th>{t.madeIn}</th><th>{t.batch}</th><th>{t.purchase}</th><th>{t.expiry}</th><th>{t.days}</th><th>{t.remainingMonths}</th><th>{t.qty}</th><th>{t.status}</th></tr></thead><tbody>
      {visibleRows.map((row, index) => <tr key={row.key} className={row.consumed ? "expiry-screen-only" : undefined} onClick={() => navigate(`/product-detail/${row.productId}`)}>
        <td className="expiry-row-number"><span className="expiry-screen-only">{index + 1}</span></td>
        <td className="expiry-consumed expiry-screen-only" onClick={(event) => event.stopPropagation()}>
          <input type="checkbox" aria-label={`${consumedLabel} — ${row.productName} (${row.batchNo})`} checked={row.consumed} disabled={saving || !movementsLoaded || (row.available <= 0 && !row.consumed)} onChange={(event) => toggleConsumed(row, event.target.checked)} />
        </td>
        <td className="expiry-medicine">{row.productName}</td><td>{row.company || "—"}</td><td>{row.country || "—"}</td><td>{row.batchNo}</td><td>{formatAfghanDate(row.purchaseDate || "—")}</td><td dir="ltr" style={{ direction: "ltr", unicodeBidi: "isolate" }}>{formatExpiryDate(row.expiryDate) || "—"}</td><td>{row.days ?? "—"}</td><td>{row.days === null ? "—" : (row.days / 30.44).toFixed(1)}</td><td>{row.available.toLocaleString("en-US", { maximumFractionDigits: 2 })}</td><td><span className={`expiry-status ${row.status}`}>{t[row.status]}</span></td>
      </tr>)}
      {!visibleRows.length && <tr className="expiry-screen-only"><td className="expiry-no-results" colSpan={12}>{t.none}</td></tr>}
      {!reportRows.length && <tr className="expiry-print-only"><td className="expiry-no-results" colSpan={11}>{t.none}</td></tr>}
    </tbody></table></div>
  </main>;
}
