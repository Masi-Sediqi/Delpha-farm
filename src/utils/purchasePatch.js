import { replaceReferenceMovements } from "./stock.js";

export const purchaseCollections = ["purchases", "purchaseItems", "stockMovements", "products"];

// Apply the same transaction to the locked database rows and the browser snapshot.
export function applyPurchasePatch(before, { purchase, editing, details, movements }) {
  const id = purchase.id;
  const matches = row => String(row.id) === id;
  if (before.purchases.some(matches) !== editing) return null;

  const retained = before.purchaseItems.filter(row => String(row.purchaseId) !== id);
  const detailIds = new Set(details.map(row => String(row.id)));
  const movementIds = new Set(movements.map(row => String(row.id)));
  if (retained.some(row => detailIds.has(String(row.id))) ||
      before.stockMovements.some(row => movementIds.has(String(row.id)) &&
        (row.referenceType !== "purchase" || String(row.referenceId) !== id))) return null;

  // The last line for a product determines its current prices.
  const byProduct = new Map(details.map(row => [String(row.productId), row]));
  const products = before.products.map(product => {
    const row = byProduct.get(String(product.id));
    if (!row) return product;
    return {
      ...product,
      priceUnit: "piece",
      purchasePrice: Number(row.purchasePrice),
      salePrice: Number(row.salePrice),
      purchaseCurrency: purchase.currency.toLowerCase(),
      saleCurrency: purchase.saleCurrency.toLowerCase(),
      purchaseUnit: row.purchaseUnit || product.purchaseUnit || product.unit || "piece",
      unitsPerUnit: Number(row.cartonUnitsPerUnit),
      updatedAt: purchase.updatedAt,
    };
  });
  return {
    purchases: editing ? before.purchases.map(row => matches(row) ? purchase : row) : [purchase, ...before.purchases],
    purchaseItems: [...details, ...retained],
    stockMovements: replaceReferenceMovements(before.stockMovements, "purchase", id, movements),
    products,
  };
}
