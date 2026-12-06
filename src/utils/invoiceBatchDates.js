const iso = value => {
  const s = String(value || '').slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number(s.slice(0,4)) < 1900) return '';
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === s ? s : '';
};
const batchKey = value => String(value || 'UNBATCHED').trim().toLowerCase();
const uniqueDate = values => { const dates = [...new Set(values.map(iso).filter(Boolean))]; return dates.length === 1 ? dates[0] : ''; };
export function movementProductionDate(m) {
  if (Object.hasOwn(m, 'productionDate')) return iso(m.productionDate);
  return iso(m.manufacturingDate) || (m.referenceType === 'purchase' && m.purchaseDate !== m.movementDate ? iso(m.purchaseDate) : '');
}
export function resolveBatchDates(item, movements, saleDate) {
  const allocations = item.batchAllocations?.length ? item.batchAllocations : (item.batchNo ? [{batchNo:item.batchNo, expiryDate:item.expiryDate, productionDate:item.productionDate || item.manufacturingDate}] : []);
  const resolved = allocations.map(a => {
    const candidates = batchKey(a.batchNo) === 'unbatched' ? [] : movements.filter(m => String(m.productId) === String(item.productId) && batchKey(m.batchNo) === batchKey(a.batchNo) && Number(m.quantityIn) > 0 && ['purchase','opening'].includes(m.referenceType) && (!saleDate || (m.movementDate && m.movementDate <= saleDate)) && (!a.expiryDate || !m.expiryDate || iso(m.expiryDate) === iso(a.expiryDate)));
    return {productionDate: iso(a.productionDate || a.manufacturingDate) || uniqueDate(candidates.map(movementProductionDate)), expiryDate: iso(a.expiryDate) || uniqueDate(candidates.map(m=>m.expiryDate))};
  });
  const format = s => s ? s.split('-').reverse().join('.') : '—';
  const display = key => resolved.length ? [...new Set(resolved.map(a=>format(a[key])))].join(' / ') : format(iso(key==='productionDate' ? item.productionDate || item.manufacturingDate : item.expiryDate));
  return {productionDate:display('productionDate'), expiryDate:display('expiryDate')};
}
