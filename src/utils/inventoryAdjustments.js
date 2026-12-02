import { getProductBatchBalances, stockNumber } from "./stock.js";

export function groupInventoryAdjustments(movements) {
  const records = new Map();
  for (const movement of movements) {
    if (movement.referenceType !== "adjustment") continue;
    const key = movement.referenceId
      ? `reference:${movement.referenceId}`
      : movement.referenceNumber ? `number:${movement.referenceNumber}` : `movement:${movement.id}`;
    if (!records.has(key)) records.set(key, {
      key,
      id: movement.referenceId || "",
      number: movement.referenceNumber || movement.referenceId || "",
      date: movement.movementDate || movement.createdAt?.slice(0, 10) || "",
      createdAt: movement.createdAt || "",
      movements: [],
      rows: new Map(),
    });
    const record = records.get(key);
    record.movements.push(movement);
    const id = String(movement.productId);
    if (!record.rows.has(id)) record.rows.set(id, {
      id,
      productId: id,
      add: 0,
      subtract: 0,
      details: movement.note || movement.description || "",
    });
    const row = record.rows.get(id);
    row.add += stockNumber(movement.quantityIn);
    row.subtract += stockNumber(movement.quantityOut);
  }
  return [...records.values()]
    .map((record) => ({ ...record, rows: [...record.rows.values()] }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function nextAdjustmentNumber(records) {
  const lastNumber = records.reduce((highest, record) => {
    const match = /^ADJ(\d+)$/i.exec(record.number);
    return Math.max(highest, match ? Number(match[1]) : 0);
  }, 0);
  return `ADJ${String(lastNumber + 1).padStart(5, "0")}`;
}

export function withoutAdjustment(movements, record) {
  if (!record) return movements;
  const removed = new Set(record.movements.map((movement) => movement.id));
  return movements.filter((movement) => movement.referenceType !== "adjustment" || !removed.has(movement.id));
}

export function worsensBatchStock(before, after, productIds) {
  return [...new Set(productIds)].some((id) => {
    const balances = new Map(getProductBatchBalances(before, id).map((batch) => [batch.batchNo.toLowerCase(), batch.available]));
    return getProductBatchBalances(after, id).some((batch) =>
      batch.available < Math.min(0, balances.get(batch.batchNo.toLowerCase()) || 0) - 1e-8
    );
  });
}
