import test from "node:test";
import assert from "node:assert/strict";
import { assignSaleLineBatches } from "./saleLineBatches.js";
import { companySalesGroups } from "./companySalesReport.js";

test("two lines for the same product receive separate numbers under one sale bill", () => {
  const rows = [{ productId: "p1" }, { productId: "p1" }];
  assert.deepEqual(assignSaleLineBatches(rows, "SAL-000007"), {
    numbers: ["SAL-000007-001", "SAL-000007-002"],
    sequence: 2,
  });
});

test("editing preserves existing numbers and skips numbers from deleted lines", () => {
  const existing = { saleBatchNumber: "SAL-000007-002" };
  assert.deepEqual(assignSaleLineBatches([{}, existing], "SAL-000007", 3), {
    numbers: ["SAL-000007-004", "SAL-000007-002"],
    sequence: 4,
  });
});

test("company report keeps distinct sale lines when batch numbers are shown", () => {
  const rows = [
    { id: "line1", productId: "p1", quantity: 1, amount: 10, saleBatchNumbers: ["SAL-000007-001"] },
    { id: "line2", productId: "p1", quantity: 2, amount: 20, saleBatchNumbers: ["SAL-000007-002"] },
  ];
  const [withBatch] = companySalesGroups(rows, "all", true);
  const [withoutBatch] = companySalesGroups(rows, "all", false);
  assert.deepEqual(withBatch.rows.map(row => row[5]), ["SAL-000007-001", "SAL-000007-002"]);
  assert.equal(withoutBatch.rows.length, 1);
  assert.equal(withoutBatch.rows[0].length, 5);
  assert.equal(withBatch.total, withoutBatch.total);
});
