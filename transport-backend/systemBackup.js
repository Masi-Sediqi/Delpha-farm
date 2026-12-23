import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { gzip, gunzip } from "node:zlib";
import { promisify, isDeepStrictEqual } from "node:util";

const format = "delpha-encrypted-v2";
const invalid = () => Object.assign(new Error("Invalid backup or passphrase."), { status: 422 });
const maxBytes = 256 * 1024 * 1024;

async function key(password, salt) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) throw invalid();
  return promisify(scrypt)(password, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 });
}

export async function exportBackup(pool, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await key(password, salt), iv);
  // A single statement reads all three tables at the same PostgreSQL snapshot.
  const { rows: [snapshot] } = await pool.query(`
    SELECT COALESCE((SELECT jsonb_object_agg(name,items) FROM app_collections), '{}') AS collections,
      (SELECT jsonb_agg(u ORDER BY u.id) FROM delpha_users u) AS users,
      COALESCE((SELECT jsonb_agg(t ORDER BY t.id) FROM app_trash t), '[]') AS trash`);
  const raw = Buffer.from(JSON.stringify({ ...snapshot, createdAt: new Date().toISOString() }));
  if (raw.length > maxBytes) throw Object.assign(new Error("Backup too large."), { status: 413 });
  const data = Buffer.concat([cipher.update(await promisify(gzip)(raw)), cipher.final()]);
  const result = JSON.stringify({ format, data: Buffer.concat([salt, iv, cipher.getAuthTag(), data]).toString("base64") });
  if (result.length > 50 * 1024 * 1024) throw Object.assign(new Error("Backup too large."), { status: 413 });
  return result;
}

export async function openBackup(body, password) {
  try {
    if (body?.format !== format || typeof body.data !== "string") throw invalid();
    const bytes = Buffer.from(body.data, "base64");
    const decipher = createDecipheriv("aes-256-gcm", await key(password, bytes.subarray(0,16)), bytes.subarray(16,28));
    decipher.setAuthTag(bytes.subarray(28,44));
    const compressed = Buffer.concat([decipher.update(bytes.subarray(44)), decipher.final()]);
    const result = JSON.parse(await promisify(gunzip)(compressed, { maxOutputLength: maxBytes }));
    if (!Array.isArray(result.users) || !result.users.length || !Array.isArray(result.trash)) throw invalid();
    return result;
  } catch { throw invalid(); }
}

export async function reviewAccounts(client, snapshot, review, validatePermissions) {
  const accounts = (await client.query("SELECT * FROM delpha_users")).rows;
  const byId = new Map(accounts.map(u => [String(u.id), u]));
  const emails = new Set(accounts.map(u => u.email));
  const trash = new Map((await client.query("SELECT * FROM app_trash")).rows.map(t => [t.id, t]));
  const additions = { users: [], trash: [] };
  for (const group of ["users", "trash"]) {
    const stats = { added: 0, unchanged: 0, conflicts: 0 };
    review.report["__" + group] = stats;
    const seen = new Set();
    for (const row of snapshot[group]) {
      const id = String(row?.id);
      if (!row || seen.has(id)) throw invalid();
      seen.add(id);
      let conflict;
      if (group === "users") {
        if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
            !["Admin","User"].includes(row.role) || !["Active","Inactive"].includes(row.status) ||
            typeof row.email !== "string" || !row.email || row.email !== row.email.trim().toLowerCase() ||
            !row.full_name || !validatePermissions(row.permissions) ||
            !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(row.password_hash)) throw invalid();
        const existing = byId.get(id);
        if (existing) {
          // Keep current credentials. Never replace an existing account or change privileges.
          conflict = existing.email !== row.email || existing.role !== row.role ||
            (row.role !== "Admin" && (existing.full_name !== row.full_name || existing.status !== row.status ||
             !isDeepStrictEqual(existing.permissions, row.permissions)));
        } else {
          conflict = row.role === "Admin" || emails.has(row.email);
          if (!conflict) {
            emails.add(row.email);
            additions.users.push(row);
            stats.added++;
            continue;
          }
        }
      } else {
        if (!/^[a-f0-9]{32}$/.test(id) || !Array.isArray(row.payload) ||
            row.payload.some(delta => delta.name === "__users" && delta.removed?.some(u => u.role !== "User"))) throw invalid();
        if (!trash.has(id)) {
          additions.trash.push(row);
          stats.added++;
          continue;
        }
        conflict = !isDeepStrictEqual(trash.get(id).payload, row.payload);
      }
      if (conflict) {
        stats.conflicts++;
        review.conflicts.push({ collection: group, id });
      } else stats.unchanged++;
    }
  }
  return additions;
}

export async function restoreAccounts(client, additions) {
  for (const u of additions.users) {
    await client.query(`INSERT INTO delpha_users(id,email,full_name,password_hash,role,status,created_at,permissions)
      VALUES($1,$2,$3,$4,'User',$5,$6,$7::jsonb)`,
      [u.id,u.email,u.full_name,u.password_hash,u.status,u.created_at,JSON.stringify(u.permissions)]);
  }
  for (const t of additions.trash) {
    await client.query("INSERT INTO app_trash(id,payload,deleted_at) VALUES($1,$2::jsonb,$3)",
      [t.id,JSON.stringify(t.payload),t.deleted_at]);
  }
  if (additions.users.length || additions.trash.length) {
    const reserved = additions.trash.flatMap(t => t.payload.filter(d => d.name === "__users").flatMap(d => d.removed.map(u => Number(u.id))));
    await client.query(`SELECT setval(pg_get_serial_sequence('delpha_users','id'),
      GREATEST((SELECT MAX(id) FROM delpha_users),(SELECT last_value FROM delpha_users_id_seq),$1),true)`,
      [reserved.reduce((max,id) => Math.max(max,id), 1)]);
  }
}
