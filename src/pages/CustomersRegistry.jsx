import PagedList from "../components/PagedList";
import DecimalInput from "../components/DecimalInput";
import { useSearchResultReset } from "../hooks/useSearchResultReset";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveCustomerRecord } from "../utils/browserStorage";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Building2, Check, Edit3, MapPin, Phone, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import { useJsonCollection } from "../hooks/useJsonCollection";
import { confirmAction } from "../utils/confirmDialog";
import { notify } from "../utils/notify";
import ShamsiDateInput from "../components/ShamsiDateInput";
import "./CustomersRegistry.css";
import "./CustomersRegistryCategory.css";

// Normalize names before comparing, so visually identical Dari/Pashto names match.
const normalizeCustomerName = (value) => String(value ?? "")
  .normalize("NFKC")
  .replace(/[\u064A\u0649]/g, "ی")
  .replace(/\u0643/g, "ک")
  .replace(/[\u064B-\u065F\u0670\u200C\u200D\u0640]/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLocaleLowerCase();

const rtlLanguages = new Set(["fa", "ps"]);
const labelsByLanguage = {
  en: {
    title: "Customers",
    subtitle: "Register and manage customer records.",
    add: "Register Customer",
    search: "Search customers...",
    empty: "No customers have been registered yet.",
    modalTitle: "Register New Customer",
    modalEditTitle: "Edit Customer",
    modalSubtitle: "Enter the customer's contact and account information.",
    customerType: "Customer Type",
    category: "Category", addCategory: "Add category", categoryPlaceholder: "Enter category name",
    individual: "Individual",
    business: "Business",
    fullName: "Full Name",
    companyName: "Company / Business Name",
    phone: "Phone Number",
    alternatePhone: "Alternate Phone",
    email: "Email Address",
    idNumber: "National ID / Tax ID",
    address: "Address",
    city: "City",
    province: "Province / State",
    country: "Country",
    currency: "Currency",
    openingBalance: "Opening Balance",
    balanceSide: "Balance Type",
    ourReceivable: "Our Receivable",
    customerReceivable: "Customer Receivable",
    noReceivable: "None",
    openingBalanceDate: "Opening Balance Date",
    creditLimit: "Credit Limit",
    status: "Status",
    active: "Active",
    inactive: "Inactive",
    notes: "Notes",
    save: "Save Customer",
    update: "Update Customer",
    cancel: "Cancel",
    required: "Full name and phone number are required.",
    fullNameRequired: "Please enter the full name.",
    phoneRequired: "Please enter the phone number.",
    duplicateName: "A customer with this name already exists. Please choose a different name.",
    saved: "Customer saved successfully.",
    deleted: "Customer deleted successfully.",
    confirmDelete: "Delete this customer?",
    customer: "Customer",
    contact: "Contact",
    location: "Location",
    balance: "Opening Balance",
    actions: "Actions",
    count: "Customers",
    ledger: "Customer Ledger",
    ledgerSubtitle: "Purchases, payments and running balance for this customer.",
    date: "Date",
    type: "Type",
    reference: "Reference",
    description: "Description",
    purchase: "Purchase",
    payment: "Payment",
    debit: "Debit",
    credit: "Credit",
    runningBalance: "Balance",
    finalBalance: "Final Balance",
    close: "Close",
    openingEntry: "Opening balance",
    samplePurchase1: "Medicine purchase invoice",
    samplePayment1: "Cash payment received",
    samplePurchase2: "Second purchase invoice",
  },
  fa: {
    title: "مشتریان",
    subtitle: "ثبت و مدیریت معلومات مشتریان.",
    add: "ثبت مشتری جدید",
    search: "جستجوی مشتریان...",
    empty: "تا هنوز مشتری ثبت نشده است.",
    modalTitle: "ثبت مشتری جدید",
    modalEditTitle: "ویرایش مشتری",
    modalSubtitle: "معلومات تماس و حساب مشتری را وارد کنید.",
    customerType: "نوع مشتری",
    category: "کتگوری", addCategory: "افزودن کتگوری", categoryPlaceholder: "نام کتگوری را وارد کنید",
    individual: "شخصی",
    business: "شرکتی",
    fullName: "نام مکمل",
    companyName: "نام شرکت / تجارت",
    phone: "شماره تماس",
    alternatePhone: "شماره تماس دوم",
    email: "ایمیل",
    idNumber: "تذکره / نمبر مالیاتی",
    address: "آدرس",
    city: "شهر",
    province: "ولایت",
    country: "کشور",
    currency: "واحد پولی",
    openingBalance: "بیلانس افتتاحیه",
    balanceSide: "حالت بیلانس",
    ourReceivable: "طلب ما",
    customerReceivable: "طلب مشتری",
    noReceivable: "هیچ‌کدام",
    openingBalanceDate: "تاریخ بیلانس افتتاحیه",
    creditLimit: "حد اعتبار",
    status: "حالت",
    active: "فعال",
    inactive: "غیرفعال",
    notes: "ملاحظات",
    save: "ذخیره مشتری",
    update: "ثبت تغییرات",
    cancel: "لغو",
    required: "نام مکمل و شماره تماس ضروری است.",
    fullNameRequired: "لطفاً نام مکمل را وارد کنید.",
    phoneRequired: "لطفاً شماره تماس را وارد کنید.",
    duplicateName: "مشتری با این نام قبلاً ثبت شده است. لطفاً نام دیگری وارد کنید.",
    saved: "مشتری با موفقیت ذخیره شد.",
    deleted: "مشتری حذف شد.",
    confirmDelete: "این مشتری حذف شود؟",
    customer: "مشتری",
    contact: "تماس",
    location: "آدرس",
    balance: "بیلانس افتتاحیه",
    actions: "عملیات",
    count: "تعداد مشتریان",
    ledger: "لیجر مشتری",
    ledgerSubtitle: "خریداری‌ها، پرداخت‌ها و بیلانس جاری این مشتری.",
    date: "تاریخ",
    type: "نوع",
    reference: "مرجع",
    description: "توضیحات",
    purchase: "خریداری",
    payment: "پرداخت",
    debit: "بدهکار",
    credit: "بستانکار",
    runningBalance: "بیلانس",
    finalBalance: "بیلانس نهایی",
    close: "بستن",
    openingEntry: "بیلانس افتتاحیه",
    samplePurchase1: "خریداری دوا - بل",
    samplePayment1: "پرداخت نقدی مشتری",
    samplePurchase2: "خریداری دوم",
  },
  ps: {
    title: "پېرودونکي",
    subtitle: "د پېرودونکو معلومات ثبت او اداره کړئ.",
    add: "نوی پېرودونکی ثبت کړئ",
    search: "پېرودونکي ولټوئ...",
    empty: "تر اوسه کوم پېرودونکی نه دی ثبت شوی.",
    modalTitle: "نوی پېرودونکی ثبت کړئ",
    modalEditTitle: "د پېرودونکي سمون",
    modalSubtitle: "د پېرودونکي د اړیکې او حساب معلومات ولیکئ.",
    customerType: "د پېرودونکي ډول",
    category: "کټګوري", addCategory: "کټګوري اضافه کړئ", categoryPlaceholder: "د کټګورۍ نوم ولیکئ",
    individual: "شخصي",
    business: "شرکت",
    fullName: "بشپړ نوم",
    companyName: "د شرکت / کاروبار نوم",
    phone: "د اړیکې شمېره",
    alternatePhone: "دوهمه شمېره",
    email: "برېښنالیک",
    idNumber: "تذکره / مالیاتي شمېره",
    address: "پته",
    city: "ښار",
    province: "ولایت",
    country: "هېواد",
    currency: "د پیسو واحد",
    openingBalance: "افتتاحي بیلانس",
    balanceSide: "د بیلانس حالت",
    ourReceivable: "زموږ طلب",
    customerReceivable: "د پېرودونکي طلب",
    noReceivable: "هېڅ‌یو نه",
    openingBalanceDate: "د افتتاحي بیلانس نېټه",
    creditLimit: "د اعتبار حد",
    status: "حالت",
    active: "فعال",
    inactive: "غیرفعال",
    notes: "یادښتونه",
    save: "پېرودونکی ثبت کړئ",
    update: "بدلونونه ثبت کړئ",
    cancel: "لغوه",
    required: "بشپړ نوم او د اړیکې شمېره اړینه ده.",
    fullNameRequired: "مهرباني وکړئ بشپړ نوم ولیکئ.",
    phoneRequired: "مهرباني وکړئ د اړیکې شمېره ولیکئ.",
    duplicateName: "په دې نوم مشتری مخکې ثبت شوی دی. مهرباني وکړئ بل نوم ولیکئ.",
    saved: "پېرودونکی په بریالیتوب ثبت شو.",
    deleted: "پېرودونکی حذف شو.",
    confirmDelete: "دا پېرودونکی حذف شي؟",
    customer: "پېرودونکی",
    contact: "اړیکه",
    location: "پته",
    balance: "افتتاحي بیلانس",
    actions: "عملیات",
    count: "پېرودونکي",
    ledger: "د پېرودونکي لیجر",
    ledgerSubtitle: "د دې پېرودونکي پېرودنې، تادیات او روان بیلانس.",
    date: "نېټه",
    type: "ډول",
    reference: "مرجع",
    description: "تفصیل",
    purchase: "پېرودنه",
    payment: "تادیه",
    debit: "بدهکار",
    credit: "بستانکار",
    runningBalance: "بیلانس",
    finalBalance: "وروستی بیلانس",
    close: "بندول",
    openingEntry: "افتتاحي بیلانس",
    samplePurchase1: "د دوا پېرودنې بل",
    samplePayment1: "نغدي تادیه",
    samplePurchase2: "دوهمه پېرودنه",
  },
};

const blankForm = {
  fullName: "",
  companyName: "",
  categoryId: "",
  categoryName: "",
  phone: "",
  address: "",
  currency: "AFN",
  openingBalance: "0",
  balanceSide: "ours",
  openingBalanceDate: "",
  status: "active",
  notes: "",
};

export default function CustomersRegistry({ modalOnly = false, onClose, onSaved, initialCurrency = "AFN" }) {
  const language = localStorage.getItem("afghan-power-language") || "en";
  const t = labelsByLanguage[language] || labelsByLanguage.en;
  const isRtl = rtlLanguages.has(language);
  const [customers, setCustomers, reloadCustomers] = useJsonCollection("customerRegistry");
  const [customerCategories, setCustomerCategories] = useJsonCollection("customerCategories");
  const [query, setQuery] = useState("");
  useSearchResultReset(setQuery);
  const [isOpen, setIsOpen] = useState(modalOnly);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const customerSaveInProgress = useRef(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => ({ ...blankForm, currency: initialCurrency }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((item) =>
      [item.fullName, item.companyName, item.categoryName, item.phone, item.address]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    );
  }, [customers, query]);

  const openCreate = () => {
    setEditingId(null);
    setForm(blankForm);
    setFieldErrors({});
    setIsOpen(true);
  };

  const openEdit = (item) => {
    setEditingId(item.id);
    setForm({
      ...blankForm,
      ...item,
      openingBalance: Math.abs(Number(item.openingBalance || 0)),
      balanceSide: Number(item.openingBalance || 0) < 0 ? "customer" : Number(item.openingBalance || 0) > 0 ? "ours" : "none",
      openingBalanceDate: item.openingBalanceDate || item.createdAt?.slice(0, 10) || "",
    });
    setFieldErrors({});
    setIsOpen(true);
  };

  const closeModal = () => {
    if (customerSaveInProgress.current) return;
    setIsOpen(false);
    setFieldErrors({});
    onClose?.();
  };
  const addCategory = async () => {
    const name = categoryDraft.trim().replace(/\s+/g, " ");
    if (!name) return;
    const existing = customerCategories.find((item) => String(item.name || "").trim().toLowerCase() === name.toLowerCase());
    const row = existing || { id: `customer-category-${Date.now()}`, name, createdAt: new Date().toISOString() };
    if (!existing && !(await setCustomerCategories([...customerCategories, row]))) return;
    setForm((current) => ({ ...current, categoryId: row.id, categoryName: row.name }));
    setCategoryDraft("");
    setAddingCategory(false);
  };
  const change = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  };

  const saveCustomer = async (event) => {
    event.preventDefault();
    if (customerSaveInProgress.current) return;
    const nextErrors = {};
    if (!form.fullName.trim()) nextErrors.fullName = t.fullNameRequired;
    if (!form.phone.trim()) nextErrors.phone = t.phoneRequired;
    const normalizedName = normalizeCustomerName(form.fullName);
    if (normalizedName && customers.some((item) =>
      item.id !== editingId && normalizeCustomerName(item.fullName) === normalizedName
    )) nextErrors.fullName = t.duplicateName;
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    const {
      customerType: _customerType,
      alternatePhone: _alternatePhone,
      email: _email,
      idNumber: _idNumber,
      city: _city,
      province: _province,
      country: _country,
      creditLimit: _creditLimit,
      balanceSide,
      ...visibleForm
    } = form;

    const record = {
      ...visibleForm,
      fullName: form.fullName.trim(),
      companyName: form.companyName.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      openingBalance: balanceSide === "none" ? 0 : Math.abs(Number(form.openingBalance || 0)) * (balanceSide === "customer" ? -1 : 1),
      updatedAt: new Date().toISOString(),
    };

    const previous = customers.find(item => item.id === editingId);
    const savedRecord = { ...previous, ...record, id: editingId || `CUS-${crypto.randomUUID()}`, createdAt: previous?.createdAt || new Date().toISOString() };
    customerSaveInProgress.current = true;
    setSavingCustomer(true);
    try {
      await saveCustomerRecord(savedRecord, Boolean(editingId), customers);
    } catch (error) {
      notify(error.message, "error");
      void reloadCustomers();
      return;
    } finally {
      customerSaveInProgress.current = false;
      setSavingCustomer(false);
    }
    closeModal();
    onSaved?.(savedRecord);
    notify(t.saved, "success", { silent: true });
  };

  const removeCustomer = async (item) => {
    const confirmed = await confirmAction({
      title: t.confirmDelete,
      message: item.fullName || item.companyName || t.confirmDelete,
      confirmText: t.delete || "Delete",
      cancelText: t.cancel,
    });
    if (!confirmed) return;
    const ok = await setCustomers((current) => current.filter((row) => row.id !== item.id));
    if (ok !== false) notify(t.deleted, "success");
  };


  return (
    <div className={modalOnly ? undefined : "customer-registry-page"} dir={isRtl ? "rtl" : "ltr"}>
      {!modalOnly && <>
      <div className="customer-registry-heading">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <button className="customer-primary-btn" type="button" onClick={openCreate}>
          <Plus size={18} /> {t.add}
        </button>
      </div>

      <div className="customer-registry-toolbar">
        <div className="customer-search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => { setQuery(e.target.value); }} placeholder={t.search} />
        </div>
        <div className="customer-count"><UsersIcon /> <strong>{customers.length}</strong> {t.count}</div>
      </div>

      <div className="customer-table-card">
        <PagedList rows={filtered} filters={[query]} kind="customer">
          {(pageRows) => (
            <div className="customer-table-wrap">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>{t.customer}</th>
                    <th>{t.contact}</th>
                    <th>{t.location}</th>
                    <th>{t.balance}</th>
                    <th>{t.status}</th>
                    <th>{t.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((item) => (
                    <tr data-search-kind="customer" data-search-id={item.id} key={item.id} className="customer-clickable-row" onClick={() => navigate(`/customer-detail/${encodeURIComponent(item.id)}`)}>
                      <td>
                        <div className="customer-name-cell">
                          <span className="customer-avatar"><UserRound size={18} /></span>
                          <div><strong>{item.fullName}</strong><small>{[item.companyName, item.categoryName].filter(Boolean).join(" · ") || "—"}</small></div>
                        </div>
                      </td>
                      <td><strong>{item.phone}</strong></td>
                      <td>{item.address || "—"}</td>
                      <td>{Number(item.openingBalance || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}</td>
                      <td><span className={`customer-status ${item.status}`}>{item.status === "inactive" ? t.inactive : t.active}</span></td>
                      <td>
                        <div className="customer-row-actions">
                          <button type="button" onClick={(e) => { e.stopPropagation(); openEdit(item); }} aria-label="Edit"><Edit3 size={16} /></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); removeCustomer(item); }} aria-label="Delete"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!filtered.length && <tr><td className="customer-empty" colSpan="6">{t.empty}</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </PagedList>
      </div>


      </>}
      {isOpen && createPortal(
        <div
          className="customer-modal-layer"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            className="customer-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
            dir={isRtl ? "rtl" : "ltr"}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="customer-modal-head">
              <div><h2 id="customer-modal-title">{editingId ? t.modalEditTitle : t.modalTitle}</h2><p>{t.modalSubtitle}</p></div>
              <button type="button" className="customer-close-btn" onClick={closeModal}><X size={20} /></button>
            </div>

            <form onSubmit={saveCustomer}>
              <div className="customer-form-body">
                <section className="customer-form-section">
                  <div className="customer-section-title"><UserRound size={18} /><span>{t.customer}</span></div>
                  <div className="customer-form-grid">
                    <label className={`customer-field ${fieldErrors.fullName ? "has-error" : ""}`}><span>{t.fullName} *</span><input value={form.fullName} onChange={(e) => change("fullName", e.target.value)} aria-invalid={Boolean(fieldErrors.fullName)} aria-describedby={fieldErrors.fullName ? "customer-full-name-error" : undefined} autoFocus />{fieldErrors.fullName && <small id="customer-full-name-error" className="customer-field-error" role="alert">{fieldErrors.fullName}</small>}</label>
                    <label className="customer-field customer-span-6"><span>{t.companyName}</span><div className="customer-input-icon"><Building2 size={17} /><input value={form.companyName} onChange={(e) => change("companyName", e.target.value)} /></div></label>
                    <label className="customer-field customer-span-6"><span>{t.category}</span><div className={`customer-category-control ${addingCategory ? "is-adding" : ""}`}>{addingCategory ? <input value={categoryDraft} onChange={(e) => setCategoryDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } if (e.key === "Escape") { setCategoryDraft(""); setAddingCategory(false); } }} placeholder={t.categoryPlaceholder} autoFocus/> : <select value={form.categoryId || ""} onChange={(e) => { const selected = customerCategories.find((item) => String(item.id) === String(e.target.value)); setForm((current) => ({ ...current, categoryId: e.target.value, categoryName: selected?.name || "" })); }}><option value="">—</option>{customerCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}<button type="button" onClick={addingCategory ? addCategory : () => setAddingCategory(true)} title={t.addCategory} aria-label={t.addCategory}>{addingCategory ? <Check size={16}/> : <Plus size={16}/>}</button></div></label>
                  </div>
                </section>

                <section className="customer-form-section">
                  <div className="customer-section-title"><Phone size={18} /><span>{t.contact}</span></div>
                  <div className="customer-form-grid">
                    <label className={`customer-field ${fieldErrors.phone ? "has-error" : ""}`}><span>{t.phone} *</span><input value={form.phone} onChange={(e) => change("phone", e.target.value)} aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? "customer-phone-error" : undefined} />{fieldErrors.phone && <small id="customer-phone-error" className="customer-field-error" role="alert">{fieldErrors.phone}</small>}</label>
                  </div>
                </section>

                <section className="customer-form-section">
                  <div className="customer-section-title"><MapPin size={18} /><span>{t.location}</span></div>
                  <div className="customer-form-grid">
                    <label className="customer-field customer-span-6"><span>{t.address}</span><input value={form.address} onChange={(e) => change("address", e.target.value)} /></label>
                  </div>
                </section>

                <section className="customer-form-section">
                  <div className="customer-section-title"><Building2 size={18} /><span>{t.balance}</span></div>
                  <div className="customer-form-grid">
                    <label className="customer-field customer-span-4"><span>{t.currency}</span><select value={form.currency} onChange={(e) => change("currency", e.target.value)}><option value="AFN">AFN</option><option value="USD">USD</option><option value="INR">INR</option><option value="EUR">EUR</option></select></label>
                    <label className="customer-field customer-span-4"><span>{t.balanceSide}</span><select value={form.balanceSide} onChange={(e) => { const side = e.target.value; change("balanceSide", side); if (side === "none") change("openingBalance", "0"); }}><option value="ours">{t.ourReceivable}</option><option value="customer">{t.customerReceivable}</option><option value="none">{t.noReceivable}</option></select></label>
                    <label className="customer-field customer-span-4"><span>{t.openingBalance}</span><DecimalInput lang="en" min="0" value={form.openingBalance} onChange={(e) => change("openingBalance", e.target.value)} /></label>
                    <label className="customer-field customer-span-4"><span>{t.openingBalanceDate}</span><ShamsiDateInput required={Number(form.openingBalance || 0) !== 0} value={form.openingBalanceDate} onChange={(e) => change("openingBalanceDate", e.target.value)} /></label>
                    <label className="customer-field customer-span-4"><span>{t.status}</span><select value={form.status} onChange={(e) => change("status", e.target.value)}><option value="active">{t.active}</option><option value="inactive">{t.inactive}</option></select></label>
                    <label className="customer-field customer-span-2"><span>{t.notes}</span><textarea rows="4" value={form.notes} onChange={(e) => change("notes", e.target.value)} /></label>
                  </div>
                </section>
              </div>

              <div className="customer-modal-footer">
                <button type="button" className="customer-secondary-btn" onClick={closeModal}>{t.cancel}</button>
                <button type="submit" className="customer-primary-btn" disabled={savingCustomer}>{editingId ? t.update : t.save}</button>
              </div>
            </form>
          </section>
        </div>,
        document.body
      )}
    </div>
  );
}

function UsersIcon() {
  return <UserRound size={16} />;
}
