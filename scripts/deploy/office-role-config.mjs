// Release migration for role-based access. Keep unrelated settings byte-for-byte.
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw Error('Expected only the shared backend env path');
const stat = lstatSync(file);
if (!stat.isFile() || (stat.mode & 0o077) || stat.uid !== process.getuid()) {
  throw Error('Expected a private, owned environment file');
}
const original = readFileSync(file, 'utf8');
const legacy = /^[ \t]*(?:export[ \t]+)?PASPAS_OFFICE_(?:PANEL_OWNERS|OWNER)\b/;
const next = original.split('\n').filter(line => {
  if (!legacy.test(line)) return true;
  if (!/^[ \t]*(?:export[ \t]+)?PASPAS_OFFICE_(?:PANEL_OWNERS|OWNER)[ \t]*=[ \t]*[a-zA-Z0-9_, \t-]*\r?$/.test(line)) {
    throw Error('Unexpected legacy office setting');
  }
  return false;
}).join('\n');
if (original !== next) {
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, next, { flag: 'wx', mode: 0o600 });
  try {
    if (readFileSync(file, 'utf8') !== original) throw Error('Environment changed');
    renameSync(temp, file);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}
