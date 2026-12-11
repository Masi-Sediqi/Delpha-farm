import SearchRecordHighlight from "./components/SearchRecordHighlight";
import {
  lazy,
  Suspense,
  useEffect,
  useState,
} from "react";

import {
  Routes,
  Route,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  FileBarChart,
  LayoutDashboard,
  MoreHorizontal,
  ReceiptText,
  Settings as SettingsIcon,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Undo2,
  RotateCcw,
  Users,
  BadgeDollarSign,
  BookOpenCheck,
  Landmark,
  Banknote,
  Boxes,
  CalendarClock,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import appLogo from "./assets/logo.png";
import Header from "./components/Header";
import GlobalTableEnhancer from "./components/GlobalTableEnhancer";
import ConfirmDialogHost from "./components/ConfirmDialogHost";
import StartupSplash from "./components/StartupSplash";
import PageLoader, { PageTransition } from "./components/PageLoader";
import StockBootstrap from "./components/StockBootstrap";
import ProductMasterDataBootstrap from "./components/ProductMasterDataBootstrap";
import ToastHost from "./components/ToastHost";
import { useJsonCollection } from "./hooks/useJsonCollection";
import { notify } from "./utils/notify";
import { canViewModule, createFullPermissions, hasPermission, moduleKeyForPath } from "./utils/permissions";
import { IS_DEMO, APP_MODE, environmentStorageKey } from "./config/appConfig";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Suppliers = lazy(() => import("./pages/Suppliers"));
const SupplierDetail = lazy(() => import("./pages/SupplierDetail"));
const Products = lazy(() => import("./pages/Products"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Purchasing = lazy(() => import("./pages/Purchasing"));
const Payables = lazy(() => import("./pages/Payables"));
const PrintPayablesBatch = lazy(() => import("./pages/PrintPayablesBatch"));
const PurchaseNew = lazy(() => import("./pages/PurchaseNew"));
const PurchaseDetail = lazy(() => import("./pages/PurchaseDetail"));
const PrintPurchase = lazy(() => import("./pages/PrintPurchase"));
const CustomersRegistry = lazy(() => import("./pages/CustomersRegistry"));
const CustomerDetail = lazy(() => import("./pages/CustomerDetail"));
const SalesRegister = lazy(() => import("./pages/SalesRegister"));
const SaleNew = lazy(() => import("./pages/SaleNew"));
const Receivables = lazy(() => import("./pages/Receivables"));
const PrintReceivablesBatch = lazy(() => import("./pages/PrintReceivablesBatch"));
const SaleReturns = lazy(() => import("./pages/SaleReturns"));
const CashFlow = lazy(() => import("./pages/CashJournal"));
const ReceivablesPayables = lazy(() => import("./pages/ReceivablesPayables"));
const GeneralJournal = lazy(() => import("./pages/GeneralJournal"));
const Banks = lazy(() => import("./pages/Banks"));
const CashCount = lazy(() => import("./pages/CashCount"));
const Inventory = lazy(() => import("./pages/Inventory"));
const InventoryExpiry = lazy(() => import("./pages/InventoryExpiry"));
const SaleDetail = lazy(() => import("./pages/SaleDetail"));
const Reports = lazy(() => import("./pages/Reports"));
const Trash = lazy(() => import("./pages/Trash"));
const Settings = lazy(() => import("./pages/Settings"));
const Accounts = lazy(() => import("./pages/Accounts"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const Login = lazy(() => import("./pages/Login"));
const License = lazy(() => import("./pages/License"));


const defaultAdminAccount = {
  id: "default-admin",
  fullName: "System Admin",
  email: "admin@gmail.com",
  password: "mynameisadmin",
  secondaryPassword: "",
  role: "Admin",
  status: "Active",
  permissions: createFullPermissions(),
  isDefaultAdmin: true,
  createdAt: "2026-07-18",
};


const sessionStorageKey = environmentStorageKey("isp-system-session");
const appThemeStorageKey = "afghan-power-theme";
const appLanguageStorageKey = "afghan-power-language";
const rtlLanguages = new Set(["fa", "ps"]);
const shellLabels = {
  en: {
    dashboard: "Dashboard",
    suppliers: "Suppliers",
    products: "Products",
    purchasing: "Purchasing",
    payables: "Payables",
    customerRegistry: "Customers",
    salesRegister: "Sales",
    receivables: "Receivables",
    saleReturns: "Sale Returns",
    inventory: "Inventory",
    inventoryExpiry: "Expiry Dates",
    banks: "Banks",
    cashCount: "Cash Count",
    expenses: "Expenses",
    cashJournal: "Cash Journal",
    accounts: "Accounts",
    receivablesPayables: "Receivables & Payables",
    generalJournal: "General Journal",
    reports: "Reports",
    trash: "Trash",
    settings: "Settings",
  },
  fa: {
    dashboard: "داشبورد",
    suppliers: "تأمین‌کننده‌گان",
    products: "محصولات",
    purchasing: "خریداری",
    payables: "تادیات",
    customerRegistry: "مشتریان",
    salesRegister: "فروشات",
    receivables: "طلبات",
    saleReturns: "برگشت فروش",
    inventory: "موجودی",
    inventoryExpiry: "تاریخ انقضا",
    banks: "بانک‌ها",
    cashCount: "شمارش نقدی",
    expenses: "مصارف",
    cashJournal: "روز نامچه / نقدی",
    accounts: "اکونت‌ها",
    receivablesPayables: "دریافتنی و پرداختنی",
    generalJournal: "ژورنال عمومی",
    reports: "گزارشات",
    trash: "سطل زباله",
    settings: "تنظیمات",
  },
  ps: {
    dashboard: "ډشبورد",
    suppliers: "عرضه کوونکي",
    products: "محصولات",
    purchasing: "پېرود",
    payables: "تادیات",
    customerRegistry: "پېرودونکي",
    salesRegister: "خرڅلاو",
    receivables: "طلبات",
    saleReturns: "د خرڅلاو بېرته ستنول",
    inventory: "موجودي",
    inventoryExpiry: "د ختمېدو نېټه",
    banks: "بانکونه",
    cashCount: "د نغدو شمېرنه",
    expenses: "مصارف",
    cashJournal: "ورځپاڼه / نغدي",
    accounts: "اکونټونه",
    receivablesPayables: "ترلاسه کېدونکي او ورکول کېدونکي",
    generalJournal: "عمومي ژورنال",
    reports: "راپورونه",
    trash: "د کثافاتو ټوکرۍ",
    settings: "تنظیمات",
  },
};

function applyStoredTheme() {
  const storedTheme = localStorage.getItem(appThemeStorageKey) || "minimalism";
  const theme = storedTheme === "soft-green" ? "soft-green" : (["black-white", "aurora", "dark", "neon", "simple-dark"].includes(storedTheme) ? "simple-dark" : "minimalism");
  if (theme !== storedTheme) localStorage.setItem(appThemeStorageKey, theme);
  document.body.dataset.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.body.classList.toggle("dark-mode", theme === "simple-dark");
}

function applyCompanyThemeIdentity(companyName = "") {
  const source = String(companyName || "APG").trim() || "APG";
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) % 360;
  }

  const root = document.documentElement;
  root.style.setProperty("--company-accent-hue", String(hash));
  root.style.setProperty("--company-accent", `hsl(${hash} 86% 58%)`);
  root.style.setProperty("--company-accent-2", `hsl(${(hash + 78) % 360} 88% 56%)`);
  root.style.setProperty("--company-accent-3", `hsl(${(hash + 152) % 360} 92% 60%)`);
  root.style.setProperty("--company-accent-soft", `hsl(${hash} 88% 58% / 0.16)`);
  document.body.dataset.companyName = source;
}

function getStoredDirection() {
  const language = localStorage.getItem(appLanguageStorageKey) || "en";
  return rtlLanguages.has(language) ? "rtl" : "ltr";
}

function applyStoredLanguage() {
  const language = localStorage.getItem(appLanguageStorageKey) || "en";
  const direction = rtlLanguages.has(language) ? "rtl" : "ltr";
  document.documentElement.lang = language;
  document.documentElement.dir = direction;
  document.body.dir = direction;
  document.body.dataset.language = language;
  document.body.dataset.direction = direction;
}



function ModulePlaceholder({ title, description, items = [] }) {
  return (
    <div className="module-placeholder">
      <div className="module-placeholder-card">
        <span className="module-kicker">Module</span>
        <h1>{title}</h1>
        <p>{description}</p>

        {!!items.length && (
          <div className="module-feature-grid">
            {items.map((item) => (
              <div className="module-feature" key={item}>
                <span></span>
                <p>{item}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PermissionDenied() {
  return (
    <div className="module-placeholder">
      <div className="module-placeholder-card">
        <span className="module-kicker">Access Control</span>
        <h1>Permission Denied</h1>
        <p>You do not have permission to access this module.</p>
      </div>
    </div>
  );
}

function ProtectedModule({ currentUser, moduleKey, action = "view", children }) {
  if (!hasPermission(currentUser, moduleKey, action)) {
    return <PermissionDenied />;
  }

  return children;
}

function App() {
  const [settings, , loadSettings] = useJsonCollection("settings");
  const [serverUser, setServerUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(IS_DEMO);
  const [serverSetupRequired, setServerSetupRequired] = useState(false);
  const [accounts, setAccounts, , accountsLoaded] = useJsonCollection("accounts", { enabled: IS_DEMO });
  useEffect(() => {
    if (IS_DEMO) return;
    let active = true;
    Promise.all([
      fetch("/api/auth/me", { credentials: "same-origin" }),
      fetch("/api/auth/status", { credentials: "same-origin" }),
    ]).then(async ([authResponse, statusResponse]) => {
      if (!statusResponse.ok) throw new Error("Unable to check authentication setup");
      const status = await statusResponse.json();
      const user = authResponse.ok ? (await authResponse.json()).user : null;
      if (active) { setServerSetupRequired(Boolean(status.setupRequired)); setServerUser(user); }
    }).catch(console.error).finally(() => { if (active) setAuthChecked(true); });
    return () => { active = false; };
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const [licenseStatus, setLicenseStatus] = useState(null);
  const [licenseLoaded, setLicenseLoaded] = useState(!window.ispDesktop?.getLicenseStatus);
  const [appDirection, setAppDirection] = useState(getStoredDirection);
  const [appLanguage, setAppLanguage] = useState(
    () => localStorage.getItem(appLanguageStorageKey) || "en"
  );
  const [sessionId, setSessionId] = useState(() =>
    localStorage.getItem(sessionStorageKey)
  );
  const [bootstrapSession, setBootstrapSession] = useState(false);
  const routeClassName = location.pathname === "/"
    ? "route-dashboard"
    : `route-${location.pathname.replace(/^\/+/, "").replace(/[^a-zA-Z0-9]+/g, "-") || "dashboard"}`;
  const isSaleEntryRoute = location.pathname === "/sales/new" || /^\/sales\/[^/]+\/edit$/.test(location.pathname);
  const isPurchaseEntryRoute = location.pathname === "/purchasing/new" || /^\/purchasing\/[^/]+\/edit$/.test(location.pathname);

  // Keep the active view across refreshes without modifying the browser URL.
  useEffect(() => {
    try { sessionStorage.setItem("delpha-last-route", `${location.pathname}${location.search}`); }
    catch { /* Storage may be disabled in private browsing. */ }
  }, [location.pathname, location.search]);

  // Preload common destinations once the browser is idle. React.lazy then reuses
  // cached chunks, so first navigation is faster without delaying app startup.
  useEffect(() => {
    const warm = () => {
      const pages = [
        () => import("./pages/Dashboard"),
        () => import("./pages/Products"),
        () => import("./pages/Suppliers"),
        () => import("./pages/CustomersRegistry"),
        () => import("./pages/SalesRegister"),
        () => import("./pages/Inventory"),
        () => import("./pages/Reports"),
      ];
      pages.forEach((load) => load().catch(() => {}));
    };
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warm, 1300);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    applyStoredTheme();
    window.addEventListener("app-theme-updated", applyStoredTheme);
    return () => window.removeEventListener("app-theme-updated", applyStoredTheme);
  }, []);

  useEffect(() => {
    const syncLanguage = () => {
      applyStoredLanguage();
      setAppDirection(getStoredDirection());
      setAppLanguage(localStorage.getItem(appLanguageStorageKey) || "en");
    };

    syncLanguage();
    window.addEventListener("app-language-updated", syncLanguage);
    window.addEventListener("storage", syncLanguage);
    return () => {
      window.removeEventListener("app-language-updated", syncLanguage);
      window.removeEventListener("storage", syncLanguage);
    };
  }, []);

  useEffect(() => {
    const hasOpenModal = () =>
      Boolean(
        document.querySelector(
          [
            '[class$="-modal-backdrop"]',
            '[class*="-modal-backdrop "]',
            '[class$="-modal-layer"]',
            '[class*="-modal-layer "]',
            '[role="dialog"][aria-modal="true"]',
          ].join(",")
        )
      );

    const syncModalState = () => {
      document.body.classList.toggle("app-modal-open", hasOpenModal());
    };

    syncModalState();
    const observer = new MutationObserver(syncModalState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "role", "aria-modal"],
    });

    return () => {
      observer.disconnect();
      document.body.classList.remove("app-modal-open");
    };
  }, []);


  const company = settings[0] || {};
  const labels = shellLabels[appLanguage] || shellLabels.en;
  const systemName = company.companyName || "APG";
  const systemSubtitle = company.systemSubtitle || "Pharmacy & Medicine Management System";
  const systemLogo = company.logo || appLogo;
  // The built-in administrator is only an internal bootstrap identity.
  // It must not be shown in the account chooser or stored as a normal account.
  const effectiveAccounts = accounts.filter(
    (account) => String(account.id) !== "default-admin"
  );
  const hasUserAccounts = effectiveAccounts.length > 0;

  // Before an administrator is created, local setup opens the app directly.
  // Once an administrator exists, a valid user session is required.
  const hasFullAdmin = effectiveAccounts.some((account) => String(account.role || "").toLowerCase() === "admin");
  const currentUser = IS_DEMO
    ? (!hasFullAdmin || bootstrapSession ? defaultAdminAccount : effectiveAccounts.find((account) => String(account.id) === String(sessionId)))
    : (serverUser ? { ...serverUser, permissions: String(serverUser.role || "").toLowerCase() === "admin" ? createFullPermissions() : (serverUser.permissions || {}) } : null);

  useEffect(() => {
    window.addEventListener("company-settings-updated", loadSettings);
    return () => window.removeEventListener("company-settings-updated", loadSettings);
  }, [loadSettings]);

  useEffect(() => {
    applyCompanyThemeIdentity(systemName);
  }, [systemName]);

  useEffect(() => {
    let cancelled = false;

    const checkLicense = async () => {
      if (!window.ispDesktop?.getLicenseStatus) {
        setLicenseLoaded(true);
        return;
      }

      try {
        const nextStatus = await window.ispDesktop.getLicenseStatus();
        if (cancelled) return;
        setLicenseStatus(nextStatus);
        setLicenseLoaded(true);

        if (!nextStatus.valid && location.pathname !== "/license") {
          navigate("/license", { replace: true });
        }
      } catch (error) {
        if (cancelled) return;
        setLicenseStatus({
          valid: false,
          status: "storage-error",
          error: error.message,
        });
        setLicenseLoaded(true);
        if (location.pathname !== "/license") {
          navigate("/license", { replace: true });
        }
      }
    };

    checkLicense();

    return () => {
      cancelled = true;
    };
  }, [location.pathname, navigate]);

  // Re-check while a user is logged in so the seven-day trial locks
  // the running application without requiring a reload or route change.
  useEffect(() => {
    if (!currentUser || !window.ispDesktop?.getLicenseStatus) return undefined;
    let cancelled = false;
    const checkSession = async (startIfNeeded = false) => {
      try {
        const nextStatus = startIfNeeded && window.ispDesktop?.startLicenseSession
          ? await window.ispDesktop.startLicenseSession(currentUser.id)
          : await window.ispDesktop.getLicenseStatus();
        if (cancelled) return;
        setLicenseStatus(nextStatus);
        if (!nextStatus.valid) navigate("/license", { replace: true });
      } catch (error) {
        if (!cancelled) {
          setLicenseStatus({ valid: false, status: "storage-error", error: error.message });
          navigate("/license", { replace: true });
        }
      }
    };
    // A persisted login bypasses the login() function, so start the trial here
    // as well. startLicenseSession is idempotent and will not reset its expiry.
    checkSession(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") checkSession(false);
    }, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [currentUser, navigate]);



  useEffect(() => {
    if (!IS_DEMO || !accountsLoaded) return;

    // Migrate older installations by removing the old persisted default admin.
    // The bootstrap administrator now exists only in memory when there are no
    // real accounts, so it never appears on the Choose an Account screen.
    const containsLegacyDefaultAdmin = accounts.some(
      (account) => String(account.id) === "default-admin"
    );
    if (!containsLegacyDefaultAdmin) return;

    setAccounts(accounts.filter((account) => String(account.id) !== "default-admin"));
  }, [accountsLoaded, accounts, setAccounts]);

  useEffect(() => {
    if (!IS_DEMO || !accountsLoaded) return;

    // Never restore the bootstrap identity from persistent storage. It is only
    // valid for the current first-run session before an explicit logout.
    if (String(sessionId) === "default-admin") {
      localStorage.removeItem(sessionStorageKey);
      setSessionId(null);
    }
  }, [accountsLoaded, hasUserAccounts, sessionId]);

  const login = async (account) => {
    if (!IS_DEMO) {
      setServerSetupRequired(false);
      setServerUser(account);
      await Promise.allSettled([loadSettings()]);
      return;
    }

    if (window.ispDesktop?.startLicenseSession) {
      const nextStatus = await window.ispDesktop.startLicenseSession(account.id);
      setLicenseStatus(nextStatus);
      if (!nextStatus.valid) {
        navigate("/license", { replace: true });
        return;
      }
    }

    if (account.isDefaultAdmin) {
      localStorage.removeItem(sessionStorageKey);
      setSessionId(null);
      setBootstrapSession(true);
    } else {
      localStorage.setItem(sessionStorageKey, String(account.id));
      setBootstrapSession(false);
      setSessionId(String(account.id));
    }
  };

  const logout = () => {
    if (!IS_DEMO) {
      if (!serverSetupRequired) fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(console.error);
      setServerUser(null);
      return;
    }
    localStorage.removeItem(sessionStorageKey);
    setBootstrapSession(false);
    setSessionId(null);
  };

  useEffect(() => {
    if (!currentUser) return undefined;
    const protectAction = (event) => {
      const control = event.target.closest("button, a, [role='button'], [role='menuitem']");
      if (!control || control.closest(".sidebar, .app-header")) return;
      const href = control.getAttribute("href") || "";
      const targetPath = href.startsWith("/") ? href : location.pathname;
      const moduleKey = moduleKeyForPath(targetPath);
      const textValue = `${control.textContent || ""} ${control.getAttribute("title") || ""} ${control.getAttribute("aria-label") || ""}`.toLowerCase();
      const contextValue = `${control.closest("form, [role='dialog']")?.textContent || ""}`.toLowerCase();
      let action = "";
      if (/\/print(?:\/|$)/.test(targetPath) || /(print|چاپ|export|download|excel|pdf|دانلود)/i.test(textValue)) action = "print";
      else if (/(return|برگشت|بازگشت|بېرته|ستنول)/i.test(textValue)) action = "return";
      else if (/(delete|remove|حذف|پاک)/i.test(textValue)) action = "delete";
      else if (/\/[^/]*detail(?:\/|$)/i.test(targetPath) || /(full details|معلومات کامل|بشپړ معلومات)/i.test(textValue)) action = "details";
      else if (/\/edit(?:\/|$)/.test(targetPath) || /(edit|update|ایدیت|ویرایش|سمون)/i.test(textValue)) action = "edit";
      else if (/\/new(?:\/|$)/.test(targetPath) || /(add|new|create|register|افزودن|اضافه|جدید|ثبت|نوی)/i.test(textValue)) action = "create";
      else if (/(save|ذخیره|خوندي)/i.test(textValue)) {
        action = /(add|new|create|register|افزودن|اضافه|جدید|ثبت|نوی)/i.test(contextValue) ? "create" : "edit";
      }
      const hasRequiredPermission = !action
        || (hasPermission(currentUser, moduleKey, action)
          && (action !== "return" || moduleKey !== "saleReturns" || hasPermission(currentUser, moduleKey, "create")));
      if (hasRequiredPermission) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      notify("You do not have permission for this action.", "error");
    };
    document.addEventListener("click", protectAction, true);
    return () => document.removeEventListener("click", protectAction, true);
  }, [currentUser, location.pathname]);

  // Keep the sidebar focused on the same high-level areas used by the Access system.
  // Supporting tools (returns, banks, cash count, expenses and journals) stay available
  // through their parent modules instead of occupying permanent sidebar space.
  const menuItems = [
    { to: "/", label: labels.dashboard, moduleKey: "dashboard", icon: LayoutDashboard },
    { to: "/suppliers", label: labels.suppliers, moduleKey: "suppliers", icon: Truck },
    { to: "/products", label: labels.products, moduleKey: "products", icon: ReceiptText },
    { to: "/purchasing", label: labels.purchasing, moduleKey: "purchasing", icon: ShoppingCart },
    { to: "/sales-register", label: labels.salesRegister, moduleKey: "sales", icon: ShoppingBag },
    { to: "/payables", label: labels.payables, moduleKey: "payables", icon: BadgeDollarSign },
    { to: "/customer-registry", label: labels.customerRegistry, moduleKey: "customers", icon: Users },
    { to: "/receivables", label: labels.receivables, moduleKey: "receivables", icon: BadgeDollarSign },
    { to: "/inventory", label: labels.inventory, moduleKey: "inventory", icon: Boxes },
    { to: "/inventory/expiry", label: labels.inventoryExpiry, moduleKey: "inventory", icon: CalendarClock },
    { to: "/cash-journal", label: labels.cashJournal, moduleKey: "cashJournal", icon: BookOpenCheck },
    { to: "/accounts", label: labels.accounts, moduleKey: "accounts", icon: Users },
    { to: "/reports", label: labels.reports, moduleKey: "reports", icon: FileBarChart },
    { to: "/trash", label: labels.trash, moduleKey: "trash", icon: Trash2 },
    { to: "/settings", label: labels.settings, moduleKey: "settings", icon: SettingsIcon },
  ];

  const protect = (moduleKey, element, action = "view") => (
    <ProtectedModule currentUser={currentUser} moduleKey={moduleKey} action={action}>
      {element}
    </ProtectedModule>
  );

  let appContent;

  const licenseGateLocked =
    window.ispDesktop?.getLicenseStatus &&
    licenseLoaded &&
    licenseStatus &&
    !licenseStatus.valid;

  if (!licenseLoaded) {
    appContent = <PageLoader />;
  } else if (licenseGateLocked || location.pathname === "/license") {
    appContent = (
      <Suspense fallback={<PageLoader />}>
        <License onLicenseChanged={setLicenseStatus} />
      </Suspense>
    );
  } else if (!authChecked || (IS_DEMO && !accountsLoaded)) {
    appContent = <PageLoader />;
  } else if (!currentUser) {
    appContent = (
      <Suspense fallback={<PageLoader />}>
        <Login
          accounts={hasUserAccounts ? effectiveAccounts : [defaultAdminAccount]}
          setAccounts={setAccounts}
          onLogin={login}
          company={company}
          isDemo={IS_DEMO}
          setupRequired={!IS_DEMO && serverSetupRequired}
        />
      </Suspense>
    );
  } else {
    appContent = (
      <div
        className={`app app-${appDirection} ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${isSaleEntryRoute ? "sale-entry-fullscreen" : ""} ${isPurchaseEntryRoute ? "purchase-entry-fullscreen" : ""}`}
        dir={appDirection}
        data-direction={appDirection}
        data-language={appLanguage}
        data-app-mode={APP_MODE}
      >
        <aside
          className={`sidebar ${mobileMenuOpen ? "mobile-menu-open" : ""}`}
        >
        <div className="brand">
          <button
            type="button"
            className="mobile-sidebar-menu-btn"
            onClick={() => setMobileMenuOpen((previous) => !previous)}
            aria-label="Open sections"
            aria-expanded={mobileMenuOpen}
            title="Sections"
          >
            <MoreHorizontal size={20} />
          </button>

          <div className="brand-logo">
            <img src={systemLogo} alt={`${systemName} logo`} />
          </div>

          <div>
            <h2>{systemName}</h2>
            <p>{systemSubtitle}</p>
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setSidebarCollapsed((previous) => !previous)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={19} strokeWidth={2} /> : <PanelLeftClose size={19} strokeWidth={2} />}
          </button>

          <Header.Actions currentUser={currentUser} onLogout={logout} compact />
        </div>

        <nav className="menu">
  {menuItems
    .filter((item) =>
      canViewModule(currentUser, item.moduleKey)
    )
    .map((item) => {
      const Icon = item.icon;

      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/inventory"}
          className="sidebar-main-link"
          onClick={() => setMobileMenuOpen(false)}
        >
          <Icon size={16} strokeWidth={1.8} />
          <span>{item.label}</span>
        </NavLink>
      );
    })}
</nav>
        <div className="sidebar-version-area">
          <div className="sidebar-version-row">
            <span className="sidebar-version-label">v0.0.1 • Business Management</span>
            {IS_DEMO && <span className="app-mode-badge">DEMO</span>}
          </div>
        </div>
        </aside>

        <main className="main">
        <Header company={company} currentUser={currentUser} onLogout={logout} />
        <GlobalTableEnhancer />
        <SearchRecordHighlight />

        <div className="page-content">
          <Suspense fallback={<PageLoader />}>
            <PageTransition key={`${location.pathname}${location.search}`} >
            <div className={`page-fade-shell ${routeClassName}`}>
            <Routes>
              <Route path="/" element={protect("dashboard", <Dashboard currentUser={currentUser} />)} />
              <Route path="/search-results" element={protect("dashboard", <SearchResults />)} />

              <Route path="/suppliers" element={protect("suppliers", <Suppliers />)} />
              <Route path="/supplier-detail/:supplierId" element={protect("suppliers", <SupplierDetail />, "details")} />
              <Route path="/products" element={protect("products", <Products />)} />
              <Route path="/product-detail/:productId" element={protect("products", <ProductDetail />, "details")} />
              <Route path="/purchasing" element={protect("purchasing", <Purchasing />)} />
              <Route path="/payables" element={protect("payables", <Payables />)} />
              <Route path="/payables/payments/:batchId/print" element={protect("payables", <PrintPayablesBatch />, "print")} />
              <Route path="/purchasing/new" element={protect("purchasing", <PurchaseNew />, "create")} />
              <Route path="/purchasing/:purchaseId/print" element={protect("purchasing", <PrintPurchase />, "print")} />
              <Route path="/purchasing/:purchaseId" element={protect("purchasing", <PurchaseDetail />, "details")} />
              <Route path="/purchasing/:purchaseId/edit" element={protect("purchasing", <PurchaseNew />, "edit")} />
              <Route path="/customer-registry" element={protect("customers", <CustomersRegistry />)} />
              <Route path="/customer-detail/:customerId" element={protect("customers", <CustomerDetail />, "details")} />
              <Route path="/sales-register" element={protect("sales", <SalesRegister currentUser={currentUser} />)} />
              <Route path="/sales" element={protect("sales", <SalesRegister currentUser={currentUser} />)} />
              <Route path="/sales/new" element={protect("sales", <SaleNew currentUser={currentUser} />, "create")} />
              <Route path="/sales/:saleId/edit" element={protect("sales", <SaleNew />, "edit")} />
              <Route path="/receivables" element={protect("receivables", <Receivables />)} />
              <Route path="/receivables/payments/:batchId/print" element={protect("receivables", <PrintReceivablesBatch />, "print")} />
              <Route path="/sale-returns" element={protect("saleReturns", <SaleReturns />)} />
              <Route path="/inventory" element={protect("inventory", <Inventory />)} />
              <Route path="/inventory/expiry" element={protect("inventory", <InventoryExpiry />)} />
              <Route path="/banks" element={protect("banks", <Banks />)} />
              <Route path="/cash-count" element={protect("cashCount", <CashCount />)} />
              <Route path="/cash-journal" element={protect("cashJournal", <CashFlow />)} />
              <Route path="/receivables-payables" element={protect("reports", <ReceivablesPayables />)} />
              <Route path="/general-journal" element={protect("generalJournal", <GeneralJournal />)} />
              <Route path="/sale-detail/:saleId/print" element={protect("sales", <SaleDetail canPrint />, "print")} />
              <Route path="/sale-detail/:saleId" element={protect("sales", <SaleDetail canPrint={hasPermission(currentUser, "sales", "print")} />, "details")} />
              <Route path="/reports" element={protect("reports", <Reports />)} />
              <Route path="/trash" element={protect("trash", <Trash />)} />
              <Route path="/accounts" element={protect("accounts", <Accounts accounts={effectiveAccounts} setAccounts={setAccounts} currentUser={currentUser} />)} />

              <Route path="/settings" element={protect("settings", <Settings accounts={effectiveAccounts} setAccounts={setAccounts} currentUser={currentUser} serverSetupRequired={serverSetupRequired} onAdministratorCreated={(user) => { setServerSetupRequired(false); setServerUser(user); }} />)} />


              <Route
                path="*"
                element={
                  <ModulePlaceholder
                    title="Page Not Found"
                    description="The requested page does not exist in the current system."
                  />
                }
              />
            </Routes>
            </div>
            </PageTransition>
          </Suspense>
        </div>
        </main>

        <ToastHost />
        <ConfirmDialogHost />
      </div>
    );
  }

  return (
    <>
      <StartupSplash />
      <StockBootstrap />
      <ProductMasterDataBootstrap />
      {appContent}
      {!currentUser && <ToastHost />}
      {!currentUser && <ConfirmDialogHost />}
    </>
  );
}

export default App;
