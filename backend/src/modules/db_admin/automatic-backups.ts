import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

const BACKUP_ROOT = '/var/backups/paspas-automatic';
const BACKUP_STAMP = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;
const manifestSchema = z.object({
  created_at: z.string(),
  host: z.string().regex(/^[\w.-]{1,255}$/),
  database: z.string().regex(/^[\w.-]{1,64}$/),
});

type AutomaticBackup = {
  id: string;
  createdAt: string;
  host: string | null;
  database: string | null;
  sizeBytes: number | null;
  integrity: 'verified' | 'invalid';
};

function timestamp(stamp: string): string | null {
  const match = BACKUP_STAMP.exec(stamp);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const expected = `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`;
  const date = new Date(expected);
  return Number.isFinite(date.getTime()) && date.toISOString() === expected ? expected : null;
}

async function readMetadata(path: string) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 16 * 1024) throw new Error('backup_metadata_invalid');
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

async function inspectBackup(directory: string, id: string, createdAt: string): Promise<AutomaticBackup> {
  const record: AutomaticBackup = {
    id, createdAt, host: null, database: null, sizeBytes: null, integrity: 'invalid',
  };
  try {
    const manifest = manifestSchema.parse(JSON.parse(await readMetadata(join(directory, 'manifest.json'))));
    if (manifest.created_at !== id) return record;
    record.host = manifest.host;
    record.database = manifest.database;

    const checksums = await readMetadata(join(directory, 'SHA256SUMS'));
    const checksum = /^([0-9a-f]{64}) [ *]database\.sql\.gz\r?$/m.exec(checksums)?.[1];
    if (!checksum) return record;

    const dump = await open(join(directory, 'database.sql.gz'), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await dump.stat();
      if (!stat.isFile() || stat.size <= 0) return record;
      record.sizeBytes = stat.size;

      const hash = createHash('sha256');
      for await (const chunk of dump.createReadStream({ autoClose: false })) hash.update(chunk);
      if (hash.digest('hex') === checksum) record.integrity = 'verified';
    } finally {
      await dump.close();
    }
  } catch {
    // A completed directory with missing, malformed, or unreadable files stays visible.
  }
  return record;
}

export async function listAutomaticDbBackups(root = process.env.PASPAS_BACKUP_ROOT || BACKUP_ROOT) {
  const daily = join(root, 'daily');
  const directories = await readdir(daily, { withFileTypes: true });
  const result: AutomaticBackup[] = [];

  for (const entry of directories.sort((a, b) => b.name.localeCompare(a.name))) {
    if (!entry.isDirectory()) continue;
    const createdAt = timestamp(entry.name);
    if (createdAt) result.push(await inspectBackup(join(daily, entry.name), entry.name, createdAt));
  }

  return result;
}

const legacySnapshotSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{16}$/),
  filename: z.string().regex(/^snapshot_\d{8}_\d{4}_[a-f0-9]{16}\.sql$/),
  created_at: z.string().datetime(),
});

export async function listLegacyDbSnapshots(directory = '/var/www/paspas/backend/uploads/db_snapshots') {
  const raw = await readMetadata(join(directory, 'index.json')).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '[]';
    throw error;
  });
  const index: unknown = JSON.parse(raw);
  if (!Array.isArray(index)) throw new Error('legacy_snapshot_index_invalid');

  const records: { id: string; createdAt: string; sizeBytes: number }[] = [];
  for (const entry of index) {
    const parsed = legacySnapshotSchema.safeParse(entry);
    if (!parsed.success) continue;
    const { id, filename, created_at: createdAt } = parsed.data;
    if (!filename.endsWith(`_${id}.sql`)) continue;
    try {
      const file = await open(join(directory, filename), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await file.stat();
        if (stat.isFile() && stat.size > 0) records.push({ id, createdAt, sizeBytes: stat.size });
      } finally {
        await file.close();
      }
    } catch (error) {
      if (!['ENOENT', 'ELOOP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    }
  }
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
