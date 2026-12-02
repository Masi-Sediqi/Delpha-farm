export function assignSaleLineBatches(items, systemBillNumber, lastSequence = 0) {
  let sequence = Number(lastSequence) || 0;
  const prefix = `${systemBillNumber}-`;
  for (const item of items) {
    const existing = String(item.saleBatchNumber || "");
    if (existing.startsWith(prefix) && /^\d+$/.test(existing.slice(prefix.length))) {
      sequence = Math.max(sequence, Number(existing.slice(prefix.length)));
    }
  }
  const numbers = items.map((item) => item.saleBatchNumber || `${prefix}${String(++sequence).padStart(3, "0")}`);
  return { numbers, sequence };
}
