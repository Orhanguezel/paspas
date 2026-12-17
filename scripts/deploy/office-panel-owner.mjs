// Run under the release lock with the shared environment path and an approved admin ID.
// Additive only. The API also checks the active admin role on every access.
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';

const [file, id] = process.argv.slice(2);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
if (!file || !id || !uuid.test(id)) throw Error('Expected shared backend env and admin UUID');
const stat = lstatSync(file);
if (!stat.isFile() || (stat.mode & 0o077) || stat.uid !== process.getuid()) {
  throw Error('Expected a private, owned environment file');
}
const original = readFileSync(file, 'utf8');
const field = 'PASPAS_OFFICE_PANEL_OWNERS';
const lines = original.split('\n');
const matches = lines.filter(line => /^\s*(?:export\s+)?PASPAS_OFFICE_PANEL_OWNERS\b/.test(line));
if (matches.length > 1 || (matches.length && !matches[0].startsWith(field + '='))) {
  throw Error('Unexpected office configuration');
}
const previous = matches[0];
const owners = (previous?.slice(field.length + 1) ?? '').split(',').map(s => s.trim()).filter(Boolean);
if (owners.some(value => !uuid.test(value))) throw Error('Invalid panel owner ID');
if (!owners.includes(id)) {
  const updated = field + '=' + [...owners, id].join(',');
  if (previous) lines[lines.indexOf(previous)] = updated;
  const next = previous ? lines.join('\n')
    : original + (original.endsWith('\n') ? '' : '\n') + updated + '\n';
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
