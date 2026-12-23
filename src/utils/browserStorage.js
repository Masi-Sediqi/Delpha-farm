import { applyPurchasePatch, purchaseCollections } from "./purchasePatch.js";
import { buildCollectionPatch } from "./collectionPatch.js";
import { containsRemovedRecords, requestAdminDeletionPassword } from "./adminDeletionApproval";
// Central PostgreSQL-only collection transport. No IndexedDB or LocalStorage writes.
const apiRoot = import.meta.env.VITE_API_ROOT || "/api";
const collectionRevisions = new Map();
const snapshotRevisions = new WeakMap();
const confirmedSnapshots = new Map();

export async function readBrowserCollection(name, { updateRevision = true, cachedItems } = {}) {
  const startingRevision = collectionRevisions.get(name);
  const cachedRevision = snapshotRevisions.get(cachedItems);
  // A delayed read must not roll back the revision of a newly saved transaction.
  const canUpdateRevision = () => updateRevision && collectionRevisions.get(name) === startingRevision;
  const response = await fetch(`${apiRoot}/collections/${encodeURIComponent(name)}`, {
    credentials: "include", cache: "no-store", headers: {
      "Cache-Control": "no-cache", ...(cachedRevision != null ? { "If-None-Match": `"${cachedRevision}"` } : {}),
    },
  });
  if (response.status === 304 && cachedRevision != null) return cachedItems;
  if (response.status === 304) throw new Error(`Unexpected cached response for ${name}.`);
  if (response.status === 404) {
    const trackMissing = canUpdateRevision();
    if (trackMissing) collectionRevisions.set(name, "0");
    const items = [];
    if (trackMissing) snapshotRevisions.set(items, "0");
    if (trackMissing) confirmedSnapshots.set(name, items);
    return items;
  }
  if (!response.ok) throw new Error(`Central PostgreSQL API returned HTTP ${response.status} for ${name}.`);
  const record = await response.json();
  if (!Array.isArray(record.items)) throw new Error(`Invalid central data for ${name}.`);
  if (canUpdateRevision() && record.revision != null) {
    collectionRevisions.set(name, String(record.revision));
    snapshotRevisions.set(record.items, String(record.revision));
    confirmedSnapshots.set(name, record.items);
  }
  return record.items;
}

// Record-level three-way merge. Never overwrite a server-side change to the same ID.
function mergeIndependentChanges(previous, proposed, latest) {
  const valid = (rows) => rows.every((row) => row && typeof row === "object" && row.id != null);
  if (![previous, proposed, latest].every(Array.isArray) ||
      ![previous, proposed, latest].every(valid)) return null;
  const index = (rows) => new Map(rows.map((row) => [String(row.id), row]));
  const before = index(previous), after = index(proposed), server = index(latest);
  if (before.size !== previous.length || after.size !== proposed.length || server.size !== latest.length) return null;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const keys = new Set([...before.keys(), ...after.keys()]);
  const changed = [...keys].filter((id) => !same(before.get(id), after.get(id)));
  for (const id of changed) {
    if (!same(before.get(id), server.get(id))) return null;
  }
  const result = new Map(server);
  for (const id of changed) {
    if (after.has(id)) result.set(id, after.get(id));
    else result.delete(id);
  }
  // Preserve the user's desired ordering for their modified records.
  return [...result.values()];
}

export async function writeBrowserCollection(name, items, previousItems = null, { adjustmentPatch, rebase = !adjustmentPatch } = {}) {
  if (!Array.isArray(items)) throw new Error("Collection payload must be an array.");
  const revision = snapshotRevisions.get(previousItems) ?? (rebase ? collectionRevisions.get(name) : undefined);
  if (revision == null) throw new Error(`Collection ${name} was not loaded from the server.`);

  const protectedCollection = ["salesRegister", "purchases", "purchaseItems", "products", "trashPurchases", "partyCashTransactions"].includes(name);
  const requiresPassword = protectedCollection && containsRemovedRecords(previousItems, items);
  const adminPassword = requiresPassword ? await requestAdminDeletionPassword() : null;
  if (requiresPassword && !adminPassword) throw new Error("حذف لغو شد. رمز ادمین لازم است.");
  const put = (body, version) => fetch(`${apiRoot}/collections/${encodeURIComponent(name)}`, {
    method: "PUT", credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "If-Match": `"${version}"`, ...(adminPassword ? { "X-Admin-Password": adminPassword } : {}) },
    body: JSON.stringify(body),
  });
  let payload = items;
  let base = previousItems;
  if (rebase && !snapshotRevisions.has(base)) {
    base = confirmedSnapshots.get(name);
    payload = mergeIndependentChanges(previousItems, items, base);
    if (!payload) throw new Error(`Conflict in ${name}. Reload before saving.`);
  }
  let version = revision;
  // A changed server revision is normal with multiple tabs/users. Rebase the
  // original user action, never overwrite another user's edit to the same ID.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const patch = adjustmentPatch ? null : buildCollectionPatch(base, payload);
    const response = await put(adjustmentPatch ? { adjustmentPatch } : patch ? { collectionPatch: patch } : { items: payload }, version);
    if (response.ok) {
      const record = await response.json();
      const savedItems = Array.isArray(record.items) ? record.items : payload;
      if (record.revision != null) {
        collectionRevisions.set(name, String(record.revision));
        snapshotRevisions.set(savedItems, String(record.revision));
        confirmedSnapshots.set(name, savedItems);
      }
      return savedItems;
    }
    if (response.status !== 409) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `Backend returned HTTP ${response.status} for ${name}.`);
    }
    if (!rebase) throw new Error("موجودی در همین زمان تغییر کرده است. موجودی تازه را بررسی کنید و دوباره اقدام کنید.");
    const get = await fetch(`${apiRoot}/collections/${encodeURIComponent(name)}`, {
      cache: "no-store", credentials: "include", headers: { "Cache-Control": "no-cache" },
    });
    let latest, nextRevision;
    if (get.status === 404) { latest = []; nextRevision = "0"; }
    else if (get.ok) {
      const data = await get.json();
      latest = data.items;
      nextRevision = String(data.revision);
    } else throw new Error(`Cannot load current ${name}: HTTP ${get.status}`);
    if (!Array.isArray(latest) || !/^\d+$/.test(nextRevision)) {
      throw new Error(`Invalid server revision/data for ${name}.`);
    }
    const merged = mergeIndependentChanges(previousItems, items, latest);
    if (!merged) {
      throw new Error(`Conflict in ${name}: a record was changed elsewhere. Reload to review it before saving.`);
    }
    payload = merged;
    base = latest;
    version = nextRevision;
  }
  throw new Error(`Repeated concurrent edits to ${name}. Close other tabs and retry.`);
}

export async function listBrowserCollectionNames() {
  const response = await fetch(`${apiRoot}/collections`, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error(`Central API returned HTTP ${response.status}.`);
  const records = await response.json();
  if (!Array.isArray(records)) throw new Error("Invalid central collections response.");
  return records.map((entry) => String(entry.name));
}

// All imports must go through the central server with transactional backup.
export async function mergeBrowserCollections() {
  throw new Error("Local Access import is disabled. Import through a validated PostgreSQL server endpoint.");
}

// Write all affected financial collections in a single PostgreSQL transaction.
export async function writeAtomicFinanceBatch(changes, before) {
  const entries = Object.entries(changes).map(([name, items]) => {
    const revision = Number(loadedRevision(name, before[name]));
    const collectionPatch = buildCollectionPatch(before[name], items);
    return { name, revision, ...(collectionPatch ? { collectionPatch } : { items }) };
  });
  let adminPassword = null;
  const protectedNames = new Set(["salesRegister", "purchases", "purchaseItems", "products", "trashPurchases", "partyCashTransactions"]);
  for (const { name } of entries) {
    if (!protectedNames.has(name)) continue;
    if (containsRemovedRecords(before[name], changes[name])) {
      adminPassword = await requestAdminDeletionPassword();
      if (!adminPassword) throw new Error("حذف لغو شد. رمز ادمین لازم است.");
      break;
    }
  }
  const response = await fetch(`${apiRoot}/collections/atomic-batch`, {
    method: "POST", credentials: "include", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(adminPassword ? { "X-Admin-Password": adminPassword } : {}) },
    body: JSON.stringify({ changes: entries }),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw new Error(details.error || `Atomic save failed: HTTP ${response.status}`);
  }
  const result = await response.json();
  for (const { name, revision, collectionPatch } of entries) {
    if (Number(collectionRevisions.get(name)) !== revision) {
      delete result.collections[name];
    } else if (collectionPatch && result.collections[name]) {
      result.collections[name].items = changes[name];
    }
  }
  publishServerCollections(result);
  return result;
}

function loadedRevision(name, rows) {
  const revision = snapshotRevisions.get(rows);
  if (revision == null || revision !== collectionRevisions.get(name)) {
    throw new Error("اطلاعات تغییر کرده است. دوباره اقدام کنید.");
  }
  return revision;
}

export async function saveCustomerRecord(record, editing, customers) {
  const name = "customerRegistry";
  const revision = loadedRevision(name, customers);
  const response = await fetch(`${apiRoot}/collections/${name}`, {
    method: "PUT", credentials: "include",
    headers: { "Content-Type": "application/json", "If-Match": `"${revision}"` },
    body: JSON.stringify({ record, editing }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  if (collectionRevisions.get(name) !== revision) return;
  const items = editing ? customers.map(row => row.id === record.id ? record : row) : [record, ...customers];
  publishServerCollections({ collections: { [name]: { revision: result.revision, items } } });
}

export async function savePurchaseRecord(before, patch) {
  const revisions = Object.fromEntries(purchaseCollections.map(name => [
    name, Number(loadedRevision(name, before[name])),
  ]));
  const updated = applyPurchasePatch(before, patch);
  if (!updated) throw new Error("اطلاعات خریداری تغییر کرده است. دوباره بررسی کنید.");
  const headers = { "Content-Type": "application/json" };
  if (patch.editing && containsRemovedRecords(before.purchaseItems, updated.purchaseItems)) {
    const password = await requestAdminDeletionPassword();
    if (!password) throw new Error("حذف لغو شد. رمز ادمین لازم است.");
    headers["X-Admin-Password"] = password;
  }
  const response = await fetch(`${apiRoot}/collections/atomic-batch`, {
    method: "POST", credentials: "include", headers,
    body: JSON.stringify({ purchasePatch: { ...patch, revisions } }),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 409) throw new Error("اطلاعات تغییر کرده است. خریداری ثبت نشد. لطفاً معلومات را دوباره بررسی کنید.");
    throw new Error(result.error || "Unable to save purchase.");
  }
  const collections = {};
  for (const name of purchaseCollections) {
    const record = result.collections[name];
    if (record && Number(collectionRevisions.get(name)) === revisions[name]) {
      collections[name] = { revision: record.revision, items: updated[name] };
    }
  }
  publishServerCollections({ collections });
}

export async function saveSaleRecord({ sale, movements, editing, sales, stock, nextSales, nextStock }) {
  const salesRevision = loadedRevision("salesRegister", sales);
  const stockRevision = loadedRevision("stockMovements", stock);
  const response = await fetch(`${apiRoot}/collections/atomic-batch`, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ salePatch: { sale, movements, editing, salesRevision: Number(salesRevision), stockRevision: Number(stockRevision) } }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  const collections = {};
  for (const [name, revision, items] of [
    ["salesRegister", salesRevision, nextSales],
    ["stockMovements", stockRevision, nextStock],
  ]) {
    if (result.collections[name] && collectionRevisions.get(name) === revision) {
      collections[name] = { ...result.collections[name], items };
    }
  }
  publishServerCollections({ collections });
}

export function publishServerCollections(result) {
  for (const [name, record] of Object.entries(result.collections || {})) {
    collectionRevisions.set(name, String(record.revision));
    if (Array.isArray(record.items)) {
      snapshotRevisions.set(record.items, String(record.revision));
      confirmedSnapshots.set(name, record.items);
    }
    window.dispatchEvent(new CustomEvent("app-json-collection-updated", {
      detail: { name, items: record.items, internal: false },
    }));
  }
}
