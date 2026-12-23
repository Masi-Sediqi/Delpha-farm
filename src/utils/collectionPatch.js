export function indexCollectionRows(rows) {
  if (!Array.isArray(rows)) return null;
  const indexed = new Map();
  for (const row of rows) {
    if (!row || !["string", "number"].includes(typeof row.id)) return null;
    const id = String(row.id);
    if (indexed.has(id)) return null;
    indexed.set(id, row);
  }
  return indexed;
}

export function buildCollectionPatch(before, after) {
  const previous = indexCollectionRows(before);
  const next = indexCollectionRows(after);
  if (!previous || !next) return null;
  const removed = [...previous.keys()].filter(id => !next.has(id));
  const updated = [];
  const inserted = [];
  const retained = [...previous.keys()].filter(id => next.has(id));
  let retainedIndex = 0;
  let reordered = false;
  let index = 0;
  for (const [id, row] of next) {
    const original = previous.get(id);
    if (original) {
      if (retained[retainedIndex++] !== id) reordered = true;
      if (original !== row && JSON.stringify(original) !== JSON.stringify(row)) updated.push(row);
    } else inserted.push({ index, row });
    index += 1;
  }
  return { removed, updated, inserted, ...(reordered ? { order: [...next.keys()] } : {}) };
}

export function applyCollectionPatch(before, patch) {
  const rows = indexCollectionRows(before);
  if (!rows || !Array.isArray(patch?.removed) || !Array.isArray(patch.updated) ||
      !Array.isArray(patch.inserted)) return null;
  for (const id of patch.removed) {
    if (!rows.delete(id)) return null;
  }
  const updated = indexCollectionRows(patch.updated);
  const additions = indexCollectionRows(patch.inserted.map(entry => entry?.row));
  if (!updated || !additions) return null;
  for (const [id, row] of updated) {
    if (!rows.has(id)) return null;
    rows.set(id, row);
  }
  for (const id of additions.keys()) {
    if (rows.has(id)) return null;
  }
  if (patch.order !== undefined) {
    if (!Array.isArray(patch.order) || patch.order.length !== rows.size + additions.size ||
        new Set(patch.order).size !== patch.order.length) return null;
    const ordered = patch.order.map(id => rows.get(id) || additions.get(id));
    return ordered.every(Boolean) ? ordered : null;
  }
  const result = [];
  const retained = rows.values();
  let insertion = 0;
  const length = rows.size + additions.size;
  for (let index = 0; index < length; index++) {
    const entry = patch.inserted[insertion];
    if (entry?.index === index) {
      result.push(entry.row);
      insertion += 1;
    } else {
      const row = retained.next();
      if (row.done) return null;
      result.push(row.value);
    }
  }
  return result;
}
