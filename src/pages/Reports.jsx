import { stampSaleInvoicePrintTime } from "../utils/saleInvoicePrintTime";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileBarChart, FileSpreadsheet, Printer, Save, Search, Settings2 } from "lucide-react";
import ExcelJS from "exceljs";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { useNavigate, useSearchParams } from "react-router-dom";
import ShamsiDateInput from "../components/ShamsiDateInput";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { afghanToGregorian, getAfghanToday, getAfghanMonthDays, formatAfghanDate, todayDateValue } from "../utils/afghanDate";
import "./Reports.css";
import SalesInvoiceReport from "./SalesInvoiceReport";
import { companySalesGroups, companySalesWorkbook } from "../utils/companySalesReport";

const reportTypes = [["purchases","خریداری"],["sales","فروشات"],["payables","تادیات"],["receivables","طلبات"],["expenses","مصارف"],["profit","مفاد"]];
const bases = {
  purchases:[["supplier","تأمین‌کننده"],["product","محصول"],["company","کمپنی"],["country","ساخت کشور"],["group","گروپ"],["batch","لات نمبر"],["billNumber","بل نمبر"],["supplierProduct","تأمین‌کننده - محصول"],["productSupplier","محصول - تأمین‌کننده"]],
  sales:[["customer","مشتری"],["product","محصول"],["company","کمپنی"],["country","ساخت کشور"],["group","گروپ"],["batch","لات نمبر"],["billNumber","بل نمبر"],["customerProduct","مشتری - محصول"],["productCustomer","محصول - مشتری"],["companyFormat","فارمت شرکت"]],
  saleReturns:[["customer","مشتری"],["product","محصول"]],payables:[["supplier","تأمین‌کننده"]],receivables:[["customer","مشتری"]],cashFlow:[["party","شخص / حساب"]],expenses:[["party","شخص / حساب"]],profit:[["product","محصول"],["customer","مشتری"]],dayBook:[["party","شخص / حساب"],["product","محصول"]],
};
const n=(v)=>Number(v)||0;
const billNumbers = (record) => [record.billNumber, record.billNo, record.invoiceNumber, record.systemBillNumber, record.systemBillNo]
  .map((value) => String(value ?? "").trim())
  .filter((value) => value && value !== "-");
const dateOf=(x)=>String(x?.purchaseDate||x?.saleDate||x?.returnDate||x?.date||x?.createdAt||"").slice(0,10);
const money=(v)=>n(v).toLocaleString("en-US",{maximumFractionDigits:2});
const currencyLabel=(value)=>{const code=String(value||"AFN").toUpperCase();return({AFN:"افغانی",PKR:"کلدار",USD:"دالر",EUR:"یورو"}[code]||code)};
const normalizeCurrencyCode=(value)=>{const code=String(value||"AFN").toUpperCase();if(code.includes("USD"))return"USD";if(code.includes("EUR"))return"EUR";if(code.includes("PKR"))return"PKR";if(code.includes("INR"))return"INR";return"AFN"};
const afghanReportDate=(value)=>{const raw=formatAfghanDate(value,{pad:true});if(!raw||raw==="-")return "-";const [year,month,day]=raw.split("/");return `${day}/${month}/${year}`};
const today=()=>todayDateValue?.()||new Date().toISOString().slice(0,10);
const iso=(d)=>d.toISOString().slice(0,10);
const weekStart=(date)=>{const d=new Date(date);d.setDate(d.getDate()-((d.getDay()+1)%7));return d};
const excelColumn=(index)=>{let value=index+1,name="";while(value){const remainder=(value-1)%26;name=String.fromCharCode(65+remainder)+name;value=Math.floor((value-1)/26)}return name};

function salesReportColumns(byBillNumber, showBatchNumbers, reportBillNumber) {
  const batchColumn = ["بچ نمبر", "Batch No", 25, row => row.saleBatchNumbers.join(", ") || "-", "batch"];
  return [
    ["اسعار بل", "Bill Cur", 12, row => row.billCurrency],
    ...(!byBillNumber ? [
      ["کمپنی", "Co.Name", 18, row => row.company || "-"],
      ["نام جنس دری", "Product Name1", 34, row => row.productNameDari, "name"],
      ["نام جنس انگلیسی", "Product Name2", 24, row => row.productNameEnglish, "name"],
      ...(showBatchNumbers ? [batchColumn] : []),
    ] : []),
    ["نمبر بل", "Inv No", byBillNumber ? 18 : 14, row => byBillNumber ? reportBillNumber(row) : row.invoiceNumber],
    ...(byBillNumber && showBatchNumbers ? [batchColumn] : []),
    ["تاریخ-ش", "Date-S", 14, row => row.dateS, "date"],
    ["تاریخ میلادی", "Date-G", 14, row => row.dateM || "-", "date"],
    ["نام مشتری", "Customer Name", 30, row => row.party, "name"],
    ...(byBillNumber ? [["تعداد اقلام", "Items", 10, row => row.itemCount || 1, "number"]] : []),
    [byBillNumber ? "مقدار مجموعی" : "مقدار", "Qty", 12, row => row.quantity, "number"],
    ...(!byBillNumber ? [["% تخفیف", "% Discnt", 12, row => row.discountPercent, "number"]] : []),
    ["مبلغ تخفیف", "Discnt Amnt", 16, row => row.discountAmount, "number"],
    ["جمله قیمت", "Total Price", 16, row => row.totalPrice, "number"],
    ["فروش ناخالص", "Gross Sale", 16, row => row.grossSale, "number"],
  ];
}
async function buildStyledXlsxBuffer({title,subtitle,headers,rows,widths}){
  const workbook=new ExcelJS.Workbook();
  workbook.creator="APG Medicine Management";
  workbook.created=new Date();
  workbook.views=[{rightToLeft:true}];
  const worksheet=workbook.addWorksheet("Report",{views:[{rightToLeft:true,state:"frozen",ySplit:subtitle?3:2,topLeftCell:subtitle?"A4":"A3"}]});
  worksheet.properties.defaultRowHeight=18;
  worksheet.pageSetup={paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0};
  worksheet.pageMargins={left:0.25,right:0.25,top:0.4,bottom:0.4,header:0.2,footer:0.2};
  worksheet.columns=widths.map((width,index)=>({key:`column-${index}`,width}));
  worksheet.mergeCells(1,1,1,headers.length);
  const titleCell=worksheet.getCell(1,1);
  titleCell.value=title;
  titleCell.font={name:"Arial",size:22,bold:true,color:{argb:"FFFFFFFF"}};
  titleCell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF1F4E78"}};
  titleCell.alignment={horizontal:"center",vertical:"middle"};
  titleCell.border={top:{style:"thin",color:{argb:"FF808080"}},bottom:{style:"thin",color:{argb:"FF808080"}},left:{style:"thin",color:{argb:"FF808080"}},right:{style:"thin",color:{argb:"FF808080"}}};
  worksheet.getRow(1).height=34;
  let headerRowNumber=2;
  if(subtitle){
    worksheet.mergeCells(2,1,2,headers.length);
    const subtitleCell=worksheet.getCell(2,1);
    subtitleCell.value=subtitle;
    subtitleCell.font={name:"Calibri",size:10,color:{argb:"FF64748B"}};
    subtitleCell.alignment={horizontal:"center",vertical:"middle"};
    worksheet.getRow(2).height=20;
    headerRowNumber=3;
  }
  const headerRow=worksheet.getRow(headerRowNumber);
  headers.forEach((header,index)=>{
    const cell=headerRow.getCell(index+1);
    cell.value=header;
    cell.font={name:"Calibri",size:11,bold:true,color:{argb:"FF111111"}};
    cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFC0C0C0"}};
    cell.alignment={horizontal:"center",vertical:"middle",wrapText:true};
    cell.border={top:{style:"thin",color:{argb:"FF808080"}},bottom:{style:"thin",color:{argb:"FF808080"}},left:{style:"thin",color:{argb:"FF808080"}},right:{style:"thin",color:{argb:"FF808080"}}};
  });
  headerRow.height=30;
  rows.forEach((values,rowIndex)=>{
    const outputRow=worksheet.getRow(headerRowNumber+rowIndex+1);
    values.forEach((value,columnIndex)=>{
      const cell=outputRow.getCell(columnIndex+1);
      cell.value=value??"";
      if(typeof value==="number") cell.numFmt="0.##";
      cell.font={name:"Calibri",size:11,color:{argb:"FF111111"}};
      cell.alignment={horizontal:"right",vertical:"center",wrapText:true};
      cell.border={top:{style:"thin",color:{argb:"FFD9E0E6"}},bottom:{style:"thin",color:{argb:"FFD9E0E6"}},left:{style:"thin",color:{argb:"FFD9E0E6"}},right:{style:"thin",color:{argb:"FFD9E0E6"}}};
    });
    outputRow.height=22;
  });
  worksheet.autoFilter={from:{row:headerRowNumber,column:1},to:{row:Math.max(headerRowNumber,headerRowNumber+rows.length),column:headers.length}};
  worksheet.pageSetup.printTitlesRow=`${headerRowNumber}:${headerRowNumber}`;
  worksheet.printArea=`A1:${excelColumn(headers.length-1)}${Math.max(headerRowNumber,headerRowNumber+rows.length)}`;
  return workbook.xlsx.writeBuffer();
}


function row(source,item,extra={}){return{id:`${source}-${item.id||Math.random()}-${extra.id||""}`,source,date:dateOf(item),reference:item.systemBillNumber||item.invoiceNumber||item.billNumber||item.reference||item.id||"-",party:extra.party||item.supplierName||item.customerName||item.partyName||item.description||"-",supplier:item.supplierName||"",customer:item.customerName||"",product:extra.product||item.productName||"",company:extra.company||"",country:extra.country||"",group:extra.group||"",batch:extra.batch||item.batchNo||"",quantity:n(extra.quantity??item.quantity??item.itemCount),amount:n(extra.amount??item.totalAmount??item.amount),cost:n(extra.cost),currency:item.currency||extra.currency||"AFN",details:extra.details||item.description||"-"}}

export default function Reports(){
  const navigate=useNavigate();
  const [searchParams] = useSearchParams();
  const requestedFlow = searchParams.get("inventoryFlow");
  const inventoryEntry = useRef(["sales", "purchases"].includes(requestedFlow));
  const [pdfProgress,setPdfProgress]=useState(null);
  const pdfCancelRef=useRef(false);
  const invoicePrintRef = useRef(null);
  const [showBatchNumbers, setShowBatchNumbers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("reports-builder-settings"))?.showBatchNumbers === true;
    } catch {
      return false;
    }
  });
  const [reportType,setReportType]=useState(() => ["sales", "purchases"].includes(requestedFlow) ? requestedFlow : "sales"),[basis,setBasis]=useState("company"),[basisValue,setBasisValue]=useState(""),[preset,setPreset]=useState("all"),[from,setFrom]=useState(today()),[to,setTo]=useState(today()),[measure,setMeasure]=useState("both"),[trade,setTrade]=useState("all"),[reportSearch,setReportSearch]=useState(""),[shown,setShown]=useState(false);

  // Load only the collections required by the currently selected report.
  // Hooks are still called in a stable order; `enabled` only controls network loading.
  const needsSales = ["sales", "receivables", "profit"].includes(reportType);
  const needsPurchases = ["purchases", "payables"].includes(reportType);
  const invoiceLayout = reportType === "sales" && !showBatchNumbers;
  const [invoiceSettings] = useJsonCollection("settings", { enabled: invoiceLayout });
  const needsProducts = ["sales", "purchases", "profit"].includes(reportType);
  const needsPurchaseReturns = reportType === "payables";
  const needsSaleReturns = ["saleReturns", "receivables"].includes(reportType);
  const needsSupplierPayments = ["payables", "cashFlow"].includes(reportType);
  const needsCustomerPayments = ["receivables", "cashFlow"].includes(reportType);

  const [purchases]=useJsonCollection("purchases",{enabled:needsPurchases});
  const [purchaseItems]=useJsonCollection("purchaseItems",{enabled:reportType==="purchases"});
  const [sales]=useJsonCollection("salesRegister",{enabled:needsSales});
  const [purchaseReturns]=useJsonCollection("purchaseReturns",{enabled:needsPurchaseReturns});
  const [saleReturns]=useJsonCollection("saleReturns",{enabled:needsSaleReturns});
  const [supplierPayments]=useJsonCollection("supplierPayments",{enabled:needsSupplierPayments});
  const [customerPayments]=useJsonCollection("customerPayments",{enabled:needsCustomerPayments});
  const [cashTransactions]=useJsonCollection("partyCashTransactions",{enabled:reportType==="cashFlow"});
  const [expenses]=useJsonCollection("expenses",{enabled:reportType==="expenses"});
  const [products]=useJsonCollection("products",{enabled:needsProducts});
  const [suppliers]=useJsonCollection("suppliers",{enabled:reportType==="payables"});
  const [customers]=useJsonCollection("customerRegistry",{enabled:reportType==="receivables" || invoiceLayout});
  useEffect(()=>{const fromInventory=inventoryEntry.current;inventoryEntry.current=false;setBasis(fromInventory?"product":(bases[reportType]||[])[0]?.[0]||"party");setBasisValue("");setReportSearch("");setShown(fromInventory)},[reportType]);
  const productMap=useMemo(()=>new Map(products.map(p=>[String(p.id),p])),[products]);
  const allRows=useMemo(()=>{
    const prs=purchases.flatMap(p=>{const items=purchaseItems.filter(i=>String(i.purchaseId)===String(p.id));return(items.length?items:[{}]).map(i=>{const product=productMap.get(String(i.productId))||{};const quantity=n(i.receivedQuantity??i.quantity);const totalCost=n(i.lineTotal??p.totalAmount);return {...row("خریداری",p,{id:i.id,product:i.productName||product.productName,company:i.manufacturerName||product.manufacturerName,country:product.countryName||product.madeIn,group:product.groupName||product.group,batch:i.batchNo,quantity,amount:totalCost,cost:n(i.purchasePrice)*quantity}),billNumbers:billNumbers(p),purchaseCurrency:currencyLabel(p.currency||i.currency||product.currency),purchaseSystemNumber:String(p.systemBillNumber || p.systemBillNo || "").trim() || "-",purchaseCompany:i.manufacturerName||product.manufacturerName||"-",cardNumber:p.cardNumber||p.billNumber||p.reference||p.legacyId||"-",accountName:p.supplierName||"-",productNameDari:i.productName||product.productName||"-",productNameEnglish:i.productNameEnglish||product.productNameEnglish||"-----",dateM:dateOf(p),dateS:afghanReportDate(dateOf(p)),unitCost:n(i.purchasePrice??product.purchasePrice),totalCost,expiryDate:i.expiryDate?afghanReportDate(i.expiryDate):""}})});
    const srs = sales.flatMap(sale => {
      const items = sale.items?.length ? sale.items : [null];
      return items.map((item, index) => {
        const product = productMap.get(String(item?.productId)) || {};
        const quantity = item?.quantity ?? item?.packageQuantity ?? 0;
        const amount = n(item?.lineTotal ?? (items.length === 1 ? sale.totalAmount : 0));
        const discountAmount = n(item?.discountAmount);
        return {
          ...row("فروشات", sale, {
            id: item?.lineId || item?.id || index + 1,
            product: item?.productName || product.productName,
            company: item?.companyName || item?.manufacturerName || product.manufacturerName,
            country: product.countryName || product.madeIn,
            group: product.groupName || product.group,
            batch: item?.batchNo,
            quantity, amount, cost: n(item?.purchasePrice) * n(quantity),
          }),
          saleId: sale.id,
          cartons: n(item?.packageQuantity ?? item?.purchaseQuantity),
          bonus: n(item?.bonusQuantity),
          unitPrice: n(item?.salePrice ?? (quantity ? (amount + discountAmount) / quantity : 0)),
          saleBatchNumbers: item?.saleBatchNumber ? [item.saleBatchNumber] : [],
          billNumbers: billNumbers(sale), billCurrency: sale.currency || "AFN",
          productId: item?.productId,
          productNameDari: item?.productName || product.productName || "-",
          productNameEnglish: item?.productNameEnglish || product.productNameEnglish || "-",
          invoiceNumber: sale.invoiceNumber || sale.billNumber || sale.systemBillNumber || "-",
          dateM: dateOf(sale), dateS: afghanReportDate(dateOf(sale)),
          discountPercent: n(item?.discountPercent ?? item?.discountRate),
          discountAmount, totalPrice: amount, grossSale: amount + discountAmount,
        };
      });
    });
    const pr=purchaseReturns.map(x=>row("برگشت خریداری",x)),sr=saleReturns.map(x=>row("برگشت فروش",x)),paymentRows=supplierPayments.map(x=>row("تادیه",x)),receiptRows=customerPayments.map(x=>row("طلب",x)),cash=cashTransactions.map(x=>row(x.type==="payment"?"پرداخت نقدی":"دریافت نقدی",x)),exp=expenses.map(x=>row("مصرف",x));
    const cutoff=preset==="all"?"":to;
    const beforeCutoff=(item)=>!cutoff||!dateOf(item)||dateOf(item)<=cutoff;
    const reportDate=(items,fallback)=>cutoff||items.map(dateOf).filter(Boolean).sort().pop()||fallback||"";
    const payableRows=suppliers.flatMap(supplier=>{
      const supplierId=String(supplier.id),sp=purchases.filter(x=>String(x.supplierId)===supplierId&&beforeCutoff(x)),srRows=purchaseReturns.filter(x=>String(x.supplierId)===supplierId&&beforeCutoff(x)),mp=supplierPayments.filter(x=>String(x.supplierId)===supplierId&&beforeCutoff(x));
      const buckets=new Map();
      const ensure=(currency)=>{const code=normalizeCurrencyCode(currency||supplier.currency);if(!buckets.has(code))buckets.set(code,{currency:code,purchased:0,paidAtPurchase:0,paidLater:0,returned:0,opening:0});return buckets.get(code)};
      const supplierCurrency=normalizeCurrencyCode(supplier.currency);
      if(n(supplier.openingBalance))ensure(supplierCurrency).opening+=n(supplier.openingBalance);
      sp.forEach(p=>{const b=ensure(p.currency);b.purchased+=n(p.totalAmount);b.paidAtPurchase+=n(p.paidAmount)});
      mp.forEach(p=>{ensure(p.currency).paidLater+=n(p.amount)});
      srRows.forEach(ret=>{const linked=sp.find(p=>String(p.id)===String(ret.purchaseId));ensure(ret.currency||linked?.currency).returned+=n(ret.totalAmount)});
      const party=supplier.supplierName||supplier.name||"-",activity=[...sp,...srRows,...mp];
      return [...buckets.values()].map(b=>{const balance=Math.max(b.purchased+Math.max(b.opening,0)-b.paidAtPurchase-b.paidLater-b.returned,0);if(balance<=0.0001)return null;return{id:`payable-${supplierId}-${b.currency}`,source:"تادیات",date:reportDate(activity,supplier.createdAt),reference:"BALANCE",party,supplier:party,customer:"",product:"",quantity:0,amount:balance,currency:b.currency,details:"باقی‌مانده حساب تأمین‌کننده"}}).filter(Boolean);
    });
    const receivableRows=customers.flatMap(customer=>{
      const customerId=String(customer.id),cs=sales.filter(x=>String(x.customerId)===customerId&&beforeCutoff(x)),cr=saleReturns.filter(x=>String(x.customerId)===customerId&&beforeCutoff(x)),cp=customerPayments.filter(x=>String(x.customerId)===customerId&&beforeCutoff(x));
      const buckets=new Map();
      const ensure=(currency)=>{const code=normalizeCurrencyCode(currency||customer.currency);if(!buckets.has(code))buckets.set(code,{currency:code,sold:0,paidAtSale:0,paidLater:0,returned:0,opening:0});return buckets.get(code)};
      const customerCurrency=normalizeCurrencyCode(customer.currency);
      if(n(customer.openingBalance))ensure(customerCurrency).opening+=n(customer.openingBalance);
      cs.forEach(s=>{const b=ensure(s.currency);b.sold+=n(s.totalAmount);b.paidAtSale+=n(s.paidAmount)});
      cp.forEach(p=>{ensure(p.currency).paidLater+=n(p.amount)});
      cr.forEach(ret=>{const linked=cs.find(s=>String(s.id)===String(ret.saleId));ensure(ret.currency||linked?.currency).returned+=n(ret.totalAmount)});
      const party=customer.fullName||customer.companyName||"-",activity=[...cs,...cr,...cp];
      return [...buckets.values()].map(b=>{const balance=Math.max(Math.max(b.opening,0)+b.sold-b.paidAtSale-b.paidLater-b.returned+Math.min(b.opening,0),0);if(balance<=0.0001)return null;return{id:`receivable-${customerId}-${b.currency}`,source:"طلبات",date:reportDate(activity,customer.createdAt),reference:"BALANCE",party,customer:party,supplier:"",product:"",quantity:0,amount:balance,currency:b.currency,details:"باقی‌مانده حساب مشتری"}}).filter(Boolean);
    });
    if(reportType==="purchases")return prs;if(reportType==="sales")return srs;if(reportType==="saleReturns")return sr;if(reportType==="payables")return payableRows;if(reportType==="receivables")return receivableRows;if(reportType==="cashFlow")return[...receiptRows,...paymentRows,...cash];if(reportType==="expenses")return exp;if(reportType==="profit")return srs.map(x=>({...x,source:"مفاد",amount:x.amount-x.cost}));return[...prs,...srs,...pr,...sr,...paymentRows,...receiptRows,...cash,...exp];
  },[reportType,purchases,purchaseItems,sales,purchaseReturns,saleReturns,supplierPayments,customerPayments,cashTransactions,expenses,productMap,suppliers,customers,preset,to]);
  const basisKey=(x)=>basis==="companyFormat"?(String(x.company||"بدون کمپنی").trim()||"بدون کمپنی"):basis==="supplierProduct"?`${x.supplier} - ${x.product}`:basis==="productSupplier"?`${x.product} - ${x.supplier}`:basis==="customerProduct"?`${x.customer} - ${x.product}`:basis==="productCustomer"?`${x.product} - ${x.customer}`:(x[basis]||(basis==="party"?x.party:""));
  const byBillNumber = basis === "billNumber";
  const reportSubtitle = byBillNumber
    ? `به اساس بل نمبر · ${basisValue || "همه بل‌ها"}`
    : `به اساس کمپنی · ${basisValue || "همه کمپنی‌ها"}`;
  const reportBillNumber = (x) => basisValue || x.billNumbers?.[0] || "-";
  const basisOptions=useMemo(()=>[...new Set(allRows.flatMap(x=>basis==="billNumber"?x.billNumbers||[]:[basisKey(x)]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa")),[allRows,basis]);
  const filteredRows=useMemo(()=>{const query=reportSearch.trim().toLocaleLowerCase();return allRows.filter(x=>(preset==="all"||((!from||x.date>=from)&&(!to||x.date<=to)))&&(!basisValue||(basis==="billNumber"?x.billNumbers?.includes(basisValue):basisKey(x)===basisValue))&&(!query||Object.values(x).some(value=>String(value??"").toLocaleLowerCase().includes(query)))).sort((a,b)=>String(b.date).localeCompare(String(a.date)))},[allRows,preset,from,to,basisValue,basis,reportSearch]);
  const billGroupedRows=useMemo(()=>{
    if(!byBillNumber || reportType!=="sales") return filteredRows;
    const groups=new Map();
    filteredRows.forEach((item, index)=>{
      const billNo=reportBillNumber(item);
      const key=`${billNo}__${item.billCurrency||item.currency||"AFN"}`;
      const current=groups.get(key);
      if(!current){
        groups.set(key,{
          ...item,
          id:`bill-${key}`,
          invoiceNumber:billNo,
          reference:billNo,
          quantity:n(item.quantity),
          discountPercent:0,
          discountAmount:n(item.discountAmount),
          totalPrice:n(item.totalPrice),
          grossSale:n(item.grossSale||item.amount),
          amount:n(item.amount),
          productNameDari:item.productNameDari||"-",
          productNameEnglish:item.productNameEnglish||"-",
          company:item.company||"-",
          party:item.party||"-",
          itemCount:1,
          saleBatchNumbers: [...item.saleBatchNumbers],
          _billIndex:index,
        });
        return;
      }
      current.quantity += n(item.quantity);
      current.discountAmount += n(item.discountAmount);
      current.totalPrice += n(item.totalPrice);
      current.grossSale += n(item.grossSale||item.amount);
      current.amount += n(item.amount);
      current.itemCount += 1;
      current.saleBatchNumbers.push(...item.saleBatchNumbers);
      const currentProducts = new Set(String(current.productNameDari||"").split("، ").filter(Boolean));
      if(item.productNameDari) currentProducts.add(item.productNameDari);
      const joinedProducts=[...currentProducts];
      current.productNameDari = joinedProducts.length===1 ? joinedProducts[0] : `${joinedProducts.length} قلم`;
      const currentEnglish = new Set(String(current.productNameEnglish||"").split(", ").filter(Boolean));
      if(item.productNameEnglish) currentEnglish.add(item.productNameEnglish);
      const joinedEnglish=[...currentEnglish];
      current.productNameEnglish = joinedEnglish.length===1 ? joinedEnglish[0] : `${joinedEnglish.length} items`;
      if(String(item.date||"") > String(current.date||"")){
        current.date=item.date;
        current.dateS=item.dateS;
        current.dateM=item.dateM;
      }
      if((current.company==="-" || !current.company) && item.company) current.company=item.company;
      if((current.party==="-" || !current.party) && item.party) current.party=item.party;
    });
    return [...groups.values()].sort((a,b)=>String(b.date).localeCompare(String(a.date)) || n(b._billIndex)-n(a._billIndex));
  },[filteredRows,byBillNumber,reportType]);
  const rows=billGroupedRows;
  const saleColumns = salesReportColumns(byBillNumber, showBatchNumbers, reportBillNumber);
  const totals=useMemo(()=>rows.reduce((a,x)=>{a[x.currency]=(a[x.currency]||0)+x.amount;return a},{}),[rows]);
  const applyPreset=(value)=>{setPreset(value);const now=new Date();let start=new Date(now),end=new Date(now);if(value==="yesterday"){start.setDate(start.getDate()-1);end=new Date(start)}if(value==="week")start=weekStart(now);if(value==="lastWeek"){end=weekStart(now);end.setDate(end.getDate()-1);start=new Date(end);start.setDate(start.getDate()-6)}if(value==="month"||value==="lastMonth"){let {jy,jm}=getAfghanToday();if(value==="lastMonth"){jm-=1;if(jm===0){jy-=1;jm=12}}start=new Date(`${afghanToGregorian(jy,jm,1)}T00:00:00Z`);if(value==="lastMonth")end=new Date(`${afghanToGregorian(jy,jm,getAfghanMonthDays(jy,jm))}T00:00:00Z`)}if(!["all","custom"].includes(value)){setFrom(iso(start));setTo(iso(end))}setShown(false)};
  const billReport = byBillNumber && reportType === "purchases" ? {
    title: reportType === "sales" ? "جدول فروشات" : "جدول خریداری",
    subtitle: reportSubtitle,
    headers: ["#", "اسم ادویه", "مقدار", "نرخ", "مبلغ"],
    widths: [6, 40, 16, 17, 21],
    rows: rows.map((row, index) => {
      const rate = reportType === "purchases" ? row.unitCost : (row.quantity ? row.grossSale / row.quantity : 0);
      const name = basisValue ? row.productNameDari : `${row.productNameDari} · بل ${reportBillNumber(row)}`;
      const amount = Object.keys(totals).length > 1 ? `${money(row.amount)} ${row.currency}` : money(row.amount);
      return [index + 1, name, money(row.quantity), rate.toLocaleString("en-US", {maximumFractionDigits: 2}), amount];
    }),
    summaries: Object.entries(totals).map(([currency, amount]) => [
      reportType === "sales" ? "مبلغ مجموعی فروشات" : "مبلغ مجموعی خریداری",
      `${money(amount)} ${currency}`,
    ]),
  } : null;
  const companyFormat = reportType === "sales" && basis === "companyFormat";
  const companyGroups = companyFormat ? companySalesGroups(rows, preset === "all" ? "تمام دوره‌ها" : `از ${afghanReportDate(from).replaceAll("/",".")} الی ${afghanReportDate(to).replaceAll("/",".")}`, showBatchNumbers) : [];
  const getExportData=({ includePurchaseSystemNumber = false } = {})=>{
    if(reportType==="sales")return {
      title:"راپور فروشات", subtitle:reportSubtitle,
      headers:saleColumns.map(([label, english]) => english === "Batch No" ? label : english),
      rows:rows.map(row => saleColumns.map(([, , , value]) => value(row))),
      widths:saleColumns.map(([, , width]) => width),
    };
    if(reportType==="purchases")return{title:"راپور خریداری",subtitle:reportSubtitle,headers:["Bill Cur","Co.Name",byBillNumber?"Bill No":"Card No",...(includePurchaseSystemNumber ? ["نمبر سیستم"] : []),"Date-S","Date-G","Account Name","Product Name1","Product Name2","Unit Cost","Qty","Total Cost","Expiry Date"],rows:rows.map(x=>[x.purchaseCurrency,x.purchaseCompany,byBillNumber?reportBillNumber(x):x.cardNumber,...(includePurchaseSystemNumber ? [x.purchaseSystemNumber] : []),x.dateS,x.dateM||"-",x.accountName,x.productNameDari,x.productNameEnglish,x.unitCost,x.quantity,x.totalCost,x.expiryDate]),widths:[12,18,20,...(includePurchaseSystemNumber ? [22] : []),14,14,32,36,26,16,12,18,18]};
    const headers=["#","تاریخ شمسی","تاریخ میلادی","مرجع","نوع","شخص / حساب","محصول"];if(measure!=="amount")headers.push("تعداد");if(measure!=="quantity")headers.push("مبلغ","واحد پول");
    const genericRows=rows.map((x,index)=>{const values=[index+1,formatAfghanDate(x.date)||x.date||"-",x.date||"-",x.reference,x.source,x.party,x.product||"-"];if(measure!=="amount")values.push(x.quantity);if(measure!=="quantity")values.push(x.amount,x.currency);return values});
    return{title:reportTypes.find(([key])=>key===reportType)?.[1]||"راپور",subtitle:`${preset==="all"?"تمام دوره‌ها":`${formatAfghanDate(from)} تا ${formatAfghanDate(to)}`} · ${basisValue||"همه"}`,headers,rows:genericRows,widths:[8,14,14,18,16,28,28,...(measure!=="amount"?[12]:[]),...(measure!=="quantity"?[16,12]:[])]};
  };
  const exportExcel=async()=>{try{const data=getExportData({ includePurchaseSystemNumber: true }),buffer=await (companyFormat ? companySalesWorkbook(ExcelJS,companyGroups,showBatchNumbers) : buildStyledXlsxBuffer(data)),blob=new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`report-${reportType}-${today()}.xlsx`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(error){console.error("Excel export failed",error);window.alert("خروجی Excel ساخته نشد. لطفاً دوباره تلاش کنید.")}};
  const downloadPdf=async()=>{
    if(pdfProgress!==null)return;
    const printTime = new Date();
    const invoicePages = invoiceLayout
      ? [...(invoicePrintRef.current?.querySelectorAll(".sales-invoice-document") || [])].flatMap(document => {
          const rowCount = document.querySelectorAll("tbody tr").length;
          const rowsPerPage = 30;
          return Array.from({ length: Math.max(1, Math.ceil(rowCount / rowsPerPage)) }, (_, index) => ({
            document, start: index * rowsPerPage, end: (index + 1) * rowsPerPage, rowCount,
          }));
        })
      : [];
    // Render a dedicated, paginated document rather than shrinking the on-screen table.
    const data=billReport || getExportData();
    const wide=data.headers.length>=11;
    const pageWidth=invoiceLayout?816:billReport?760:wide?1480:1100;
    const paper=invoiceLayout||billReport?"letter":wide?"a3":"a4";
    const pageSize=billReport?22:wide?13:19;
    const pages=invoiceLayout?Math.max(1,invoicePages.length):Math.max(1,Math.ceil(data.rows.length/pageSize));
    // A screenshot per page is costly. Prevent huge requests from locking up the browser.
    const MAX_PDF_PAGES=120;
    if(pages>MAX_PDF_PAGES){
      window.alert(`این راپور ${data.rows.length.toLocaleString("en-US", { maximumFractionDigits: 2 })} ریکارد و حدود ${pages} صفحه دارد. برای جلوگیری از هنگ‌کردن سیستم، PDF تا ${MAX_PDF_PAGES} صفحه پشتیبانی می‌شود. لطفاً تاریخ یا شخص را محدود کنید، یا برای تمام اطلاعات از Excel/CSV استفاده کنید.`);
      return;
    }
    pdfCancelRef.current=false;
    setPdfProgress({current:0,total:pages});
    const sheet=document.createElement("div");
    sheet.setAttribute("dir","rtl");
    sheet.setAttribute("data-apg-pdf-sheet","true");
    // Render inside the viewport for correct Dari glyph shaping, but keep it
    // BEHIND a dedicated progress overlay so it never covers the application.
    sheet.style.cssText=`position:fixed;left:0;top:0;width:${pageWidth}px;background:#fff;color:#17212d;direction:rtl;font-family:Tahoma,"Noto Naskh Arabic","Noto Sans Arabic",Arial,sans-serif;z-index:2147483000;box-sizing:border-box;pointer-events:none;`;
    const style=document.createElement("style");
    style.textContent=`
      .apg-pdf-page { box-sizing:border-box;width:100%;padding:24px 26px 18px;background:#fff;break-after:page;page-break-after:always; }
      .apg-pdf-page:last-child { break-after:auto;page-break-after:auto; }
      .apg-pdf-title { display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #075f4d;padding:0 0 14px;margin-bottom:10px;gap:24px; }
      .apg-pdf-title h2 { font:bold 23px Tahoma,"Noto Naskh Arabic",Arial,sans-serif;direction:rtl;unicode-bidi:plaintext;margin:0 0 7px;color:#075f4d; }
      .apg-pdf-title p { font:13px Tahoma,"Noto Naskh Arabic",Arial,sans-serif;direction:rtl;unicode-bidi:plaintext;margin:0;color:#536273; }
      .apg-pdf-meta { white-space:nowrap;font-size:12px;color:#526173;direction:rtl; }
      .apg-pdf-table { width:100%;border-collapse:collapse;table-layout:fixed;direction:rtl; }
      .apg-pdf-table th { background:#e7f2ee;color:#113b31;font-weight:bold; }
      .apg-pdf-table th,.apg-pdf-table td { box-sizing:border-box;border:1px solid #b7c6c0;padding:9px 5px;vertical-align:middle;text-align:center;direction:rtl;unicode-bidi:plaintext;font-family:Tahoma,"Noto Naskh Arabic","Noto Sans Arabic",Arial,sans-serif;line-height:1.7;font-size:${wide?12:13}px;overflow-wrap:anywhere;word-break:normal;white-space:normal; }
      .apg-pdf-table tbody tr:nth-child(even) td { background:#f6faf8; }
      .apg-pdf-table th { direction:rtl;unicode-bidi:plaintext; }
      .apg-pdf-table td.apg-pdf-ltr { direction:ltr;unicode-bidi:isolate; }
      /* UI pagination controls belong to the interactive table, never the exported PDF. */
      .apg-pdf-page :is(.pagination,.pagination-controls,.table-pagination,.table-footer,.dataTables_paginate,.dataTables_info,.MuiTablePagination-root,.ant-pagination,.ag-paging-panel,[role="navigation"],[aria-label*="pagination" i],[class*="pagination" i],[class*="pager" i],[class*="rows-per-page" i],[class*="rowsPerPage" i]) { display:none!important; }
      .apg-pdf-foot { margin-top:14px;padding-top:8px;border-top:1px solid #c7d5cf;display:flex;justify-content:space-between;font-size:11px;color:#64748b; }
    `;
    if (billReport) style.textContent += `
      .report-bill-page {padding:16px 120px 12px;color:#002060;letter-spacing:normal;}
      .report-bill-page .apg-pdf-title {display:block;text-align:center;border:0;padding:0;margin:0 0 8px;}
      .report-bill-page .apg-pdf-title h2 {font-size:17px;color:#002060;margin:0 0 3px;}
      .report-bill-page .apg-pdf-title p {font-size:12px;color:#002060;}
      .report-bill-page .apg-pdf-table :is(th,td) {border:1px solid #222;padding:4px 5px;color:#002060;font-size:12px;font-weight:700;line-height:1.35;}
      .report-bill-page .apg-pdf-table thead th {background:#d9d9d9;padding-block:9px;}
      .report-bill-page .apg-pdf-table tbody tr td {background:#fff;}
      .report-bill-page .apg-pdf-table tbody td:nth-child(2) {text-align:right;}
      .report-bill-page .apg-pdf-table tfoot th {background:#fff;border:0;font-size:15px;}
      .report-bill-page .apg-pdf-table tfoot td {background:#d9d9d9;border:0;border-bottom:3px double #222;}
    `;
    sheet.appendChild(style);
    const create=(tag,text,className)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text??"-");return el};
    // Restrict rows per page so no item is cut at a paper boundary.
    const weights=(data.widths||[]).slice(0,data.headers.length);
    const totalWeight=weights.reduce((sum,value)=>sum+(Number(value)||1),0);
    const makePage=(index)=>{
      if (invoiceLayout) {
        const section = invoicePages[index];
        if (!section) return create("p", "برای این فیلتر ریکاردی یافت نشد.", "apg-pdf-page");
        const page = section.document.cloneNode(true);
        stampSaleInvoicePrintTime(page, printTime);
        page.classList.add("sales-invoice-pdf-page");
        [...page.querySelectorAll("tbody tr")].forEach((row, position) => {
          if (position < section.start || position >= section.end) row.remove();
        });
        if (section.end < section.rowCount) {
          page.querySelector(".sales-invoice-summary")?.remove();
          page.querySelector("footer")?.remove();
        }
        return page;
      }
      const page=create("section",undefined,billReport?"apg-pdf-page report-bill-page":"apg-pdf-page");
      const heading=create("div",undefined,"apg-pdf-title");
      const name=create("div");name.append(create("h2",data.title),create("p",data.subtitle));
      if (billReport) heading.append(name);
      else heading.append(name,create("div",`تعداد: ${data.rows.length}  |  صفحه ${index+1} از ${pages}`,"apg-pdf-meta"));
      page.appendChild(heading);
      const table=create("table",undefined,"apg-pdf-table");
      const cols=create("colgroup");
      data.headers.forEach((_,i)=>{const col=create("col");col.style.width=`${((Number(weights[i])||1)/totalWeight)*100}%`;cols.appendChild(col)});
      table.appendChild(cols);
      const head=create("thead"),headerRow=create("tr");
      data.headers.forEach(label=>headerRow.appendChild(create("th",label)));
      head.appendChild(headerRow);table.appendChild(head);
      const body=create("tbody");
      const batch=data.rows.slice(index*pageSize,(index+1)*pageSize);
      if(!batch.length){const tr=create("tr"),td=create("td","برای این فیلتر ریکاردی یافت نشد.");td.colSpan=data.headers.length;tr.appendChild(td);body.appendChild(tr)}
      batch.forEach(record=>{const tr=create("tr");record.forEach((value,column)=>{const td=create("td",value===""?"-":value);if(data.headers[column]==="بچ نمبر"||typeof value==="number"||/^[\d.,%/ -]+$/.test(String(value??"")))td.classList.add("apg-pdf-ltr");tr.appendChild(td)});body.appendChild(tr)});
      table.appendChild(body);
      if (billReport && index === pages - 1 && billReport.summaries.length) {
        const totalsFoot = create("tfoot");
        billReport.summaries.forEach(([label, amount]) => {
          const tr = create("tr");
          const summaryLabel = create("th", label);
          summaryLabel.colSpan = 4;
          tr.append(summaryLabel, create("td", amount, "apg-pdf-ltr"));
          totalsFoot.append(tr);
        });
        table.append(totalsFoot);
      }
      page.appendChild(table);
      const foot=create("footer",undefined,"apg-pdf-foot");foot.append(create("span","APG Medicine Management"),create("span",`صفحه ${index+1} / ${pages}`));page.appendChild(foot);
      if (billReport && pages === 1) foot.remove();
      return page;
    };
    // Capture every page while it is in the visible rendering area. Offscreen
    // positioning produces blank canvases in Chromium/Edge on some systems.
    const orientation = invoiceLayout || billReport ? "portrait" : "landscape";
    const pdf=new jsPDF({unit:"mm",format:paper,orientation,compress:true});
    const paperWidth=pdf.internal.pageSize.getWidth();
    const paperHeight=pdf.internal.pageSize.getHeight();
    const originalOverflow=document.documentElement.style.overflow;
    try{
      document.documentElement.style.overflow="hidden";
      document.body.appendChild(sheet);
      if(document.fonts?.ready)await document.fonts.ready;
      for(let index=0;index<pages;index++){
        if(pdfCancelRef.current)break;
        // Build ONLY the current page. Other pages never occupy browser memory.
        const page=makePage(index);
        sheet.appendChild(page);
        // Allow paint, user interactions and progress indicators between pages.
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        let canvas;
        // Browser-native SVG foreignObject preserves Persian/Arabic glyph joining
        // and bidi shaping, unlike html2canvas's text-by-text canvas renderer.
        canvas=await html2canvas(page,{
          onclone:(clonedDocument)=>{
            // The export must contain ONLY its dedicated report sheet.
            // Third-party pagination and interactive UI can otherwise leak
            // into foreignObject-rendered captures of the browser document.
            const clonedSheet=clonedDocument.querySelector('[data-apg-pdf-sheet="true"]');
            if(clonedSheet){
              for(const child of Array.from(clonedDocument.body.children)){
                if(child!==clonedSheet)child.style.setProperty('display','none','important');
              }
              clonedSheet.querySelectorAll('.pagination,.pagination-controls,.table-pagination,.table-footer,.dataTables_paginate,.dataTables_info,.MuiTablePagination-root,.ant-pagination,.ag-paging-panel,[role="navigation"],[aria-label*="pagination" i],[class*="pagination" i],[class*="pager" i],[class*="rows-per-page" i],[class*="rowsPerPage" i]').forEach(element=>element.remove());
            }
          },
          foreignObjectRendering:true,
          scale:1,useCORS:true,backgroundColor:"#ffffff",logging:false,
          scrollX:0,scrollY:0,windowWidth:Math.max(window.innerWidth,pageWidth),
          x:billReport?8:0,width:billReport?pageWidth-16:pageWidth,
          height:Math.ceil(page.getBoundingClientRect().height)
        });
        if(canvas.width===0||canvas.height===0)throw new Error("PDF page canvas is empty");
        if(pdfCancelRef.current){canvas.width=0;canvas.height=0;page.remove();break;}
        const img=canvas.toDataURL("image/jpeg",0.82);
        const margin=invoiceLayout?0:6,availableWidth=paperWidth-2*margin,availableHeight=paperHeight-2*margin;
        const ratio=Math.min(availableWidth/canvas.width,availableHeight/canvas.height);
        const renderedWidth=canvas.width*ratio,renderedHeight=canvas.height*ratio;
        if(index>0)pdf.addPage(paper,orientation);
        pdf.addImage(img,"JPEG",(paperWidth-renderedWidth)/2,margin,renderedWidth,renderedHeight);
        // Release each page and backing canvas before continuing.
        canvas.width=0;canvas.height=0;
        page.remove();
        setPdfProgress({current:index+1,total:pages});
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(!pdfCancelRef.current)pdf.save(`report-${reportType}-${today()}.pdf`);
    }catch(error){console.error("PDF export failed",error);window.alert("خروجی PDF ساخته نشد. لطفاً دوباره تلاش کنید.")}
    finally{sheet.remove();document.documentElement.style.overflow=originalOverflow;pdfCancelRef.current=false;setPdfProgress(null)}

  };
  const exportCsv=()=>{const{headers,rows:exportRows}=getExportData(),lines=[headers,...exportRows],blob=new Blob(["\ufeff"+lines.map(line=>line.map(v=>`"${String(typeof v === "number" ? Number(v.toFixed(2)) : v ?? "").replaceAll('"','""')}"`).join(",")).join("\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`report-${reportType}-${today()}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
  const saveSettings=()=>localStorage.setItem("reports-builder-settings",JSON.stringify({reportType,basis,basisValue,preset,from,to,measure,trade,showBatchNumbers}));
  return <div className="reports-page" dir="rtl">
    {pdfProgress!==null&&createPortal(<div role="status" aria-live="polite" style={{position:"fixed",inset:0,zIndex:2147483647,display:"flex",alignItems:"center",justifyContent:"center",background:"rgba(9,22,29,.94)",direction:"rtl",padding:20}}>
      <div style={{background:"#fff",color:"#18372f",borderRadius:16,padding:26,width:"min(420px,100%)",boxShadow:"0 12px 50px rgba(0,0,0,.2)",textAlign:"center"}}>
        <h3 style={{margin:"0 0 12px"}}>ساخت PDF راپور</h3>
        <p style={{margin:"0 0 18px"}}>صفحه {pdfProgress.current} از {pdfProgress.total} آماده شده است. لطفاً منتظر بمانید.</p>
        <div style={{height:10,background:"#e3eae7",borderRadius:12,overflow:"hidden",marginBottom:18}}><div style={{height:"100%",background:"#08664f",width:`${Math.round(pdfProgress.current/pdfProgress.total*100)}%`,transition:"width .2s"}}/></div>
        <button type="button" onClick={()=>{pdfCancelRef.current=true}} disabled={pdfCancelRef.current} style={{padding:"9px 20px",borderRadius:8,border:"1px solid #bdc9c5",background:"#f5f7f6",cursor:"pointer"}}>لغو ساخت PDF</button>
      </div>
    </div>,document.body)}
    <section className="report-builder no-print"><header><div><FileBarChart size={23}/><h1>گزارشات</h1></div><button className="exchange-button" onClick={()=>navigate("/settings")}><Settings2 size={16}/> نرخ تبادله</button></header>
      <div className="report-period"><div className="period-unit"><label><input type="radio" name="unit" defaultChecked/>روز</label><label><input type="radio" name="unit"/>ماه</label><label><input type="radio" name="unit"/>سال</label></div>
        <div className="date-grid"><span>شمسی</span><label>از<ShamsiDateInput value={from} onChange={e=>{setFrom(e.target.value);setPreset("custom")}}/></label><label>الی<ShamsiDateInput value={to} onChange={e=>{setTo(e.target.value);setPreset("custom")}}/></label></div>
        <div className="date-grid">
          <span>میلادی</span>
          <label>از<input aria-label="از تاریخ میلادی" type="date" lang="en" dir="ltr" value={from} onChange={e=>{setFrom(e.target.value);setPreset("custom")}}/></label>
          <label>الی<input aria-label="الی تاریخ میلادی" type="date" lang="en" dir="ltr" value={to} onChange={e=>{setTo(e.target.value);setPreset("custom")}}/></label>
        </div>
        <div className="preset-row">{[["all","همه"],["today","امروز"],["yesterday","دیروز"],["week","هفته جاری"],["lastWeek","هفته گذشته"],["month","ماه جاری"],["lastMonth","ماه گذشته"],["custom","سفارشی"]].map(([k,l])=><button key={k} className={preset===k?"active":""} onClick={()=>applyPreset(k)}>{l}</button>)}</div></div>
      <div className="report-options"><div className="radio-row"><span>نوع فروش:</span>{[["all","همه"],["wholesale","عمده"],["retail","پرچون"]].map(([k,l])=><label key={k}><input type="radio" name="trade" checked={trade===k} onChange={()=>setTrade(k)}/>{l}</label>)}</div>
        <label>راپور<select value={reportType} onChange={e=>setReportType(e.target.value)}>{reportTypes.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
        <label>به اساس<select value={basis} onChange={e=>{setBasis(e.target.value);setBasisValue("")}}>{(bases[reportType]||[]).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
        <label>انتخاب<div className="search-select"><Search size={15}/><select value={basisValue} onChange={e=>setBasisValue(e.target.value)}><option value="">همه</option>{basisOptions.map(v=><option key={v}>{v}</option>)}</select></div></label>
        <div className="radio-row"><span>نمایش:</span>{[["amount","مبلغ"],["quantity","تعداد"],["both","هر دو"]].map(([k,l])=><label key={k}><input type="radio" name="measure" checked={measure===k} onChange={()=>setMeasure(k)}/>{l}</label>)}</div>
        {reportType === "sales" && <div className="radio-row report-batch-options" role="group" aria-label="نمایش بچ نمبر">
          <label><input type="radio" name="sale-batch-display" checked={showBatchNumbers} onChange={() => setShowBatchNumbers(true)} />بچ نمبر</label>
          <label><input type="radio" name="sale-batch-display" checked={!showBatchNumbers} onChange={() => setShowBatchNumbers(false)} />بدون بچ نمبر</label>
        </div>}
        <div className="report-actions"><button onClick={()=>setShown(true)}><FileBarChart size={17}/> نمایش راپور</button><button className="secondary" onClick={saveSettings}><Save size={16}/> ذخیره تنظیمات</button><span>تعداد راپور: <b>{rows.length}</b></span></div></div>
    </section>
    {shown&&<section className={`report-sheet ${invoiceLayout ? "sales-invoice-sheet" : ""} ${reportType==="sales"?"report-sheet-sales":""} ${reportType==="purchases"?"report-sheet-purchases":""}`}>
      <div className="report-sheet-tools no-print"><button onClick={downloadPdf} disabled={pdfProgress!==null}><Printer size={16}/> {pdfProgress ? `PDF ${pdfProgress.current}/${pdfProgress.total}` : "PDF"}</button><button onClick={exportExcel}><FileSpreadsheet size={16}/> Excel</button><button onClick={exportCsv}><Download size={16}/> CSV</button><label className="report-search-box"><Search size={15}/><input value={reportSearch} onChange={e=>setReportSearch(e.target.value)} placeholder="جستجو در راپور..." aria-label="جستجو در راپور"/></label></div>
      {invoiceLayout && <div className="sales-invoice-print-only" ref={invoicePrintRef}><SalesInvoiceReport rows={filteredRows} sales={sales} customers={customers} company={invoiceSettings[0] || {}} /></div>}
      {companyFormat ? <>{companyGroups.length ? companyGroups.map(g=><div className="report-bill-preview" key={JSON.stringify([g.company,g.currency])}><h2>{g.title}</h2><table><thead><tr>{["#","اسم ادویه","مقدار","نرخ","مبلغ",...(showBatchNumbers ? ["بچ نمبر"] : [])].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{g.rows.map(r=><tr key={r[0]}>{r.map((v,i)=><td key={i} dir={i===1?"rtl":"ltr"}>{i===3||i===4?v.toFixed(2):v}</td>)}</tr>)}</tbody><tfoot><tr><th colSpan={4}>مبلغ مجموعی فروشات</th><td dir="ltr">{g.total.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</td>{showBatchNumbers && <td />}</tr></tfoot></table></div>) : <p>برای این فیلتر ریکاردی یافت نشد.</p>}</> : billReport ? <div className="report-bill-preview">
        <h2>{billReport.title}</h2>
        <p>{billReport.subtitle}</p>
        <table>
          <colgroup>{billReport.widths.map((width) => <col key={width} style={{width:`${width}%`}} />)}</colgroup>
          <thead><tr>{billReport.headers.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{billReport.rows.length ? billReport.rows.map(([number, name, quantity, rate, amount]) =>
            <tr key={number}><td>{number}</td><td>{name}</td><td>{quantity}</td><td>{rate}</td><td>{amount}</td></tr>
          ) : <tr><td colSpan={5}>برای این فیلتر ریکاردی یافت نشد.</td></tr>}</tbody>
          {billReport.summaries.length > 0 && <tfoot>{billReport.summaries.map(([label, amount]) =>
            <tr key={amount}><th colSpan={4} scope="row">{label}</th><td dir="ltr">{amount}</td></tr>
          )}</tfoot>}
        </table>
      </div> : <>
      <header>
        {reportType==="sales" ? <div className="report-sales-title"><h2>راپور فروشات</h2><p>{reportSubtitle}</p></div> : reportType==="purchases" ? <div className="report-purchases-title"><h2>راپور خریداری</h2><p>{reportSubtitle}</p></div> : <div><h2>{reportTypes.find(([k])=>k===reportType)?.[1]}</h2><p>{preset==="all"?"تمام دوره‌ها":`${formatAfghanDate(from)} تا ${formatAfghanDate(to)}`} · {basisValue||"همه"}</p></div>}
        <div className="report-number">تعداد: {rows.length}</div>
      </header>
      <div className="report-table-wrap">
        {reportType === "sales" ? <table className="report-sales-table">
          <thead><tr>{saleColumns.map(([label, english]) => <th key={english}>{label}<br/><small>({english})</small></th>)}</tr></thead>
          <tbody>{rows.length ? rows.map(row => <tr key={row.id}>
            {saleColumns.map(([, english, , value, kind]) => <td key={english} className={kind ? "report-sales-" + kind : undefined} dir={kind === "date" || kind === "batch" ? "ltr" : undefined}>
              {kind === "number" ? money(value(row)) : value(row)}
            </td>)}
          </tr>) : <tr><td colSpan={saleColumns.length} className="empty-report">برای این فیلتر ریکاردی یافت نشد.</td></tr>}</tbody>
        </table> : reportType==="purchases" ? <table className="report-purchases-table"><thead><tr><th>اسعار<br/><small>(Cur)</small></th><th>کمپنی<br/><small>(Co.Name)</small></th><th>{byBillNumber?"بل نمبر":"کارت نمبر"}<br/><small>{byBillNumber?"(Bill No)":"(Card No)"}</small></th><th>تاریخ-ش<br/><small>(Date-S)</small></th><th>تاریخ میلادی<br/><small>(Date-G)</small></th><th>نام حساب<br/><small>(Account Name)</small></th><th>نام جنس دری<br/><small>(Product Name1)</small></th><th>نام جنس انگلیسی<br/><small>(Product Name2)</small></th><th>نرخ خرید<br/><small>(Unit Cost)</small></th><th>مقدار<br/><small>(Qty)</small></th><th>جمله قیمت<br/><small>(Total Cost)</small></th><th>تاریخ انقضاء<br/><small>(Expiry Date)</small></th></tr></thead><tbody>{rows.length?rows.map((x)=><tr key={x.id}><td>{x.purchaseCurrency}</td><td>{x.purchaseCompany}</td><td>{byBillNumber?reportBillNumber(x):x.cardNumber}</td><td dir="ltr">{x.dateS}</td><td dir="ltr">{x.dateM||"-"}</td><td>{x.accountName}</td><td>{x.productNameDari}</td><td>{x.productNameEnglish}</td><td className="number-cell">{money(x.unitCost)}</td><td className="number-cell">{money(x.quantity)}</td><td className="number-cell">{money(x.totalCost)}</td><td dir="ltr">{x.expiryDate}</td></tr>):<tr><td colSpan={reportType === "sales" ? 13 : 12} className="empty-report">برای این فیلتر ریکاردی یافت نشد.</td></tr>}</tbody></table> : <table><thead><tr><th>#</th><th>تاریخ شمسی</th><th>تاریخ میلادی</th><th>مرجع</th><th>نوع</th><th>شخص / حساب</th><th>محصول</th>{measure!=="amount"&&<th>تعداد</th>}{measure!=="quantity"&&<><th>مبلغ</th><th>واحد پول</th></>}</tr></thead><tbody>{rows.length?rows.map((x,i)=><tr key={x.id}><td>{i+1}</td><td>{formatAfghanDate(x.date)||x.date||"-"}</td><td dir="ltr">{x.date||"-"}</td><td>{x.reference}</td><td>{x.source}</td><td>{x.party}</td><td>{x.product||"-"}</td>{measure!=="amount"&&<td>{money(x.quantity)}</td>}{measure!=="quantity"&&<><td>{money(x.amount)}</td><td>{x.currency}</td></>}</tr>):<tr><td colSpan={measure==="amount"?9:measure==="quantity"?8:10} className="empty-report">برای این فیلتر ریکاردی یافت نشد.</td></tr>}</tbody></table>}
      </div>
      {reportType==="sales" ? <footer><div><span>مجموع جمله قیمت</span><strong>{money(rows.reduce((sum,item)=>sum+n(item.totalPrice),0))} AFN</strong></div><div><span>مجموع فروش ناخالص</span><strong>{money(rows.reduce((sum,item)=>sum+n(item.grossSale),0))} AFN</strong></div><div><span>مجموع تخفیف</span><strong>{money(rows.reduce((sum,item)=>sum+n(item.discountAmount),0))} AFN</strong></div></footer> : reportType==="purchases" ? <footer><div><span>مجموع جمله قیمت</span><strong>{money(rows.reduce((sum,item)=>sum+n(item.totalCost),0))}</strong></div><div><span>مجموع مقدار</span><strong>{money(rows.reduce((sum,item)=>sum+n(item.quantity),0))}</strong></div></footer> : measure!=="quantity"&&<footer>{Object.entries(totals).map(([currency,value])=><div key={currency}><span>مجموع {currency}</span><strong>{money(value)} {currency}</strong></div>)}</footer>}
      </>}
    </section>}
  </div>;
}
