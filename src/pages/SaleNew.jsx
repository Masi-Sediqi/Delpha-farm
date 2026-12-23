import DecimalInput from "../components/DecimalInput";
import { exchangeRate } from "../utils/exchangeRates";
import { useEntryNavigationLock } from "../hooks/useEntryNavigationLock";
import PartySearchSelect from "../components/PartySearchSelect";
import { confirmAction } from "../utils/confirmDialog";
import { assessSaleLoss, capturePurchaseComparisonRates, correctLossPrice } from "../utils/saleLossWarning";
import { productPurchaseCostSnapshot, salePurchaseCostSnapshot } from "../utils/salePurchaseCost";
import { assignSaleLineBatches } from "../utils/saleLineBatches";
import { productPricePerPiece, pieceLineAmount } from "../utils/piecePricing";
import { accountCurrency, partyAccountRows } from "../utils/partyAccounts";
import { saveSaleRecord } from "../utils/browserStorage";
import CustomersRegistry from "./CustomersRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Image as ImageIcon,
  Info,
  PackageSearch,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserRound,
  WalletCards,
} from "lucide-react";
import ShamsiDateInput from "../components/ShamsiDateInput";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { notify } from "../utils/notify";
import { groupNameById, countryNameById } from "../utils/productMasterData";
import {
  allocateProductBatchesFEFO,
  getProductStock,
  legacyProductStock,
  replaceReferenceMovements,
  stockMovementId,
} from "../utils/stock";
import "./PurchaseNew.css";
import "./SaleNew.css";
import "./PurchaseSalesPickerFix.css";
import "./SaleWholesaleLayout.css";

const languageKey = "afghan-power-language";
const currencies = ["AFN", "USD", "EUR", "INR"];
const num = (value) => Math.max(Number(value || 0), 0);
const positiveUnitCount = (value) => Math.max(Number(value || 1) || 1, 1);
const today = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

// New sequential sale bills use exactly six digits. Legacy timestamp-based
// numbers (for example SAL-65663702) are intentionally ignored.
const nextSaleBillNumber = (rows = []) => {
  const maxSequence = (Array.isArray(rows) ? rows : []).reduce((max, row) => {
    const value = String(row?.systemBillNumber || row?.systemBillNo || row?.invoiceNumber || row?.billNumber || row?.billNo || "").trim();
    const match = /^SAL-(\d{6})$/.exec(value);
    if (!match) return max;
    return Math.max(max, Number(match[1]) || 0);
  }, 0);

  return `SAL-${String(maxSequence + 1).padStart(6, "0")}`;
};

const text = {
  en: {
    title: "New Sale",
    editTitle: "Edit Sale",
    subtitle: "Create a sale invoice and issue medicines from stock",
    editSubtitle: "Update the previously registered sale without creating a new record.",
    back: "Back to sales",
    customer: "Customer",
    selectCustomer: "Select customer",
    quickCustomer: "Add customer",
    customerName: "Customer name",
    customerPlaceholder: "Enter customer name",
    customerInfo: "Customer information",
    customerBalance: "Current customer balance",
    customerOwes: "Customer owes",
    customerCredit: "Customer credit",
    customerAdvance: "Customer advance / credit",
    customerInfoEmpty: "Select a customer to view information.",
    phone: "Phone",
    company: "Company / Business",
    address: "Address",
    openingBalance: "Opening balance",
    add: "Add",
    cancel: "Cancel",
    currency: "Currency",
    billNumber: "Bill number",
    systemBillNumber: "System bill number",
    date: "Sale date (Solar Hijri)",
    billNotes: "Invoice notes",
    paymentStatus: "Payment status",
    paidFull: "Fully paid",
    debt: "Credit / Debt",
    paidAmount: "Amount paid now",
    searchPlaceholder: "Search medicine by name, group or company...",
    searchHint: "Click the search field and choose a medicine",
    results: "Search results",
    invoiceItems: "Sale items",
    emptyTitle: "No medicine added yet",
    emptyText: "Search above and select medicines to add them to this sale.",
    qty: "Quantity by main unit",
    actualQty: "Quantity by piece",
    salePrice: "Sale price / piece",
    purchasePrice: "Purchase price",
    cartonSize: "Carton / unit size",
    costPrice: "Cost price",
    manufacturer: "Manufacturer",
    expiryDate: "Expiry date",
    addMedicine: "Add",
    total: "Total",
    discount: "Discount (%)",
    totalBeforeDiscount: "Total before discount",
    totalDiscount: "Total discount",
    invalidDiscount: "Discount must be between 0% and 100%.",
    stock: "Current stock",
    unit: "Unit",
    remove: "Remove",
    subtotal: "Subtotal",
    grandTotal: "Grand total",
    paid: "Paid",
    remaining: "Remaining / Debt",
    save: "Save Sale",
    update: "Update Sale",
    requiredCustomer: "Please select a customer.",
    requiredItems: "Please add at least one medicine.",
    duplicateProduct: "This product has already been selected.",
    invalidPaid: "Paid amount cannot be greater than the payable total.",
    positivePrice: "The price must be greater than zero.",
    insufficientStock: "Insufficient stock for",
    outOfStock: "Out of stock",
    maxStock: "Maximum available stock",
    customerSaved: "Customer added successfully.",
    saved: "Sale saved successfully.",
    saleConflict: "The sale was not saved. Sales or stock records changed. Wait a few seconds, then try saving again.",
    updated: "Sale updated successfully.",
    notFound: "Sale record not found.",
    nameRequired: "Enter customer name.",
    exchangeRate: "Exchange rate",
    missingExchangeRate: "Set the exchange rate in Settings before selling this product:",
  },
  fa: {
    title: "فروش جدید",
    editTitle: "ایدیت فروش",
    subtitle: "ایجاد بل فروش و کسر دواها از موجودی",
    editSubtitle: "معلومات فروش ثبت‌شده را ویرایش کنید؛ ریکارد جدید ساخته نمی‌شود.",
    back: "برگشت به فروشات",
    customer: "مشتری",
    selectCustomer: "مشتری را انتخاب کنید",
    quickCustomer: "افزودن مشتری",
    customerName: "نام مشتری",
    customerPlaceholder: "نام مشتری را وارد کنید",
    customerInfo: "معلومات مشتری",
    customerBalance: "بیلانس فعلی حساب مشتری",
    customerOwes: "قرضداری مشتری",
    customerCredit: "بستانکاری مشتری",
    customerAdvance: "بستانکاری مشتری از این فروش",
    customerInfoEmpty: "برای دیدن معلومات، مشتری را انتخاب کنید.",
    phone: "شماره تماس",
    company: "نام شرکت / تجارت",
    address: "آدرس",
    openingBalance: "بیلانس افتتاحیه",
    add: "اضافه",
    cancel: "لغو",
    currency: "واحد پول",
    billNumber: "بل نمبر",
    systemBillNumber: "بل نمبر سیستم",
    date: "تاریخ فروش (شمسی)",
    billNotes: "ملاحظات بل",
    paymentStatus: "وضعیت پرداخت",
    paidFull: "مکمل پرداخت",
    debt: "قرض",
    paidAmount: "مقدار پرداخت فعلی",
    searchPlaceholder: "جستجوی دوا با نام، گروپ یا کمپنی...",
    searchHint: "در جستجو کلیک کنید و دوا را انتخاب نمایید",
    results: "نتایج جستجو",
    invoiceItems: "اقلام فروش",
    emptyTitle: "هنوز دوایی اضافه نشده",
    emptyText: "از جستجوی بالا چندین دوا را پیدا کرده و به این فروش اضافه کنید.",
    qty: "مقدار به واحد اصلی",
    actualQty: "مقدار به دانه",
    salePrice: "قیمت فروش فی دانه",
    purchasePrice: "قیمت خرید",
    cartonSize: "سایز کارتن / واحد",
    costPrice: "قیمت تمام شد",
    manufacturer: "کمپنی سازنده",
    expiryDate: "تاریخ انقضا",
    addMedicine: "اضافه",
    total: "جمله",
    discount: "تخفیف (%)",
    totalBeforeDiscount: "مجموع قبل از تخفیف",
    totalDiscount: "مجموع تخفیف",
    invalidDiscount: "فیصدی تخفیف باید بین ۰ تا ۱۰۰ باشد.",
    stock: "موجودی فعلی",
    unit: "واحد",
    remove: "حذف",
    subtotal: "جمع اقلام",
    grandTotal: "مجموع نهایی",
    paid: "پرداخت",
    remaining: "باقی / طلب",
    save: "ذخیره فروش",
    update: "ذخیره تغییرات",
    requiredCustomer: "لطفاً مشتری را انتخاب کنید.",
    requiredItems: "حداقل یک دوا را اضافه کنید.",
    duplicateProduct: "این جنس تکراری انتخاب شده است.",
    invalidPaid: "مقدار پرداخت نمی‌تواند بیشتر از مجموع نهایی باشد.",
    positivePrice: "نرخ باید بیشتر از صفر باشد.",
    insufficientStock: "موجودی کافی نیست برای",
    outOfStock: "موجودی تمام شده",
    maxStock: "حداکثر موجودی قابل فروش",
    customerSaved: "مشتری با موفقیت اضافه شد.",
    saved: "فروش با موفقیت ذخیره شد.",
    saleConflict: "بل ذخیره نشد. اطلاعات فروشات یا موجودی گدام تغییر کرده است. چند ثانیه صبر کنید و دوباره ذخیره کنید.",
    updated: "فروش با موفقیت ویرایش شد.",
    notFound: "ریکارد فروش پیدا نشد.",
    nameRequired: "نام مشتری را وارد کنید.",
    exchangeRate: "نرخ تبادله",
    missingExchangeRate: "پیش از فروش این محصول، نرخ اسعار را در تنظیمات وارد کنید:",
  },
  ps: {
    title: "نوی خرڅلاو",
    editTitle: "د خرڅلاو سمون",
    subtitle: "د خرڅلاو بل جوړ کړئ او درمل له موجودۍ څخه وباسئ",
    editSubtitle: "مخکې ثبت شوی خرڅلاو سم کړئ؛ نوی ریکارډ نه جوړېږي.",
    back: "خرڅلاو ته بېرته",
    customer: "پېرودونکی",
    selectCustomer: "پېرودونکی وټاکئ",
    quickCustomer: "پېرودونکی اضافه کړئ",
    customerName: "د پېرودونکي نوم",
    customerPlaceholder: "د پېرودونکي نوم ولیکئ",
    customerInfo: "د پېرودونکي معلومات",
    customerBalance: "د پېرودونکي اوسنی بیلانس",
    customerOwes: "د پېرودونکي پور",
    customerCredit: "د پېرودونکي اعتبار",
    customerAdvance: "د دې خرڅلاو له مخې د پېرودونکي اضافه تادیه",
    customerInfoEmpty: "د معلوماتو لپاره پېرودونکی وټاکئ.",
    phone: "د اړیکې شمېره",
    company: "د شرکت / سوداګرۍ نوم",
    address: "پته",
    openingBalance: "افتتاحي بیلانس",
    add: "اضافه",
    cancel: "لغوه",
    currency: "اسعار",
    billNumber: "بل نمبر",
    systemBillNumber: "د سیستم بل نمبر",
    date: "د خرڅلاو نېټه (لمریز)",
    billNotes: "د بل یادښتونه",
    paymentStatus: "د ورکړې حالت",
    paidFull: "بشپړ ورکړل شوی",
    debt: "پور",
    paidAmount: "اوس ورکړل شوی مبلغ",
    searchPlaceholder: "درمل د نوم، ګروپ یا کمپنۍ له مخې ولټوئ...",
    searchHint: "د لټون په ساحه کلیک او درمل وټاکئ",
    results: "د لټون پایلې",
    invoiceItems: "د خرڅلاو توکي",
    emptyTitle: "تر اوسه درمل نه دي اضافه شوي",
    emptyText: "له پورته لټون څخه څو درمل پیدا او دې خرڅلاو ته یې اضافه کړئ.",
    qty: "په اصلي واحد مقدار",
    actualQty: "په دانه مقدار",
    salePrice: "د هرې دانې د پلور بیه",
    purchasePrice: "د پېرود بیه",
    cartonSize: "د کارتن / واحد سایز",
    costPrice: "تمام شوی قیمت",
    manufacturer: "جوړوونکې کمپنی",
    expiryDate: "د ختمېدو نېټه",
    addMedicine: "اضافه",
    total: "ټول",
    discount: "تخفیف (%)",
    totalBeforeDiscount: "له تخفیف مخکې مجموع",
    totalDiscount: "ټول تخفیف",
    invalidDiscount: "د تخفیف سلنه باید له ۰ تر ۱۰۰ پورې وي.",
    stock: "اوسنی موجودي",
    unit: "واحد",
    remove: "حذف",
    subtotal: "د توکو مجموعه",
    grandTotal: "وروستی مجموع",
    paid: "ورکړه",
    remaining: "پاتې / پور",
    save: "خرڅلاو ذخیره کړئ",
    update: "بدلونونه ذخیره کړئ",
    requiredCustomer: "مهرباني وکړئ پېرودونکی وټاکئ.",
    requiredItems: "لږ تر لږه یو درمل اضافه کړئ.",
    duplicateProduct: "دا جنس بیا ټاکل شوی دی.",
    invalidPaid: "ورکړل شوی مبلغ له وروستي مجموع څخه زیات نه شي کېدای.",
    positivePrice: "بیه باید له صفر څخه لوړه وي.",
    insufficientStock: "کافي موجودي نشته د",
    outOfStock: "موجودي ختمه ده",
    maxStock: "د پلور اعظمي موجودي",
    customerSaved: "پېرودونکی په بریالیتوب اضافه شو.",
    saved: "خرڅلاو په بریالیتوب ذخیره شو.",
    saleConflict: "بل خوندي نه شو. د خرڅلاو یا ګدام معلومات بدل شوي دي. څو ثانیې صبر وکړئ او بیا یې خوندي کړئ.",
    updated: "خرڅلاو په بریالیتوب سم شو.",
    notFound: "د خرڅلاو ریکارډ ونه موندل شو.",
    nameRequired: "د پېرودونکي نوم ولیکئ.",
    exchangeRate: "د تبادلې نرخ",
    missingExchangeRate: "د دې محصول له پلور مخکې په تنظیماتو کې د اسعارو نرخ ولیکئ:",
  },
};

function SaleNew({ currentUser }) {
  const navigate = useNavigate();
  const { saleId } = useParams();
  const isEditMode = Boolean(saleId);
  const [language, setLanguage] = useState(() => localStorage.getItem(languageKey) || "en");
  const [sales, , reloadSales] = useJsonCollection("salesRegister");
  const [customers] = useJsonCollection("customerRegistry");
  const [saleReturns] = useJsonCollection("saleReturns");
  const [customerPayments] = useJsonCollection("customerPayments");
  const [partyCashTransactions] = useJsonCollection("partyCashTransactions");
  const [products] = useJsonCollection("products");
  const [productGroups] = useJsonCollection("productGroups");
  const [productCountries] = useJsonCollection("countries");
  const [stockMovements, , reloadStockMovements] = useJsonCollection("stockMovements");
  const [settings] = useJsonCollection("settings");

  const [customerId, setCustomerId] = useState("");
  const [customerInfoOpen, setCustomerInfoOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [currency, setCurrency] = useState("AFN");
  const [billNumber, setBillNumber] = useState("");
  const [systemBillNumber, setSystemBillNumber] = useState("");
  const [saleDate, setSaleDate] = useState(today());
  const [billNotes, setBillNotes] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("paid");
  const [paidAmount, setPaidAmount] = useState("");
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [items, setItems] = useState([]);
  const releaseNavigationLock = useEntryNavigationLock(items.length > 0);
  const [editInitialized, setEditInitialized] = useState(false);
  const searchInputRef = useRef(null);
  const approvedLosses = useRef(new Set());
  const saleSaveInProgress = useRef(false);
  const [savingSale, setSavingSale] = useState(false);
  const [submittingSale, setSubmittingSale] = useState(false);
  const pendingLossWarning = useRef(null);
  const resultButtonRefs = useRef(new Map());
  const customerSelectRef = useRef(null);
  const salePriceInputRefs = useRef(new Map());
  const packageQuantityInputRefs = useRef(new Map());
  const pendingQuantityLine = useRef(null);

  const t = text[language] || text.en;
  const direction = language === "en" ? "ltr" : "rtl";
  const exchangeRates = settings?.[0]?.exchangeRates || {};
  const normalizeCurrency = (value) => {
    const code = String(value || "AFN").trim().toUpperCase();
    return code === "PKR" ? "INR" : code;
  };
  const formatAmount = (value) => (Number(value || 0) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const currencyRate = (from, to) => exchangeRate(exchangeRates, from, to);
  const convertCurrency = (amount, from, to) => num(amount) * currencyRate(from, to);
  const selectedCustomer = useMemo(
    () => customers.find((row) => String(row.id) === String(customerId)) || null,
    [customers, customerId]
  );
  const customerBalances = useMemo(() => selectedCustomer ? partyAccountRows({
    type: "customer",
    parties: [selectedCustomer],
    invoices: sales,
    returns: saleReturns,
    payments: customerPayments,
    journal: partyCashTransactions,
  }) : [], [selectedCustomer, sales, saleReturns, customerPayments, partyCashTransactions]);

  useEffect(() => {
    const sync = () => setLanguage(localStorage.getItem(languageKey) || "en");
    window.addEventListener("app-language-updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("app-language-updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (!customerId) setCustomerInfoOpen(false);
  }, [customerId]);

  // Generate the next system bill number only for a new sale.
  useEffect(() => {
    if (isEditMode) return;
    setSystemBillNumber(nextSaleBillNumber(sales));
  }, [isEditMode, sales]);

  const normalizeSearchText = (value) => String(value || "")
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ۀ/g, "ه")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();

  const productDisplayName = (product) => product?.productName || product?.name || product?.title || product?.medicineName || "—";
  const unitLabels = {
    en: { carton: "Carton", box: "Box", pack: "Pack", bottle: "Bottle", strip: "Strip", piece: "Piece", dozen: "Dozen", tube: "Tube", sachet: "Sachet" },
    fa: { carton: "کارتن", box: "بکس", pack: "بسته", bottle: "بوتل", strip: "ورق", piece: "دانه", dozen: "درجن", tube: "تیوب", sachet: "پاکت" },
    ps: { carton: "کارتن", box: "بکس", pack: "بسته", bottle: "بوتل", strip: "پټه", piece: "دانه", dozen: "درجن", tube: "ټیوب", sachet: "پاکټ" },
  };
  const unitLabel = (unit) => unitLabels[language]?.[String(unit || "piece").toLowerCase()] || unit || "—";
  const productPiecesPerUnit = (product) => positiveUnitCount(
    product?.piecesPerUnit ?? product?.unitsPerUnit ?? product?.quantityPerUnit ?? product?.piecesPerBox ?? product?.cartonSize ?? 1
  );
  const editingSale = isEditMode ? sales.find((row) => String(row.id) === String(saleId)) : null;
  const effectiveStockMovements = useMemo(
    () => (isEditMode && editingSale ? replaceReferenceMovements(stockMovements, "sale", editingSale.id, []) : stockMovements),
    [isEditMode, editingSale, stockMovements]
  );
  const pieceStockMovements = useMemo(
    () => effectiveStockMovements.map((movement) => {
      const isLegacyOpening = movement.referenceType === "opening"
        && movement.stockUnit !== "piece"
        && movement.quantityUnit !== "piece";
      if (!isLegacyOpening) return movement;
      const product = products.find((row) => String(row.id) === String(movement.productId));
      const multiplier = productPiecesPerUnit(product);
      return {
        ...movement,
        quantityIn: num(movement.quantityIn) * multiplier,
        quantityOut: num(movement.quantityOut) * multiplier,
      };
    }),
    [effectiveStockMovements, products]
  );
  const getStock = useCallback(
    (product) => {
      const productId = String(product?.id || "");
      const movements = pieceStockMovements.filter((movement) => String(movement.productId) === productId);
      const unitsPerUnit = productPiecesPerUnit(product);
      if (!movements.length) {
        const fallback = product?.totalPieceQuantity !== undefined && product?.totalPieceQuantity !== null && product?.totalPieceQuantity !== ""
          ? num(product.totalPieceQuantity)
          : num(legacyProductStock(product)) * unitsPerUnit;
        return fallback;
      }
      return Math.max(getProductStock(pieceStockMovements, productId, 0), 0);
    },
    [pieceStockMovements]
  );

  useEffect(() => {
    if (!isEditMode || editInitialized || !editingSale) return;
    setCustomerId(editingSale.customerId || "");
    setCurrency(editingSale.currency || "AFN");
    setBillNumber(editingSale.billNumber || editingSale.billNo || "");
    setSystemBillNumber(
      editingSale.systemBillNumber
      || editingSale.systemBillNo
      || editingSale.invoiceNumber
      || nextSaleBillNumber(sales)
    );
    setSaleDate(editingSale.saleDate || today());
    setBillNotes(editingSale.notes || "");
    const savedStatus = editingSale.paymentStatus;
    const debt = savedStatus === "paid" || savedStatus === "debt"
      ? savedStatus === "debt"
      : editingSale.paymentMode === "installment"
        || (editingSale.paymentMode !== "cash" && num(editingSale.remainingAmount) > 0);
    const savedPaidAmount = editingSale.paidAmount ?? (
      editingSale.remainingAmount != null
        ? Math.max(num(editingSale.totalAmount) - num(editingSale.remainingAmount) - num(editingSale.creditApplied), 0)
        : (debt ? 0 : num(editingSale.totalAmount))
    );
    setPaymentStatus(debt ? "debt" : "paid");
    setPaidAmount(String(savedPaidAmount));
    setItems((editingSale.items || []).map((item, itemIndex) => {
      const product = products.find((row) => String(row.id) === String(item.productId));
      const unitsPerUnit = positiveUnitCount(item.unitsPerUnit ?? productPiecesPerUnit(product));
      const pieceQuantity = num(item.quantity);
      const purchaseCost = salePurchaseCostSnapshot(item, editingSale.currency, product);
      return {
        lineId: item.lineId || `sale-line-${editingSale.id || "edit"}-${itemIndex}-${item.productId}`,
        saleBatchNumber: item.saleBatchNumber,
        productId: item.productId,
        productName: item.productName || productDisplayName(product),
        group: item.group || groupNameById(productGroups, product?.groupId, product?.group || ""),
        unit: item.unit || product?.unit || "piece",
        purchaseUnit: item.purchaseUnit || item.packageUnit || product?.productUnit || product?.purchaseUnit || product?.packageUnit || product?.unit || "piece",
        unitsPerUnit,
        packageQuantity: num(item.packageQuantity ?? item.purchaseQuantity) || (pieceQuantity / unitsPerUnit),
        quantity: pieceQuantity,
        // Legacy sale rows were already stored in the invoice currency.
        sourceCurrency: normalizeCurrency(item.sourceCurrency || editingSale.currency || product?.unit || "AFN"),
        ...purchaseCost,
        purchaseComparisonRates: item.purchaseComparisonRates || capturePurchaseComparisonRates(purchaseCost.purchaseCurrency, currencies, currencyRate),
        sourceSalePrice: num(item.sourceSalePrice ?? item.salePrice ?? productPricePerPiece(product, "salePrice")),
        exchangeRate: num(item.exchangeRate) || 1,
        cartonUnitsPerUnit: positiveUnitCount(item.cartonUnitsPerUnit ?? item.cartonSize ?? productPiecesPerUnit(product)),
        cartonSize: item.cartonSize ?? product?.cartonSize ?? unitsPerUnit,
        manufacturerName: item.manufacturerName || item.manufacturerCompany || product?.manufacturerName || product?.companyName || "",
        expiryDate: item.expiryDate || product?.expiryDate || "",
        salePrice: num(item.salePrice ?? productPricePerPiece(product, "salePrice")),
        priceUnit: "piece",
        discountAmount: num(item.discountAmount ?? item.discount),
        discountPercent: item.discountPercent ?? null,
        currentStock: product ? getStock(product) : num(item.quantity),
      };
    }));
    setEditInitialized(true);
  }, [isEditMode, editInitialized, editingSale, products, productGroups, effectiveStockMovements, getStock]);

  const results = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!searchFocused || !q) return [];

    const available = (Array.isArray(products) ? products : [])
      .filter((product) => product && product.status !== "inactive" && product.active !== false);

    const scored = available.map((product, originalIndex) => {
        const group = groupNameById(productGroups, product.groupId, product.group || "");
      const fields = [
          productDisplayName(product), group, product.companyName, product.company,
          product.manufacturerName, product.barcode, product.barcodeNumber,
          product.serial, product.serialNumber, product.sku,
      ].map(normalizeSearchText).filter(Boolean);
      const name = normalizeSearchText(productDisplayName(product));
      let score = 0;
      if (name === q) score = 100;
      else if (name.startsWith(q)) score = 80;
      else if (fields.some((value) => value.startsWith(q))) score = 60;
      else if (fields.some((value) => value.includes(q))) score = 40;
      return { product, score, originalIndex };
    });

    const matching = scored
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);
    const fallback = scored
      .filter((row) => row.score === 0)
      .sort((a, b) => a.originalIndex - b.originalIndex);

    return [...matching, ...fallback].slice(0, 20).map((row) => row.product);
  }, [products, productGroups, query, searchFocused, items]);

  useEffect(() => {
    setActiveResultIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    const active = document.querySelector(`.sale-inline-result[data-result-index="${activeResultIndex}"]`);
    active?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeResultIndex]);

  const addProduct = (product) => {
    const productKey = String(product.id);
    if (items.some((row) => String(row.productId) === productKey)) {
      notify(t.duplicateProduct, "warning");
    }

    const stock = getStock(product);
    if (stock <= 0) return;

    const sourceCurrency = normalizeCurrency(product.saleCurrency || product.unit || "AFN");
    const rate = currencyRate(sourceCurrency, currency);
    if (!rate) {
      notify(`${t.missingExchangeRate} ${sourceCurrency}`, "warning");
      return;
    }

    const unitsPerUnit = productPiecesPerUnit(product);
    const purchaseCost = productPurchaseCostSnapshot(product);
    const lineId = `sale-line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    setItems((current) => {
      const selectedQuantity = current
        .filter((row) => String(row.productId) === productKey)
        .reduce((sum, row) => sum + num(row.quantity), 0);
      const remainingStock = Math.max(stock - selectedQuantity, 0);

      if (remainingStock <= 0) return current;

      const pieceQuantityToAdd = Math.min(1, remainingStock);

      return [...current, {
        lineId,
        productId: product.id,
        productName: productDisplayName(product),
        group: groupNameById(productGroups, product.groupId, product.group || ""),
        unit: product.unit || "piece",
        purchaseUnit: "piece",
        priceUnit: "piece",
        cartonUnitsPerUnit: unitsPerUnit,
        unitsPerUnit: 1,
        packageQuantity: Number((pieceQuantityToAdd / positiveUnitCount(unitsPerUnit)).toFixed(4)),
        quantity: pieceQuantityToAdd,
        sourceCurrency,
        ...purchaseCost,
        purchaseComparisonRates: capturePurchaseComparisonRates(purchaseCost.purchaseCurrency, currencies, currencyRate),
        sourceSalePrice: productPricePerPiece(product, "salePrice"),
        exchangeRate: rate,
        cartonSize: product.cartonSize ?? unitsPerUnit,
        manufacturerName: product.manufacturerName || product.companyName || "",
        expiryDate: product.expiryDate || "",
        salePrice: convertCurrency(productPricePerPiece(product, "salePrice"), sourceCurrency, currency),
        discountAmount: 0,
        discountPercent: 0,
        currentStock: stock,
      }];
    });

    setQuery("");
    setSearchFocused(false);
    setActiveResultIndex(0);
    pendingQuantityLine.current = lineId;
    window.setTimeout(() => {
      const input = salePriceInputRefs.current.get(lineId);
      input?.focus();
      input?.select();
    }, 0);
  };

  const pieceCostDisplay = (row) => {
    const rate = currencyRate(row.purchaseCurrency, currency);
    return rate ? `${formatAmount(num(row.purchasePrice) * rate)} ${currency}` : `${formatAmount(row.purchasePrice)} ${row.purchaseCurrency}`;
  };

  const focusSearchResult = (index) => {
    if (!results.length) return;
    const nextIndex = (index + results.length) % results.length;
    setActiveResultIndex(nextIndex);
    resultButtonRefs.current.get(nextIndex)?.focus();
  };

  const moveSearchResult = (index, step) => {
    focusSearchResult(index + step);
  };

  const handleSearchKeyDown = (event) => {
    // Product selection is the end of the sale-item Tab cycle. Keep keyboard
    // focus in search until the next product is chosen with Enter or click.
    if (event.key === "Tab") {
      event.preventDefault();
      searchInputRef.current?.focus();
      return;
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
      event.preventDefault();
      // Keep focus in the search input so the user can continue typing.
      setActiveResultIndex((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
      return;
    }
    if (event.key === "Home" && results.length) {
      event.preventDefault();
      focusSearchResult(0);
      return;
    }
    if (event.key === "End" && results.length) {
      event.preventDefault();
      focusSearchResult(results.length - 1);
      return;
    }
    if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && results.length) {
      event.preventDefault();
      const visualStep = direction === "rtl"
        ? (event.key === "ArrowLeft" ? 1 : -1)
        : (event.key === "ArrowRight" ? 1 : -1);
      moveSearchResult(activeResultIndex, visualStep);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (results.length) addProduct(results[Math.min(activeResultIndex, results.length - 1)]);
      return;
    }
    if (event.key === "Escape") setSearchFocused(false);
  };

  const handleResultKeyDown = (event, product, index) => {
    if (event.key === "Tab") {
      event.preventDefault();
      searchInputRef.current?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveSearchResult(index, event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      focusSearchResult(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      focusSearchResult(results.length - 1);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const visualStep = direction === "rtl"
        ? (event.key === "ArrowLeft" ? 1 : -1)
        : (event.key === "ArrowRight" ? 1 : -1);
      moveSearchResult(index, visualStep);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      addProduct(product);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setSearchFocused(false);
      searchInputRef.current?.focus();
    }
  };

  const handleSearchAreaBlur = (event) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    window.setTimeout(() => setSearchFocused(false), 80);
  };

  const focusSaleSearch = () => {
    setQuery("");
    setSearchFocused(true);
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  const handleSaleRemoveKeyDown = (event, index) => {
    if (event.key === "Tab" && !event.shiftKey && index === items.length - 1) {
      event.preventDefault();
      focusSaleSearch();
    }
  };

  const availableStockForLine = (current, targetRow) => {
    const usedByOtherLines = current
      .filter((row) => String(row.productId) === String(targetRow.productId) && String(row.lineId) !== String(targetRow.lineId))
      .reduce((sum, row) => sum + num(row.quantity), 0);
    return Math.max(num(targetRow.currentStock) - usedByOtherLines, 0);
  };

  const updateItem = (lineId, key, value) => {
    setItems((current) => current.map((row) => {
      if (String(row.lineId) !== String(lineId)) return row;
      if (key === "quantity") {
        const raw = Number(value);
        if (!Number.isFinite(raw)) return { ...row, quantity: "" };
        const clamped = Math.min(Math.max(raw, 0), availableStockForLine(current, row));
        const nextGross = clamped * num(row.salePrice);
        return { ...row, quantity: clamped, discountAmount: Math.min(num(row.discountAmount), nextGross) };
      }
      if (key === "salePrice") {
        const price = Math.max(Number(value || 0), 0);
        const nextGross = num(row.quantity) * price;
        const reverseRate = currencyRate(currency, row.sourceCurrency || currency);
        return {
          ...row,
          salePrice: value,
          sourceSalePrice: reverseRate ? price * reverseRate : price,
          discountAmount: Math.min(num(row.discountAmount), nextGross),
        };
      }
      return { ...row, [key]: value };
    }));
  };

  const changeCurrency = (nextCurrency) => {
    const normalized = normalizeCurrency(nextCurrency);
    const missing = items.find((row) => !currencyRate(row.sourceCurrency || currency, normalized));
    if (missing) {
      notify(`${t.missingExchangeRate} ${normalizeCurrency(missing.sourceCurrency || currency)}`, "warning");
      return;
    }
    setItems((current) => current.map((row) => {
      const sourceCurrency = normalizeCurrency(row.sourceCurrency || currency);
      const rate = currencyRate(sourceCurrency, normalized);
      const salePrice = num(row.sourceSalePrice ?? row.salePrice) * rate;
      return {
        ...row,
        exchangeRate: rate,
        purchaseComparisonRates: { ...row.purchaseComparisonRates, [normalized]: row.purchaseComparisonRates?.[normalized] || currencyRate(row.purchaseCurrency, normalized) },
        salePrice,
        discountAmount: Math.min(num(row.discountAmount) * currencyRate(currency, normalized), num(row.quantity) * salePrice),
      };
    }));
    setCurrency(normalized);
  };

  const changeLineQuantityUnit = (lineId, nextUnit) => {
    setItems((current) => current.map((row) => {
      if (String(row.lineId) !== String(lineId)) return row;
      const product = products.find((candidate) => String(candidate.id) === String(row.productId));
      const cartonFactor = positiveUnitCount(row.cartonUnitsPerUnit || productPiecesPerUnit(product));
      const unitsPerUnit = nextUnit === "piece" ? 1 : cartonFactor;
      const pieces = num(row.quantity);
      return { ...row, purchaseUnit: nextUnit, cartonUnitsPerUnit: cartonFactor, unitsPerUnit,
        packageQuantity: Number((pieces / unitsPerUnit).toFixed(4)) };
    }));
  };

  const updatePackageQuantity = (lineId, value) => {
    setItems((current) => current.map((row) => {
      if (String(row.lineId) !== String(lineId)) return row;
      const unitsPerUnit = positiveUnitCount(row.cartonUnitsPerUnit || row.unitsPerUnit);
      const maxPieces = availableStockForLine(current, row);
      const maxPackages = maxPieces / unitsPerUnit;
      if (value === "") return { ...row, packageQuantity: "", quantity: "" };
      const raw = Number(value);
      if (!Number.isFinite(raw)) return { ...row, packageQuantity: "", quantity: "" };
      const packageQuantity = Math.min(Math.max(raw, 0), maxPackages);
      const pieceQuantity = Number((packageQuantity * unitsPerUnit).toFixed(4));
      const nextGross = num(pieceQuantity) * num(row.salePrice);
      return { ...row, packageQuantity, quantity: pieceQuantity, discountAmount: Math.min(num(row.discountAmount), nextGross) };
    }));
  };

  const updatePieceQuantity = (lineId, value) => {
    setItems((current) => current.map((row) => {
      if (String(row.lineId) !== String(lineId)) return row;
      const raw = Number(value);
      if (!Number.isFinite(raw)) return { ...row, quantity: "", packageQuantity: "" };
      const clamped = Math.min(Math.max(raw, 0), availableStockForLine(current, row));
      const unitsPerUnit = positiveUnitCount(row.cartonUnitsPerUnit || row.unitsPerUnit);
      const nextGross = clamped * num(row.salePrice);
      return {
        ...row,
        quantity: clamped,
        packageQuantity: Number((clamped / unitsPerUnit).toFixed(4)),
        discountAmount: Math.min(num(row.discountAmount), nextGross),
      };
    }));
  };
  const removeItem = (lineId) => setItems((current) => current.filter((row) => String(row.lineId) !== String(lineId)));
  const maxPiecesForLine = (row) => availableStockForLine(items, row);
  const maxPackageQuantity = (row) => maxPiecesForLine(row) / positiveUnitCount(row.cartonUnitsPerUnit || row.unitsPerUnit);
  const formatQuantity = (value) => {
    const number = num(value);
    return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  };
  const pieceQuantity = (row) => num(row.quantity);
  const lineGross = (row) => pieceLineAmount(pieceQuantity(row), row.salePrice);
  const lineDiscount = (row) => {
    const gross = lineGross(row);
    if (row.discountPercent == null) return Math.min(Math.max(0, num(row.discountAmount)), gross);
    const percent = Math.min(100, Math.max(0, num(row.discountPercent)));
    return gross * percent / 100;
  };
  const lineTotal = (row) => Math.max(lineGross(row) - lineDiscount(row), 0);
  const subtotal = items.reduce((sum, row) => sum + lineGross(row), 0);
  const totalDiscount = items.reduce((sum, row) => sum + lineDiscount(row), 0);
  const grandTotal = Math.max(subtotal - totalDiscount, 0);
  const appliedCredit = num(editingSale?.creditApplied);
  const payable = Math.max(grandTotal - appliedCredit, 0);
  const paid = paymentStatus === "paid" && (!isEditMode || paidAmount === "") ? payable : num(paidAmount);
  const remaining = Math.max(payable - paid, 0);
  const customerAdvance = Math.max(paid - grandTotal, 0);

  const warnIfSellingAtLoss = async (row) => {
    if (!(num(row.salePrice) > 0)) return false;
    if (pendingLossWarning.current) { await pendingLossWarning.current; return false; }
    const loss = assessSaleLoss(row, currency);
    if (!loss) return true;
    if (loss.missingRate) {
      notify(`${t.missingExchangeRate} ${row.purchaseCurrency} / ${currency}`, "warning");
      return false;
    }
    if (approvedLosses.current.has(loss.signature)) return true;
    const message = language === "en"
      ? `Sale price is below purchase cost for ${row.productName}. Purchase cost per piece = ${formatAmount(row.purchasePrice)} ${row.purchaseCurrency}. Correct the sale price?`
      : language === "ps"
        ? `د ${row.productName} د پلور بیه له تمام شوي قیمت څخه ټیټه ده. د هرې دانې قیمت = ${formatAmount(row.purchasePrice)} ${row.purchaseCurrency}. اصلاح شي؟`
        : `قیمت فروش کمتر از قیمت تمام‌شده است. جنس: ${row.productName}. قیمت تمام‌شده فی دانه = ${formatAmount(row.purchasePrice)} ${row.purchaseCurrency}. اصلاح شود؟`;
    const request = confirmAction({title: language === "en" ? "Attention!" : language === "ps" ? "پاملرنه!" : "توجه!", message,
      confirmText: language === "en" ? "Yes" : language === "ps" ? "هو" : "بلی",
      cancelText: language === "en" ? "No" : language === "ps" ? "نه" : "نخیر", tone:"warning"});
    pendingLossWarning.current = request;
    try {
      const correct = await request;
      if (!correct) { approvedLosses.current.add(loss.signature); return true; }
      const correction = correctLossPrice(row, loss);
      const reverseRate = currencyRate(currency, row.sourceCurrency || currency);
      setItems(current=>current.map(item=>String(item.lineId)===String(row.lineId) ? {...item,...correction,sourceSalePrice:reverseRate ? correction.salePrice*reverseRate : correction.salePrice} : item));
      return false;
    } finally { pendingLossWarning.current = null; }
  };

  const saveSale = async () => {
    if (saleSaveInProgress.current) return;
    saleSaveInProgress.current = true;
    setSavingSale(true);
    try {
    if (isEditMode && !editingSale) return notify(t.notFound, "warning");
    if (!customerId) return notify(t.requiredCustomer, "warning");
    if (!items.length) return notify(t.requiredItems, "warning");
    for (const row of items) {
      if (!(num(row.purchasePrice) > 0)) {
        return notify(`${row.productName} — ${t.purchasePrice}. ${t.positivePrice}`, "warning");
      }
      if (!(num(row.salePrice) > 0)) {
        return notify(`${row.productName} — ${t.salePrice}. ${t.positivePrice}`, "warning");
      }
    }
    if (pendingLossWarning.current) { await pendingLossWarning.current; return; }
    const allocationByLine = new Map();
    const itemsByProduct = new Map();
    for (const item of items) {
      if (num(item.discountPercent) < 0 || num(item.discountPercent) > 100) {
        return notify(`${t.invalidDiscount} ${item.productName}.`, "warning");
      }
      if (num(item.quantity) <= 0) {
        return notify(`${t.insufficientStock} ${item.productName}.`, "warning");
      }
      const key = String(item.productId);
      if (!itemsByProduct.has(key)) itemsByProduct.set(key, []);
      itemsByProduct.get(key).push(item);
    }

    for (const item of items) {
      if (!await warnIfSellingAtLoss(item)) return;
    }

    for (const [productKey, productLines] of itemsByProduct.entries()) {
      const totalRequested = productLines.reduce((sum, row) => sum + num(row.quantity), 0);
      const realStock = num(productLines[0]?.currentStock);
      if (totalRequested > realStock) {
        return notify(`${t.insufficientStock} ${productLines[0]?.productName || ""}.`, "warning");
      }

      const allocation = allocateProductBatchesFEFO(pieceStockMovements, productKey, totalRequested);
      if (allocation.unallocated > 0) {
        return notify(`${t.insufficientStock} ${productLines[0]?.productName || ""}.`, "warning");
      }

      const batchQueue = allocation.allocations.map((entry) => ({ ...entry, remaining: num(entry.quantity) }));
      for (const line of productLines) {
        let needed = num(line.quantity);
        const lineAllocations = [];
        for (const batch of batchQueue) {
          if (needed <= 0) break;
          if (batch.remaining <= 0) continue;
          const take = Math.min(needed, batch.remaining);
          lineAllocations.push({ ...batch, quantity: take });
          batch.remaining -= take;
          needed -= take;
        }
        if (needed > 0) {
          return notify(`${t.insufficientStock} ${line.productName}.`, "warning");
        }
        allocationByLine.set(String(line.lineId), lineAllocations);
      }
    }

    const now = new Date().toISOString();
    const recordId = isEditMode ? editingSale.id : `sale-${Date.now()}`;
    const finalBillNumber = String(billNumber || "").trim();
    const finalSystemBillNumber = String(
      editingSale?.systemBillNumber
      || editingSale?.systemBillNo
      || (isEditMode ? systemBillNumber : "")
      || nextSaleBillNumber(sales)
    ).trim();
    const invoiceNumber = finalBillNumber || finalSystemBillNumber;
    const saleBatches = assignSaleLineBatches(items, finalSystemBillNumber, editingSale?.saleBatchSequence);
    const customer = customers.find((row) => String(row.id) === String(customerId));
    const sale = {
      ...editingSale,
      ...(!isEditMode && {
        registeredById: currentUser?.id,
        registeredBy: currentUser?.fullName?.trim() || currentUser?.username || currentUser?.email || "—",
      }),
      id: recordId,
      customerId,
      customerName: customer?.fullName || customer?.companyName || "",
      invoiceNumber,
      billNumber: finalBillNumber,
      systemBillNumber: finalSystemBillNumber,
      saleBatchSequence: saleBatches.sequence,
      saleDate,
      notes: billNotes.trim(),
      currency,
      paymentMode: paymentStatus === "paid" ? "cash" : "installment",
      paymentStatus,
      subtotalAmount: subtotal,
      discountAmount: totalDiscount,
      totalAmount: grandTotal,
      paidAmount: paid,
      remainingAmount: remaining,
      itemCount: items.length,
      items: items.map((row, index) => ({
        ...row,
        saleBatchNumber: saleBatches.numbers[index],
        priceUnit: "piece",
        quantityUnit: "piece",
        packageQuantity: num(row.packageQuantity),
        unitsPerUnit: positiveUnitCount(row.unitsPerUnit),
        purchaseUnit: row.purchaseUnit || row.unit || "piece",
        lineGross: lineGross(row),
        discountAmount: lineDiscount(row),
        discountPercent: row.discountPercent == null ? null : num(row.discountPercent),
        lineTotal: lineTotal(row),
        batchAllocations: allocationByLine.get(String(row.lineId)) || [],
      })),
      createdAt: isEditMode ? (editingSale?.createdAt || now) : now,
      updatedAt: now,
    };

    const nextSales = isEditMode
      ? sales.map((row) => String(row.id) === String(recordId) ? sale : row)
      : [sale, ...sales];


    const saleMovements = items.flatMap((row) => {
      const allocations = allocationByLine.get(String(row.lineId)) || [];
      return allocations.map((allocation, index) => ({
        id: stockMovementId("sale", recordId, row.productId, `${row.lineId || "line"}-${allocation.batchNo || "UNBATCHED"}-${index + 1}`),
        productId: row.productId,
        movementType: "sale",
        referenceType: "sale",
        referenceId: recordId,
        referenceNumber: invoiceNumber,
        quantityIn: 0,
        quantityOut: num(allocation.quantity),
        unitPrice: num(row.salePrice),
        batchNo: allocation.batchNo || "UNBATCHED",
        expiryDate: allocation.expiryDate || "",
        productionDate: allocation.productionDate || "",
        movementDate: saleDate,
        createdAt: now,
        updatedAt: now,
      }));
    });

    try {
      setSubmittingSale(true);
      await saveSaleRecord({
        sale,
        movements: saleMovements,
        editing: isEditMode,
        sales,
        stock: stockMovements,
        nextSales,
        nextStock: replaceReferenceMovements(stockMovements, "sale", recordId, saleMovements),
      });
    } catch (error) {
      const conflict = error.message === "Concurrent change. Reload before saving."
        || error.message === "اطلاعات تغییر کرده است. دوباره اقدام کنید.";
      if (conflict) notify(t.saleConflict, "warning");
      else notify(error.message || "Unable to save sale transaction.", "error");
      void Promise.all([reloadSales(), reloadStockMovements()]);
      return;
    }
    releaseNavigationLock();
    notify(isEditMode ? t.updated : t.saved, "success");
    navigate("/sales-register");
    } finally {
      saleSaveInProgress.current = false;
      setSavingSale(false);
      setSubmittingSale(false);
    }
  };

  const saleSearchField = (
    <div
      className="purchase-inline-search-row sale-inline-search-row"
      onBlur={handleSearchAreaBlur}
    >
      <div className="purchase-inline-search-box">
        <Search size={18} />
        <input
          ref={searchInputRef}
          value={query}
          onFocus={() => setSearchFocused(true)}
          onChange={(event) => { pendingQuantityLine.current = null; setQuery(event.target.value); setSearchFocused(true); }}
          onKeyDown={handleSearchKeyDown}
          placeholder={t.searchPlaceholder}
          autoComplete="off"
        />
      </div>
      {searchFocused && query.trim() && (
        <div className={`purchase-inline-search-results sale-inline-search-results ${results.length ? "has-results" : "is-empty"}`}>
          <div className="purchase-search-results-head"><span>{t.results}</span><small>{results.length}</small></div>
          {results.length ? (
            <>
            <div className="apg-picker-header" aria-hidden="true"><span>نام جنس</span><span>کمپنی سازنده</span><span>کشور</span><span>{t.salePrice}</span></div>
            <div className="purchase-inline-result-list sale-inline-result-list">
              {results.map((product, index) => {
                const stock = getStock(product);
                const alreadySelected = items
                  .filter((row) => String(row.productId) === String(product.id))
                  .reduce((sum, row) => sum + num(row.quantity), 0);
                const remainingStock = Math.max(stock - alreadySelected, 0);
                const unavailable = remainingStock <= 0;
                return (
                  <button
                    ref={(node) => {
                      if (node) resultButtonRefs.current.set(index, node);
                      else resultButtonRefs.current.delete(index);
                    }}
                    type="button"
                    className={`purchase-inline-result sale-inline-result sale-search-result ${index === activeResultIndex ? "active" : ""} ${unavailable ? "is-out-of-stock" : ""}`}
                    data-result-index={index}
                    key={product.id}
                    onMouseDown={(event) => event.preventDefault()}
                    onFocus={() => setActiveResultIndex(index)}
                    onMouseEnter={() => setActiveResultIndex(index)}
                    onKeyDown={(event) => handleResultKeyDown(event, product, index)}
                    onClick={() => addProduct(product)}
                    aria-disabled={unavailable}
                  >
                    <span className="apg-picker-product"><strong>{productDisplayName(product)}</strong><small>{t.stock}: {formatQuantity(remainingStock)}</small></span>
                    <span className="apg-picker-maker">{product.manufacturerName || product.companyName || product.company || "—"}</span>
                    <span className="apg-picker-country">{countryNameById(productCountries, product.countryId, language, product.madeIn || "—")}</span>
                    <em className="apg-picker-price">{unavailable ? t.outOfStock : `${formatAmount(convertCurrency(productPricePerPiece(product, "salePrice"), product.saleCurrency || product.unit || "AFN", currency))} ${currency}`}</em>
                  </button>
                );
              })}
            </div>
            </>
          ) : (
            <div className="purchase-no-result"><PackageSearch size={22} /><span>{t.searchHint}</span></div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="purchase-entry-page sale-entry-page sale-wholesale-page" dir={direction}>
      {submittingSale && createPortal(
        <div className="sale-save-overlay">
          <div className="sale-save-status" role="status" dir={direction}>
            <span className="sale-save-spinner" aria-hidden="true" />
            {{ fa: "در حال ثبت بل فروش…", ps: "د پلور بل ثبتېږي…", en: "Saving sales invoice…" }[language]}
          </div>
        </div>,
        document.body,
      )}
      {quickOpen && <CustomersRegistry modalOnly initialCurrency={currency} onClose={() => { setQuickOpen(false); customerSelectRef.current?.focus(); }} onSaved={(customer) => { setCustomerId(customer.id); setCustomerInfoOpen(false); }} />}
      <header className="purchase-entry-header">
        <div>
          <button className="purchase-back" type="button" onClick={() => navigate("/sales-register", { replace: true })}><ArrowLeft size={16} />{t.back}</button>
          <h1>{isEditMode ? t.editTitle : t.title}</h1>
          <p>{isEditMode ? t.editSubtitle : t.subtitle}</p>
        </div>
        <button className="purchase-save-top" type="button" disabled={savingSale} onClick={saveSale}><Check size={17} />{isEditMode ? t.update : t.save}</button>
      </header>

      <div className="purchase-entry-layout sale-wholesale-layout">
        <main className="purchase-entry-main sale-wholesale-main">
          <section className="purchase-items-card sale-wholesale-card">
            <div className="purchase-section-title purchase-section-title-with-meta sale-section-title-with-meta">
              <div className="purchase-section-heading">
                <ShoppingBag size={18} />
                <h2>{t.invoiceItems}</h2>
              </div>

              <div className="purchase-top-meta sale-top-meta">
                <div className="purchase-top-meta-supplier sale-top-meta-customer">
                  <label className="purchase-field purchase-top-field">
                    <span><UserRound size={13} />{t.customer}</span>
                    <div className={`purchase-select-with-add sale-customer-select-wrap ${customerId ? "has-info" : ""}`}>
                          <PartySearchSelect
                            triggerRef={customerSelectRef}
                            records={customers}
                            partyType="customer"
                            language={language}
                            value={customerId}
                            placeholder={t.selectCustomer}
                            onChange={(id) => {
                              setCustomerId(id);
                              setCustomerInfoOpen(false);
                            }}
                          />
                          {customerId && (
                            <button
                              className={`sale-customer-info-toggle ${customerInfoOpen ? "active" : ""}`}
                              type="button"
                              onClick={(event) => {
                                event.preventDefault();
                                setCustomerInfoOpen((open) => !open);
                              }}
                              aria-label={t.customerInfo}
                              title={t.customerInfo}
                            >
                              <span className="sale-customer-info-icon" aria-hidden="true">
                                <Info size={15} strokeWidth={2.4} absoluteStrokeWidth />
                              </span>
                            </button>
                          )}
                          <button className="purchase-inline-supplier-add" type="button" onClick={() => setQuickOpen(true)} aria-label={t.quickCustomer}><Plus size={17} /></button>
                    </div>
                  </label>

                  {customerInfoOpen && selectedCustomer && (
                    <div className="sale-customer-info-panel">
                      <div className="sale-customer-info-head">
                        <div>
                          <strong>{selectedCustomer.fullName || selectedCustomer.companyName || "—"}</strong>
                          <small>{t.customerInfo}</small>
                        </div>
                        <button type="button" onClick={() => setCustomerInfoOpen(false)} aria-label={t.cancel}>×</button>
                      </div>
                      <div className="sale-customer-info-grid">
                        <div><span>{t.phone}</span><strong dir="ltr">{selectedCustomer.phone || selectedCustomer.contact || "—"}</strong></div>
                        <div><span>{t.company}</span><strong>{selectedCustomer.companyName || "—"}</strong></div>
                        <div className="sale-customer-info-wide"><span>{t.address}</span><strong>{selectedCustomer.address || "—"}</strong></div>
                        <div><span>{t.openingBalance}</span><strong dir="ltr">{formatAmount(selectedCustomer.openingBalance || 0)} {String(selectedCustomer.currency || currency || "AFN").toUpperCase()}</strong></div>
                      </div>
                    </div>
                  )}
                </div>

                <label className="purchase-field purchase-top-field purchase-top-bill">
                  <span>{t.systemBillNumber}</span>
                  <input value={systemBillNumber} readOnly aria-readonly="true" />
                </label>

                <label className="purchase-field purchase-top-field purchase-top-currency">
                  <span>{t.currency}</span>
                  <select value={currency} onChange={(e) => changeCurrency(e.target.value)}>
                    {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                </label>

                <label className="purchase-field purchase-top-field purchase-top-date">
                  <span>{t.date}</span>
                  <ShamsiDateInput value={saleDate} onChange={(e) => setSaleDate(e.target.value)} />
                </label>
                <label className="purchase-field purchase-top-field sale-bill-notes">
                  <span>{t.billNotes}</span>
                  <input type="text" dir="auto" value={billNotes} onChange={(e) => setBillNotes(e.target.value)} />
                </label>
              </div>

              <span className="purchase-items-count">{items.length}</span>
            </div>
            <div className="purchase-items-list">
              {!items.length && saleSearchField}
              {!items.length && (
                <div className="purchase-items-empty sale-inline-empty"><ImageIcon size={34} /><strong>{t.emptyTitle}</strong><p>{t.emptyText}</p></div>
              )}
              {!!items.length && (
                <div className="sale-wholesale-grid-scroll">
                  <div className="sale-wholesale-grid-head" role="row">
                    <span>نام جنس</span><span>سایز کارتن</span><span>{language === "en" ? "Cost / piece" : language === "ps" ? "د هرې دانې لګښت" : "نرخ تمام‌شد فی دانه"}</span>
                    <span>{t.salePrice}</span><span>تعداد کارتن</span><span>مقدار دانه</span>
                    <span>{t.discount}</span><span>مجموع</span><span>{t.stock}</span><span>عملیات</span>
                  </div>
                  {items.map((row, index) => (
                    <article className="sale-wholesale-line" key={row.lineId}>
                      <div className="sale-wholesale-product" title={row.productName}>
                        <strong>{row.productName}</strong>
                        <small>{row.manufacturerName || ""}</small>
                      </div>
                      <div className="sale-wholesale-size"><span>{formatQuantity(row.cartonSize || row.unitsPerUnit || 1)}</span></div>
                      <div className="sale-wholesale-price-display" title={language === "en" ? "Purchase cost per piece in selected currency" : "قیمت تمام‌شد فی دانه به اسعار انتخاب‌شده"}><output dir="ltr" aria-label={t.purchasePrice}>{pieceCostDisplay(row)}</output></div>
                      <label className="sale-wholesale-cell"><span className="sale-wholesale-mobile-label">{t.salePrice}</span><DecimalInput aria-label={t.salePrice} step="any" ref={(node) => { const key = String(row.lineId); if (node) salePriceInputRefs.current.set(key, node); else salePriceInputRefs.current.delete(key); }} lang="en" min="0" value={row.salePrice ?? ""} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); packageQuantityInputRefs.current.get(String(row.lineId))?.focus(); } }} onBlur={event => { if (!event.relatedTarget?.closest(".purchase-save-top,.purchase-save-mobile")) warnIfSellingAtLoss(row); }} onChange={(e) => updateItem(row.lineId, "salePrice", e.target.value)} /></label>
                      <label className="sale-wholesale-cell"><span className="sale-wholesale-mobile-label">تعداد کارتن</span><DecimalInput aria-label="تعداد کارتن" ref={(node) => { const key = String(row.lineId); if (node) packageQuantityInputRefs.current.set(key, node); else packageQuantityInputRefs.current.delete(key); }} lang="en" min="0" max={maxPackageQuantity(row)} value={row.packageQuantity === "" ? "" : String(row.packageQuantity ?? num(row.quantity) / positiveUnitCount(row.cartonUnitsPerUnit || row.unitsPerUnit))} onChange={(e) => { changeLineQuantityUnit(row.lineId, "carton"); updatePackageQuantity(row.lineId, e.target.value); }} /></label>
                      <label className="sale-wholesale-cell"><span className="sale-wholesale-mobile-label">مقدار دانه</span><DecimalInput aria-label="مقدار دانه" lang="en" min="0" max={maxPiecesForLine(row)} value={row.quantity} onChange={(e) => updatePieceQuantity(row.lineId, e.target.value)} /></label>
                      <label className="sale-wholesale-cell sale-wholesale-discount"><span className="sale-wholesale-mobile-label">{t.discount}</span><DecimalInput aria-label={t.discount} onKeyDown={(event) => { if (event.key === "Tab" && !event.shiftKey) { event.preventDefault(); focusSaleSearch(); } }} lang="en" min="0" max="100" onBlur={event => { if (!event.relatedTarget?.closest(".purchase-save-top,.purchase-save-mobile")) warnIfSellingAtLoss(row); }} value={row.discountPercent ?? (lineGross(row) ? Number((100 * lineDiscount(row) / lineGross(row)).toFixed(2)) : 0)} onChange={(e) => updateItem(row.lineId, "discountPercent", e.target.value)} /></label>
                      <div className="sale-wholesale-total"><strong>{formatAmount(lineTotal(row))}</strong></div>
                      <label className="sale-wholesale-cell sale-wholesale-stock"><span className="sale-wholesale-mobile-label">{t.stock}</span><input aria-label={t.stock} type="text" readOnly value={formatQuantity(maxPiecesForLine(row))} tabIndex={-1} /></label>
                      <button className="sale-wholesale-remove" type="button" tabIndex={-1} title={t.remove} aria-label={t.remove} onKeyDown={(event) => handleSaleRemoveKeyDown(event, index)} onClick={() => removeItem(row.lineId)}><Trash2 size={17} /></button>
                    </article>
                  ))}
                </div>
              )}
              {!!items.length && saleSearchField}
            </div>
          </section>
        </main>

        <aside className="purchase-entry-sidebar sale-bottom-panels">
          <section className="purchase-side-card purchase-summary-card">
            <div className="purchase-side-title"><ShoppingBag size={17} /><strong>{t.grandTotal}</strong></div>
            <div className="purchase-summary-row"><span>{t.totalBeforeDiscount}</span><strong>{formatAmount(subtotal)} {currency}</strong></div>
            
            <div className="purchase-summary-row purchase-summary-grand"><span>{t.grandTotal}</span><strong>{formatAmount(grandTotal)} {currency}</strong></div>
            <div className="purchase-summary-row"><span>{t.paid}</span><strong>{formatAmount(paid)} {currency}</strong></div>
            <div className={`purchase-summary-row ${remaining > 0 ? "has-debt" : ""}`}><span>{t.remaining}</span><strong>{formatAmount(remaining)} {currency}</strong></div>
            {customerAdvance > 0 && <div className="purchase-summary-row sale-customer-advance"><span>{t.customerAdvance}</span><strong>{formatAmount(customerAdvance)} {currency}</strong></div>}
            {selectedCustomer && customerBalances.map(({ currency: code, balance }) => {
              const amount = Number(Number(balance || 0).toFixed(2));
              return <div className="purchase-summary-row sale-current-customer-balance" key={`balance-${code}`}>
                <span>{amount > 0 ? t.customerOwes : amount < 0 ? t.customerCredit : t.customerBalance}</span>
                <strong dir="ltr">{formatAmount(Math.abs(amount))} {code}</strong>
              </div>;
            })}
          </section>

          <section className="purchase-side-card sale-payment-card">
            <div className="purchase-side-title"><WalletCards size={17} /><strong>{t.paymentStatus}</strong></div>
            <div className="purchase-payment-options">
              <button type="button" className={paymentStatus === "paid" ? "active" : ""} onClick={() => { if (paymentStatus !== "paid") setPaidAmount(""); setPaymentStatus("paid"); }}>{t.paidFull}</button>
              <button type="button" className={paymentStatus === "debt" ? "active" : ""} onClick={() => { if (paymentStatus !== "debt") setPaidAmount(isEditMode ? String(paid) : ""); setPaymentStatus("debt"); }}>{t.debt}</button>
            </div>
            {(paymentStatus === "debt" || isEditMode) && <label className="purchase-field"><span>{t.paidAmount}</span><DecimalInput lang="en" min="0" value={paidAmount} placeholder={paymentStatus === "paid" ? String(paid) : undefined} onChange={(e) => setPaidAmount(e.target.value)} /></label>}
            <div className="purchase-payment-record"><span>{t.paid}</span><strong>{paymentStatus === "paid" && !isEditMode ? t.paidFull : `${formatAmount(paid)} ${currency}`}</strong></div>
          </section>

          <button className="purchase-save-mobile" type="button" disabled={savingSale} onClick={saveSale}><Check size={17} />{isEditMode ? t.update : t.save}</button>
        </aside>
      </div>
    </div>
  );
}

export default SaleNew;
