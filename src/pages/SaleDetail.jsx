import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText, Printer, X } from "lucide-react";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { afghanToGregorian, formatAfghanDate } from "../utils/afghanDate";
import { accountCurrency, partyAccountRows } from "../utils/partyAccounts";
import { printSaleInvoice } from "../utils/printSaleInvoice";
import { downloadSaleInvoice } from "../utils/downloadSaleInvoice";
import { notify } from "../utils/notify";
import SalesInvoiceReport from "./SalesInvoiceReport";
import "./SaleDetail.css";

const languageKey = "afghan-power-language";
const rtlLanguages = new Set(["fa", "ps"]);

const translations = {
  en: {
    back: "Back to Sales",
    title: "Sale Detail",
    subtitle: "Printable sale invoice with product and payment details.",
    report: "Sale Invoice",
    invoiceNo: "Invoice No.",
    customer: "Customer",
    date: "Date",
    paymentType: "Payment Type",
    cash: "Cash",
    installment: "Installment",
    items: "Items",
    product: "Product",
    group: "Group",
    quantity: "Quantity",
    salePrice: "Sale Price",
    discount: "Discount",
    lineTotal: "Line Total",
    total: "Total",
    paid: "Paid",
    due: "Due",
    notes: "Notes",
    print: "Print",
    pdf: "Save as PDF",
    pdfError: "Could not create the invoice PDF.",
    printError: "Could not open the invoice print dialog.",
    close: "Close",
    missing: "Sale record not found.",
    powered: "Powered by",
  },
  fa: {
    back: "برگشت به فروشات",
    title: "جزئیات فروش",
    subtitle: "بل فروش قابل چاپ همراه با اقلام و معلومات پرداخت.",
    report: "بل فروش",
    invoiceNo: "بل نمبر",
    customer: "مشتری",
    date: "تاریخ",
    paymentType: "حالت پرداخت",
    cash: "پرداخت نقدی",
    installment: "پرداخت قسطی",
    items: "اقلام",
    product: "محصول",
    group: "گروپ",
    quantity: "مقدار",
    salePrice: "قیمت فروش",
    discount: "تخفیف",
    lineTotal: "جمله",
    total: "جمله مقدار",
    paid: "پرداخت",
    due: "باقی‌مانده",
    notes: "ملاحظات",
    print: "چاپ",
    pdf: "ذخیره PDF",
    pdfError: "فایل PDF بل ساخته نشد.",
    printError: "پنجره چاپ بل باز نشد.",
    close: "بستن",
    missing: "ریکارد فروش پیدا نشد.",
    powered: "ساخته شده توسط",
  },
  ps: {
    back: "خرڅلاو ته بېرته",
    title: "د خرڅلاو جزئیات",
    subtitle: "د توکو او تادیې معلوماتو سره د چاپ وړ بل.",
    report: "د خرڅلاو بل",
    invoiceNo: "بل نمبر",
    customer: "پېرودونکی",
    date: "نېټه",
    paymentType: "د تادیې ډول",
    cash: "نغدي",
    installment: "قسطی",
    items: "توکي",
    product: "محصول",
    group: "ګروپ",
    quantity: "مقدار",
    salePrice: "د خرڅلاو بیه",
    discount: "تخفیف",
    lineTotal: "ټول",
    total: "ټول مبلغ",
    paid: "ورکړه",
    due: "پاتې",
    notes: "یادښتونه",
    print: "چاپ",
    pdf: "PDF خوندي کول",
    pdfError: "د بل PDF جوړ نه شو.",
    printError: "د بل د چاپ کړکۍ خلاصه نه شوه.",
    close: "بندول",
    missing: "د خرڅلاو ریکارډ ونه موندل شو.",
    powered: "جوړ شوی د",
  },
};

const numeric = (value) => Math.max(Number(value || 0), 0);

export default function SaleDetail({ canPrint = false }) {
  const { saleId } = useParams();
  const navigate = useNavigate();
  const [sales] = useJsonCollection("salesRegister");
  const [settings] = useJsonCollection("settings");
  const [customers] = useJsonCollection("customerRegistry");
  const [returns] = useJsonCollection("saleReturns");
  const [payments] = useJsonCollection("customerPayments");
  const [journal] = useJsonCollection("partyCashTransactions");
  const [showBatchNumbers, setShowBatchNumbers] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const invoiceRef = useRef(null);
  const [language, setLanguage] = useState(() => localStorage.getItem(languageKey) || "en");

  const t = translations[language] || translations.en;
  const direction = rtlLanguages.has(language) ? "rtl" : "ltr";
  const sale = sales.find((item) => String(item.id) === String(saleId));
  const company = settings?.[0] || {};

  useEffect(() => {
    const syncLanguage = () => setLanguage(localStorage.getItem(languageKey) || "en");
    window.addEventListener("app-language-updated", syncLanguage);
    window.addEventListener("storage", syncLanguage);
    return () => {
      window.removeEventListener("app-language-updated", syncLanguage);
      window.removeEventListener("storage", syncLanguage);
    };
  }, []);

  const openInvoicePrint = async () => {
    const invoice = invoiceRef.current?.querySelector(".sales-invoice-document");
    if (!invoice || pdfBusy) return;
    setPdfBusy(true);
    try {
      await printSaleInvoice(invoice, `invoice-${sale.systemBillNumber || sale.invoiceNumber || sale.id}`);
    } catch (error) {
      console.error("Invoice print failed", error);
      notify(t.printError, "error");
    } finally {
      setPdfBusy(false);
    }
  };

  const saveInvoicePdf = async () => {
    const invoice = invoiceRef.current?.querySelector(".sales-invoice-document");
    if (!invoice || pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadSaleInvoice(invoice, `invoice-${sale.systemBillNumber || sale.invoiceNumber || sale.id}.pdf`);
    } catch (error) {
      console.error("Invoice PDF export failed", error);
      notify(t.pdfError, "error");
    } finally {
      setPdfBusy(false);
    }
  };

  if (!sale) {
    return (
      <div className="sale-detail-page" dir={direction}>
        <div className="sale-detail-empty">
          <FileText size={40} />
          <h1>{t.missing}</h1>
          <button type="button" onClick={() => navigate("/sales-register")}><ArrowLeft size={16} />{t.back}</button>
        </div>
      </div>
    );
  }

  const items = sale.items?.length ? sale.items : [{}];
  const date = String(sale.saleDate || sale.createdAt || "").slice(0, 10);
  const precedesSale = (row, transactionDate) => {
    const raw = String(transactionDate || row.createdAt || "").slice(0, 10);
    const parts = raw.match(/^(1[23456]\d{2})[-/](\d{1,2})[-/](\d{1,2})$/);
    const day = parts ? afghanToGregorian(Number(parts[1]), Number(parts[2]), Number(parts[3])) : raw;
    return day < date || (day === date && (Date.parse(row.createdAt) || 0) < (Date.parse(sale.createdAt) || 0));
  };
  const customer = customers.find(row => String(row.id) === String(sale.customerId));
  const previousBalance = customer ? partyAccountRows({
    type: "customer",
    parties: [customer.openingBalanceDate && !precedesSale(customer, customer.openingBalanceDate) ? { ...customer, openingBalance: 0 } : customer],
    invoices: sales.filter(row => row !== sale && precedesSale(row, row.saleDate || row.date)),
    returns: returns.filter(row => String(row.saleId) !== String(sale.id) && precedesSale(row, row.returnDate || row.date)),
    payments: payments.filter(row => precedesSale(row, row.date)),
    journal: journal.filter(row => precedesSale(row, row.date)),
  }).find(row => row.currency === accountCurrency(sale.currency || customer.currency))?.balance ?? 0 : undefined;
  const solar = formatAfghanDate(date, { pad: true });
  const invoiceRows = items.map((item, index) => {
    const quantity = numeric(item.quantity);
    const unitPrice = numeric(item.salePrice);
    const discountAmount = numeric(item.discountAmount ?? item.discount);
    const totalPrice = numeric(item.lineTotal ?? (sale.items?.length ? quantity * unitPrice - discountAmount : sale.totalAmount));
    const expiryDates = [...new Set((item.batchAllocations || []).map(batch => batch.expiryDate).filter(Boolean))];
    return {
      id: item.lineId || item.id || index, saleId: sale.id, invoiceNumber: sale.billNumber || sale.invoiceNumber || sale.systemBillNumber || "—",
      party: sale.customerName || "—", dateS: solar?.split("/").reverse().join("/"), dateM: date,
      billCurrency: sale.currency || "AFN", productNameDari: item.productName || "—", productNameEnglish: item.productNameEnglish || "-",
      company: item.manufacturerName || item.companyName, cartons: numeric(item.packageQuantity ?? item.purchaseQuantity),
      quantity, bonus: numeric(item.bonusQuantity), unitPrice, totalPrice, discountAmount,
      grossSale: totalPrice + discountAmount, discountPercent: numeric(item.discountPercent),
      saleBatchNumber: item.saleBatchNumber || item.batchNo,
      productionDate: item.productionDate || item.manufacturingDate,
      expiryDate: expiryDates.join(", ") || item.expiryDate,
    };
  });

  return (
    <div className={`sale-detail-page ${canPrint ? "sale-detail-has-invoice" : ""}`} dir={direction}>
      <div className="sale-detail-toolbar">
        <button type="button" className="sale-detail-tool secondary" onClick={() => navigate("/sales-register")}>
          <ArrowLeft size={16} />{t.back}
        </button>
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="sale-detail-toolbar-actions">
          {canPrint && <>
            <label className="sale-detail-invoice-mode">
              <select aria-label="نمایش بچ نمبر" value={showBatchNumbers ? "batch" : "plain"} disabled={pdfBusy} onChange={event => setShowBatchNumbers(event.target.value === "batch")}>
                <option value="plain">بدون بچ نمبر</option>
                <option value="batch">بچ نمبر</option>
              </select>
            </label>
            <button type="button" className="sale-detail-tool" disabled={pdfBusy} onClick={saveInvoicePdf}><Download size={16} />{t.pdf}</button>
            <button type="button" className="sale-detail-tool primary" disabled={pdfBusy} onClick={openInvoicePrint}><Printer size={16} />{t.print}</button>
          </>}
          <button type="button" className="sale-detail-tool icon" onClick={() => navigate("/sales-register")} aria-label={t.close}><X size={18} /></button>
        </div>
      </div>

      <div ref={invoiceRef} className="sale-detail-invoice-output report-sheet">
        <SalesInvoiceReport rows={invoiceRows} sales={[sale]} customers={customers} company={company} showBatchNumbers={showBatchNumbers} previousBalance={previousBalance} />
      </div>
    </div>
  );
}
