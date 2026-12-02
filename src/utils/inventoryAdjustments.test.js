import test from "node:test";
import assert from "node:assert/strict";
import { groupInventoryAdjustments, nextAdjustmentNumber, withoutAdjustment, worsensBatchStock } from "./inventoryAdjustments.js";
import { allocateProductBatchesFEFO, getProductStock } from "./stock.js";

const adjustment = (id, values) => ({
  id, referenceType: "adjustment", referenceId: "record-1", referenceNumber: "ADJ00007",
  productId: "p1", movementDate: "2026-12-02", note: "Stock count", ...values,
});

test("existing batch movements appear as one adjustment with one row per product", () => {
  const movements = [
    adjustment("first", { batchNo: "B1", quantityOut: 2 }),
    adjustment("second", { batchNo: "B2", quantityOut: 3 }),
    adjustment("third", { productId: "p2", quantityIn: 4 }),
    adjustment("other", { referenceId: "record-2", quantityIn: 1 }),
  ];
  const records = groupInventoryAdjustments(movements);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0].rows.map(({ productId, add, subtract }) => [productId, add, subtract]), [
    ["p1", 0, 5], ["p2", 4, 0],
  ]);
  assert.equal(nextAdjustmentNumber(records), "ADJ00008");
  assert.deepEqual(withoutAdjustment(movements, records[0]), [movements[3]]);
});

test("editing a deduction can reuse its own quantities and add another product without double counting", () => {
  const purchase = { id: "purchase", referenceType: "purchase", productId: "p1", batchNo: "B1", quantityIn: 10 };
  const old = [purchase, adjustment("existing", { batchNo: "B1", quantityOut: 8 })];
  const [record] = groupInventoryAdjustments(old);
  const baseline = withoutAdjustment(old, record);
  assert.equal(allocateProductBatchesFEFO(baseline, "p1", 9).unallocated, 0);
  const edited = [
    ...baseline,
    adjustment("existing", { batchNo: "B1", quantityOut: 9 }),
    adjustment("new", { productId: "p2", quantityIn: 4 }),
  ];
  assert.equal(getProductStock(edited, "p1"), 1);
  assert.equal(getProductStock(edited, "p2"), 4);
  assert.equal(worsensBatchStock(old, edited, ["p1", "p2"]), false);
});

test("removing a consumed increase would make its batch negative even when other batches have stock", () => {
  const before = [
    adjustment("increase", { quantityIn: 5 }),
    { id: "sale", referenceType: "sale", productId: "p1", quantityOut: 4 },
    { id: "purchase", referenceType: "purchase", productId: "p1", batchNo: "B2", quantityIn: 10 },
  ];
  const [record] = groupInventoryAdjustments(before);
  const withoutIncrease = withoutAdjustment(before, record);
  assert.equal(getProductStock(withoutIncrease, "p1"), 6);
  assert.equal(worsensBatchStock(before, withoutIncrease, ["p1"]), true);
});
