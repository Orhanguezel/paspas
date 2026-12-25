#!/usr/bin/env node
// Yazılımcı notu hattının bu depodaki köprüsü (KD-016). Hat bu bilgisayarda, depo kökünden çağırır; sözleşme lola-ajan-ofisi/docs/not-hatti.md.
//   oku [not]                    açık notlar, JSON
//   surum                        canlıda çalışan commit
//   yanit <not> <tür> <durum>    metin standart girdiden; Promats Desk hesabıyla yazılır
//   yayin <parçalar> <şema>      paketi derler ve yayınlar; yayın kilidini çağıran tutar
//   hikaye                       {"title","body"} standart girdiden
// Sunucu adı NOT_HATTI ortam değişkenindedir.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const runtime = '/var/www/paspas-runtime';
const desk = 'cbb8454c-c1be-4f69-8b01-8ae638c09958';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const query = (only) => `SET SESSION TRANSACTION READ ONLY;
SELECT JSON_OBJECT('id',t.id,'baslik',t.subject,'sayfa',t.page_path,'durum',t.status,'gorev',d.office_task_id,'ileti',c.id,'tur',c.message_type,'metin',c.body,
  'yazar',c.created_by_user_id,'ad',COALESCE(NULLIF(u.full_name,''),c.created_by_name),'etkin',COALESCE(u.is_active,0),
  'yonetici',EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=c.created_by_user_id AND r.role='admin'),
  'ek',COALESCE(JSON_LENGTH(c.attachments),0),'zaman',UNIX_TIMESTAMP(c.created_at),'yas',TIMESTAMPDIFF(MINUTE,c.created_at,CURRENT_TIMESTAMP))
FROM page_feedback_threads t JOIN page_feedback_comments c ON c.thread_id=t.id LEFT JOIN users u ON u.id=c.created_by_user_id LEFT JOIN page_feedback_drafts d ON d.thread_id=t.id
WHERE t.status NOT IN ('resolved','closed') AND t.id LIKE '${only}%' ORDER BY t.id,c.created_at,c.id;`;

/** Satırlar nota ve zamana göre sıralı gelir. Yeni not ofisin koordinatörüne gider; sonraki iletiler doğrudan yazılımcıyadır. */
export function threads(rows, developers = []) {
  const found = new Map();
  for (const r of rows) found.set(r.id, [...(found.get(r.id) ?? []), r]);
  return [...found.values()].map((list) => {
    const people = list.filter((r) => r.tur !== 'system' && !(r.yazar === desk && r.tur === 'answer'));
    const [first] = list;
    // Koordinatörün yanıtı nota yalnız "answer" türüyle ve Promats Desk adıyla yazılır.
    const reached = first.gorev && people.length === 1;
    return {
      id: first.id, baslik: first.baslik, sayfa: first.sayfa, durum: first.durum, koordinator: reached ? 'bekliyor' : null, gorev: reached ? first.gorev : null,
      iletiler: list.map((r) => ({
        id: r.ileti, zaman: new Date(r.zaman * 1000).toISOString(), yas: r.yas, ekler: r.ek, metin: r.metin, bakim: r.yazar === desk,
        kim: !people.includes(r) ? 'ofis' : r.yazar === desk || developers.includes(r.yazar) ? 'yazılımcı' : r.yonetici ? 'yönetici' : 'kişi',
        yazar: { id: r.yazar ?? '', ad: r.ad ?? '?', etkin: !!r.etkin },
      })),
    };
  });
}

/** Hattın yanıt türü ve durumu, panelin kendi adlarıyla aynıdır. */
export const replies = { comment: ['resolved', 'in_review'], question: ['needs_info'], solution: ['in_review'] };

function run(command, args, input) {
  const r = spawnSync(command, args, { cwd: root, input, encoding: 'utf8', maxBuffer: 2 ** 26, env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || String(r.error)).trim().slice(-1500));
  return r.stdout;
}
const api = (method, path, body) => JSON.parse(run('bash', ['scripts/ops/promats-desk-api.sh', method, path], body && JSON.stringify(body)));

async function main([command, ...args]) {
  const { sunucu, yazilimcilar = [] } = JSON.parse(process.env.NOT_HATTI ?? '{}');
  if (!/^[A-Za-z0-9][\w.-]*$/.test(sunucu ?? '')) throw new Error('NOT_HATTI içinde sunucu yok');
  const ssh = (text, input) => run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', sunucu, text], input);
  if (command === 'oku') {
    const [only = ''] = args;
    if (only && !/^[0-9a-f]{8}$/.test(only)) throw new Error('Not kimliği 8 hane olmalı');
    const out = ssh(`db=$(sed -n 's/^DB_NAME=//p' ${runtime}/shared/backend.env | tr -d "\\"'"); mysql --default-character-set=utf8mb4 -N -r "$db"`, query(only));
    process.stdout.write(JSON.stringify(threads(out.split('\n').filter(Boolean).map((line) => JSON.parse(line)), yazilimcilar)));
  } else if (command === 'surum') {
    process.stdout.write(ssh(`sed -n 's/^commit=//p' ${runtime}/current/RELEASE`));
  } else if (command === 'yanit') {
    const [id, type, status] = args, body = readFileSync(0, 'utf8').trim(), path = `/admin/page-feedback/${id}`;
    if (!uuid.test(id ?? '') || !replies[type]?.includes(status) || !body) throw new Error('Kullanım: yanit <not> <tür> <durum> < metin');
    api('POST', path + '/comments', { body, messageType: type });
    // Yorum durumu kendiliğinden değiştirir; gerçek durum son yorumdan sonra yazılır ve geri okunur.
    api('PATCH', path, { status });
    const saved = api('GET', path), last = saved.comments.at(-1);
    if (saved.status !== status || last.body !== body || last.createdByUserId !== desk) throw new Error('Yanıt geri okunamadı');
  } else if (command === 'yayin') {
    process.env.DEPLOY_SERVER = sunucu;
    const built = run(process.execPath, ['../lola-ajan-ofisi/ops/isci-is.mjs', '--makine', 'yerel', '--kurma', '--', 'bash scripts/deploy/build-release-artifact.sh']);
    process.stdout.write(run('bash', ['scripts/deploy/yayinla.sh', built.trim().split('\n').findLast((line) => line.endsWith('.tar.gz'))]));
  } else if (command === 'hikaye') {
    const { title, body } = JSON.parse(readFileSync(0, 'utf8'));
    api('POST', '/admin/growth/journal', { entryDate: new Date().toLocaleDateString('sv', { timeZone: 'Europe/Istanbul' }), kind: 'yapildi', title: title.slice(0, 200), body });
  } else throw new Error('Bilinmeyen komut: ' + command);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
