import { hasPermission } from '../src/utils/permissions.js';
const dependencies = new Set(['products','productGroups','countries','stockMovements','customerRegistry','settings','saleReturns','customerPayments','partyCashTransactions']);
export function canReadSalesDependency(user, name) {
  return dependencies.has(name) && (hasPermission(user,'sales','create') || hasPermission(user,'sales','edit'));
}
const pick = (row, keys) => Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
export function projectSalesDependency(name, items) {
  if (name === 'settings') return items.map(r=>pick(r,['id','exchangeRates','currencyDecimals']));
  if (name === 'partyCashTransactions') return items.filter(r=>r.partyType==='customer').map(r=>pick(r,['id','partyType','partyId','currency','direction','amount']));
  if (name === 'customerPayments') return items.map(r=>pick(r,['id','customerId','currency','amount']));
  if (name === 'saleReturns') return items.map(r=>pick(r,['id','customerId','saleId','currency','totalAmount']));
  return items;
}
