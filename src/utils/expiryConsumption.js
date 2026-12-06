import { getProductBatchBalances, getProductStock } from './stock.js';
export const consumptionKey = (productId, batchNo) => JSON.stringify([String(productId), String(batchNo || 'UNBATCHED').trim().toLowerCase()]);
export const isConsumption = (row) => row.referenceType === 'expiryConsumption';
export function consumptionRows(movements, productId, batchNo) {
  const key = consumptionKey(productId, batchNo);
  return movements.filter(row => isConsumption(row) && consumptionKey(row.productId, row.batchNo) === key);
}
export function isConsumedProduct(movements, productId) {
  return movements.some(row => isConsumption(row) && String(row.productId) === String(productId)) && getProductStock(movements, productId) <= 0;
}
export function changeConsumption(movements, productId, batchNo, checked, now = new Date().toISOString()) {
  const key = consumptionKey(productId, batchNo);
  const previous = consumptionRows(movements, productId, batchNo);
  if (!checked) {
    // Restore only the quantity removed by the checkbox; preserve all other history.
    return movements.filter(row => !previous.includes(row));
  }
  const batch = getProductBatchBalances(movements, productId).find(row => consumptionKey(productId, row.batchNo) === key);
  if (!batch || batch.available <= 0) return movements;
  return [...movements, { id: `expiry-consumed-${encodeURIComponent(key)}-${now}`, productId, batchNo: batch.batchNo, expiryDate: batch.expiryDate, referenceType: 'expiryConsumption', movementType: 'adjustment', referenceId: key, quantityIn: 0, quantityOut: batch.available, stockUnit: 'piece', quantityUnit: 'piece', movementDate: now.slice(0,10), createdAt: now, updatedAt: now, note: 'مصرف شد' }];
}
