// Paspas ajan paketini ortak denetimden geçirir ve kurucu girdilerini yazar.
//   node deploy/lola/paket.mjs <çıktı-dizini> [lola-ajan-ofisi]
// İkinci parametre verilirse kurucunun mysql2 ve zod bağımlılıklarını da çıktı dizinine kopyalar.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const shared = process.env.LOLA_AJAN_PAKETI ?? join(root, '..', 'gzl-erp', 'deploy', 'lola', 'ajan-paketi.mjs');
const { denetle, dogrulaSql, katalog, ogrenim, rehber } = await import(pathToFileURL(shared).href);

const out = process.argv[2];
if (!out) throw new Error('Çıktı dizini gerekli');
const office = process.argv[3];
if (office) {
  const queue = ['mysql2', 'zod'];
  for (const name of queue) {
    const source = join(office, 'node_modules', name);
    if (!existsSync(source)) throw new Error('Lola deposunda bağımlılık yok: ' + name);
    cpSync(source, join(out, 'node_modules', name), { recursive: true });
    const { dependencies = {} } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
    for (const next of Object.keys(dependencies)) if (!queue.includes(next)) queue.push(next);
  }
  process.exit(0);
}
const pack = JSON.parse(readFileSync(join(root, 'deploy', 'lola', 'paspas.json'), 'utf8'));
const errors = denetle(pack, { projectRoot: root });
if (errors.length) throw new Error('Paket geçersiz:\n' + errors.join('\n'));
const write = (name, value) => writeFileSync(join(out, name), typeof value === 'string' ? value : JSON.stringify(value));
write('rehber.json', rehber(pack));
write('katalog.json', katalog(pack));
write('ogrenim.json', ogrenim(pack));
write('dogrula.sql', dogrulaSql(pack));
write('hedef', [pack.ssh, pack.lolaKurulum, pack.slug, pack.veritabani].join(' ') + '\n');
