import type { FastifyBaseLogger } from 'fastify';

import { repoGetById, repoGetKalemSevkMiktarlari, repoList as listSalesOrders } from '@/modules/satis_siparisleri/repository';
import { repoGetTerminRiskiDetay } from '@/modules/satis_siparisleri/termin-riski';
import { repoGetAcikUretimIhtiyaciMap, repoList as listStock } from '@/modules/stoklar/repository';
import { repoList as listProductionOrders } from '@/modules/uretim_emirleri/repository';
import { getVardiyaAnalizi } from '@/modules/vardiya_analizi/service';

import { clean, officeEventTarget, type OfficeRequest, type OfficeTarget } from './office-events';

// Üretim, sipariş ve stok durumunu saatte bir ofise liste olarak yazar. Ofisteki ajan günlük özeti ve üretim
// sorusunu bu listelerden yanıtlar. Rakamlar paneldeki hesaplardan gelir, fiyat ve iletişim bilgisi gitmez.
export type OfficeList = { anahtar: string; ad: string; olcum: string; metin: string };
type Content = { intro: string; lines: string[] };
type Quantity = { unit: string; net: number; scrap: number };

export type ProductionOrderLine = {
  orderNo: string; product: string; status: string; salesOrder: string | null; due: string | null; atRisk: boolean;
  operations: { name: string; machine: string | null; planned: number; produced: number; status: string; estimatedEnd: string | null }[];
};
export type ShiftRecord = {
  day: string; shift: string; machine: string; operation: string; unit: string; net: number; scrap: number;
};
export type Stoppage = { machine: string; reason: string; minutes: number; open: boolean };
export type SalesOrderLine = {
  orderNo: string; customer: string; status: string; due: string | null; estimatedEnd: string | null; estimateComplete: boolean;
  items: { product: string; quantity: number; shipped: number }[];
};
export type StockLine = { code: string; name: string; unit: string; stock: number; reserved: number; critical: number; demand: number };

const TEXT_LIMIT = 12_000;
const LINE_LIMIT = 600;
const FIRST_RUN_MS = 60_000;
const EVERY_MS = 60 * 60_000;
const TIME_ZONE = 'Europe/Istanbul';
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short' });
const amount = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const SHIFT_NAMES: Record<string, string> = { gunduz: 'gündüz', gece: 'gece' };
const PRODUCTION_STATUS: Record<string, string> = {
  atanmamis: 'makineye atanmadı', planlandi: 'planlandı', uretimde: 'üretimde', montaj_bekliyor: 'montaj bekliyor',
};
const OPERATION_STATUS: Record<string, string> = {
  bekliyor: 'bekliyor', calisiyor: 'çalışıyor', duraklatildi: 'duraklatıldı', tamamlandi: 'tamamlandı', yarim_kaldi: 'yarım kaldı',
};
const SALES_STATUS: Record<string, string> = {
  taslak: 'taslak', planlandi: 'planlandı', onaylandi: 'onaylandı', uretimde: 'üretimde', kismen_sevk: 'kısmen sevk edildi',
};

export const dayOf = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : localDay.format(date);
};
const showDay = (day: string): string => day.split('-').reverse().join('.');
const dayBefore = (day: string): string => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const join = (parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' · ');
const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function dueText(due: string | null, today: string): string {
  if (!due) return 'termin girilmemiş';
  const left = daysBetween(today, due);
  return `termin ${showDay(due)} (${left < 0 ? `${-left} gün geçti` : left === 0 ? 'bugün' : `${left} gün kaldı`})`;
}

// Ofis en çok 12.000 karakter alır. Sığmayan kayıt sessizce düşmez, sayısı yazılır.
export function listText({ intro, lines }: Content, limit = TEXT_LIMIT): string {
  const ready = lines.map((line) => `- ${clean(line.replace(/\s+/g, ' '), LINE_LIMIT)}`);
  const head = `${clean(intro.replace(/\s+/g, ' '), 1500)}\nToplam ${lines.length} kayıt.`;
  const build = (count: number): string => [head, ...ready.slice(0, count),
    count < ready.length && `Sığmayan ${ready.length - count} kayıt daha var, tamamı panelde.`].filter(Boolean).join('\n');
  let count = ready.length;
  while (count > 0 && build(count).length > limit) count -= 1;
  return build(count);
}

export function productionContent(orders: ProductionOrderLine[], today: string): Content {
  const byStatus = new Map<string, number>();
  for (const order of orders) byStatus.set(order.status, (byStatus.get(order.status) ?? 0) + 1);
  const counts = [...byStatus].map(([status, count]) => `${PRODUCTION_STATUS[status] ?? status} ${count}`).join(', ');
  return {
    intro: `Tamamlanmamış üretim emirleri. Duruma göre: ${counts || 'yok'}. Her işlemde üretilen / planlanan miktar yazılır. Tahmini bitiş, kalan miktar ve makine takvimine göre hesaptır.`,
    lines: orders.map((order) => join([order.orderNo, order.product, PRODUCTION_STATUS[order.status] ?? order.status,
      order.salesOrder ? `sipariş ${order.salesOrder}` : 'siparişe bağlı değil', order.due && dueText(order.due, today),
      order.atRisk && 'termin riski var',
      ...order.operations.map((step) => [`${step.name}: ${amount.format(step.produced)} / ${amount.format(step.planned)}`,
        OPERATION_STATUS[step.status] ?? step.status, step.machine ?? 'makine atanmadı',
        step.estimatedEnd && `tahmini bitiş ${showDay(step.estimatedEnd)}`].filter(Boolean).join(', '))])),
  };
}

// Adet ve takım birbirine eklenmez.
function quantities(records: ShiftRecord[]): string {
  const units = new Map<string, Quantity>();
  for (const { unit, net, scrap } of records) {
    const total = units.get(unit) ?? { unit, net: 0, scrap: 0 };
    units.set(unit, { unit, net: total.net + net, scrap: total.scrap + scrap });
  }
  return [...units.values()].map(({ unit, net, scrap }) => `${amount.format(net)} ${unit} net, ${amount.format(scrap)} fire`).join(' ve ');
}

export function shiftContent(records: ShiftRecord[], stoppages: Stoppage[], today: string): Content {
  const worked = records.filter((record) => record.net !== 0 || record.scrap !== 0);
  const yesterday = dayBefore(today);
  const groups = new Map<string, ShiftRecord[]>();
  for (const record of worked) {
    const key = JSON.stringify([record.day, record.shift, record.machine, record.operation]);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  const total = (day: string): string => quantities(worked.filter((record) => record.day === day)) || 'kayıt yok';
  return {
    intro: `Dünün ve bugünün üretimi, vardiya gününe göre. Dün (${showDay(yesterday)}): ${total(yesterday)}. Bugün (${showDay(today)}), şu ana kadar girilen: ${total(today)}. Çalışan vardiyanın miktarı vardiya kapanınca girilir.`,
    lines: [...[...groups.values()].map((group) => {
      const [first] = group;
      return join([showDay(first!.day), `${SHIFT_NAMES[first!.shift] ?? first!.shift} vardiyası`, first!.machine, first!.operation, quantities(group)]);
    }), ...stoppages.map((stop) => join(['Duruş', stop.machine, stop.reason, stop.open ? 'sürüyor' : `${amount.format(stop.minutes)} dakika`]))],
  };
}

export function salesContent(orders: SalesOrderLine[], today: string): Content {
  const late = orders.filter((order) => order.due && order.due < today).length;
  const noDue = orders.filter((order) => !order.due).length;
  const sorted = [...orders].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.orderNo.localeCompare(b.orderNo));
  return {
    intro: `Kapanmamış satış siparişleri, termini en yakın olan üstte. Termini geçen ${late}, termini girilmemiş ${noDue}. Her üründe sevk edilen / sipariş miktarı yazılır.`,
    lines: sorted.map((order) => join([order.orderNo, order.customer, SALES_STATUS[order.status] ?? order.status, dueText(order.due, today),
      order.estimatedEnd && `üretim tahmini bitişi ${showDay(order.estimatedEnd)}${order.estimateComplete ? '' : ', bazı emirlerin süresi belirsiz'}`,
      `kalan ${amount.format(sum(order.items.map((item) => Math.max(0, item.quantity - item.shipped))))}`,
      ...order.items.map((item) => `${item.product}: ${amount.format(item.shipped)} / ${amount.format(item.quantity)}`)])),
  };
}

export function stockContent(items: StockLine[], criticalDefined: number): Content {
  const issues = items.map((item) => {
    const available = item.stock - item.reserved, missing = item.demand - item.stock;
    return { item, missing, reasons: [
      item.stock < 0 && 'stok eksiye düşmüş, sayım ya da giriş kaydı kontrol edilmeli',
      item.critical > 0 && item.stock <= item.critical && `kritik seviye ${amount.format(item.critical)}`,
      item.demand > 0 && missing > 0 && `açık üretim için gereken ${amount.format(item.demand)}, eksik ${amount.format(missing)}`,
      item.reserved > 0 && available < 0 && `ayrılan ${amount.format(item.reserved)}`] };
  }).filter(({ reasons }) => reasons.some(Boolean))
    .sort((a, b) => Number(b.item.stock < 0) - Number(a.item.stock < 0) || b.missing - a.missing || a.item.code.localeCompare(b.item.code));
  return {
    intro: `Stoğu takip edilen ${items.length} üründen ilgilenilmesi gerekenler: eksiye düşen, kritik seviyenin altında kalan ya da açık üretime yetmeyen. ${
      criticalDefined ? `Kritik seviyesi girilmiş ürün sayısı ${criticalDefined}.` : 'Hiçbir üründe kritik seviye girilmemiş, bu yüzden kritik stok uyarısı üretilemez.'}`,
    lines: issues.map(({ item, reasons }) => join([item.code, item.name, `stok ${amount.format(item.stock)} ${item.unit}`, ...reasons])),
  };
}

// Paneldeki listeler sayfalıdır. Kayıt eksik kalmasın diye bütün sayfalar okunur.
async function allPages<T>(read: (limit: number, offset: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await read(500, rows.length);
    rows.push(...page.items);
    if (!page.items.length || rows.length >= page.total) return rows;
  }
}

async function readProduction(today: string): Promise<Content> {
  const rows = await allPages((limit, offset) =>
    listProductionOrders({ tamamlananlariGoster: false, isActive: true, limit, offset, sort: 'bitis_tarihi', order: 'asc' }));
  return productionContent(rows.filter((row) => row.durum !== 'tamamlandi' && row.durum !== 'iptal').map((row) => ({
    orderNo: row.emir_no, product: row.mamulAd ?? row.urunAd ?? 'ürün adı yok', status: row.durum, salesOrder: row.siparisNo,
    due: dayOf(row.etkinTerminTarihi), atRisk: row.terminRiski,
    operations: row.operasyonlar.map((step) => ({ name: step.operasyonAdi, machine: step.makineAd, planned: step.planlananMiktar,
      produced: step.uretilenMiktar, status: step.durum, estimatedEnd: step.durum === 'tamamlandi' ? null : dayOf(step.tahminiBitis) })),
  })), today);
}

async function readShifts(today: string): Promise<Content> {
  const { uretimKayitlari, durusDetaylari } = await getVardiyaAnalizi({ baslangicTarih: dayBefore(today), bitisTarih: today });
  return shiftContent(uretimKayitlari.map((row) => ({ day: row.vardiyaGunu, shift: row.vardiyaAdi ?? row.vardiyaSinifi ?? row.vardiyaTipi,
    machine: row.makineAd ?? 'makine yok', operation: row.operasyonAdi ?? row.kayitUrunAd, unit: row.urunBirim, net: row.netMiktar, scrap: row.fireMiktar })),
  durusDetaylari.map((row) => ({ machine: row.makineAd ?? 'makine yok', reason: row.neden, minutes: row.sureDk, open: !row.bitis })), today);
}

async function readSales(today: string): Promise<Content> {
  const rows = await allPages((limit, offset) =>
    listSalesOrders({ tamamlananlariGoster: false, isActive: true, limit, offset, sort: 'siparis_no', order: 'asc' }));
  const orders: SalesOrderLine[] = [];
  // Sırayla okunur, panelin veritabanı bağlantıları saatlik aktarımla dolmaz.
  for (const row of rows) {
    const [detail, shipped, risk] = [await repoGetById(row.id), await repoGetKalemSevkMiktarlari(row.id), await repoGetTerminRiskiDetay(row.id)];
    if (!detail) continue;
    const pending = (risk?.kalemler ?? []).flatMap((item) => item.emirler).filter((order) => !order.tamamlandi);
    const ends = pending.map((order) => dayOf(order.tahminiBitis)).filter((end): end is string => Boolean(end)).sort();
    orders.push({ orderNo: row.siparis_no, customer: row.musteri_ad ?? 'müşteri yok', status: row.durum, due: dayOf(row.termin_tarihi),
      estimatedEnd: ends.at(-1) ?? null, estimateComplete: ends.length === pending.length,
      items: detail.items.map((item) => ({ product: item.urun_ad ?? item.urun_kod ?? 'ürün adı yok', quantity: Number(item.miktar), shipped: shipped.get(item.id) ?? 0 })) });
  }
  return salesContent(orders, today);
}

async function readStock(): Promise<Content> {
  const [rows, demand] = [await allPages((limit, offset) => listStock({ limit, offset, sort: 'kod', order: 'asc' })), await repoGetAcikUretimIhtiyaciMap()];
  const items = rows.map((row) => ({ code: row.kod, name: row.ad, unit: row.birim, stock: Number(row.stok), reserved: Number(row.rezerve_stok),
    critical: Number(row.kritik_stok), demand: demand.get(row.id) ?? 0 }));
  return stockContent(items, items.filter((item) => item.critical > 0).length);
}

const LISTS: { anahtar: string; ad: string; read: (today: string) => Promise<Content> }[] = [
  { anahtar: 'uretim_emirleri', ad: 'Açık üretim emirleri', read: readProduction },
  { anahtar: 'gunluk_uretim', ad: 'Dün ve bugünün üretimi', read: readShifts },
  { anahtar: 'acik_siparisler', ad: 'Açık satış siparişleri', read: readSales },
  { anahtar: 'stok_uyarilari', ad: 'Stok uyarıları', read: readStock },
];

export async function readOfficeList(anahtar: string, now = new Date()): Promise<OfficeList> {
  const list = LISTS.find((item) => item.anahtar === anahtar);
  if (!list) throw new Error('office_list_unknown');
  return { anahtar, ad: list.ad, olcum: now.toISOString(), metin: listText(await list.read(localDay.format(now))) };
}

async function put(target: OfficeTarget, list: OfficeList, request: OfficeRequest): Promise<void> {
  const response = await request(target.url, {
    method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${target.secret}` },
    body: JSON.stringify({ veriler: [list] }),
  });
  await response.body?.cancel();
  if (response.status !== 200) throw new Error(`office_list_rejected_${response.status}`);
}

// Her liste ayrı yazılır. Biri okunamazsa ötekiler yine güncellenir, hata sonunda bildirilir.
export async function deliverOfficeLists(target: OfficeTarget, request: OfficeRequest = fetch, read = readOfficeList): Promise<number> {
  const errors: Error[] = [];
  for (const { anahtar } of LISTS) {
    try {
      await put(target, await read(anahtar), request);
    } catch (error) {
      errors.push(new Error(`${anahtar}: ${error instanceof Error ? error.message : 'office_list_failed'}`));
    }
  }
  if (errors.length) throw new AggregateError(errors, errors.map((error) => error.message).join('; '));
  return LISTS.length;
}

let timer: ReturnType<typeof setTimeout> | null = null;

export function startOfficeData(log: FastifyBaseLogger): void {
  if (process.env.NODE_ENV === 'test' || timer) return;
  let target: OfficeTarget | null;
  try {
    target = officeEventTarget();
  } catch {
    // Bozuk ayarı olay aktarımı günlüğe yazar.
    return;
  }
  if (!target) return;
  const destination = target;
  const run = async (): Promise<void> => {
    try {
      log.info({ event: 'office_lists_delivered', lists: await deliverOfficeLists(destination) });
    } catch (error) {
      log.error({ event: 'office_lists_failed', err: error });
    }
    if (timer) timer = setTimeout(() => void run(), EVERY_MS);
  };
  timer = setTimeout(() => void run(), FIRST_RUN_MS);
}

export function stopOfficeData(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}
