import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import { repoAtaOperasyon, repoKuyrukCikar, repoListAtanmamis } from '@/modules/makine_havuzu/repository';
import { makineler, makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { kaliplar, kalipUyumluMakineler } from '@/modules/tanimlar/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { adminAuditLogs } from '@/modules/admin_audit/schema';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';
import { assignmentDraft } from '../atama-taslagi';
import { hammaddeRezervasyonlari, urunler } from '@/modules/urunler/schema';

import { repoList, repoUpdate } from '../repository';

const describeIntegration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;
const ids = {
  sourceMachine: 'v21-r3-source-machine-000000000001',
  targetMachine: 'v21-r3-target-machine-000000000001',
  mold: 'v21-r3-mold-000000000000000000001',
  order: 'v21-r3-order-00000000000000000001',
  operation: 'v21-r3-operation-00000000000000001',
  queue: 'v21-r3-queue-000000000000000000001',
  product: 'v21-r3-product-0000000000000000001',
  compatibility: 'v21-r3-compat-0000000000000000001',
} as const;

async function cleanup(): Promise<void> {
  await db.delete(makineKuyrugu).where(eq(makineKuyrugu.emir_operasyon_id, ids.operation));
  await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, ids.operation));
  await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, ids.order));
  await db.delete(urunler).where(eq(urunler.id, ids.product));
  await db.delete(kalipUyumluMakineler).where(eq(kalipUyumluMakineler.kalip_id, ids.mold));
  await db.delete(kaliplar).where(eq(kaliplar.id, ids.mold));
  await db.delete(makineler).where(inArray(makineler.id, [ids.sourceMachine, ids.targetMachine]));
}

async function seed(options: { compatible: boolean | null; status?: string; assembly?: boolean; started?: boolean }): Promise<void> {
  await db.insert(makineler).values([
    { id: ids.sourceMachine, kod: 'V21-R3-A', ad: 'V21 R3 Kaynak', durum: 'aktif', is_active: 1 },
    { id: ids.targetMachine, kod: 'V21-R3-B', ad: 'V21 R3 Hedef', durum: 'aktif', is_active: 1 },
  ]);
  await db.insert(kaliplar).values({ id: ids.mold, kod: 'V21-R3-K', ad: 'V21 R3 Kalıp' });
  // uretim_emirleri.urun_id foreign key'i icin urun kaydi zorunlu
  await db.insert(urunler).values({ id: ids.product, kod: 'V21-R3-U', ad: 'V21 R3 Ürün', kategori: 'urun' });
  if (options.compatible !== null) {
    await db.insert(kalipUyumluMakineler).values({
      id: ids.compatibility,
      kalip_id: ids.mold,
      makine_id: options.compatible ? ids.targetMachine : ids.sourceMachine,
    });
  }
  await db.insert(uretimEmirleri).values({
    id: ids.order,
    emir_no: 'UE-V21-R3',
    urun_id: ids.product,
    mamul_urun_id: ids.product,
    planlanan_miktar: '10.0000',
    durum: 'planlandi',
  });
  await db.insert(uretimEmriOperasyonlari).values({
    id: ids.operation,
    uretim_emri_id: ids.order,
    operasyon_adi: 'V21 R3 Operasyon',
    kalip_id: ids.mold,
    makine_id: ids.sourceMachine,
    montaj: options.assembly ? 1 : 0,
    montaj_makine_id: options.assembly ? ids.sourceMachine : null,
    planlanan_miktar: '10.0000',
  });
  await db.insert(makineKuyrugu).values({
    id: ids.queue,
    makine_id: ids.sourceMachine,
    uretim_emri_id: ids.order,
    emir_operasyon_id: ids.operation,
    sira: 1,
    durum: options.status ?? 'bekliyor',
    gercek_baslangic: options.started ? new Date('2026-11-30T08:00:00Z') : null,
  });
}

describeIntegration('V21/R3 güvenli makineler arası aktarma', () => {
  beforeEach(cleanup);
  afterEach(cleanup);

  it('92138a92 | önizleme montaj ve paketleme eksiklerini ayırır ve stoktan düşmez', async () => {
    const [actor, operation, product, part, packaging, recipe] = Array.from({ length: 6 }, () => randomUUID());
    const app = Fastify();
    app.addHook('onRequest', async req => { Object.assign(req, { user: { sub: actor } }); });
    app.post('/preview', assignmentDraft(false));
    try {
      await seed({ compatible: true, assembly: true });
      await repoKuyrukCikar(ids.queue);
      await db.update(uretimEmriOperasyonlari).set({ id: operation }).where(eq(uretimEmriOperasyonlari.id, ids.operation));
      await db.insert(urunler).values([
        { id: product, kod: product, ad: 'Takım', kategori: 'urun', birim: 'takim' },
        { id: part, kod: part, ad: 'Eş parça', kategori: 'operasyonel_ym', stok: '3', birim: 'adet' },
        { id: packaging, kod: packaging, ad: 'Kutu', kategori: 'yarimamul', stok: '1', birim: 'adet' },
      ]);
      await db.update(uretimEmirleri).set({ mamul_urun_id: product }).where(eq(uretimEmirleri.id, ids.order));
      await db.update(urunler).set({ kategori: 'operasyonel_ym', stok: '10' }).where(eq(urunler.id, ids.product));
      await db.insert(receteler).values({ id: recipe, kod: recipe, ad: 'Takım reçetesi', urun_id: product, hedef_miktar: '2' });
      await db.insert(receteKalemleri).values([
        { id: randomUUID(), recete_id: recipe, urun_id: ids.product, miktar: '4' },
        { id: randomUUID(), recete_id: recipe, urun_id: part, miktar: '4' },
        { id: randomUUID(), recete_id: recipe, urun_id: packaging, miktar: '2' },
      ]);
      const draft = { moves: [{ id: operation, unassigned: true, target: ids.targetMachine, position: 1 }], assembly: [] };
      const res = await app.inject({ method: 'POST', url: '/preview', payload: draft });
      expect(res.statusCode).toBe(200);
      const [order] = res.json().material;
      expect(order.items).toContainEqual(expect.objectContaining({ stage: 'Montaj', urunId: part, gerekliMiktar: 10, eksikMiktar: 7 }));
      expect(order.items).toContainEqual(expect.objectContaining({ stage: 'Paketleme', urunId: packaging, gerekliMiktar: 5, eksikMiktar: 4 }));
      const stock = await db.select().from(urunler).where(inArray(urunler.id, [part, packaging]));
      expect(Object.fromEntries(stock.map(row => [row.id, Number(row.stok)]))).toEqual({ [part]: 3, [packaging]: 1 });
    } finally {
      await app.close();
      await db.delete(receteKalemleri).where(eq(receteKalemleri.recete_id, recipe));
      await db.delete(receteler).where(eq(receteler.id, recipe));
      await db.update(uretimEmirleri).set({ mamul_urun_id: ids.product }).where(eq(uretimEmirleri.id, ids.order));
      await db.delete(urunler).where(inArray(urunler.id, [product, part, packaging]));
      await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, operation));
    }
  });

  it('92138a92 | taslak iptali, eski sürüm ve eşzamanlı uygulama stok ile kardeş işi korur', async () => {
    const [actor, operation, sibling, reserve] = Array.from({ length: 4 }, () => randomUUID());
    const app = Fastify();
    app.addHook('onRequest', async req => { Object.assign(req, { user: { sub: actor } }); });
    app.post('/preview', assignmentDraft(false));
    app.post('/apply', assignmentDraft(true));
    try {
      await seed({ compatible: true });
      await repoKuyrukCikar(ids.queue);
      await db.update(urunler).set({ stok: '50', rezerve_stok: '5', birim: 'adet' }).where(eq(urunler.id, ids.product));
      await db.insert(hammaddeRezervasyonlari).values({
        id: reserve, uretim_emri_id: ids.order, urun_id: ids.product, miktar: '5',
      });
      await db.update(uretimEmriOperasyonlari).set({ id: operation }).where(eq(uretimEmriOperasyonlari.id, ids.operation));
      await db.insert(uretimEmriOperasyonlari).values({
        id: sibling, uretim_emri_id: ids.order, operasyon_adi: 'Diğer operasyon', sira: 2, montaj: 1, planlanan_miktar: '10',
      });
      const draft = { moves: [{ id: operation, unassigned: true, target: ids.targetMachine, position: 1 }], assembly: [] };
      const pending = async () => (await repoListAtanmamis()).filter(op => op.uretimEmriId === ids.order);
      const preview = async () => {
        const res = await app.inject({ method: 'POST', url: '/preview', payload: draft });
        expect(res.statusCode).toBe(200);
        return res.json<{ version: string }>().version;
      };
      const apply = (version: string) => app.inject({ method: 'POST', url: '/apply', payload: { version, draft, confirmations: [] } });
      const first = await preview();
      expect(await pending()).toHaveLength(2);
      await db.update(uretimEmriOperasyonlari).set({ planlanan_miktar: '11' }).where(eq(uretimEmriOperasyonlari.id, operation));
      expect((await apply(first)).statusCode).toBe(409);
      expect(await pending()).toHaveLength(2);
      const current = await preview();
      const replies = await Promise.all([apply(current), apply(current)]);
      expect(replies.map(r => r.statusCode)).toEqual([200, 200]);
      const different = await app.inject({
        method: 'POST', url: '/apply', payload: {
          version: current, confirmations: [],
          draft: { ...draft, moves: [{ ...draft.moves[0], target: ids.sourceMachine }] },
        },
      });
      expect(different.statusCode).toBe(409);
      expect(await pending()).toMatchObject([{ id: sibling, montaj: true, operasyonBirim: 'adet' }]);
      const assigned = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.emir_operasyon_id, operation));
      expect(assigned).toHaveLength(1);
      expect(assigned[0].makine_id).toBe(ids.targetMachine);
      const audit = await db.select().from(adminAuditLogs).where(eq(adminAuditLogs.actor_user_id, actor));
      expect(audit).toHaveLength(1);
      const [product] = await db.select().from(urunler).where(eq(urunler.id, ids.product));
      expect([Number(product.stok), Number(product.rezerve_stok)]).toEqual([50, 5]);
      const [entry] = await db.select().from(hammaddeRezervasyonlari).where(eq(hammaddeRezervasyonlari.id, reserve));
      expect(entry.durum).toBe('rezerve');
    } finally {
      await app.close();
      await db.delete(adminAuditLogs).where(eq(adminAuditLogs.actor_user_id, actor));
      await db.delete(hammaddeRezervasyonlari).where(eq(hammaddeRezervasyonlari.id, reserve));
      await db.delete(makineKuyrugu).where(eq(makineKuyrugu.emir_operasyon_id, operation));
      await db.delete(uretimEmriOperasyonlari).where(inArray(uretimEmriOperasyonlari.id, [operation, sibling]));
    }
  });

  it('bekleyeni havuza iade eder, montajı ve stoğu koruyarak tekrar atar', async () => {
    await seed({ compatible: true, assembly: true });
    const inPool = async () => (await repoListAtanmamis()).find(row => row.id === ids.operation);
    expect(await inPool()).toBeUndefined();
    await repoKuyrukCikar(ids.queue);
    expect((await inPool())?.montaj).toBe(true);
    await repoAtaOperasyon({ emirOperasyonId: ids.operation, makineId: ids.targetMachine });
    expect(await inPool()).toBeUndefined();
    const [op] = await db.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, ids.operation));
    expect(op?.makine_id).toBe(ids.targetMachine);
    expect(op?.montaj).toBe(1);
    const [product] = await db.select().from(urunler).where(eq(urunler.id, ids.product));
    expect(Number(product?.stok)).toBe(0);
  });

  it('tekli atama ile sağ ve sol tercihlerinin birlikte kontrolü atlanamaz', async () => {
    await seed({ compatible: true });
    await repoKuyrukCikar(ids.queue);
    await db.update(uretimEmirleri).set({ parti_no: 'TEST', taraf: 'sag' }).where(eq(uretimEmirleri.id, ids.order));
    await expect(repoAtaOperasyon({ emirOperasyonId: ids.operation, makineId: ids.targetMachine, montaj: true }))
      .rejects.toThrow('montaj_cifti_taslak_gerekli');
    expect((await repoListAtanmamis()).find(row => row.id === ids.operation)?.montaj).toBe(false);
  });

  it('çift montajlı eski emir, yalnız makine seçilerek atanamaz', async () => {
    await seed({ compatible: true, assembly: true });
    await repoKuyrukCikar(ids.queue);
    await db.update(uretimEmirleri).set({ parti_no: 'TEST', taraf: 'sag' }).where(eq(uretimEmirleri.id, ids.order));
    const sibling = 'v21-r3-pair-order';
    try {
      await db.insert(uretimEmirleri).values({
        id: sibling, emir_no: 'UE-V21-PAIR', urun_id: ids.product, mamul_urun_id: ids.product,
        parti_no: 'TEST', taraf: 'sol', planlanan_miktar: '10', durum: 'atanmamis',
      });
      await db.insert(uretimEmriOperasyonlari).values({
        id: 'v21-r3-pair-op', uretim_emri_id: sibling, operasyon_adi: 'Sol', montaj: 1, planlanan_miktar: '10',
      });
      await expect(repoAtaOperasyon({ emirOperasyonId: ids.operation, makineId: ids.targetMachine }))
        .rejects.toThrow('montaj_cifti_taslak_gerekli');
      expect((await repoListAtanmamis()).find(row => row.id === ids.operation)?.montaj).toBe(true);
    } finally {
      await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.uretim_emri_id, sibling));
      await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, sibling));
    }
  });

  it('uyumlu hedefe taşır ve montaj makinesini korur', async () => {
    await seed({ compatible: true, assembly: true });
    await repoUpdate(ids.queue, { makineId: ids.targetMachine, sira: 1 });

    const [queue] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, ids.queue));
    const [operation] = await db
      .select()
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.id, ids.operation));
    expect(queue?.makine_id).toBe(ids.targetMachine);
    expect(operation?.makine_id).toBe(ids.targetMachine);
    expect(operation?.montaj_makine_id).toBe(ids.sourceMachine);
  });

  it('uyumsuz hedefi reddeder ve kayıtları değiştirmez', async () => {
    await seed({ compatible: false });
    expect(repoUpdate(ids.queue, { makineId: ids.targetMachine })).rejects.toThrow('kalip_makine_uyumsuz');

    const [queue] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, ids.queue));
    expect(queue?.makine_id).toBe(ids.sourceMachine);
  });

  it('çalışan işi başka makineye taşımaz', async () => {
    await seed({ compatible: true, status: 'calisiyor' });
    expect(repoUpdate(ids.queue, { makineId: ids.targetMachine })).rejects.toThrow('calisan_is_tasinamaz');
  });

  it.each([
    { status: 'duraklatildi', started: false },
    { status: 'bekliyor', started: true },
  ])('başlamış üretimin makine bağlarını korur (%j)', async ({ status, started }) => {
    await seed({ compatible: true, status, started });

    await expect(repoUpdate(ids.queue, { makineId: ids.targetMachine })).rejects.toThrow('calisan_is_tasinamaz');

    const [queue] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, ids.queue));
    const [operation] = await db
      .select()
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.id, ids.operation));
    expect(queue?.makine_id).toBe(ids.sourceMachine);
    expect(queue?.durum).toBe(status);
    expect(operation?.makine_id).toBe(ids.sourceMachine);
  });

  it('kalıbın uyumluluk kaydı yoksa aktarmaya izin verir', async () => {
    await seed({ compatible: null });
    await repoUpdate(ids.queue, { makineId: ids.targetMachine });
    const [queue] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, ids.queue));
    expect(queue?.makine_id).toBe(ids.targetMachine);
  });

  it('R1: görünür boş makineyi listeler, görünmez olanı listelemez', async () => {
    await db.insert(makineler).values([
      {
        id: ids.sourceMachine,
        kod: 'V21-R1-A',
        ad: 'V21 R1 Görünür',
        durum: 'aktif',
        is_active: 1,
        is_yuklerinde_goster: 1,
      },
      {
        id: ids.targetMachine,
        kod: 'V21-R1-B',
        ad: 'V21 R1 Gizli',
        durum: 'aktif',
        is_active: 1,
        is_yuklerinde_goster: 0,
      },
    ]);

    const rows = await repoList({ tamamlananlariGoster: false, limit: 50, offset: 0 });
    expect(rows.some((row) => row.bosMakine && row.makineId === ids.sourceMachine)).toBe(true);
    expect(rows.some((row) => row.makineId === ids.targetMachine)).toBe(false);
  });
});
