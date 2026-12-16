import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AuditLog, StoredUser, User, UserRole } from '../src/shared/types.ts';
import { createSeedDatabase, type SentinelDatabase } from './seedData.ts';

let dataDir = path.resolve(process.cwd(), 'data');
let dbPath = path.join(dataDir, 'sentinelx-db.json');

let memoryDb: SentinelDatabase | null = null;

function ensureDir(): boolean {
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    return true;
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'sentinelx-data');
    if (dataDir !== fallbackDir) {
      dataDir = fallbackDir;
      dbPath = path.join(dataDir, 'sentinelx-db.json');
      try {
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export function loadDb(): SentinelDatabase {
  if (memoryDb) return memoryDb;
  ensureDir();
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw) as SentinelDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.districts)) {
        memoryDb = parsed;
        return memoryDb;
      }
    } catch {
      // Fall through to fresh seed if JSON is corrupted
    }
  }
  memoryDb = createSeedDatabase();
  saveDb();
  return memoryDb;
}

export function saveDb(): void {
  if (!memoryDb) return;
  if (!ensureDir()) return;
  try {
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(memoryDb, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
  } catch {
    // Keep serving from memory if persistent storage is read-only
  }
}

export function toPublicUser(user: StoredUser): User {
  const { passwordHash: _omit, ...pub } = user;
  return pub;
}

export function appendAuditLog(entry: {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: AuditLog['targetType'];
  targetId: string;
  details: string;
}): AuditLog {
  const db = loadDb();
  const log: AuditLog = {
    id: `aud-${crypto.randomBytes(4).toString('hex')}`,
    ...entry,
    timestamp: new Date().toISOString(),
  };
  db.auditLogs.unshift(log);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
  saveDb();
  return log;
}
