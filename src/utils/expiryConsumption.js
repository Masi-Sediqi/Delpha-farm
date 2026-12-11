export const consumptionKey = (productId, batchNo) =>
  JSON.stringify([String(productId), String(batchNo || "UNBATCHED").trim().toLowerCase()]);

export function changeExpiryMarks(marks, key, checked) {
  if (!checked) return marks.filter(mark => mark.id !== key);
  return marks.some(mark => mark.id === key) ? marks : [...marks, { id: key }];
}
