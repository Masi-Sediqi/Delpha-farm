import { exportBackup, openBackup, reviewAccounts, restoreAccounts } from "./systemBackup.js";
import { applyPurchasePatch, purchaseCollections } from "../src/utils/purchasePatch.js";
import { applyCollectionPatch } from "../src/utils/collectionPatch.js";
import { canReadSalesDependency, projectSalesDependency } from "./saleReadPermission.js";
import { authorizeSaleBatch } from "./saleBatchPermission.js";
import { preserveOpeningPieces, updateProductDetails } from "../src/utils/productDetails.js";
import { hasPermission, PERMISSION_ACTIONS, PERMISSION_MODULES } from "../src/utils/permissions.js";
import { deletedRecordChanges, restoreDeletedChanges, trashSummary } from "./trashRecords.js";
import "dotenv/config";
import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual, promisify } from "node:util";
import express from "express";
import cors from "cors";
import pg from "pg";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const { Client, Pool } = pg;
const scrypt = promisify(scryptCallback);
const app = express();
const port = Number(process.env.ISP_API_PORT || 5000);
const host = process.env.ISP_API_HOST || "127.0.0.1";
const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const localStorageMode = false; // Force PostgreSQL. No file database fallback.
const localDataDirectory = path.join(serverDirectory, "data");
const localStorePath = path.join(localDataDirectory, "local-storage.json");
let localState = { collections: {}, backups: [] };
let localSaveQueue = Promise.resolve();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.PGHOST || "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "apg_medicine",
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD,
  max: 10,
});

// Allow only loopback development frontends to access the local API.
// Keep remote web origins blocked rather than reflecting arbitrary Origin headers.
const localDevOrigins = new Set([
  "http://127.0.0.1:5173", "http://localhost:5173",
  "http://127.0.0.1:5174", "http://localhost:5174",
]);
app.disable("x-powered-by");
app.use(cors({
  origin(origin, callback) {
    if (!origin || localDevOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  credentials: true,
  allowedHeaders: ["Content-Type", "X-File-Name", "Authorization", "If-Match", "Cache-Control", "X-Admin-Password", "X-Backup-Key"],
}));
app.use("/api/import/access", express.raw({ type: "application/octet-stream", limit: "100mb" }));
app.use(express.json({ limit: "50mb" }));

const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const text = (value) => String(value ?? "").trim();
const legacyId = (kind, value) => `legacy-${kind}-${text(value)}`;
const currencyCode = (value) => ({ 1: "AFN", 2: "PKR", 3: "USD", 4: "EUR", 5: "GBP", 6: "AED", 7: "SAR", 8: "INR" }[number(value)] || "AFN");
const isoDate = (value) => {
  const raw = text(value);
  if (!raw) return "";
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw.slice(0, 10) : date.toISOString().slice(0, 10);
};
const indexBy = (rows, key) => new Map((rows || []).map((row) => [text(row[key]), row]));
const mergeById = (current, incoming) => {
  const merged = new Map((Array.isArray(current) ? current : []).map((item) => [String(item.id), item]));
  for (const item of incoming) merged.set(String(item.id), { ...(merged.get(String(item.id)) || {}), ...item });
  return [...merged.values()];
};

async function saveLocalState() {
  const snapshot = JSON.stringify(localState);
  localSaveQueue = localSaveQueue.then(async () => {
    await fs.mkdir(localDataDirectory, { recursive: true });
    const temporaryPath = `${localStorePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporaryPath, snapshot, "utf8");
    await fs.rename(temporaryPath, localStorePath);
  });
  return localSaveQueue;
}

async function loadLocalState() {
  await fs.mkdir(localDataDirectory, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(localStorePath, "utf8"));
    localState = {
      collections: parsed && typeof parsed.collections === "object" ? parsed.collections : {},
      backups: Array.isArray(parsed?.backups) ? parsed.backups : [],
    };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await saveLocalState();
  }
}

async function runAccessExport(databasePath) {
  if (process.platform !== "win32") throw new Error("Access import requires a Windows server with Microsoft Access Database Engine installed.");
  const candidates = ["System32", "SysWOW64"].map((architecture) =>
    path.join(process.env.WINDIR || "C:\\Windows", architecture, "WindowsPowerShell", "v1.0", "powershell.exe")
  );
  const script = path.join(serverDirectory, "access-export.ps1");
  for (const [index, powershell] of candidates.entries()) {
    try {
      return await new Promise((resolve, reject) => {
        const child = spawn(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-DatabasePath", databasePath], { windowsHide: true });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk) => { stdout += chunk; });
        child.stderr.on("data", (chunk) => { stderr += chunk; });
        child.on("error", reject);
        child.on("close", (code) => {
          if (code !== 0) return reject(new Error(stderr.trim() || "Unable to read the Access database."));
          try { resolve(JSON.parse(stdout.replace(/^\uFEFF/, ""))); }
          catch { reject(new Error("Access returned invalid data.")); }
        });
      });
    } catch (error) {
      const providerMissing = /80040154|Class not registered|NoCOMClassIdentified|ENOENT/i.test(error.message);
      if (!providerMissing) throw error;
      if (index === candidates.length - 1) throw new Error("Microsoft Access Database Engine is missing. Install the 32-bit or 64-bit Access Runtime on the Windows server.");
    }
  }
}

function mapAccessCollections(data) {
  const now = new Date().toISOString();
  const companies = indexBy(data.ItemCoTbl, "ItmCoID");
  const groups = indexBy(data.ItemGrpTbl, "ItmGrpID");
  const countries = indexBy(data.ItemMadeInTbl, "ItmMdID");
  const accounts = indexBy(data.AcntsLstTbl, "AcID");
  const supplierTypes = indexBy(data.SupTypTbl, "STypID");
  const customerTypes = indexBy(data.CustTypTbl, "CTypID");
  const productsByLegacyId = new Map();

  const manufacturerCompanies = [...companies.values()].filter((row) => number(row.ItmCoID) > 0 && text(row.ItmCoNm) && text(row.ItmCoNm) !== "×").map((row) => ({
    id: legacyId("manufacturer", row.ItmCoID), name: text(row.ItmCoNm), createdAt: now, legacyId: number(row.ItmCoID), importSource: "access",
  }));
  const productGroups = [...groups.values()].filter((row) => number(row.ItmGrpID) > 0 && text(row.ItmGrpNm) && text(row.ItmGrpNm) !== "×").map((row) => ({
    id: legacyId("group", row.ItmGrpID), name: text(row.ItmGrpNm), createdAt: now, legacyId: number(row.ItmGrpID), importSource: "access",
  }));
  const countryRows = [...countries.values()].filter((row) => number(row.ItmMdID) > 0 && text(row.ItmMdNm) && text(row.ItmMdNm) !== "×").map((row) => ({
    id: legacyId("country", row.ItmMdID), name: text(row.ItmMdNm), createdAt: now, legacyId: number(row.ItmMdID), importSource: "access",
  }));
  const products = (data.ItemsTbl || []).filter((row) => number(row.ItmID) > 0 && text(row.ItmNm1) && text(row.ItmNm1) !== "--").map((row) => {
    const currency = currencyCode(row.CurID);
    const purchasePrice = currency === "USD" ? number(row.UCUSD1 || row.UCUSD2) : currency === "AFN" ? number(row.UCAfs1 || row.UCAfs2) : number(row.UCRs1 || row.UCRs2);
    const salePrice = currency === "USD" ? number(row.UPUSD) : currency === "AFN" ? number(row.UPAfs) : number(row.UPRs);
    const item = {
      id: legacyId("product", row.ItmID), productName: text(row.ItmNm1 || row.ItmNm2), productNameEnglish: text(row.ItmNm2),
      manufacturerId: number(row.ItmCoID) > 0 ? legacyId("manufacturer", row.ItmCoID) : "", manufacturerName: text(companies.get(text(row.ItmCoID))?.ItmCoNm || row.medco),
      groupId: number(row.ItmGrpID) > 0 ? legacyId("group", row.ItmGrpID) : "", group: text(groups.get(text(row.ItmGrpID))?.ItmGrpNm || row.ItmGrp),
      countryId: number(row.ItmMdID) > 0 ? legacyId("country", row.ItmMdID) : "", countryName: text(countries.get(text(row.ItmMdID))?.ItmMdNm || row.madin),
      cartonSize: String(Math.max(1, number(row.CrtnSz, 1))), unitsPerUnit: Math.max(1, number(row.CrtnSz, 1)), piecesPerUnit: Math.max(1, number(row.CrtnSz, 1)),
      unit: currency.toLowerCase(), currency, purchasePrice, salePrice, discount: number(row.Prcnt), productForm: text(row.ItmGrp),
      stock: 0, currentStock: 0, quantity: 0, totalPieceQuantity: 0, status: row.Shw === false ? "inactive" : "active",
      createdAt: "", updatedAt: now, legacyId: number(row.ItmID), importSource: "access",
    };
    productsByLegacyId.set(text(row.ItmID), item);
    return item;
  });
  const suppliers = (data.AcntsLstTbl || []).filter((row) => number(row.AcID) > 0 && number(row.AcCtgID) === 1 && text(row.AcNm)).map((row) => ({
    id: legacyId("supplier", row.AcID), supplierName: text(row.AcNm || row.AcNmF), contactPerson: text(row.ContPrsn), phone: text(row.ContNmbr), address: text(row.AcAdd),
    supplierType: text(supplierTypes.get(text(row.STypID))?.STypNm), currency: currencyCode(row.AcCurID).toLowerCase(), openingBalance: number(row.OBA), notes: text(row.Remarks),
    status: row.Dsply === false ? "inactive" : "active", createdAt: isoDate(row.DteM), updatedAt: now, legacyId: number(row.AcID), importSource: "access",
  }));
  const customerCategories = [...customerTypes.values()].filter((row) => number(row.CTypID) > 1 && text(row.CTypNm)).map((row) => ({
    id: legacyId("customer-category", row.CTypID), name: text(row.CTypNm), createdAt: now, legacyId: number(row.CTypID), importSource: "access",
  }));
  const customerRegistry = (data.AcntsLstTbl || []).filter((row) => number(row.AcID) > 0 && number(row.AcCtgID) === 2 && text(row.AcNm)).map((row) => ({
    id: legacyId("customer", row.AcID), fullName: text(row.AcNm || row.AcNmF), companyName: "", phone: text(row.ContNmbr), address: text(row.AcAdd),
    categoryId: number(row.CTypID) > 1 ? legacyId("customer-category", row.CTypID) : "", categoryName: text(customerTypes.get(text(row.CTypID))?.CTypNm),
    currency: currencyCode(row.AcCurID), openingBalance: number(row.OBA), notes: text(row.Remarks), status: row.Dsply === false ? "inactive" : "active",
    createdAt: isoDate(row.DteM), updatedAt: now, legacyId: number(row.AcID), importSource: "access",
  }));

  const purchaseLines = new Map();
  for (const row of data.PurSTbl || []) {
    if (!number(row.CrdNo) || !number(row.ItmID)) continue;
    const key = text(row.CrdNo);
    if (!purchaseLines.has(key)) purchaseLines.set(key, []);
    purchaseLines.get(key).push(row);
  }
  const purchases = [];
  const purchaseItems = [];
  const stockMovements = [];
  for (const row of data.PurMTbl || []) {
    if (!number(row.CrdNo)) continue;
    const purchaseId = legacyId("purchase", row.CrdNo);
    const lines = purchaseLines.get(text(row.CrdNo)) || [];
    const supplier = accounts.get(text(row.AcID));
    const currency = currencyCode(row.PCurID || supplier?.AcCurID);
    const mappedLines = lines.map((line, index) => {
      const product = productsByLegacyId.get(text(line.ItmID));
      const cartonSize = Math.max(1, number(line.CrtnSz || product?.cartonSize, 1));
      const packageQuantity = Math.max(0, number(line.PQtyIn) - number(line.PQtyOut));
      const quantity = packageQuantity * cartonSize;
      const total = number(line.PTtlCst || line.PTtlPrice);
      const purchasePrice = packageQuantity ? total / packageQuantity : number(line.PUntCst1 || line.PUntCst2 || line.PUntPrice || product?.purchasePrice);
      const purchaseDate = isoDate(row.PDteM);
      const item = { id: `${purchaseId}-item-${index + 1}`, purchaseId, productId: legacyId("product", line.ItmID), productName: product?.productName || `#${line.ItmID}`, quantity: packageQuantity, receivedQuantity: quantity, unitsPerUnit: cartonSize, purchaseUnit: "carton", baseUnit: "piece", purchasePrice, lineTotal: total || packageQuantity * purchasePrice, expiryDate: isoDate(line.ExpDteM), batchNo: text(line.StkRcNo), createdAt: purchaseDate, updatedAt: now, legacyId: number(line.SFSN), importSource: "access" };
      stockMovements.push({ id: legacyId("purchase-stock", line.SFSN), productId: item.productId, movementType: "purchase", referenceType: "purchase", referenceId: purchaseId, referenceNumber: text(row.CrdNo), movementDate: purchaseDate, quantityIn: quantity, quantityOut: 0, unitCost: purchasePrice, expiryDate: item.expiryDate, batchNo: item.batchNo, createdAt: purchaseDate, updatedAt: now, importSource: "access" });
      return item;
    });
    purchaseItems.push(...mappedLines);
    const totalAmount = mappedLines.reduce((sum, item) => sum + number(item.lineTotal), 0) || Math.max(number(row.TtlPDr), number(row.TtlPCr));
    const purchaseDate = isoDate(row.PDteM);
    purchases.push({ id: purchaseId, systemBillNumber: `LEG-PUR-${row.CrdNo}`, billNumber: text(row.RefNo || row.CrdNo), supplierId: legacyId("supplier", row.AcID), supplierName: text(supplier?.AcNm || supplier?.AcNmF), currency, purchaseDate, totalAmount, paidAmount: number(row.TtlPCr), remainingAmount: Math.max(0, totalAmount - number(row.TtlPCr)), paymentStatus: number(row.TtlPCr) >= totalAmount ? "paid" : "debt", paymentMode: number(row.TtlPCr) >= totalAmount ? "cash" : "installment", itemCount: mappedLines.length, notes: text(row.Rmrks), createdAt: purchaseDate, updatedAt: now, legacyId: number(row.CrdNo), importSource: "access" });
  }

  const saleLines = new Map();
  for (const row of data.SaleSTbl || []) {
    if (!number(row.InvNo) || !number(row.ItmID)) continue;
    const key = text(row.InvNo);
    if (!saleLines.has(key)) saleLines.set(key, []);
    saleLines.get(key).push(row);
  }
  const salesRegister = (data.SaleMTbl || []).filter((row) => number(row.InvNo1)).map((row) => {
    const saleId = legacyId("sale", row.InvNo1);
    const customer = accounts.get(text(row.AcID));
    const items = (saleLines.get(text(row.InvNo1)) || []).map((line, index) => {
      const product = productsByLegacyId.get(text(line.ItmID));
      const cartonSize = Math.max(1, number(line.CrtnSz || product?.cartonSize, 1));
      const packageQuantity = Math.max(0, number(line.SQtyOut) - number(line.SQtyIn));
      const quantity = packageQuantity * cartonSize;
      const lineTotal = number(line.STtlPrice);
      return { lineId: `${saleId}-line-${index + 1}`, productId: legacyId("product", line.ItmID), productName: product?.productName || `#${line.ItmID}`, productNameEnglish: product?.productNameEnglish || "", packageQuantity, quantity, cartonSize: String(cartonSize), unitsPerUnit: cartonSize, salePrice: packageQuantity ? lineTotal / packageQuantity : number(line.SUntPrc1 || line.SUntPrc2 || product?.salePrice), purchasePrice: number(line.SUntCst1 || product?.purchasePrice), lineTotal, discountPercent: number(line.SDiscPrcnt), discountAmount: number(line.SDiscAmnt), importSource: "access" };
    });
    const totalAmount = number(row.InvTtl) || items.reduce((sum, item) => sum + item.lineTotal, 0);
    const paidAmount = number(row.TtlSCr);
    const saleDate = isoDate(row.SDteM);
    return { id: saleId, systemBillNumber: `LEG-SAL-${row.InvNo1}`, invoiceNumber: text(row.InvNo2 || row.InvNo1), billNumber: text(row.InvNo2 || row.InvNo1), customerId: legacyId("customer", row.AcID), customerName: text(customer?.AcNm || customer?.AcNmF), currency: currencyCode(row.InvCurID || row.SCurID), saleDate, items, itemCount: items.length, subtotalAmount: totalAmount, totalAmount, paidAmount, remainingAmount: Math.max(0, totalAmount - paidAmount), paymentStatus: paidAmount >= totalAmount ? "paid" : "debt", paymentMode: paidAmount >= totalAmount ? "cash" : "installment", notes: text(row.Rmrks), createdAt: saleDate, updatedAt: now, legacyId: number(row.InvNo1), importSource: "access" };
  });
  return { manufacturerCompanies, productGroups, countries: countryRows, products, suppliers, customerCategories, customerRegistry, purchases, purchaseItems, stockMovements, salesRegister };
}

async function initializeDatabase() {
  if (localStorageMode) {
    await loadLocalState();
    return;
  }
  const database = process.env.PGDATABASE || "apg_medicine";
  if (!/^[a-zA-Z0-9_]+$/.test(database)) throw new Error("Invalid PostgreSQL database name.");
  const admin = new Client({
    host: process.env.PGHOST || "127.0.0.1",
    port: Number(process.env.PGPORT || 5432),
    database: "postgres",
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD,
  });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
  if (!exists.rowCount) await admin.query(`CREATE DATABASE "${database}"`);
  await admin.end();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_collections (
      name TEXT PRIMARY KEY,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      revision BIGINT NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE TABLE IF NOT EXISTS app_trash (
    id TEXT PRIMARY KEY, payload JSONB NOT NULL, deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS delpha_users (
    id BIGSERIAL PRIMARY KEY, email TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'Admin',
    status TEXT NOT NULL DEFAULT 'Active', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`ALTER TABLE delpha_users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await pool.query(`CREATE TABLE IF NOT EXISTS delpha_sessions (
    id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES delpha_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS delpha_sessions_expiry_idx ON delpha_sessions(expires_at)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_import_backups (
      id BIGSERIAL PRIMARY KEY,
      source_name TEXT NOT NULL,
      collections JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

app.get("/api/health", async (_request, response) => {
  if (localStorageMode) {
    return response.json({ ok: true, storage: "local-file", database: localStorePath });
  }
  try {
    const result = await pool.query("SELECT current_database() AS database, NOW() AS time");
    response.json({ ok: true, storage: "postgresql", ...result.rows[0] });
  } catch (error) {
    response.status(503).json({ ok: false, error: "Database connection failed." });
  }
});


// Delpha server-side authentication. Session tokens never enter JavaScript.
const sessionCookie = "delpha_session";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const passwordHash = async (password, salt = randomBytes(16).toString("hex")) => {
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
};
const verifyPassword = async (password, stored) => {
  if (typeof stored !== "string" || !stored.includes(":")) return false;
  const [salt, expectedHex] = stored.split(":");
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await scrypt(password, salt, expected.length);
  return timingSafeEqual(expected, actual);
};
const cookieValue = (request) => {
  const cookies = String(request.headers.cookie || "").split(";");
  const entry = cookies.find((part) => part.trim().startsWith(`${sessionCookie}=`));
  return entry ? entry.trim().slice(sessionCookie.length + 1) : "";
};
const cookieSecure = process.env.NODE_ENV === "production";
const clearSessionCookie = (response) => response.setHeader("Set-Cookie", `${sessionCookie}=; HttpOnly; ${cookieSecure ? "Secure; " : ""}SameSite=Lax; Path=/api; Max-Age=0`);
const safeUser = (row) => ({ id: String(row.id), email: row.email, fullName: row.full_name, role: row.role, status: row.status, permissions: row.role === "Admin" ? null : (row.permissions || {}) });
const isSafeOrigin = (request) => {
  const origin = request.headers.origin;
  if (!origin) return true; // Non-browser clients must still authenticate.
  if (process.env.NODE_ENV !== "production" && localDevOrigins.has(origin) && ["127.0.0.1", "localhost"].includes(request.hostname)) return true;
  try {
    const parsed = new URL(origin);
    const host = request.get("host");
    return parsed.protocol === "https:" && parsed.host === host;
  } catch { return false; }
};
app.use("/api", (request, response, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && !isSafeOrigin(request)) {
    return response.status(403).json({ error: "Invalid request origin." });
  }
  next();
});
const loginAttempts = new Map();
app.use("/api/auth/login", (request, response, next) => {
  const key = request.ip;
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (entry && now - entry.since < 15 * 60_000 && entry.count >= 10) {
    return response.status(429).json({ error: "Too many login attempts. Try later." });
  }
  if (!entry || now - entry.since >= 15 * 60_000) loginAttempts.set(key, { since: now, count: 1 });
  else entry.count += 1;
  next();
});
app.post("/api/auth/login", async (request, response, next) => {
  try {
    const email = String(request.body?.email || "").trim().toLowerCase();
    const password = String(request.body?.password || "");
    if (!email || !password || password.length > 1024) return response.status(400).json({ error: "Invalid credentials." });
    const found = await pool.query("SELECT * FROM delpha_users WHERE email=$1 AND status='Active'", [email]);
    const account = found.rows[0];
    if (!account || !(await verifyPassword(password, account.password_hash))) {
      return response.status(401).json({ error: "Invalid credentials." });
    }
    const token = randomBytes(32).toString("hex");
    await pool.query("INSERT INTO delpha_sessions(user_id, token_hash, expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [account.id, sha256(token)]);
    response.setHeader("Set-Cookie", `${sessionCookie}=${token}; HttpOnly; ${cookieSecure ? "Secure; " : ""}SameSite=Lax; Path=/api; Max-Age=604800`);
    loginAttempts.delete(request.ip);
    response.json({ user: safeUser(account) });
  } catch (error) { next(error); }
});
async function requireSession(request, response, next) {
  try {
    const token = cookieValue(request);
    if (!/^[a-f0-9]{64}$/.test(token)) return response.status(401).json({ error: "Authentication required." });
    const found = await pool.query(`SELECT u.id, u.email, u.full_name, u.role, u.status, u.permissions
      FROM delpha_sessions s JOIN delpha_users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>NOW() AND u.status='Active'`, [sha256(token)]);
    if (!found.rows.length) return response.status(401).json({ error: "Session expired." });
    request.authUser = safeUser(found.rows[0]);
    next();
  } catch (error) { next(error); }
}
app.get("/api/auth/status", async (_request, response, next) => {
  try {
    const result = await pool.query("SELECT EXISTS(SELECT 1 FROM delpha_users WHERE role='Admin' AND status='Active') AS initialized");
    response.json({ setupRequired: !result.rows[0].initialized });
  } catch (error) { next(error); }
});
app.post("/api/auth/setup", async (request, response, next) => {
  const client = await pool.connect();
  try {
    const fullName = String(request.body?.fullName || "").trim();
    const email = String(request.body?.email || "").trim().toLowerCase();
    const password = String(request.body?.password || "");
    if (!fullName || fullName.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 1024) {
      return response.status(400).json({ error: "Invalid administrator data. Password must be at least 12 characters." });
    }

    await client.query("BEGIN");
    // Serialize first-run setup attempts. Once one active Admin exists this endpoint is permanently closed.
    await client.query("LOCK TABLE delpha_users IN SHARE ROW EXCLUSIVE MODE");
    const initialized = await client.query("SELECT EXISTS(SELECT 1 FROM delpha_users WHERE role='Admin' AND status='Active') AS initialized");
    if (initialized.rows[0].initialized) {
      await client.query("ROLLBACK");
      return response.status(409).json({ error: "System setup has already been completed." });
    }

    const created = await client.query(`INSERT INTO delpha_users(email,full_name,password_hash,role,status,permissions)
      VALUES($1,$2,$3,'Admin','Active','{}'::jsonb) RETURNING *`,
      [email, fullName, await passwordHash(password)]);
    const account = created.rows[0];
    const token = randomBytes(32).toString("hex");
    await client.query("INSERT INTO delpha_sessions(user_id, token_hash, expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [account.id, sha256(token)]);
    await client.query("COMMIT");

    response.setHeader("Set-Cookie", `${sessionCookie}=${token}; HttpOnly; ${cookieSecure ? "Secure; " : ""}SameSite=Lax; Path=/api; Max-Age=604800`);
    response.status(201).json({ user: safeUser(account) });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    if (error.code === "23505") return response.status(409).json({ error: "Email already exists." });
    next(error);
  } finally {
    client.release();
  }
});
app.get("/api/auth/me", requireSession, (request, response) => response.json({ user: request.authUser }));
app.post("/api/auth/logout", requireSession, async (request, response, next) => {
  try {
    await pool.query("DELETE FROM delpha_sessions WHERE token_hash=$1", [sha256(cookieValue(request))]);
    clearSessionCookie(response);
    response.json({ ok: true });
  } catch(error) { next(error); }
});
// Authoritative PostgreSQL-backed user administration. Never store passwords in JSON collections.
const permissionModules = new Map(PERMISSION_MODULES.map(({ key, actions }) => [key, actions]));
function validatedPermissions(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const output = {};
  for (const [key, row] of Object.entries(input)) {
    const supported = permissionModules.get(key);
    if (!supported || !row || typeof row !== "object" || Array.isArray(row) ||
        Object.entries(row).some(([action, value]) => !PERMISSION_ACTIONS.includes(action) || typeof value !== "boolean")) return null;
    const view = supported.includes("view") && (row.view ?? PERMISSION_ACTIONS.some((action) => row[action] === true));
    output[key] = Object.fromEntries(supported.map((action) => [action, action === "view" ? view : row[action] === true]));
  }
  return output;
}
const requireAdmin = (request, response, next) => request.authUser.role === "Admin" ? next() : response.status(403).json({ error: "Admin access required." });
app.use("/api/admin/users", requireSession, requireAdmin);
app.get("/api/admin/users", async (_request, response, next) => {
  try {
    const result = await pool.query("SELECT id,email,full_name,role,status,permissions FROM delpha_users ORDER BY id");
    response.json(result.rows.map(safeUser));
  } catch (error) { next(error); }
});
app.post("/api/admin/users", async (request, response, next) => {
  try {
    const fullName = String(request.body?.fullName || "").trim();
    const email = String(request.body?.email || "").trim().toLowerCase();
    const password = String(request.body?.password || "");
    const permissions = validatedPermissions(request.body?.permissions);
    if (!fullName || fullName.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 1024 || !permissions) {
      return response.status(400).json({ error: "Invalid account data, permissions or password (minimum 12 characters)." });
    }
    // Ordinary accounts only; privileged accounts must be provisioned separately.
    const result = await pool.query(`INSERT INTO delpha_users(email,full_name,password_hash,role,status,permissions)
      VALUES($1,$2,$3,'User','Active',$4::jsonb)
      RETURNING *`, [email,fullName,await passwordHash(password),JSON.stringify(permissions)]);
    response.status(201).json({ user: safeUser(result.rows[0]) });
  } catch (error) { if (error.code === "23505") return response.status(409).json({ error: "Email already exists." }); next(error); }
});
app.patch("/api/admin/users/:id", async (request, response, next) => {
  try {
    if (!/^\d+$/.test(request.params.id)) return response.status(400).json({ error: "Invalid user ID." });
    const old = await pool.query("SELECT * FROM delpha_users WHERE id=$1", [request.params.id]);
    if (!old.rowCount) return response.status(404).json({ error: "User not found." });
    if (old.rows[0].role === "Admin") return response.status(403).json({ error: "Admin accounts cannot be modified here." });
    const fullName = String(request.body?.fullName || "").trim();
    const email = String(request.body?.email || "").trim().toLowerCase();
    const password = String(request.body?.password || "");
    const permissions = validatedPermissions(request.body?.permissions);
    if (!fullName || fullName.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (password && (password.length < 12 || password.length > 1024)) || !permissions) return response.status(400).json({ error: "Invalid user data." });
    const hashed = password ? await passwordHash(password) : null;
    const result = await pool.query(`UPDATE delpha_users SET email=$2,full_name=$3,permissions=$4::jsonb,password_hash=COALESCE($5,password_hash)
      WHERE id=$1 RETURNING *`, [request.params.id,email,fullName,JSON.stringify(permissions),hashed]);
    await pool.query("DELETE FROM delpha_sessions WHERE user_id=$1", [request.params.id]);
    response.json({ user: safeUser(result.rows[0]) });
  } catch (error) { if (error.code === "23505") return response.status(409).json({ error: "Email already exists." }); next(error); }
});
app.delete("/api/admin/users/:id", async (request, response, next) => {
  if (!/^\d+$/.test(request.params.id) || String(request.authUser.id) === request.params.id) return response.status(400).json({ error: "Cannot delete this user." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query("DELETE FROM delpha_users WHERE id=$1 AND role <> 'Admin' RETURNING *", [request.params.id]);
    if (!result.rowCount) { await client.query("ROLLBACK"); return response.status(404).json({ error: "User not found or protected administrator." }); }
    await archiveRemovals(client, [{ name: "__users", before: result.rows, after: [] }]);
    await client.query("COMMIT");
    response.json({ ok: true });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); next(error); }
  finally { client.release(); }
});

// Server-side collection authorization. The browser UI is not a security boundary.
// Unknown collections and sensitive configuration are admin-only by default.
const collectionPermissions = Object.freeze({
  suppliers: "suppliers", supplierTypes: "suppliers", manufacturers: "products",
  manufacturerCompanies: "products", products: "products", productCountries: "products",
  productGroups: "products", productForms: "products", countries: "products",
  companies: "products", salesProductGroups: "products",
  customers: "customers", customerRegistry: "customers", customerCategories: "customers",
  customerPackages: "customers", customerDevices: "customers",
  purchases: "purchasing", purchaseItems: "purchasing", supplierPurchases: "purchasing",
  salesRegister: "sales", transactions: "sales",
  stockMovements: "inventory", inventory: "inventory", expiryMarks: "inventory",
  supplierPayments: "payables", supplierPaymentBatches: "payables",
  customerPayments: "receivables", customerPaymentBatches: "receivables",
  purchaseReturns: "purchasing", purchaseReturnItems: "purchasing",
  saleReturns: "saleReturns", saleReturnItems: "saleReturns",
  expenses: "expenses", expenseReasons: "expenses", expenseAccounts: "expenses",
  expenseCategories: "expenses", cashTransactions: "cashJournal",
  cashCounts: "cashCount", bankAccounts: "banks", bankTransactions: "banks",
  journalEntries: "generalJournal", partyCashTransactions: "cashJournal", settings: "settings",
  trashPurchases: "trash"
});
// These collections affect several financial/inventory documents in separate writes.
// They remain admin-write-only until atomic server transactions are introduced.
const financialCollections = new Set([
  "purchases", "purchaseItems", "supplierPurchases", "salesRegister", "transactions",
  "stockMovements", "inventory", "supplierPayments", "supplierPaymentBatches",
  "customerPayments", "customerPaymentBatches", "purchaseReturns", "purchaseReturnItems",
  "saleReturns", "saleReturnItems", "expenses", "cashTransactions",
  "bankAccounts", "bankTransactions", "partyCashTransactions", "trashPurchases"
]);
const isFullAdmin = (user) => user?.role === "Admin";
const canReadCollection = (user, name) => {
  if (isFullAdmin(user)) return name !== "accounts";
  const moduleName = collectionPermissions[name];
  return Boolean(moduleName && hasPermission(user, moduleName));
};
// Destructive operations are re-authorized server-side, including for Admin sessions.
const protectedDeletionCollections = new Set(["salesRegister", "purchases", "purchaseItems", "products", "trashPurchases", "partyCashTransactions"]);
const deletionAttempts = new Map();
const removesProtectedRecords = (name, before, after) => {
  if (!protectedDeletionCollections.has(name) || !Array.isArray(before) || !Array.isArray(after)) return false;
  const nextIds = new Set(after.map((row) => String(row.id)));
  return before.some((row) => !nextIds.has(String(row.id)));
};
async function verifyAdminDeletion(request, response) {
  const key = request.ip;
  const attempt = deletionAttempts.get(key);
  if (attempt && Date.now() - attempt.since < 15 * 60_000 && attempt.count >= 10) {
    response.status(429).json({ error: "Too many incorrect admin passwords. Try later." }); return false;
  }
  const password = String(request.get("X-Admin-Password") || "");
  if (!password || password.length > 1024) {
    response.status(403).json({ error: "Admin password is required for deletion." }); return false;
  }
  const admins = await pool.query("SELECT password_hash FROM delpha_users WHERE role='Admin' AND status='Active'");
  let valid = false;
  for (const admin of admins.rows) if (await verifyPassword(password, admin.password_hash)) valid = true;
  if (!valid) {
    const now = Date.now();
    if (!attempt || now - attempt.since >= 15 * 60_000) deletionAttempts.set(key, { since: now, count: 1 });
    else attempt.count += 1;
    response.status(403).json({ error: "Incorrect admin password." }); return false;
  }
  deletionAttempts.delete(key);
  return true;
}
const rowsById = (items) => {
  if (!Array.isArray(items)) return null;
  const map = new Map();
  for (const row of items) {
    if (!row || typeof row !== "object" || Array.isArray(row) || row.id == null) return null;
    const id = String(row.id);
    if (map.has(id)) return null;
    map.set(id, row);
  }
  return map;
};
const actionAllowedOnChanges = (user, moduleName, name, before, after) => {
  const oldItems = rowsById(before), newItems = rowsById(after);
  if (!oldItems || !newItems) return false;

  for (const [id, row] of newItems) {
    if (!oldItems.has(id) && !hasPermission(user, moduleName, "create")) return false;
    if (oldItems.has(id) && !isDeepStrictEqual(row, oldItems.get(id)) &&
        (moduleName === "products" && name === "products" || !hasPermission(user, moduleName, "edit"))) return false;
  }
  for (const id of oldItems.keys()) if (!newItems.has(id) && !hasPermission(user, moduleName, "delete")) return false;
  return true;
};
app.use("/api/collections", requireSession, (request, response, next) => {
  if (request.path === "/accounts") return response.status(403).json({ error: "Legacy accounts disabled." });
  if (request.path === "/atomic-batch" && request.method === "POST") return next();
  // GET /api/collections is filtered at the route handler rather than here.
  if (request.path === "/" || request.path === "") return next();
  const name = decodeURIComponent(request.path.slice(1));
  if (!canReadCollection(request.authUser, name) && !(request.method === "GET" && canReadSalesDependency(request.authUser, name))) return response.status(403).json({ error: "Collection access denied." });
  if (request.method !== "GET" && !isFullAdmin(request.authUser)) {
    if (request.method !== "PUT" || financialCollections.has(name)) return response.status(403).json({ error: "Financial writes require an authorized atomic operation." });
    request.permissionModule = collectionPermissions[name];
  }
  next();
});
app.use("/api/import/access", requireSession, requireAdmin);

app.get("/api/collections", async (request, response, next) => {
  if (localStorageMode) {
    const collections = Object.entries(localState.collections)
      .map(([name, record]) => ({ name, revision: String(record.revision || 1), updatedAt: record.updatedAt }))
      .sort((left, right) => left.name.localeCompare(right.name));
    return response.json(collections);
  }
  try {
    const result = await pool.query("SELECT name, revision, updated_at AS \"updatedAt\" FROM app_collections ORDER BY name");
    response.json(result.rows.filter((row) => canReadCollection(request.authUser, row.name)));
  } catch (error) {
    next(error);
  }
});

app.get("/api/collections/:name", async (request, response, next) => {
  if (localStorageMode) {
    const record = localState.collections[request.params.name];
    if (!record) return response.status(404).json({ error: "Collection not found." });
    const revision = String(record.revision || 1);
    response.set("ETag", `"${revision}"`);
    if (request.get("If-None-Match") === `"${revision}"`) return response.status(304).end();
    return response.json({ name: request.params.name, items: record.items, revision, updatedAt: record.updatedAt });
  }
  try {
    const cachedRevision = request.get("If-None-Match")?.match(/^"(\d+)"$/)?.[1] || null;
    const result = await pool.query(
      `SELECT name, CASE WHEN revision::text = $2 THEN NULL ELSE items END AS items,
        revision, updated_at AS "updatedAt" FROM app_collections WHERE name = $1`,
      [request.params.name, cachedRevision]
    );
    if (!result.rowCount) return response.status(404).json({ error: "Collection not found." });
    const revision = String(result.rows[0].revision);
    response.set("ETag", `"${revision}"`);
    if (request.get("If-None-Match") === `"${revision}"`) return response.status(304).end();
    const record = result.rows[0];
    response.json(canReadCollection(request.authUser, request.params.name) ? record : {...record, items: projectSalesDependency(request.params.name, record.items)});
  } catch (error) {
    next(error);
  }
});

async function archiveRemovals(client, changes) {
  const payload = deletedRecordChanges(changes);
  if (!payload.length) return;
  await client.query("INSERT INTO app_trash(id,payload) VALUES($1,$2::jsonb)", [randomBytes(16).toString("hex"), JSON.stringify(payload)]);
}

app.get("/api/trash", requireSession, async (request, response, next) => {
  try {
    if (!isFullAdmin(request.authUser) && !canReadCollection(request.authUser, "trashPurchases")) return response.status(403).json({ error: "Trash access denied." });
    const records = localStorageMode ? (localState.trash || []) : (await pool.query('SELECT id,payload,deleted_at AS "deletedAt" FROM app_trash ORDER BY deleted_at DESC')).rows;
    response.json(records.filter(row => isFullAdmin(request.authUser) || row.payload.every(change => change.name !== "__users" && canReadCollection(request.authUser, change.name))).map(trashSummary));
  } catch (error) { next(error); }
});

app.post("/api/trash/:id/restore", requireSession, requireAdmin, async (request, response, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(706251)");
    const found = await client.query("SELECT payload FROM app_trash WHERE id=$1 FOR UPDATE", [request.params.id]);
    if (!found.rowCount) { await client.query("ROLLBACK"); return response.status(404).json({ error: "Trash record not found." }); }
    const deltas = found.rows[0].payload;
    const results = {};
    if (deltas[0]?.name === "__users") {
      const user = deltas[0].removed[0];
      await client.query(`INSERT INTO delpha_users(id,email,full_name,password_hash,role,status,created_at,permissions) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [user.id,user.email,user.full_name,user.password_hash,user.role,user.status,user.created_at,JSON.stringify(user.permissions || {})]);
    } else {
      const current = {};
      for (const delta of deltas) {
        const result = await client.query("SELECT items FROM app_collections WHERE name=$1 FOR UPDATE", [delta.name]);
        current[delta.name] = result.rows[0]?.items || [];
      }
      const restored = restoreDeletedChanges(deltas, current);
      for (const [name, items] of Object.entries(restored)) {
        const result = await client.query(`INSERT INTO app_collections(name,items,revision) VALUES($1,$2::jsonb,1)
          ON CONFLICT(name) DO UPDATE SET items=EXCLUDED.items,revision=app_collections.revision+1,updated_at=NOW()
          RETURNING name,items,revision,updated_at AS "updatedAt"`, [name,JSON.stringify(items)]);
        results[name] = result.rows[0];
      }
    }
    await client.query("DELETE FROM app_trash WHERE id=$1", [request.params.id]);
    await client.query("COMMIT");
    response.json({ ok:true, collections:results });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505" || error.message.startsWith("Restore conflict")) return response.status(409).json({ error: "ریکارد یا موارد وابسته تغییر کرده است؛ بازیابی بدون بازنویسی معلومات جدید ممکن نیست." });
    next(error);
  } finally { client.release(); }
});

app.delete("/api/trash/:id", requireSession, requireAdmin, async (request, response, next) => {
  try {
    if (!(await verifyAdminDeletion(request,response))) return;
    const result = await pool.query("DELETE FROM app_trash WHERE id=$1 RETURNING id", [request.params.id]);
    if (!result.rowCount) return response.status(404).json({ error: "Trash record not found." });
    response.json({ ok:true });
  } catch (error) { next(error); }
});

function productDetailsEdit(beforeItems, afterItems) {
  const before = rowsById(beforeItems);
  const after = rowsById(afterItems);
  if (!before || !after || before.size !== after.size) return null;
  let editedProduct;
  for (const [id, next] of after) {
    const previous = before.get(id);
    if (!previous) return null;
    if (isDeepStrictEqual(previous, next)) continue;
    if (editedProduct || typeof next.updatedAt !== "string" ||
        [next.countryId, next.unit, next.saleCurrency].some((value) => typeof value !== "string" && typeof value !== "number") ||
        !isDeepStrictEqual(next, updateProductDetails(previous, next, next.updatedAt))) return null;
    editedProduct = previous;
  }
  return editedProduct;
}

// Commit changes to invoices, product details, and their related stock together.
// Delegated product edits are checked against the locked product and stock rows.
app.post("/api/collections/atomic-batch", async (request, response, next) => {
  const salePatch = request.body?.salePatch;
  if (salePatch && (!salePatch.sale || typeof salePatch.sale.id !== "string" ||
      !Array.isArray(salePatch.movements) || !rowsById(salePatch.movements) ||
      salePatch.movements.some(row => row.referenceType !== "sale" || String(row.referenceId) !== salePatch.sale.id))) {
    return response.status(400).json({ error: "Invalid sale update." });
  }
  const patch = request.body?.purchasePatch;
  if (patch) {
    const { purchase, details, movements, editing } = patch;
    if (salePatch || typeof editing !== "boolean" || typeof purchase?.id !== "string" || !purchase.id ||
        typeof purchase.currency !== "string" || typeof purchase.saleCurrency !== "string" ||
        !rowsById(details) || !details.length || !rowsById(movements) || movements.length !== details.length ||
        details.some((row, i) => {
          const movement = movements[i];
          return row.purchaseId !== purchase.id || row.productId == null ||
            movement.referenceType !== "purchase" || movement.referenceId !== purchase.id ||
            movement.productId !== row.productId || movement.quantityIn !== row.quantity ||
            !(Number.isFinite(row.quantity) && row.quantity > 0) ||
            !Number.isSafeInteger(row.cartonUnitsPerUnit) || row.cartonUnitsPerUnit <= 0 ||
            ![row.purchasePrice, row.salePrice].every(price => Number.isFinite(Number(price)) && Number(price) > 0);
        })) {
      return response.status(400).json({ error: "Invalid purchase update." });
    }
  }
  const submittedChanges = patch ? purchaseCollections.map(name => ({
    name, items: [], revision: patch.revisions?.[name],
  })) : salePatch ? [
    { name: "salesRegister", items: [], revision: salePatch.salesRevision },
    { name: "stockMovements", items: [], revision: salePatch.stockRevision },
  ] : request.body?.changes;
  const changes = Array.isArray(submittedChanges) ? [...submittedChanges] : null;
  const permitted = new Set(["salesRegister", "purchases", "purchaseItems", "stockMovements", "products", "saleReturns", "saleReturnItems", "partyCashTransactions", "trashPurchases"]);
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 4 ||
      changes.some((change) => !change || typeof change !== "object" ||
        !permitted.has(change.name) || (!Array.isArray(change.items) && !change.collectionPatch) ||
        !Number.isSafeInteger(change.revision) || change.revision < 0) ||
      new Set(changes.map((change) => change.name)).size !== changes.length) {
    return response.status(400).json({ error: "Invalid atomic batch." });
  }
  const names = changes.map(({ name }) => name);
  const sameNames = (expected) => names.length === expected.length && expected.every((name) => names.includes(name));
  const productEdit = sameNames(["products"]);
  const saleBatch = sameNames(["salesRegister", "stockMovements"]);
  const validShape = productEdit ||
    sameNames(["salesRegister", "stockMovements"]) ||
    sameNames(["products", "stockMovements"]) ||
    sameNames(["purchases", "purchaseItems", "stockMovements", "products"]) ||
    sameNames(["saleReturns", "saleReturnItems", "stockMovements"]) ||
    sameNames(["saleReturns", "saleReturnItems", "stockMovements", "partyCashTransactions"]) ||
    sameNames(["trashPurchases", "purchases", "purchaseItems", "stockMovements"]);
  if (!validShape) return response.status(400).json({ error: "Incomplete or unsupported atomic batch." });
  if (!isFullAdmin(request.authUser) &&
      (!(productEdit && hasPermission(request.authUser, "products", "edit")) &&
       !(saleBatch && (hasPermission(request.authUser, "sales", "create") || hasPermission(request.authUser, "sales", "edit"))))) {
    return response.status(403).json({ error: "Permission denied for this batch." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize all batch writers. Existing single-collection writers remain
    // guarded by the revision comparisons in the UPDATE / INSERT below.
    await client.query("SELECT pg_advisory_xact_lock(706251)");
    const results = {};
    const trashChanges = [];
    for (const change of changes) {
      const previous = await client.query("SELECT items,revision FROM app_collections WHERE name=$1 FOR UPDATE", [change.name]);
      const before = previous.rows[0]?.items || [];
      if (Number(previous.rows[0]?.revision || 0) !== change.revision) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: "Concurrent change. Reload before saving." });
      }
      if (change.collectionPatch) {
        change.items = applyCollectionPatch(before, change.collectionPatch);
        if (!change.items) {
          await client.query("ROLLBACK");
          return response.status(422).json({ error: "Invalid collection changes." });
        }
      }
      if (salePatch) {
        const id = salePatch.sale.id;
        if (change.name === "salesRegister") {
          const exists = before.some(row => String(row.id) === id);
          if (exists !== salePatch.editing) {
            await client.query("ROLLBACK");
            return response.status(409).json({ error: "Sale changed. Reload before saving." });
          }
          const original = before.find(row => String(row.id) === id);
          salePatch.sale.registeredById = original ? original.registeredById : request.authUser.id;
          salePatch.sale.registeredBy = original ? original.registeredBy : request.authUser.fullName;
          change.items = exists ? before.map(row => String(row.id) === id ? salePatch.sale : row) : [salePatch.sale, ...before];
        } else {
          change.items = [...salePatch.movements, ...before.filter(row => row.referenceType !== "sale" || String(row.referenceId) !== id)];
        }
      }
      trashChanges.push({ name: change.name, before, after: change.items });
    }
    if (patch) {
      const before = Object.fromEntries(trashChanges.map(change => [change.name, change.before]));
      const updated = applyPurchasePatch(before, patch);
      if (!updated) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: "Purchase changed. Reload before saving." });
      }
      for (const change of changes) change.items = updated[change.name];
      for (const change of trashChanges) change.after = updated[change.name];
    }
    if (saleBatch && !isFullAdmin(request.authUser) && !authorizeSaleBatch(request.authUser, trashChanges)) {
      await client.query("ROLLBACK");
      return response.status(403).json({ error: "صلاحیت ثبت یا ویرایش این فروش یا تغییر موجودی مربوط به آن وجود ندارد." });
    }
    if (productEdit) {
      const [productChange] = trashChanges;
      const previousProduct = productDetailsEdit(productChange.before, productChange.after);
      if (!previousProduct) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: "The product changed or the edit contains unsupported fields. Reload and retry." });
      }
      const stock = await client.query("SELECT items,revision FROM app_collections WHERE name=$1 FOR UPDATE", ["stockMovements"]);
      const previousStock = stock.rows[0]?.items || [];
      const nextStock = preserveOpeningPieces(previousStock, previousProduct);
      if (!isDeepStrictEqual(previousStock, nextStock)) {
        changes.push({ name: "stockMovements", items: nextStock, revision: Number(stock.rows[0].revision) });
      }
    }
    let protectedDeletion = false;
    for (const change of changes) {
      if (!protectedDeletionCollections.has(change.name)) continue;
      const previous = trashChanges.find(entry => entry.name === change.name);
      if (removesProtectedRecords(change.name, previous.before, change.items)) protectedDeletion = true;
    }
    if (protectedDeletion && !(await verifyAdminDeletion(request, response))) { await client.query("ROLLBACK"); return; }
    for (const change of [...changes].sort((a,b) => a.name.localeCompare(b.name))) {
      const returning = patch || change.collectionPatch ? "revision" : 'name,items,revision,updated_at AS "updatedAt"';
      let result;
      if (change.revision === 0) {
        result = await client.query(`INSERT INTO app_collections(name,items,revision)
          VALUES($1,$2::jsonb,1) ON CONFLICT(name) DO NOTHING
          RETURNING ${returning}`,
          [change.name, JSON.stringify(change.items)]);
      } else {
        result = await client.query(`UPDATE app_collections SET items=$2::jsonb,
          revision=revision+1, updated_at=NOW()
          WHERE name=$1 AND revision=$3::bigint
          RETURNING ${returning}`,
          [change.name, JSON.stringify(change.items), change.revision]);
      }
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: `Concurrent change in ${change.name}. Reload and retry without losing your form.` });
      }
      if (canReadCollection(request.authUser, change.name) || (saleBatch && change.name === "stockMovements" && canReadSalesDependency(request.authUser, change.name))) {
        results[change.name] = (patch || salePatch) ? { revision: result.rows[0].revision } : result.rows[0];
      }
    }
    await archiveRemovals(client, trashChanges);
    await client.query("COMMIT");
    return response.json({ ok: true, collections: results });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

app.put("/api/collections/:name", async (request, response, next) => {
  const name = request.params.name;
  const customerRecord = name === "customerRegistry" && !localStorageMode ? request.body?.record : null;
  const adjustmentPatch = name === "stockMovements" && !localStorageMode ? request.body?.adjustmentPatch : null;
  const collectionPatch = !customerRecord && !adjustmentPatch && !localStorageMode ? request.body?.collectionPatch : null;
  if (adjustmentPatch && (!Array.isArray(adjustmentPatch.removeIds) ||
      adjustmentPatch.removeIds.some(id => !id || !["string", "number"].includes(typeof id)) ||
      new Set(adjustmentPatch.removeIds).size !== adjustmentPatch.removeIds.length ||
      !rowsById(adjustmentPatch.movements) ||
      adjustmentPatch.movements.some(row => row.referenceType !== "adjustment"))) {
    return response.status(400).json({ error: "Invalid inventory adjustment." });
  }
  if (["purchaseReturns", "purchaseReturnItems"].includes(name)) return response.status(410).json({ error: "Purchase returns have been removed." });
  if (customerRecord ? typeof customerRecord.id !== "string" || !customerRecord.id : !adjustmentPatch && !collectionPatch && !Array.isArray(request.body?.items)) {
    return response.status(400).json({ error: "Invalid collection data." });
  }
  const match = String(request.get("If-Match") || "").match(/^"(\d+)"$/);
  if (!match) return response.status(428).json({ error: "If-Match revision is required." });
  const revision = Number(match[1]);
  if (!Number.isSafeInteger(revision) || revision < 0) return response.status(400).json({ error: "Invalid revision." });
  if (localStorageMode) {
    try {
      const before = localState.collections[name];
      if (Number(before?.revision || 0) !== revision) return response.status(409).json({ error: "Collection changed. Reload before saving." });
      const payload = deletedRecordChanges([{ name, before: before?.items || [], after: request.body.items }]);
      if (payload.length) { localState.trash ||= []; localState.trash.unshift({ id: randomBytes(16).toString("hex"), payload, deletedAt: new Date().toISOString() }); }
      const record = { items: request.body.items, revision: revision + 1, updatedAt: new Date().toISOString() };
      localState.collections[name] = record;
      await saveLocalState();
      return response.json({ name, ...record, revision: String(record.revision) });
    } catch (error) { return next(error); }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(706251)");
    const previous = await client.query("SELECT items,revision FROM app_collections WHERE name=$1 FOR UPDATE", [name]);
    const before = previous.rows[0]?.items || [];
    if (Number(previous.rows[0]?.revision || 0) !== revision) { await client.query("ROLLBACK"); return response.status(409).json({ error: "Collection changed on the server. Reload before saving." }); }
    if (collectionPatch) {
      request.body.items = applyCollectionPatch(before, collectionPatch);
      if (!request.body.items) {
        await client.query("ROLLBACK");
        return response.status(422).json({ error: "Invalid collection changes." });
      }
    }
    if (name === "partyCashTransactions") {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kabul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      if (request.body.items.some(row => row && typeof row.date === "string" && row.date.slice(0, 10) > today)) {
        await client.query("ROLLBACK");
        return response.status(422).json({ error: "Future journal dates are not allowed." });
      }
    }
    let adjustmentRemovals;
    if (adjustmentPatch) {
      const removeIds = new Set(adjustmentPatch.removeIds);
      const newIds = new Set(adjustmentPatch.movements.map(row => String(row.id)));
      adjustmentRemovals = before.filter(row => row.referenceType === "adjustment" && removeIds.has(row.id));
      const remaining = before.filter(row => row.referenceType !== "adjustment" || !removeIds.has(row.id));
      if (adjustmentRemovals.length !== removeIds.size || remaining.some(row => newIds.has(String(row.id)))) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: "Inventory adjustment changed. Reload before saving." });
      }
      request.body.items = [...remaining, ...adjustmentPatch.movements];
    }
    if (customerRecord) {
      const id = customerRecord.id;
      const existing = before.find(row => String(row.id) === id);
      if (Boolean(existing) !== request.body.editing) {
        await client.query("ROLLBACK");
        return response.status(409).json({ error: "Customer changed. Reload before saving." });
      }
      request.body.items = existing
        ? before.map(row => String(row.id) === id ? customerRecord : row)
        : [customerRecord, ...before];
    }
    // A stale migration must never clear opening balances on login.
    if (name === "stockMovements" && !request.body.items.length && before.some(row => row.referenceType === "opening")) {
      await client.query("ROLLBACK");
      return response.status(409).json({ error: "Cannot clear opening stock. Reload inventory." });
    }
    if (request.permissionModule && !(name === "settings"
      ? request.body.items.length === 1 && request.body.items[0] && typeof request.body.items[0] === "object" && !Array.isArray(request.body.items[0]) && hasPermission(request.authUser, "settings", "edit")
      : actionAllowedOnChanges(request.authUser, request.permissionModule, name, before, request.body.items))) { await client.query("ROLLBACK"); return response.status(403).json({ error: "Create, edit or delete permission denied for this operation." }); }
    if (removesProtectedRecords(name, before, request.body.items) && !(await verifyAdminDeletion(request, response))) { await client.query("ROLLBACK"); return; }
    const returning = customerRecord || adjustmentPatch || collectionPatch ? "revision" : 'name,items,revision,updated_at AS "updatedAt"';
    const result = revision === 0
      ? await client.query(`INSERT INTO app_collections(name,items,revision) VALUES($1,$2::jsonb,1)
          ON CONFLICT(name) DO NOTHING RETURNING ${returning}`, [name,JSON.stringify(request.body.items)])
      : await client.query(`UPDATE app_collections SET items=$2::jsonb,revision=revision+1,updated_at=NOW()
          WHERE name=$1 AND revision=$3::bigint RETURNING ${returning}`, [name,JSON.stringify(request.body.items),revision]);
    if (!result.rowCount) { await client.query("ROLLBACK"); return response.status(409).json({ error: "Collection changed on the server. Reload before saving." }); }
    await archiveRemovals(client, [{
      name, before: adjustmentRemovals || before, after: adjustmentPatch?.movements || request.body.items,
    }]);
    await client.query("COMMIT");
    response.json(result.rows[0]);
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); next(error); }
  finally { client.release(); }
});

// Safe import: never overwrite an existing record with different content.
const backupFormat = "delpha-collections-v1";
app.post("/api/admin/backup/export", requireSession, requireAdmin, async (request, response, next) => {
  try {
    const file = await exportBackup(pool, request.body?.password);
    response.set("Cache-Control", "no-store").attachment("delpha-backup.json").type("json").send(file);
  } catch (error) { next(error); }
});

function inspectImport(current, incoming, backup = false) {
  const report = {};
  const conflicts = [];
  const merged = {};
  for (const [name, items] of Object.entries(incoming)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,80}$/.test(name) || !Array.isArray(items)) {
      throw Object.assign(new Error(`Invalid import collection: ${name}`), { status: 422 });
    }
    const existing = Array.isArray(current[name]) ? current[name] : [];
    // Settings and some legacy lists have no stable row IDs. Never guess a merge.
    if (backup && [items, existing].some(list => list.some(item => item?.id == null))) {
      const conflict = existing.length && items.length && !isDeepStrictEqual(existing, items);
      if (conflict) conflicts.push({ collection: name, id: null });
      const added = existing.length ? 0 : items.length;
      merged[name] = existing.length ? existing : items;
      report[name] = { source: items.length, existing: existing.length, added,
        unchanged: conflict || added ? 0 : items.length, conflicts: conflict ? items.length : 0, total: merged[name].length };
      continue;
    }
    const indexed = new Map();
    for (const item of existing) {
      if (!item || typeof item !== "object" || item.id == null) {
        throw Object.assign(new Error(`Existing ${name} contains a record without an ID.`), { status: 409 });
      }
      indexed.set(String(item.id), item);
    }
    const incomingIds = new Set();
    let added = 0, unchanged = 0;
    for (const item of items) {
      if (!item || typeof item !== "object" || item.id == null || !String(item.id).trim()) {
        throw Object.assign(new Error(`Import ${name} contains a record without an ID.`), { status: 422 });
      }
      const id = String(item.id);
      if (incomingIds.has(id)) {
        throw Object.assign(new Error(`Import ${name} contains duplicate ID ${id}.`), { status: 422 });
      }
      incomingIds.add(id);
      if (indexed.has(id)) {
        if (!isDeepStrictEqual(indexed.get(id), item)) {
          if (conflicts.length < 20) conflicts.push({ collection: name, id });
        } else unchanged += 1;
      } else { indexed.set(id, item); added += 1; }
    }
    report[name] = { source: items.length, existing: existing.length, added, unchanged, conflicts: items.length - added - unchanged, total: indexed.size };
    merged[name] = [...indexed.values()];
  }
  return { report, conflicts, merged };
}
async function importIntoPostgres(incoming, sourceName, preview, snapshot = null) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const backup = sourceName === backupFormat;
    // Prevent concurrent creation of a missing collection during a restore.
    await client.query("SELECT pg_advisory_xact_lock(71093451)");
    const names = Object.keys(incoming).sort();
    if (!names.length && !snapshot) throw Object.assign(new Error("No importable collections."), { status: 422 });
    if (snapshot && !preview) {
      await client.query("SELECT pg_advisory_xact_lock(706251)");
      await client.query("LOCK TABLE delpha_users, app_trash IN SHARE ROW EXCLUSIVE MODE");
    }
    if (backup && !preview) await client.query("LOCK TABLE app_collections IN SHARE ROW EXCLUSIVE MODE");
    const allRows = await client.query("SELECT name, items FROM app_collections ORDER BY name" + (preview ? "" : " FOR UPDATE"));
    const current = Object.fromEntries(allRows.rows.map((r) => [r.name, r.items]));
    const review = inspectImport(current, incoming, backup);
    const additions = snapshot ? await reviewAccounts(client, snapshot, review, validatedPermissions) : null;
    if (preview) {
      await client.query("ROLLBACK");
      return { ok: true, preview: true, report: review.report, conflicts: review.conflicts };
    }
    if (review.conflicts.length) {
      await client.query("ROLLBACK");
      return { ok: false, conflict: true, report: review.report, conflicts: review.conflicts };
    }
    if (!Object.values(review.report).some(row => row.added)) {
      await client.query("ROLLBACK");
      return { ok: true, report: review.report, conflicts: [] };
    }
    // Transactional snapshot before any modification.
    await client.query("INSERT INTO app_import_backups (source_name, collections) VALUES ($1, $2::jsonb)", [sourceName, JSON.stringify(current)]);
    if (additions) await restoreAccounts(client, additions);
    for (const name of names) {
      if (!review.report[name].added) continue;
      await client.query(`INSERT INTO app_collections(name, items, revision)
        VALUES($1, $2::jsonb, 1)
        ON CONFLICT(name) DO UPDATE SET items=EXCLUDED.items,
        revision=app_collections.revision+1, updated_at=NOW()`, [name, JSON.stringify(review.merged[name])]);
    }
    await client.query("COMMIT");
    return { ok: true, report: review.report, conflicts: [] };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}
app.post("/api/admin/backup", requireSession, requireAdmin, async (request, response, next) => {
  try {
    const snapshot = request.body?.format === backupFormat ? null :
      await openBackup(request.body, decodeURIComponent(request.get("X-Backup-Key") || ""));
    const { collections } = snapshot || request.body;
    if (!collections || typeof collections !== "object" || Array.isArray(collections) ||
        (!snapshot && !Object.keys(collections).length) || Object.entries(collections).some(([name, rows]) =>
          Object.hasOwn(Object.prototype, name) || !Array.isArray(rows) ||
          rows.some(row => !row || typeof row !== "object" || Array.isArray(row)))) {
      return response.status(422).json({ error: "Invalid backup." });
    }
    const result = await importIntoPostgres(collections, backupFormat, request.query.restore !== "true", snapshot);
    response.status(result.conflict ? 409 : 200).json(result);
  } catch (error) { next(error); }
});

app.use("/api/import/json", requireSession, requireAdmin);
app.post("/api/import/json", async (request, response, next) => {
  try {
    const data = request.body?.collections;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return response.status(422).json({ error: "Expected JSON backup with a collections object." });
    }
    const incoming = Object.fromEntries(Object.entries(data).filter(([, items]) => Array.isArray(items)));
    const result = await importIntoPostgres(incoming, "json-backup", request.query.preview === "true");
    response.status(result.conflict ? 409 : 200).json(result);
  } catch (error) { next(error); }
});

app.post("/api/import/access", async (request, response, next) => {
  let originalName = text(request.headers["x-file-name"] || "legacy.accde");
  try { originalName = decodeURIComponent(originalName); } catch { /* Keep the transmitted name. */ }
  const extension = path.extname(originalName).toLowerCase();
  if (![".accdb", ".accde"].includes(extension)) {
    return response.status(400).json({ error: "Please select an ACCDB or ACCDE file." });
  }
  if (!Buffer.isBuffer(request.body) || !request.body.length) {
    return response.status(400).json({ error: "The Access file is empty." });
  }

  const temporaryPath = path.join(os.tmpdir(), `apg-access-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`);
  try {
    await fs.writeFile(temporaryPath, request.body);
    let raw;
    try {
      raw = await runAccessExport(temporaryPath);
    } catch (accessError) {
      console.error("[API] Access extraction failed:", accessError);
      return response.status(422).json({ error: `Access extraction failed: ${accessError.message}` });
    }
    const incoming = mapAccessCollections(raw);
    if (!Object.values(incoming).some((items) => Array.isArray(items) && items.length > 0)) {
      return response.status(422).json({ error: "No recognizable records found in this Access file. Nothing was imported." });
    }
    if (request.query.convert === "true") {
      return response.json({ ok: true, source: originalName, collections: incoming,
        report: Object.fromEntries(Object.entries(incoming).map(([name, items]) => [name, { imported: items.length }])) });
    }
    if (request.query.preview === "true") {
      return response.json({
        ok: true,
        preview: true,
        source: originalName,
        report: Object.fromEntries(Object.entries(incoming).map(([name, items]) => [name, { imported: items.length }])),
      });
    }
    if (localStorageMode) {
      const current = localState.collections;
      localState.backups.push({
        sourceName: originalName,
        collections: Object.fromEntries(Object.entries(current).map(([name, record]) => [name, record.items])),
        createdAt: new Date().toISOString(),
      });
      const report = {};
      for (const [name, items] of Object.entries(incoming)) {
        const previous = current[name];
        const merged = mergeById(previous?.items, items);
        current[name] = {
          items: merged,
          revision: Number(previous?.revision || 0) + 1,
          updatedAt: new Date().toISOString(),
        };
        report[name] = { imported: items.length, total: merged.length };
      }
      await saveLocalState();
      return response.json({ ok: true, storage: "local-file", source: originalName, report });
    }
    const result = await importIntoPostgres(incoming, originalName, request.query.preview === "true");
    return response.status(result.conflict ? 409 : 200).json({ ...result, source: originalName });
  } catch (error) {
    next(error);
  } finally {
    await fs.rm(temporaryPath, { force: true }).catch(() => {});
  }
});

// Block legacy import endpoints after the allowed ACCDB/ACCDE route.
app.use("/api/import", requireSession, (_request, response) => response.status(403).json({ error: "Legacy import disabled." }));

app.use((error, _request, response, _next) => {
  console.error("[API]", error);
  response.status(error.status || 500).json({ error: error.status ? error.message : "Internal server error." });
});

initializeDatabase()
  .then(() => app.listen(port, host, () => {
    const storageLabel = localStorageMode ? "local file" : "PostgreSQL";
    console.log(`[API] ${storageLabel} API listening on http://${host}:${port}`);
  }))
  .catch((error) => {
    console.error("[API] Unable to initialize PostgreSQL:", error.message);
    process.exit(1);
  });

async function shutdown() {
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
