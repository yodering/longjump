import { readBests, type Entry } from './history';
import type { SavedEntry } from './history-archive';
import { maps, retiredMaps, isRetiredMap, type MapId } from './maps';
import { normalizeSettings, type Settings } from './settings';
import type { Position } from './practice';
import { RULES, type Movement } from './physics';

export const MAX_BACKUP_BYTES = 128 * 1024 * 1024;
export const MAX_ATTEMPTS = 100_000;
export type SavedPosition = Position & { mapId: MapId; mapContentVersion: string };
export type Backup = { version: 2; sourceId: string; exportedAt: string; attempts: SavedEntry[]; bests: Entry[];
  preferences?: Settings; checkpoints: SavedPosition[] };
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid backup record.');
  return value as Record<string, unknown>;
};
function number(value: unknown, fallback = 0, min = -1e8, max = 1e8) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error('Backup contains an invalid number.');
  return value;
}
function bool(value: unknown, fallback = false) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error('Backup contains an invalid flag.');
  return value;
}
function text(value: unknown, fallback = '', max = 256) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length > max) throw new Error('Backup contains invalid text.');
  return value;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error('Backup contains too many or invalid records.');
  return value;
}
const vector = (value: unknown) => {
  const v = object(value);
  if (['x', 'y', 'z'].some(axis => typeof v[axis] !== 'number')) throw new Error('Incomplete position in backup.');
  return { x: number(v.x), y: number(v.y), z: number(v.z) };
};
export function backupEntry(value: unknown): Entry {
  const e = object(value);
  if (e.tickRate !== 64 && e.tickRate !== 128) throw new Error('Unsupported tick rate in backup.');
  if (typeof e.valid !== 'boolean' || e.distance === undefined || e.sync === undefined) throw new Error('Incomplete jump in backup.');
  if (e.mapId !== undefined && !isRetiredMap(e.mapId) && !maps.some(m => m.id === e.mapId)) throw new Error('Unknown map in backup.');
  const entry: Entry = {
    distance: number(e.distance, 0, 0, 1e6), sync: number(e.sync, 0, 0, 100), tickRate: e.tickRate,
    mapId: e.mapId as Entry['mapId'], gap: number(e.gap, 0, 0, 1e6), at: number(e.at, 0, 0, 8.64e15),
    preSpeed: number(e.preSpeed, 0, 0), maxSpeed: number(e.maxSpeed, 0, 0), duration: number(e.duration, 0, 0),
    ticks: number(e.ticks, 0, 0), height: number(e.height, 0, 0), overlap: number(e.overlap, 0, 0),
    deadAir: number(e.deadAir, 0, 0), width: number(e.width, 0, 0), edge: e.edge === null || e.edge === undefined ? null : number(e.edge, 0, 0),
    valid: e.valid, landed: bool(e.landed), ducked: bool(e.ducked), reason: text(e.reason),
    path: array(e.path ?? [], 4096).map(vector),
    strafes: array(e.strafes, 256).map(value => {
      const s = object(value);
      return { direction: number(s.direction), ticks: number(s.ticks, 0, 0), synced: number(s.synced, 0, 0),
        gain: number(s.gain, 0, 0), loss: number(s.loss, 0, 0), maxSpeed: number(s.maxSpeed, 0, 0), width: number(s.width, 0, 0) };
    }),
  };
  if (e.autoBhop !== undefined) entry.autoBhop = bool(e.autoBhop);
  if (e.ljBind !== undefined) entry.ljBind = bool(e.ljBind);
  for (const key of ['physicsVersion', 'mapContentVersion'] as const)
    if (e[key] !== undefined) entry[key] = text(e[key], '', 128);
  return entry;
}
// Pure-JS SHA-256 fallback for plain-HTTP local/LAN origins where crypto.subtle is disabled.
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Hex(bytes: Uint8Array) {
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes); padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);
  let [h0, h1, h2, h3, h4, h5, h6, h7] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64), rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < padded.length; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j - 15]!, 7) ^ rotr(w[j - 15]!, 18) ^ (w[j - 15]! >>> 3);
      const s1 = rotr(w[j - 2]!, 17) ^ rotr(w[j - 2]!, 19) ^ (w[j - 2]! >>> 10);
      w[j] = (w[j - 16]! + s0 + w[j - 7]! + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[j]! + w[j]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map(n => n.toString(16).padStart(8, '0')).join('');
}
export async function fingerprint(value: string) {
  const bytes = new TextEncoder().encode(value);
  if (!crypto.subtle) return sha256Hex(bytes);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
}
export async function parseBackup(contents: string): Promise<Backup> {
  if (new TextEncoder().encode(contents).byteLength > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 128 MB limit.');
  let value: unknown;
  try { value = JSON.parse(contents); } catch { throw new Error('Choose a valid longjump JSON backup.'); }
  const raw = object(value);
  if (raw.version !== 1 && raw.version !== 2) throw new Error('This backup version is not supported.');
  const sourceId = raw.version === 1 ? await fingerprint(contents) : text(raw.sourceId, '', 128);
  if (!sourceId || !/^[a-zA-Z0-9:-]+$/.test(sourceId)) throw new Error('Invalid backup identity.');
  const ids = new Set<string>();
  const attempts = array(raw.attempts, MAX_ATTEMPTS).map((value, index): SavedEntry => {
    const entry = backupEntry(value), rawId = object(value).id;
    const supplied = text(rawId, '', 256);
    const id = raw.version === 1 && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(supplied)
      ? `import:${sourceId}:${index}` : supplied;
    if (!id || !/^[a-zA-Z0-9:-]+$/.test(id) || ids.has(id)) throw new Error('Backup contains invalid or repeated attempt IDs.');
    ids.add(id); return { ...entry, id };
  });
  const bests = readBests(array(raw.bests ?? [], 1024).map(backupEntry), attempts);
  const checkpoints = readCheckpoints(raw.checkpoints);
  return { version: 2, sourceId, exportedAt: text(raw.exportedAt), attempts, bests, checkpoints,
    preferences: raw.preferences === undefined ? undefined : normalizeSettings(object(raw.preferences)) };
}
export function readCheckpoints(value: unknown): SavedPosition[] {
  const checkpoints = array(value ?? [], maps.length + retiredMaps.length).map(object).filter(c => !isRetiredMap(c.mapId)).map(c => {
    if (!maps.some(map => map.id === c.mapId) || typeof c.mapContentVersion !== 'string' || !/^[0-9a-f]{64}$/.test(c.mapContentVersion))
      throw new Error('Invalid saved position in backup.');
    return { mapId: c.mapId as MapId, mapContentVersion: c.mapContentVersion, position: vector(c.position),
      yaw: number(c.yaw), pitch: number(c.pitch, 0, -89 * Math.PI / 180, 89 * Math.PI / 180) };
  });
  if (new Set(checkpoints.map(c => c.mapId)).size !== checkpoints.length) throw new Error('Repeated saved positions in backup.');
  return checkpoints;
}
export function checkpointForMap(checkpoints: SavedPosition[], id: MapId, version: string, movement: Movement): Position | null {
  const c = checkpoints.find(c => c.mapId === id && c.mapContentVersion === version);
  if (!c || movement.overlaps(c.position, RULES.height)) return null;
  const p = c.position, h = RULES.hull;
  const support = movement.boxes.some(b => p.x + h > b.min.x && p.x - h < b.max.x && p.y + h > b.min.y
    && p.y - h < b.max.y && p.z >= b.max.z && p.z - b.max.z <= 2) || !!movement.world && !!movement.support(p);
  return support ? { position: { ...p }, yaw: c.yaw, pitch: c.pitch } : null;
}
export function equivalentAttempt(a: SavedEntry, b: SavedEntry) {
  return JSON.stringify(backupEntry(a)) === JSON.stringify(backupEntry(b));
}
