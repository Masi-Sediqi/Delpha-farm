import { useEntryNavigationLock } from "../hooks/useEntryNavigationLock";
import PartySearchSelect from "../components/PartySearchSelect";
import { productPricePerPiece, purchasePieceQuantity, pieceLineAmount } from "../utils/piecePricing";
import { createPortal } from "react-dom";
import { savePurchaseRecord } from "../utils/browserStorage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Info,
  PackageSearch,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  WalletCards,
  X,
} from "lucide-react";
import ShamsiDateInput from "../components/ShamsiDateInput";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { findSupplierByName } from "../utils/supplierName";
import { notify } from "../utils/notify";
import { groupNameById, countryNameById } from "../utils/productMasterData";
import {
  getProductStock,
  legacyProductStock,
  stockMovementId,
} from "../utils/stock";
import "./PurchaseNew.css";
import "./PurchaseSalesPickerFix.css";

const languageKey = "afghan-power-language";
const currencies = ["AFN", "USD", "EUR", "INR"];

const text = {
  en: {
    title: "New Purchase",
    subtitle: "Create a purchase invoice and receive medicines into stock",
    back: "Back to purchases",
    supplier: "Supplier",
    selectSupplier: "Select supplier",
    quickSupplier: "Add supplier",
    supplierName: "Supplier name",
    supplierPlaceholder: "Enter supplier name",
    supplierInfo: "Supplier information",
    supplierInfoEmpty: "Select a supplier to view information.",
    contactPerson: "Contact person",
    phone: "Phone",
    address: "Address",
    openingBalance: "Opening balance",
    add: "Add",
    cancel: "Cancel",
    currency: "Currency",
    billNumber: "Bill number",
    systemBillNumber: "System bill number",
    date: "Purchase date (Solar Hijri)",
    paymentStatus: "Payment status",
    paidFull: "Fully paid",
    debt: "Credit / Debt",
    paidAmount: "Amount paid now",
    shippingCost: "Shipping cost",
    searchPlaceholder: "Search medicine by name, group or company...",
    searchHint: "Click the search field and choose a medicine",
    results: "Search results",
    invoiceItems: "Purchase items",
    emptyTitle: "No medicine added yet",
    emptyText: "Search above and select a medicine to add it to this purchase.",
    company: "Company",
    selectCompany: "Select company",
    pieceQty: "Quantity in pieces",
    qty: "Carton count",
    purchaseUnit: "Main unit",
    unitsPerUnit: "Pieces in unit",
    actualQty: "Carton quantity",
    actualQtyText: "{qty} {unit}",
    unitPrice: "Purchase price / piece",
    salePrice: "Sale price / piece",
    addMedicine: "Add",
    itemPurchaseDate: "Manufacturing date (Gregorian)",
    expiryDate: "Expiry date (Gregorian)",
    total: "Total",
    stock: "Current stock",
    unit: "Unit",
    remove: "Remove",
    itemCount: "Item count",
    subtotal: "Subtotal",
    grandTotal: "Grand total",
    paid: "Paid",
    remaining: "Remaining / Debt",
    save: "Save Purchase",
    requiredSupplier: "Please select a supplier.",
    requiredItems: "Please add at least one medicine.",
    invalidPaid: "Paid amount cannot be greater than the payable total.",
    positivePrice: "The price must be greater than zero.",
    supplierSaved: "Supplier added successfully.",
    saved: "Purchase saved successfully.",
    updated: "Purchase updated successfully.",
    editTitle: "Edit Purchase",
    editSubtitle: "Update this purchase while keeping its original record number.",
    nameRequired: "Enter supplier name.",
    duplicateSupplier: "This supplier name already exists. Select the existing supplier.",
  },
  fa: {
    title: "خریداری جدید",
    subtitle: "ایجاد بل خریداری و اضافه‌کردن دواها به موجودی",
    back: "برگشت به خریداری",
    supplier: "تأمین‌کننده",
    selectSupplier: "تأمین‌کننده را انتخاب کنید",
    quickSupplier: "افزودن تأمین‌کننده",
    supplierName: "نام تأمین‌کننده",
    supplierPlaceholder: "نام تأمین‌کننده را وارد کنید",
    supplierInfo: "معلومات تأمین‌کننده",
    supplierInfoEmpty: "برای دیدن معلومات، تأمین‌کننده را انتخاب کنید.",
    contactPerson: "شخص تماس",
    phone: "شماره تماس",
    address: "آدرس",
    openingBalance: "بیلانس شروع",
    add: "اضافه",
    cancel: "لغو",
    currency: "واحد پول",
    billNumber: "بل نمبر",
    systemBillNumber: "بل نمبر سیستم",
    date: "تاریخ خریداری (شمسی)",
    paymentStatus: "وضعیت پرداخت",
    paidFull: "مکمل پرداخت",
    debt: "قرض",
    paidAmount: "مقدار پرداخت فعلی",
    shippingCost: "هزینه حمل‌ونقل",
    searchPlaceholder: "جستجوی دوا با نام، گروپ یا کمپنی...",
    searchHint: "در جستجو کلیک کنید و دوا را انتخاب نمایید",
    results: "نتایج جستجو",
    invoiceItems: "اقلام خریداری",
    emptyTitle: "هنوز دوایی اضافه نشده",
    emptyText: "از جستجوی بالا دوا را پیدا کرده و به این خریداری اضافه کنید.",
    company: "کمپنی",
    selectCompany: "کمپنی را انتخاب کنید",
    pieceQty: "مقدار به دانه",
    qty: "تعداد کارتن",
    purchaseUnit: "واحد اصلی",
    unitsPerUnit: "تعداد دانه در واحد",
    actualQty: "مقدار به کارتن",
    actualQtyText: "{qty} {unit}",
    unitPrice: "قیمت خرید فی دانه",
    salePrice: "قیمت فروش فی دانه",
    addMedicine: "اضافه",
    itemPurchaseDate: "تاریخ تولید (میلادی)",
    expiryDate: "تاریخ انقضا (میلادی)",
    total: "جمله",
    stock: "موجودی فعلی",
    unit: "واحد",
    remove: "حذف",
    itemCount: "تعداد اقلام",
    subtotal: "جمع اقلام",
    grandTotal: "مجموع نهایی",
    paid: "پرداخت",
    remaining: "باقی / قرض",
    save: "ذخیره خریداری",
    requiredSupplier: "لطفاً تأمین‌کننده را انتخاب کنید.",
    requiredItems: "حداقل یک دوا را اضافه کنید.",
    invalidPaid: "مقدار پرداخت نمی‌تواند بیشتر از مجموع نهایی باشد.",
    positivePrice: "نرخ باید بیشتر از صفر باشد.",
    supplierSaved: "تأمین‌کننده با موفقیت اضافه شد.",
    saved: "خریداری با موفقیت ذخیره شد.",
    updated: "خریداری با موفقیت ویرایش شد.",
    editTitle: "ایدیت خریداری",
    editSubtitle: "معلومات این خریداری را با حفظ بل نمبر اصلی ویرایش کنید.",
    nameRequired: "نام تأمین‌کننده را وارد کنید.",
    duplicateSupplier: "این تأمین‌کننده قبلاً ثبت شده است. تأمین‌کننده موجود را انتخاب کنید.",
  },
  ps: {
    title: "نوی پېرود",
    subtitle: "د پېرود بل جوړ کړئ او درمل موجودۍ ته اضافه کړئ",
    back: "پېرودونو ته بېرته",
    supplier: "عرضه کوونکی",
    selectSupplier: "عرضه کوونکی وټاکئ",
    quickSupplier: "عرضه کوونکی اضافه کړئ",
    supplierName: "د عرضه کوونکي نوم",
    supplierPlaceholder: "د عرضه کوونکي نوم ولیکئ",
    supplierInfo: "د عرضه کوونکي معلومات",
    supplierInfoEmpty: "د معلوماتو لپاره عرضه کوونکی وټاکئ.",
    contactPerson: "د اړیکې کس",
    phone: "د اړیکې شمېره",
    address: "پته",
    openingBalance: "پیل بیلانس",
    add: "اضافه",
    cancel: "لغوه",
    currency: "اسعار",
    billNumber: "بل نمبر",
    systemBillNumber: "د سیستم بل نمبر",
    date: "د پېرود نېټه (لمریز)",
    paymentStatus: "د ورکړې حالت",
    paidFull: "بشپړ ورکړل شوی",
    debt: "پور",
    paidAmount: "اوس ورکړل شوی مبلغ",
    shippingCost: "د لېږد لګښت",
    searchPlaceholder: "درمل د نوم، ګروپ یا کمپنۍ له مخې ولټوئ...",
    searchHint: "د لټون په ساحه کلیک او درمل وټاکئ",
    results: "د لټون پایلې",
    invoiceItems: "د پېرود توکي",
    emptyTitle: "تر اوسه درمل نه دي اضافه شوي",
    emptyText: "له پورته لټون څخه درمل پیدا او دې پېرود ته یې اضافه کړئ.",
    company: "کمپنۍ",
    selectCompany: "کمپنۍ وټاکئ",
    pieceQty: "په دانه مقدار",
    qty: "د کارتنونو شمېر",
    purchaseUnit: "اصلي واحد",
    unitsPerUnit: "په واحد کې دانې",
    actualQty: "د کارتنونو شمېر",
    actualQtyText: "{qty} {unit}",
    unitPrice: "د هرې دانې د پېرود بیه",
    salePrice: "د هرې دانې د پلور بیه",
    addMedicine: "اضافه",
    itemPurchaseDate: "د تولید نېټه (میلادي)",
    expiryDate: "د ختمېدو نېټه (میلادي)",
    total: "ټول",
    stock: "اوسنی موجودي",
    unit: "واحد",
    remove: "حذف",
    itemCount: "د توکو شمېر",
    subtotal: "د توکو مجموعه",
    grandTotal: "وروستی مجموع",
    paid: "ورکړه",
    remaining: "پاتې / پور",
    save: "پېرود ذخیره کړئ",
    requiredSupplier: "مهرباني وکړئ عرضه کوونکی وټاکئ.",
    requiredItems: "لږ تر لږه یو درمل اضافه کړئ.",
    invalidPaid: "ورکړل شوی مبلغ له وروستي مجموع څخه زیات نه شي کېدای.",
    positivePrice: "بیه باید له صفر څخه لوړه وي.",
    supplierSaved: "عرضه کوونکی په بریالیتوب اضافه شو.",
    saved: "پېرود په بریالیتوب ذخیره شو.",
    updated: "پېرود په بریالیتوب سم شو.",
    editTitle: "د پېرود سمون",
    editSubtitle: "د اصلي بل نمبر په ساتلو سره د پېرود معلومات بدل کړئ.",
    nameRequired: "د عرضه کوونکي نوم ولیکئ.",
    duplicateSupplier: "دا عرضه کوونکی مخکې ثبت شوی. هماغه عرضه کوونکی وټاکئ.",
  },
};

const englishDigitMap = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};
const toEnglishDigits = (value) => String(value ?? "").replace(/[۰-۹٠-٩]/g, (digit) => englishDigitMap[digit] || digit);
const cleanNumberInput = (value) => {
  const normalized = toEnglishDigits(value).replace(/[٬,]/g, "").replace(/٫/g, ".");
  const [head, ...tail] = normalized.replace(/[^\d.]/g, "").split(".");
  return tail.length ? `${head}.${tail.join("")}` : head;
};
const cleanDecimalInput = (value) => cleanNumberInput(value).replace(/(\.\d{2})\d+$/, "$1");
const num = (value) => Math.max(Number(cleanNumberInput(value) || 0), 0);
const displayDecimalInput = (value) => {
  const text = cleanNumberInput(value);
  return /\.\d{3,}$/.test(text) ? Number(Number(text).toFixed(2)).toString() : text;
};
const money = (value) => num(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plainAmount = (value) => num(value).toFixed(2);
const positiveUnitCount = (value) => Math.max(Number(value || 1) || 1, 1);
const today = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

const nextSequentialPurchaseBill = (rows) => {
  const max = (Array.isArray(rows) ? rows : []).reduce((highest, row) => {
    const value = String(row?.systemBillNumber || row?.systemBillNo || row?.billNumber || row?.billNo || row?.invoiceNumber || "").trim();
    const match = value.match(/^PUR-(\d{6})$/i);
    if (!match) return highest;
    const number = Number(match[1]);
    return Number.isFinite(number) ? Math.max(highest, number) : highest;
  }, 0);
  return `PUR-${String(max + 1).padStart(6, "0")}`;
};

function PurchaseNew() {
  const navigate = useNavigate();
  const { purchaseId } = useParams();
  const [language, setLanguage] = useState(() => localStorage.getItem(languageKey) || "en");
  const [purchases, , reloadPurchases, purchasesLoaded] = useJsonCollection("purchases");
  const [purchaseItems, , reloadPurchaseItems, purchaseItemsLoaded] = useJsonCollection("purchaseItems");
  const [suppliers, setSuppliers, , suppliersLoaded] = useJsonCollection("suppliers");
  const [products, , reloadProducts, productsLoaded] = useJsonCollection("products");
  const [manufacturerCompanies] = useJsonCollection("manufacturerCompanies");
  const [productGroups] = useJsonCollection("productGroups");
  const [productCountries] = useJsonCollection("countries");
  const [stockMovements, , reloadStockMovements, stockMovementsLoaded] = useJsonCollection("stockMovements");
  const [hydratedEditId, setHydratedEditId] = useState(null);

  const [supplierId, setSupplierId] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [supplierInfoOpen, setSupplierInfoOpen] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [currency, setCurrency] = useState("AFN");
  const [saleCurrency, setSaleCurrency] = useState("AFN");
  const [billNumber, setBillNumber] = useState("");
  const [systemBillNumber, setSystemBillNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [paymentStatus, setPaymentStatus] = useState("paid");
  const [paidAmount, setPaidAmount] = useState("");
  const [shippingCost, setShippingCost] = useState("");
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [items, setItems] = useState([]);
  const releaseNavigationLock = useEntryNavigationLock(items.length > 0);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const saveInProgress = useRef(false);
  const searchInputRef = useRef(null);
  const searchAreaRef = useRef(null);
  const resultButtonRefs = useRef(new Map());
  const quantityInputRefs = useRef(new Map());

  const t = text[language] || text.en;
  const direction = language === "en" ? "ltr" : "rtl";
  const isEditing = Boolean(purchaseId);
  const selectedSupplier = useMemo(
    () => suppliers.find((row) => String(row.id) === String(supplierId)) || null,
    [suppliers, supplierId]
  );

  useEffect(() => {
    if (!purchasesLoaded || isEditing) return;
    setSystemBillNumber(nextSequentialPurchaseBill(purchases));
  }, [purchasesLoaded, isEditing, purchases]);
  const supplierBalanceCurrency = (supplier) => String(supplier?.currency || currency || "AFN").toUpperCase();
  const receivedQuantity = (row) => num(row.receivedQuantity ?? row.quantity);
  const unitLabels = {
    en: { carton: "Carton", box: "Box", pack: "Pack", bottle: "Bottle", strip: "Strip", piece: "Piece", dozen: "Dozen", tube: "Tube", sachet: "Sachet" },
    fa: { carton: "کارتن", box: "بکس", pack: "بسته", bottle: "بوتل", strip: "ورق", piece: "دانه", dozen: "درجن", tube: "تیوب", sachet: "پاکت" },
    ps: { carton: "کارتن", box: "بکس", pack: "بسته", bottle: "بوتل", strip: "پټه", piece: "دانه", dozen: "درجن", tube: "ټیوب", sachet: "پاکټ" },
  };
  const unitLabel = (unit) => unitLabels[language]?.[String(unit || "piece").toLowerCase()] || unit || "—";
  const productPiecesPerUnit = (product) => positiveUnitCount(
    product?.piecesPerUnit ?? product?.unitsPerUnit ?? product?.quantityPerUnit ?? product?.piecesPerBox ?? product?.cartonSize ?? 1
  );
  const productDisplayName = (product) =>
    product?.productName || product?.name || product?.title || product?.medicineName || "—";
  const manufacturers = useMemo(() => manufacturerCompanies.filter((item) => item && item.status !== "inactive"), [manufacturerCompanies]);
  const manufacturerName = (item) => item?.manufacturerName || item?.companyName || item?.name || "";
  const normalizedManufacturerName = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  const manufacturerIdForProduct = (product) => {
    const directId = product?.manufacturerCompanyId || product?.manufacturerId || "";
    if (directId && manufacturers.some((item) => String(item.id) === String(directId))) return directId;
    const wantedName = normalizedManufacturerName(product?.manufacturerName || product?.companyName || product?.company || "");
    if (!wantedName) return "";
    return manufacturers.find((item) => normalizedManufacturerName(manufacturerName(item)) === wantedName)?.id || "";
  };
  const getStock = useCallback(
    (product) => Math.max(getProductStock(stockMovements, product?.id, legacyProductStock(product)), 0),
    [stockMovements]
  );

  useEffect(() => {
    if (!manufacturerCompanies.length) return;
    setItems((current) => {
      let changed = false;
      const next = current.map((row) => {
        if (row.manufacturerId && manufacturers.some((item) => String(item.id) === String(row.manufacturerId))) return row;
        const product = products.find((item) => String(item.id) === String(row.productId));
        const manufacturerId = manufacturerIdForProduct(product || row) || manufacturers.find((item) => normalizedManufacturerName(manufacturerName(item)) === normalizedManufacturerName(row.manufacturerName))?.id;
        if (!manufacturerId) return row;
        const selected = manufacturers.find((item) => String(item.id) === String(manufacturerId));
        changed = true;
        return { ...row, manufacturerId, manufacturerName: manufacturerName(selected) };
      });
      return changed ? next : current;
    });
  }, [manufacturerCompanies, products]);
  const normalizeSearchText = (value) =>
    String(value || "")
      .toLowerCase()
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/ۀ/g, "ه")
      .replace(/ة/g, "ه")
      .replace(/\s+/g, " ")
      .trim();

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
    if (!supplierId) setSupplierInfoOpen(false);
  }, [supplierId]);


  useEffect(() => {
    if (!purchaseId || String(hydratedEditId) === String(purchaseId)) return;

    // Do not hydrate the edit form until every collection used to rebuild the
    // previous invoice has finished loading. Hydrating too early with an empty
    // purchaseItems array was the reason old purchase lines disappeared.
    if (!purchasesLoaded || !purchaseItemsLoaded || !productsLoaded || !stockMovementsLoaded || !suppliersLoaded) return;

    const purchase = purchases.find((row) => String(row.id) === String(purchaseId));
    if (!purchase) return;

    const purchaseKeys = new Set([
      purchaseId,
      purchase.id,
      purchase.billNumber,
      purchase.billNo,
      purchase.invoiceNumber,
      purchase.referenceNumber,
    ].filter(Boolean).map(String));

    const belongsToPurchase = (row) => [
      row?.purchaseId,
      row?.purchase_id,
      row?.referenceId,
      row?.referenceNumber,
      row?.billNumber,
      row?.billNo,
      row?.invoiceNumber,
    ].filter(Boolean).some((value) => purchaseKeys.has(String(value)));

    const storedRows = purchaseItems.filter(belongsToPurchase);
    const embeddedRows = Array.isArray(purchase.items) ? purchase.items : [];
    const movementRows = stockMovements
      .filter((row) => {
        const isPurchaseMovement = !row.referenceType || row.referenceType === "purchase" || row.movementType === "purchase";
        return isPurchaseMovement && belongsToPurchase(row);
      })
      .map((movement, index) => ({
        ...movement,
        id: movement.id || `recovered-${purchaseId}-${index + 1}`,
        purchaseId,
        productId: movement.productId || movement.product_id,
        quantity: num(movement.purchaseQuantity ?? movement.packQuantity ?? (num(movement.quantityIn ?? movement.quantity ?? movement.qty) / positiveUnitCount(movement.unitsPerUnit ?? 1))),
        cartonUnitsPerUnit: movement.cartonUnitsPerUnit,
        receivedQuantity: movement.quantityIn ?? movement.quantity,
        purchasePrice: num(movement.unitCost ?? movement.purchasePrice ?? movement.buyPrice),
        salePrice: num(movement.salePrice ?? movement.sellPrice),
      }));

    const sourceRows = storedRows.length ? storedRows : (embeddedRows.length ? embeddedRows : movementRows);

    setSupplierId(String(purchase.supplierId || purchase.supplier_id || ""));
    setCurrency(purchase.purchaseCurrency || purchase.currency || "AFN");
    setSaleCurrency((purchase.saleCurrency || "AFN").toUpperCase());
    setBillNumber(purchase.billNumber || purchase.billNo || purchase.invoiceNumber || "");
    setSystemBillNumber(purchase.systemBillNumber || purchase.systemBillNo || nextSequentialPurchaseBill(purchases));
    setPurchaseDate(purchase.purchaseDate || purchase.date || String(purchase.createdAt || "").slice(0, 10) || today());
    const hasDebt = num(purchase.remainingAmount || purchase.remaining || 0) > 0 || purchase.paymentStatus === "debt" || purchase.paymentMode === "installment";
    setPaymentStatus(hasDebt ? "debt" : "paid");
    setPaidAmount(cleanNumberInput(purchase.paidAmount ?? purchase.paid ?? ""));
    setShippingCost(cleanNumberInput(purchase.shippingCost ?? purchase.transportCost ?? purchase.freightCost ?? ""));

    const restoredItems = sourceRows.map((row, index) => {
      const productId = row.productId || row.product_id || row.idProduct;
      const product = products.find((item) => String(item.id) === String(productId));
      const unitsPerUnit = positiveUnitCount(row.unitsPerUnit ?? row.quantityPerUnit ?? row.piecesPerUnit ?? row.piecesPerBox ?? productPiecesPerUnit(product));
      const pieceQuantity = purchasePieceQuantity(row, unitsPerUnit);
      const cartonUnitsPerUnit = positiveUnitCount(row.cartonUnitsPerUnit ??
        (row.quantityUnit === "piece" || row.purchaseUnit === "piece" ? productPiecesPerUnit(product) : unitsPerUnit));
      return {
        ...row,
        id: row.id || `purchase-item-${purchaseId}-${index + 1}`,
        lineId: row.lineId || row.id || `purchase-line-${purchaseId}-${index + 1}`,
        productId,
        productName: row.productName || row.name || productDisplayName(product),
        group: row.group || groupNameById(productGroups, product?.groupId, product?.group || ""),
        unit: row.unit || product?.productUnit || "piece",
        baseUnit: row.baseUnit || row.stockUnit || "piece",
        purchaseUnit: "piece",
        cartonUnitsPerUnit,
        cartonQuantity: row.cartonQuantity ?? pieceQuantity / cartonUnitsPerUnit,
        unitsPerUnit: 1,
        quantityUnit: "piece",
        priceUnit: "piece",
        receivedQuantity: pieceQuantity,
        quantity: pieceQuantity,
        purchasePrice: num(row.purchasePrice ?? row.unitCost ?? row.buyPrice ?? productPricePerPiece(product, "purchasePrice")),
        salePrice: num(row.salePrice ?? row.sellPrice ?? productPricePerPiece(product, "salePrice")),
        saleCurrency: (row.saleCurrency || purchase.saleCurrency || product?.saleCurrency || "AFN").toUpperCase(),
        currentStock: row.currentStock ?? (product ? getStock(product) : 0),
        manufacturerId: row.manufacturerId || row.companyId || manufacturerIdForProduct(product),
        manufacturerName: row.manufacturerName || row.companyName || product?.manufacturerName || product?.companyName || "",
        batchNo: row.batchNo || row.batch || "",
        purchaseDate: row.purchaseDate || "",
        productionDate: row.productionDate ?? row.manufacturingDate ?? (row.purchaseDate !== purchase.purchaseDate ? row.purchaseDate : "") ?? "",
        expiryDate: row.expiryDate || row.expiry || "",
      };
    }).filter((row) => row.productId);

    setItems(restoredItems);
    // Mark hydration complete only after all source collections have loaded and
    // the previous purchase has been reconstructed.
    setHydratedEditId(purchaseId);
  }, [
    purchaseId, hydratedEditId, purchases, purchaseItems, stockMovements, products, productGroups, getStock,
    purchasesLoaded, purchaseItemsLoaded, productsLoaded, stockMovementsLoaded, suppliersLoaded,
  ]);

  const results = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!searchFocused || !q) return [];

    const available = (Array.isArray(products) ? products : [])
      .filter((product) => product && product.status !== "inactive" && product.active !== false);

    const scored = available.map((product, originalIndex) => {
      const group = groupNameById(productGroups, product.groupId, product.group || "");
      const fields = [
        productDisplayName(product), group, product.companyName, product.company,
        product.supplierName, product.manufacturerName, product.barcode,
        product.barcodeNumber, product.serial, product.serialNumber, product.sku,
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

    // Keep the best matches first, but keep the result panel useful by filling
    // it with other available products until at least five choices are visible.
    return [...matching, ...fallback].slice(0, 20).map((row) => row.product);
  }, [products, productGroups, query, searchFocused]);

  useEffect(() => {
    setActiveResultIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    const active = document.querySelector(`.purchase-inline-result[data-result-index="${activeResultIndex}"]`);
    active?.scrollIntoView?.({ block: "nearest" });
  }, [activeResultIndex]);

  const addProduct = (product) => {
    if (!product) return;
    const piecesPerUnit = productPiecesPerUnit(product);
    const lineId = `purchase-line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setItems((current) => [...current, {
      lineId,
      productId: product.id,
      productName: productDisplayName(product),
      group: groupNameById(productGroups, product.groupId, product.group || ""),
      unit: product.productUnit || "piece",
      baseUnit: "piece",
      purchaseUnit: "piece",
      quantityUnit: "piece",
      priceUnit: "piece",
      cartonUnitsPerUnit: piecesPerUnit,
      unitsPerUnit: 1,
      cartonQuantity: 1,
      receivedQuantity: piecesPerUnit,
      quantity: piecesPerUnit,
      purchasePrice: productPricePerPiece(product, "purchasePrice"),
      salePrice: productPricePerPiece(product, "salePrice"),
      saleCurrency: (product.saleCurrency || saleCurrency).toUpperCase(),
      currentStock: getStock(product),
      manufacturerId: manufacturerIdForProduct(product),
      manufacturerName: manufacturers.find((item) => String(item.id) === String(manufacturerIdForProduct(product)))?.name || product.manufacturerName || product.companyName || "",
      batchNo: "",
      purchaseDate: "",
      productionDate: "",
      expiryDate: "",
    }]);
    setQuery("");
    setSearchFocused(false);
    setActiveResultIndex(0);
    window.setTimeout(() => quantityInputRefs.current.get(lineId)?.focus(), 0);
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
    if (event.key === "Tab" && !event.shiftKey && results.length) {
      event.preventDefault();
      const index = Math.min(activeResultIndex, results.length - 1);
      focusSearchResult(index);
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
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
      event.preventDefault();
      moveSearchResult(activeResultIndex, event.key === "ArrowDown" ? 1 : -1);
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
    if (event.key === "Escape") {
      setSearchFocused(false);
    }
  };

  const handleResultKeyDown = (event, product, index) => {
    if (event.key === "Tab") {
      event.preventDefault();
      moveSearchResult(index, event.shiftKey ? -1 : 1);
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
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveSearchResult(index, event.key === "ArrowDown" ? 1 : -1);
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

  const updateItem = (lineId, key, value) => {
    setItems((current) => current.map((row) => String(row.lineId) === String(lineId) ? { ...row, [key]: cleanDecimalInput(value) } : row));
  };

  const updateItemField = (lineId, fields) => {
    setItems((current) => current.map((row) => String(row.lineId) === String(lineId) ? { ...row, ...fields } : row));
  };

  const updateLineQuantity = (lineId, value, unit) => {
    setItems((current) => current.map((row) => {
      if (String(row.lineId) !== String(lineId)) return row;
      const quantity = cleanDecimalInput(value);
      const size = row.cartonUnitsPerUnit;
      const validSize = Number.isSafeInteger(Number(size)) && Number(size) > 0;
      const cartonQuantity = unit === "piece"
        ? (validSize && quantity !== "" ? num(quantity) / Number(size) : "")
        : quantity;
      const pieces = unit === "piece" ? quantity
        : validSize && cartonQuantity !== "" ? Number((num(cartonQuantity) * Number(size)).toFixed(2)) : "";
      return { ...row, cartonQuantity, receivedQuantity: pieces, quantity: pieces };
    }));
  };

  const removeItem = (lineId) => setItems((current) => current.filter((row) => String(row.lineId) !== String(lineId)));
  const lineTotal = (row) => pieceLineAmount(receivedQuantity(row), row.purchasePrice);
  const subtotal = items.reduce((sum, row) => sum + lineTotal(row), 0);
  const grandTotal = subtotal + num(shippingCost);
  const paid = paymentStatus === "paid" ? grandTotal : Math.min(num(paidAmount), grandTotal);
  const remaining = Math.max(grandTotal - paid, 0);

  useEffect(() => {
    if (paymentStatus === "paid") setPaidAmount(plainAmount(grandTotal));
  }, [paymentStatus, grandTotal]);

  const addQuickSupplier = async () => {
    const name = quickName.trim();
    if (!name) return notify(t.nameRequired, "warning");
    if (findSupplierByName(suppliers, name)) return notify(t.duplicateSupplier, "warning");
    const id = `SUP-${Date.now()}`;
    const now = new Date().toISOString();
    const supplier = {
      id,
      supplierName: name,
      supplierType: "",
      currency: currency.toLowerCase(),
      contactPerson: "",
      phone: "",
      address: "",
      openingBalance: 0,
      status: "active",
      notes: "",
      createdAt: now,
      updatedAt: now,
    };
    const saved = await setSuppliers([supplier, ...suppliers]);
    if (!saved) return;
    setSupplierId(id);
    setQuickName("");
    setQuickOpen(false);
    notify(t.supplierSaved, "success", { silent: true });
  };

  const savePurchase = async () => {
    if (saveInProgress.current) return;
    if (!supplierId) return notify(t.requiredSupplier, "warning");
    if (!items.length) return notify(t.requiredItems, "warning");
    for (const row of items) {
      const size = Number(row.cartonUnitsPerUnit);
      if (!Number.isSafeInteger(size) || size <= 0) {
        const message = language === "en" ? "Enter a positive whole number for carton size."
          : language === "ps" ? "د کارتن سایز لپاره مثبت صحیح عدد ولیکئ."
          : "سایز کارتن باید عدد صحیح بزرگ‌تر از صفر باشد.";
        return notify(row.productName + " — " + message, "warning");
      }
      if (!(receivedQuantity(row) > 0)) {
        return notify(row.productName + " — " + t.pieceQty + " > 0", "warning");
      }
      if (!(num(row.purchasePrice) > 0)) {
        return notify(`${row.productName} — ${t.unitPrice}. ${t.positivePrice}`, "warning");
      }
      if (!(num(row.salePrice) > 0)) {
        return notify(`${row.productName} — ${t.salePrice}. ${t.positivePrice}`, "warning");
      }
    }
    if (paymentStatus === "debt" && num(paidAmount) > grandTotal) return notify(t.invalidPaid, "warning");

    const now = new Date().toISOString();
    const existingPurchase = isEditing ? purchases.find((row) => String(row.id) === String(purchaseId)) : null;
    if (isEditing && !existingPurchase) return notify("خریداری پیدا نشد.", "warning");
    const targetPurchaseId = existingPurchase?.id || `purchase-${Date.now()}`;
    const supplier = suppliers.find((row) => String(row.id) === String(supplierId));
    const finalBillNumber = String(billNumber).trim();
    const finalSystemBillNumber = String(existingPurchase?.systemBillNumber || existingPurchase?.systemBillNo || systemBillNumber || nextSequentialPurchaseBill(purchases)).trim();
    const purchase = {
      id: targetPurchaseId,
      supplierId,
      supplierName: supplier?.supplierName || "",
      billNumber: finalBillNumber,
      ...(existingPurchase?.batchNumber != null ? { batchNumber: existingPurchase.batchNumber } : {}),
      systemBillNumber: finalSystemBillNumber,
      purchaseDate,
      currency,
      purchaseCurrency: currency,
      saleCurrency,
      paymentMode: paymentStatus === "paid" ? "cash" : "installment",
      paymentStatus,
      paidAmount: paid,
      shippingCost: num(shippingCost),
      totalAmount: grandTotal,
      remainingAmount: remaining,
      itemCount: items.length,
      createdAt: existingPurchase?.createdAt || now,
      updatedAt: now,
    };

    const detailRows = items.map((row, index) => ({
      ...row,
      cartonUnitsPerUnit: Number(row.cartonUnitsPerUnit),
      batchNo: String(row.batchNo || "").trim(),
      id: row.id || row.lineId || `purchase-item-${targetPurchaseId}-${index + 1}`,
      lineId: row.lineId || row.id || `purchase-line-${targetPurchaseId}-${index + 1}`,
      purchaseId: targetPurchaseId,
      lineTotal: lineTotal(row),
      purchaseCurrency: currency,
      saleCurrency,
      quantity: receivedQuantity(row),
      quantityUnit: "piece",
      priceUnit: "piece",
      receivedQuantity: receivedQuantity(row),
      baseUnit: row.baseUnit || row.unit || "piece",
      purchaseUnit: row.purchaseUnit || row.unit || "piece",
      unitsPerUnit: positiveUnitCount(row.unitsPerUnit),
      createdAt: now,
      updatedAt: now,
    }));
    const movements = items.map((row, index) => ({
      id: stockMovementId("purchase", targetPurchaseId, row.productId, `line-${row.lineId || index + 1}`),
      productId: row.productId,
      movementType: "purchase",
      referenceType: "purchase",
      referenceId: targetPurchaseId,
      referenceNumber: finalBillNumber || finalSystemBillNumber,
      quantityIn: receivedQuantity(row),
      quantityOut: 0,
      quantity: receivedQuantity(row),
      purchaseQuantity: receivedQuantity(row),
      cartonUnitsPerUnit: Number(row.cartonUnitsPerUnit),
      quantityUnit: "piece",
      stockUnit: "piece",
      priceUnit: "piece",
      purchaseUnit: row.purchaseUnit || row.unit || "piece",
      baseUnit: row.baseUnit || row.unit || "piece",
      unitsPerUnit: positiveUnitCount(row.unitsPerUnit),
      unitCost: num(row.purchasePrice),
      purchaseCurrency: currency,
      saleCurrency,
      salePrice: num(row.salePrice),
      manufacturerId: row.manufacturerId || "",
      manufacturerName: row.manufacturerName || "",
      batchNo: String(row.batchNo || "").trim(),
      expiryDate: row.expiryDate || "",
      productionDate: row.productionDate || "",
      purchaseDate: purchaseDate,
      movementDate: purchaseDate,
      createdAt: now,
      updatedAt: now,
    }));


    saveInProgress.current = true;
    setSavingPurchase(true);
    try {
      await savePurchaseRecord(
        { purchases, purchaseItems, stockMovements, products },
        { purchase, editing: isEditing, details: detailRows, movements },
      );
    } catch (error) {
      notify(error.message || "Unable to save purchase transaction.", "error");
      void Promise.all([reloadPurchases(), reloadPurchaseItems(), reloadStockMovements(), reloadProducts()]);
      return;
    } finally {
      saveInProgress.current = false;
      setSavingPurchase(false);
    }

    releaseNavigationLock();
    notify(isEditing ? t.updated : t.saved, "success", { silent: true });
    navigate("/purchasing");
  };

  const cartonSizeLabel = language === "en" ? "Carton size" : language === "ps" ? "د کارتن سایز" : "سایز کارتن";
  const productLabel = language === "en" ? "Product name" : language === "ps" ? "د توکي نوم" : "نام جنس";

  return (
    <div className="purchase-entry-page purchase-carton-entry" dir={direction} inert={savingPurchase}>
      {savingPurchase && createPortal(
        <div className="sale-save-overlay">
          <div className="sale-save-status" role="status" dir={direction}>
            <span className="sale-save-spinner" aria-hidden="true" />
            {{ fa: "در حال ثبت خریداری، لطفاً صبر کنید…", ps: "پېرود ثبتېږي، مهرباني وکړئ انتظار وکړئ…", en: "Saving purchase, please wait…" }[language]}
          </div>
        </div>,
        document.body,
      )}
      <header className="purchase-entry-header">
        <div>
          <button className="purchase-back" type="button" onClick={() => navigate("/purchasing")}><ArrowLeft size={16} />{t.back}</button>
          <h1>{isEditing ? t.editTitle : t.title}</h1>
          <p>{isEditing ? t.editSubtitle : t.subtitle}</p>
        </div>
        <button className="purchase-save-top" type="button" disabled={savingPurchase} onClick={savePurchase}><Check size={17} />{t.save}</button>
      </header>

      <div className="purchase-entry-layout">
        <main className="purchase-entry-main">
          <section className="purchase-items-card">
            <div className="purchase-section-title purchase-section-title-with-meta">
              <div className="purchase-section-heading">
                <ShoppingCart size={18} />
                <h2>{t.invoiceItems}</h2>
              </div>

              <div className="purchase-top-meta">
                <div className="purchase-top-meta-supplier">
                  <label className="purchase-field purchase-top-field">
                    <span className="purchase-supplier-label">
                      <span className="purchase-supplier-label-text"><Truck size={13} />{t.supplier}</span>
                    </span>
                    <div className={`purchase-select-with-add purchase-supplier-control ${quickOpen ? "is-quick-entry" : ""}`}>
                      {quickOpen ? (
                        <>
                          <input
                            className="purchase-inline-supplier-input"
                            autoFocus
                            value={quickName}
                            onChange={(e) => setQuickName(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") addQuickSupplier(); if (e.key === "Escape") { setQuickOpen(false); setQuickName(""); } }}
                            placeholder={t.supplierPlaceholder}
                            aria-label={t.supplierName}
                          />
                          <button className="purchase-inline-supplier-save" type="button" onClick={addQuickSupplier} aria-label={t.add}><Check size={16} /></button>
                          <button className="purchase-inline-supplier-cancel" type="button" onClick={() => { setQuickOpen(false); setQuickName(""); }} aria-label={t.cancel}><X size={16} /></button>
                        </>
                      ) : (
                        <>
                          <button
                            className={`purchase-supplier-info-toggle ${supplierInfoOpen ? "active" : ""}`}
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              setSupplierInfoOpen((open) => !open);
                            }}
                            aria-label={t.supplierInfo}
                            title={t.supplierInfo}
                          >
                            <Info size={14} />
                          </button>
                          <PartySearchSelect
                            records={suppliers}
                            value={supplierId}
                            language={language}
                            placeholder={t.selectSupplier}
                            onChange={(id) => {
                              setSupplierId(id);
                              setSupplierInfoOpen(false);
                            }}
                          />
                          <button className="purchase-inline-supplier-add" type="button" onClick={() => { setSupplierInfoOpen(false); setQuickOpen(true); }} aria-label={t.quickSupplier}><Plus size={17} /></button>
                        </>
                      )}
                    </div>
                  </label>

                  {supplierInfoOpen && (
                    <div className="purchase-supplier-info-panel">
                      {selectedSupplier ? (
                        <>
                          <div className="purchase-supplier-info-head">
                            <strong>{selectedSupplier.supplierName || "—"}</strong>
                            <small>{t.supplierInfo}</small>
                          </div>
                          <div className="purchase-supplier-info-grid">
                            <div><span>{t.contactPerson}</span><strong>{selectedSupplier.contactPerson || "—"}</strong></div>
                            <div><span>{t.phone}</span><strong dir="ltr">{selectedSupplier.phone || selectedSupplier.contact || "—"}</strong></div>
                            <div className="purchase-supplier-info-wide"><span>{t.address}</span><strong>{selectedSupplier.address || "—"}</strong></div>
                            <div><span>{t.openingBalance}</span><strong dir="ltr">{money(selectedSupplier.openingBalance || 0)} {supplierBalanceCurrency(selectedSupplier)}</strong></div>
                          </div>
                        </>
                      ) : (
                        <div className="purchase-supplier-info-empty">{t.supplierInfoEmpty}</div>
                      )}
                    </div>
                  )}
                </div>

                <label className="purchase-field purchase-top-field">
                  <span dir="ltr">PUR NO</span>
                  <input dir="ltr" value={systemBillNumber} readOnly />
                </label>

                <label className="purchase-field purchase-top-field purchase-top-bill">
                  <span>{t.billNumber}</span>
                  <input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
                </label>

                <label className="purchase-field purchase-top-field purchase-top-currency">
                  <span>{language === "en" ? "Purchase currency" : language === "ps" ? "د پېرود اسعار" : "اسعار خرید"}</span>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                </label>

                <label className="purchase-field purchase-top-field purchase-top-currency">
                  <span>{language === "en" ? "Sale currency" : language === "ps" ? "د پلور اسعار" : "اسعار فروش"}</span>
                  <select value={saleCurrency} onChange={(e) => setSaleCurrency(e.target.value)}>
                    {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                </label>

                <label className="purchase-field purchase-top-field purchase-top-date">
                  <span>{t.date}</span>
                  <ShamsiDateInput value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
                </label>
              </div>

              <span className="purchase-items-count">{items.length}</span>
            </div>
            <div className="purchase-items-list">
              <div className="purchase-carton-grid">
                {items.length > 0 && (
                  <div className="purchase-carton-grid-head" aria-hidden="true">
                    {[productLabel, t.company, cartonSizeLabel, t.actualQty, t.pieceQty, t.unitPrice, `${t.salePrice} (${saleCurrency})`, t.total, language === "en" ? "Batch Number" : "بچ نمبر", t.itemPurchaseDate, t.expiryDate, ""].map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                  </div>
                )}
                {items.map((row) => (
                  <article className="purchase-item-row purchase-keyboard-row" key={row.lineId || row.id}>
                    <div className="purchase-item-name">
                      <span className="purchase-item-product-label">{productLabel}</span>
                      <strong title={row.productName}>{row.productName}</strong>
                      <small>{row.group || "—"} · {t.purchaseUnit}: {unitLabel(row.purchaseUnit)}</small>
                    </div>
                    <div className="purchase-company-field">
                      <span>{t.company}</span>
                      <PartySearchSelect
                        records={manufacturers.filter(Boolean)}
                        value={row.manufacturerId}
                        placeholder={t.selectCompany}
                        language={language}
                        partyType="manufacturer"
                        portal
                        onChange={(id) => {
                          const selected = manufacturers.find((item) => String(item?.id) === id);
                          updateItemField(row.lineId, { manufacturerId: id, manufacturerName: manufacturerName(selected) });
                        }}
                      />
                    </div>
                    <label>
                      <span>{cartonSizeLabel}</span>
                      <input
                        aria-label={cartonSizeLabel}
                        type="text"
                        dir="ltr"
                        value={row.cartonUnitsPerUnit}
                        readOnly
                      />
                    </label>
                    <label>
                      <span>{t.actualQty}</span>
                      <input
                        aria-label={t.actualQty}
                        ref={(node) => { if (node) quantityInputRefs.current.set(String(row.lineId), node); else quantityInputRefs.current.delete(String(row.lineId)); }}
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        min="0"
                        step="0.01"
                        value={displayDecimalInput(row.cartonQuantity)}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLineQuantity(row.lineId, e.target.value, "carton")}
                      />
                    </label>
                    <label>
                      <span>{t.pieceQty}</span>
                      <input
                        aria-label={t.pieceQty}
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={displayDecimalInput(row.receivedQuantity)}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLineQuantity(row.lineId, e.target.value, "piece")}
                      />
                    </label>
                    <label>
                      <span>{t.unitPrice}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        min="0"
                        step="0.01"
                        value={displayDecimalInput(row.purchasePrice)}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateItem(row.lineId, "purchasePrice", e.target.value)}
                      />
                    </label>
                    <label className="purchase-sale-price-field">
                      <span>{t.salePrice} ({saleCurrency})</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={displayDecimalInput(row.salePrice ?? "")}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateItem(row.lineId, "salePrice", e.target.value)}
                      />
                    </label>
                    <div className="purchase-line-total">
                      <span>{t.total}</span>
                      <strong>{money(lineTotal(row))} {currency}</strong>
                    </div>
                    <label className="purchase-batch-field">
                      <span>{language === "en" ? "Batch Number" : "بچ نمبر"}</span>
                      <input type="text" dir="ltr" value={row.batchNo || ""}
                        aria-label={language === "en" ? "Batch Number" : "بچ نمبر"}
                        onChange={(e) => updateItemField(row.lineId, { batchNo: e.target.value })} />
                    </label>
                    <div className="purchase-item-date-field">
                      <label htmlFor={`purchase-date-${row.lineId}`}><span>{t.itemPurchaseDate}</span></label>
                      <input
                        id={`purchase-date-${row.lineId}`}
                        type="date"
                        lang="en"
                        value={(row.productionDate || "").slice(0, 10)}
                        onChange={(e) => updateItemField(row.lineId, { productionDate: e.target.value })}
                      />
                    </div>
                    <label className="purchase-expiry-field">
                      <span>{t.expiryDate}</span>
                      <input
                        type="date"
                        lang="en"
                        value={row.expiryDate || ""}
                        onChange={(e) => updateItemField(row.lineId, { expiryDate: e.target.value })}
                      />
                    </label>
                    <button className="purchase-remove" type="button" title={t.remove} onClick={() => removeItem(row.lineId)}><Trash2 size={16} /></button>
                  </article>
                ))}
              </div>

              <div
                className="purchase-inline-search-row"
                ref={searchAreaRef}
                onBlur={handleSearchAreaBlur}
              >
                <div className="purchase-inline-search-box">
                  <Search size={18} />
                  <input
                    ref={searchInputRef}
                    value={query}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(event) => { setQuery(event.target.value); setSearchFocused(true); }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={t.searchPlaceholder}
                    autoComplete="off"
                  />
                </div>
                {searchFocused && query.trim() && (
                  <div className={`purchase-inline-search-results purchase-product-search-results ${results.length ? "has-results" : "is-empty"}`}>
                    <div className="purchase-search-results-head"><span>{t.results}</span><small>{results.length}</small></div>
                    {results.length ? (
                      <>
                      <div className="apg-picker-header" aria-hidden="true"><span>نام جنس</span><span>کمپنی سازنده</span><span>کشور</span><span>قیمت خرید</span></div>
                      <div className="purchase-inline-result-list purchase-product-result-list">
                        {results.map((product, index) => (
                          <button
                            ref={(node) => {
                              if (node) resultButtonRefs.current.set(index, node);
                              else resultButtonRefs.current.delete(index);
                            }}
                            type="button"
                            className={`purchase-inline-result ${index === activeResultIndex ? "active" : ""}`}
                            data-result-index={index}
                            key={product.id}
                            onMouseDown={(event) => event.preventDefault()}
                            onFocus={() => setActiveResultIndex(index)}
                            onMouseEnter={() => setActiveResultIndex(index)}
                            onKeyDown={(event) => handleResultKeyDown(event, product, index)}
                            onClick={() => addProduct(product)}
                          >
                            <span className="apg-picker-product"><strong>{productDisplayName(product)}</strong><small>{unitLabel(product.productUnit || "piece")} · 1 = {productPiecesPerUnit(product)} {unitLabel("piece")}</small></span>
                            <span className="apg-picker-maker">{product.manufacturerName || product.companyName || product.company || "—"}</span>
                            <span className="apg-picker-country">{countryNameById(productCountries, product.countryId, language, product.madeIn || "—")}</span>
                            <em className="apg-picker-price">{money(productPricePerPiece(product, "purchasePrice"))} {product.purchaseCurrency || currency}</em>
                          </button>
                        ))}
                      </div>
                      </>
                    ) : (
                      <div className="purchase-no-result"><PackageSearch size={22} /><span>{productsLoaded ? t.searchHint : "..."}</span></div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="purchase-final-panel">
              <section className="purchase-side-card purchase-summary-card purchase-summary-inline">
                <div className="purchase-side-title"><ShoppingCart size={17} /><strong>{t.grandTotal}</strong></div>
                <div className="purchase-summary-grid">
                  <div className="purchase-summary-row"><span>{t.itemCount}</span><strong>{items.length.toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong></div>
                  <div className="purchase-summary-row"><span>{t.subtotal}</span><strong>{money(subtotal)} {currency}</strong></div>
                  {num(shippingCost) > 0 && (
                    <div className="purchase-summary-row"><span>{t.shippingCost}</span><strong>{money(shippingCost)} {currency}</strong></div>
                  )}
                  <div className="purchase-summary-row purchase-summary-grand"><span>{t.grandTotal}</span><strong>{money(grandTotal)} {currency}</strong></div>
                  <div className="purchase-summary-row"><span>{t.paid}</span><strong>{money(paid)} {currency}</strong></div>
                  <div className={`purchase-summary-row ${remaining > 0 ? "has-debt" : ""}`}><span>{t.remaining}</span><strong>{money(remaining)} {currency}</strong></div>
                </div>
              </section>

              <section className="purchase-side-card purchase-final-payment-card">
                <div className="purchase-side-title"><WalletCards size={17} /><strong>{t.paymentStatus}</strong></div>
                <div className="purchase-payment-options">
                  <button type="button" className={paymentStatus === "paid" ? "active" : ""} onClick={() => setPaymentStatus("paid")}>{t.paidFull}</button>
                  <button type="button" className={paymentStatus === "debt" ? "active" : ""} onClick={() => setPaymentStatus("debt")}>{t.debt}</button>
                </div>
                <label className="purchase-field">
                  <span>{t.paidAmount}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    min="0"
                    max={grandTotal}
                    step="0.01"
                    value={paymentStatus === "debt" ? displayDecimalInput(paidAmount) : plainAmount(grandTotal)}
                    disabled={paymentStatus !== "debt"}
                    onChange={(e) => setPaidAmount(cleanDecimalInput(e.target.value))}
                  />
                </label>
                <div className="purchase-payment-record"><span>{t.paid}</span><strong>{paymentStatus === "paid" ? t.paidFull : `${money(paid)} ${currency}`}</strong></div>
                <button className="purchase-final-save" type="button" disabled={savingPurchase} onClick={savePurchase}><Check size={17} />{t.save}</button>
              </section>
            </div>
          </section>

        </main>
      </div>
    </div>
  );
}

export default PurchaseNew;
