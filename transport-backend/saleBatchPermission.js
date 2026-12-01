import { isDeepStrictEqual } from 'node:util';
import { hasPermission } from '../src/utils/permissions.js';

const index = rows => {
  const result = new Map();
  for (const row of rows) {
    if (!row || row.id == null || result.has(String(row.id))) return null;
    result.set(String(row.id), row);
  }
  return result;
};
const positive = v => Number.isFinite(Number(v)) && Number(v) > 0;
const equal = (a,b) => Math.abs(a-b) <= 1e-7;
const key = (product,batch,expiry) => JSON.stringify([String(product),String(batch || 'UNBATCHED'),String(expiry || '')]);
const add = (map,k,v) => map.set(k,(map.get(k)||0)+Number(v));
export function authorizeSaleBatch(user, changes) {
  const sales = changes.find(c=>c.name==='salesRegister');
  const stock = changes.find(c=>c.name==='stockMovements');
  if (!sales || !stock || changes.length!==2) return false;
  const before=index(sales.before), after=index(sales.after), oldStock=index(stock.before), newStock=index(stock.after);
  if (!before || !after || !oldStock || !newStock) return false;
  if ([...before.keys()].some(id=>!after.has(id))) return false;
  const changed=[...after].filter(([id,row])=>!isDeepStrictEqual(before.get(id),row));
  if (changed.length!==1) return false;
  const [id,sale]=changed[0];
  const editing=before.has(id);
  if (!hasPermission(user,'sales',editing?'edit':'create')) return false;
  const belongs=row=>row.referenceType==='sale' && String(row.referenceId)===id;
  for (const [k,row] of oldStock) if ((!editing || !belongs(row)) && !isDeepStrictEqual(row,newStock.get(k))) return false;
  for (const [k,row] of newStock) if (!oldStock.has(k) && !belongs(row)) return false;
  if (!editing && [...oldStock.values()].some(belongs)) return false;
  if (!Array.isArray(sale.items) || !sale.items.length) return false;
  const expected=new Map(), actual=new Map();
  for (const item of sale.items) {
    if (!item || item.productId==null || !positive(item.quantity) || !Array.isArray(item.batchAllocations)) return false;
    let qty=0;
    for (const allocation of item.batchAllocations) {
      if (!allocation || !positive(allocation.quantity)) return false;
      qty+=Number(allocation.quantity);
      add(expected,key(item.productId,allocation.batchNo,allocation.expiryDate),allocation.quantity);
    }
    if (!equal(qty,Number(item.quantity))) return false;
  }
  for (const row of newStock.values()) if (belongs(row)) {
    if (row.movementType!=='sale' || row.productId==null || Number(row.quantityIn)!==0 || !positive(row.quantityOut) || row.referenceNumber!==sale.invoiceNumber || row.movementDate!==sale.saleDate) return false;
    add(actual,key(row.productId,row.batchNo,row.expiryDate),row.quantityOut);
  }
  return expected.size===actual.size && [...expected].every(([k,v])=>actual.has(k)&&equal(v,actual.get(k)));
}
