import { saleInvoicePrintTime } from "../utils/saleInvoicePrintTime";
import brestonLogo from "../assets/invoice-breston.png";
import delphaLogo from "../assets/invoice-delpha.png";
import "./SalesInvoiceReport.css";

const amount = (value) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

const formatGregorianDate = (value) => {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!parts) return value || "—";
  const [, year, month, day] = parts;
  return `${day}/${month}/${year}`;
};

export default function SalesInvoiceReport({ rows, sales, customers, company, showBatchNumbers = false, previousBalance }) {
  const bills = new Map();
  for (const row of rows) {
    if (!bills.has(row.saleId)) bills.set(row.saleId, []);
    bills.get(row.saleId).push(row);
  }
  const salesById = new Map(sales.map(sale => [sale.id, sale]));
  const customersById = new Map(customers.map(customer => [String(customer.id), customer]));
  if (!bills.size) return <p className="empty-report">برای این فیلتر ریکاردی یافت نشد.</p>;

  const printTime = saleInvoicePrintTime();
  return <div className="sales-invoice-documents">
    {[...bills].map(([id, lines]) => {
      const sale = salesById.get(id);
      const first = lines[0];
      const customer = customersById.get(String(sale?.customerId));
      const fullBill = lines.length === (sale?.items?.length || 1);
      const gross = lines.reduce((sum, line) => sum + line.grossSale, 0);
      const discount = lines.reduce((sum, line) => sum + line.discountAmount, 0);
      const total = lines.reduce((sum, line) => sum + line.totalPrice, 0);
      // The account balance is signed: positive means debt, negative means customer credit.
      // Report batches without a historical balance keep their invoice-only balance.
      const closingBalance = previousBalance != null && sale?.paidAmount != null
        ? Number((Number(previousBalance) + total - Number(sale.paidAmount)).toFixed(2))
        : sale?.remainingAmount;
      const cartons = lines.reduce((sum, line) => line.cartons >= 1 ? sum + line.cartons : sum, 0);
      const currency = first.billCurrency === "AFN" ? "افغانی" : first.billCurrency;
      return <article className="sales-invoice-document" key={id} dir="rtl">
        <header>
          <img src={delphaLogo} alt="Delpha Pharma" width="1600" height="1214" />
          <div dir="rtl">
            <h2>{company.companyName || "APG"}</h2>
            <div>------</div>
            {company.companyAddress && <div>آدرس: {company.companyAddress}</div>}
            {company.companyPhone && <div>شماره تماس: <bdi>{company.companyPhone}</bdi></div>}
            {company.companyEmail && <div>ایمیل: <bdi>{company.companyEmail}</bdi></div>}
            <div>( سند فروش )</div>
          </div>
          <img src={brestonLogo} alt="Breston Pharma India" width="348" height="137" />
        </header>
        <div className="sales-invoice-meta">
          <div className="sales-invoice-customer">
            <div className="sales-invoice-customer-name">اسم مشتری: <strong>{first.party}</strong></div>
            <div>آدرس: {customer?.address || sale?.customerAddress || "—"}</div>
          </div>
          <dl>
            <div><dt>نمبر بل:</dt><dd>{first.invoiceNumber}</dd></div>
            <div><dt>تاریخ - ش:</dt><dd>{first.dateS}</dd></div>
            <div><dt>تاریخ - م:</dt><dd><bdi dir="ltr">{formatGregorianDate(first.dateM)}</bdi></dd></div>
          </dl>
        </div>
        <table>
          <colgroup>{(showBatchNumbers ? [4,20,9,8,7,7,7,10,10,9,9] : [5,31,11,10,9,8,8,18]).map((width, index) => <col key={index} style={{ width: width + "%" }} />)}</colgroup>
          <thead><tr>{["شماره","نام جنس","کمپنی","تعداد کارتن","مقدار","فیات","تخفیف %","جمله " + currency,...(showBatchNumbers ? ["بچ نمبر","تاریخ تولید","تاریخ انقضا"] : [])].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{lines.map((line, index) => <tr key={line.id}>
            <td>{index + 1}</td><td>{line.productNameDari}{line.productNameEnglish !== "-" && <><br/><bdi>{line.productNameEnglish}</bdi></>}</td>
            <td>{line.company || "—"}</td><td>{line.cartons ? amount(line.cartons) : "—"}</td>
            <td>{amount(line.quantity)}</td>
            <td>{amount(line.unitPrice)}</td><td>{amount(line.discountPercent)}</td><td>{amount(line.totalPrice)}</td>
            {showBatchNumbers && <><td><bdi className="sales-invoice-batch-value">{line.saleBatchNumber || "—"}</bdi></td><td><bdi>{line.productionDate || "—"}</bdi></td><td><bdi>{line.expiryDate || "—"}</bdi></td></>}
          </tr>)}</tbody>
          <tfoot>
            <tr>
              <td colSpan={3} style={{ textAlign: "right" }}>تعداد اقلام: <bdi>{lines.length}</bdi></td>
              <td>مجموع کارتن: <bdi>{amount(cartons)}</bdi></td>
              <td colSpan={showBatchNumbers ? 7 : 4}></td>
            </tr>
          </tfoot>
        </table>
        <div className="sales-invoice-summary">
          <div>
            <div>تاریخ و زمان چاپ: <bdi dir="ltr" data-sale-invoice-print-time>{printTime}</bdi></div>
            {sale?.notes && <p>ملاحظات این بل: {sale.notes}</p>}
          </div>
          <dl>
            <div><dt>مجموع ناخالص {currency}:</dt><dd className="sales-invoice-gross">{amount(gross)}</dd></div>
            <div><dt>مجموع تخفیف:</dt><dd>{amount(discount)}</dd></div>
            <div><dt>مجموع خالص:</dt><dd>{amount(total)}</dd></div>
            {fullBill && previousBalance != null && <div><dt>باقی گذشته:</dt><dd>{amount(previousBalance)}</dd></div>}
            {fullBill && sale?.paidAmount != null && <div><dt>رسید نقدی:</dt><dd>{amount(sale.paidAmount)}</dd></div>}
            {fullBill && closingBalance != null && <div><dt>صرف باقی:</dt><dd className="sales-invoice-balance">{amount(closingBalance)}</dd></div>}
          </dl>
        </div>
        <footer>{company.invoiceNote || ""}</footer>
      </article>;
    })}
  </div>;
}
