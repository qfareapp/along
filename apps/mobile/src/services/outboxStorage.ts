import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { Platform } from "react-native";

export type OutboxMessage = { id: string; owner: string; kind: "direct" | "group"; target: string; text: string; replyTo?: string; createdAt: number; status: "queued" | "failed" };
type Stored = { id: string; owner: string; kind: "direct" | "group"; target: string; payload: string; createdAt: number; status: "queued" | "failed" };
let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;
let keyPromise: Promise<AESEncryptionKey> | undefined;
let additionsPaused = false;
const pendingAdditions = new Set<Promise<void>>();
const keyName = "along.outbox.key";
async function database() {
  if (Platform.OS === "web") throw new Error("Offline message queue is not available on web.");
  if (!dbPromise) dbPromise = SQLite.openDatabaseAsync("along-private-outbox.db").then(async db => {
    await db.execAsync("CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL, payload TEXT NOT NULL, createdAt INTEGER NOT NULL, status TEXT NOT NULL); CREATE INDEX IF NOT EXISTS outbox_owner_time ON outbox(owner,createdAt);");
    return db;
  }).catch(error => { dbPromise = undefined; throw error; });
  return dbPromise;
}
async function ownerKey() {
  if (!keyPromise) keyPromise = (async () => {
    const stored = await SecureStore.getItemAsync(keyName);
    if (stored) return AESEncryptionKey.import(stored, "hex");
    const key = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(keyName, await key.encoded("hex"));
    return key;
  })().catch(error => { keyPromise = undefined; throw error; });
  return keyPromise;
}
const encode = (value:string) => Uint8Array.from(unescape(encodeURIComponent(value)), c => c.charCodeAt(0));
const decode = (value:Uint8Array) => decodeURIComponent(Array.from(value, byte => `%${byte.toString(16).padStart(2,"0")}`).join(""));
export async function addOutboxMessage(message: OutboxMessage) {
  if (additionsPaused) throw new Error("Please wait until sign-out is complete before sending a message.");
  const write = (async () => {
    const db = await database(), key = await ownerKey();
    const sealed = await aesEncryptAsync(encode(JSON.stringify({text:message.text,replyTo:message.replyTo})), key);
    await db.runAsync("INSERT INTO outbox(id,owner,kind,target,payload,createdAt,status) VALUES(?,?,?,?,?,?,?)", message.id,message.owner,message.kind,message.target,await sealed.combined("base64"),message.createdAt,message.status);
  })();
  pendingAdditions.add(write);
  try { await write; } finally { pendingAdditions.delete(write); }
}
/** Freeze new writes and wait for any already started before counting the queue. */
export async function pauseOutboxAdditions() {
  additionsPaused = true;
  await Promise.allSettled([...pendingAdditions]);
}
export function resumeOutboxAdditions() { additionsPaused = false; }
export async function countOutboxMessages() {
  if (Platform.OS === "web") return 0;
  const db = await database();
  const row = await db.getFirstAsync<{ count: number }>("SELECT COUNT(*) AS count FROM outbox");
  if (!row) throw new Error("Could not check unsent messages.");
  return row.count;
}
export async function listOutboxMessages(owner: string): Promise<OutboxMessage[]> {
  const db = await database(), rows = await db.getAllAsync<Stored>("SELECT id,owner,kind,target,payload,createdAt,status FROM outbox WHERE owner=? ORDER BY createdAt,id",owner);
  if (!rows.length) return [];
  const key = await ownerKey();
  return Promise.all(rows.map(async row => {
    const plain = JSON.parse(decode(await aesDecryptAsync(AESSealedData.fromCombined(row.payload), key))) as {text:string;replyTo?:string};
    return {id:row.id,owner:row.owner,kind:row.kind,target:row.target,createdAt:row.createdAt,status:row.status,...plain};
  }));
}
export async function removeOutboxMessage(owner:string,id:string) { const db=await database(); await db.runAsync("DELETE FROM outbox WHERE owner=? AND id=?",owner,id); }
export async function setOutboxStatus(owner:string,id:string,status:"queued"|"failed") { const db=await database(); await db.runAsync("UPDATE outbox SET status=? WHERE owner=? AND id=?",status,owner,id); }
/** Delete the encryption key first so queued content cannot cross sessions. */
export async function clearAllOutbox() {
  if (Platform.OS === "web") return;
  if (keyPromise) await keyPromise.catch(() => {});
  keyPromise = undefined;
  await SecureStore.deleteItemAsync(keyName);
  const db = await database();
  await db.execAsync("DELETE FROM outbox");
}
