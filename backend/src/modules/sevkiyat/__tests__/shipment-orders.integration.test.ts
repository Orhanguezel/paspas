import {repoUpdate as updateOrder, repoGetById as getOrder} from '@/modules/satis_siparisleri/repository';
import {listShipmentLineHistory} from '../line-history';
import {shipmentLineHistoryQuerySchema} from '../validation';
import { gorevler } from '@/modules/gorevler/schema';
import { listShipmentOrders } from '../orders';
import { shipmentOrdersQuerySchema } from '../validation';
import { urunBirimDonusumleri } from '@/modules/urunler/schema';
import { beforeEach, describe, expect, it, setSystemTime } from "bun:test";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import { registerSevkiyat } from "../router";
import { registerOperator } from "@/modules/operator/router";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  performPhysicalShipment,
  setShipmentSettings,
  getShipmentSettings,
  sevkiyatAyarlari,
  sevkiyatIslemleri,
} from "../flow";
import { repoCreateSevkEmri, repoPatchSevkEmri, repoListBekleyenler } from "../repository";
import { sevkEmirleri } from "../schema";
import { musteriler } from "@/modules/musteriler/schema";
import { urunler } from "@/modules/urunler/schema";
import { satisSiparisleri, siparisKalemleri } from "@/modules/satis_siparisleri/schema";
import { sevkiyatlar, sevkiyatKalemleri } from "@/modules/operator/schema";
import { hareketler } from "@/modules/hareketler/schema";
import { directShipmentSchema } from "../validation";
const enabled = process.env.RUN_DB_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;
let customer: string, product: string, order: string, line: string;
suite("D35D4A32 shipment orders and packages", () => {
  beforeEach(async () => {
    if (process.env.DB_NAME !== "paspas_d35_test" || process.env.DB_PORT !== "33079")
      throw Error("Refusing non-isolated DB");
    const c = await pool.getConnection();
    try {
      await c.query("SET FOREIGN_KEY_CHECKS=0");
      for (const t of [
        "sevkiyat_plan_baglari",
        "sevkiyat_islemleri",
        "hareketler",
        "sevkiyat_kalemleri",
        "sevkiyatlar",
        "gorevler",
        "sevk_emirleri",
        "siparis_kalemleri",
        "satis_siparisleri",
        "urun_birim_donusumleri",
        "urunler",
        "musteriler",
      ])
        await c.query(`TRUNCATE TABLE ${t}`);
    } finally {
      await c.query("SET FOREIGN_KEY_CHECKS=1");
      c.release();
    }
    await db.insert(sevkiyatAyarlari).values({id:1,planlamaAktif:0}).onDuplicateKeyUpdate({set:{planlamaAktif:0}});
    customer = randomUUID();
    product = randomUUID();
    order = randomUUID();
    line = randomUUID();
    await db.insert(musteriler).values({ id: customer, kod: "IT-00873", ad: "Test müşteri", is_active: 1 });
    await db
      .insert(urunler)
      .values({
        id: product,
        kategori: "urun",
        tedarik_tipi: "uretim",
        kod: "IT-00873-U",
        ad: "Test ürün",
        birim: "takim",
        stok: "100.0000",
        rezerve_stok: "0.0000",
        is_active: 1,
      });
    await db
      .insert(satisSiparisleri)
      .values({
        id: order,
        siparis_no: "IT-00873-S",
        musteri_id: customer,
        siparis_tarihi: new Date(),
        durum: "onaylandi",
        is_active: 1,
      });
    await db
      .insert(siparisKalemleri)
      .values({ id: line, siparis_id: order, urun_id: product, miktar: "10.0000", birim_fiyat: "1.0000", sira: 1 });
  });
  const send = (n: number, key = randomUUID()) =>
    performPhysicalShipment(
      { requestId: key, siparisId: order, kalemler: [{ siparisKalemId: line, miktar: n }] },
      null,
    );
  const plan = () =>
    repoCreateSevkEmri(
      { siparisId: order, siparisKalemId: line, musteriId: customer, urunId: product, miktar: 10 },
      null,
    );
  const stock = async () => Number((await db.select().from(urunler).where(eq(urunler.id, product)))[0].stok);
  const list = (q:Record<string,unknown>={}) => listShipmentOrders(shipmentOrdersQuerySchema.parse(q));
  const setTarget = async (quantity:number,inventory=1000) => {
    await db.update(siparisKalemleri).set({miktar:String(quantity)}).where(eq(siparisKalemleri.id,line));
    await db.update(urunler).set({stok:String(inventory)}).where(eq(urunler.id,product));
  };
  const ratio = async (factor=6) => db.insert(urunBirimDonusumleri).values({id:randomUUID(),urun_id:product,hedef_birim:'koli',carpan:String(factor)});
  it('4DA: draft approval exposes the same order in pending shipments without altering its lines or money',async()=>{
    await db.update(satisSiparisleri).set({durum:'taslak'}).where(eq(satisSiparisleri.id,order));
    const before=await getOrder(order);
    expect((await list()).total).toBe(0);
    await updateOrder(order,{durum:'onaylandi'});
    const after=await getOrder(order);
    expect(after!.siparis).toEqual({...before!.siparis,durum:'onaylandi',updated_at:after!.siparis.updated_at});
    expect(after!.items).toEqual(before!.items);
    const pending=await list();expect(pending.total).toBe(1);expect(pending.items[0].siparisId).toBe(order);
    expect(pending.items[0].kalemler[0].kalanMiktar).toBe(10);
  });
  it('0BC: rolling physical dates are filtered before newest-first pagination, including Turkey midnight',async()=>{
    await setTarget(1000);
    const dates=['2026-10-18T21:00:00Z','2026-11-12T20:59:59Z','2026-11-12T21:00:00Z','2026-11-18T20:59:59Z','2026-11-18T21:00:00Z','2026-11-19T12:00:00Z','2026-11-19T12:00:01Z','2026-10-18T20:59:59Z',...Array.from({length:10},(_,i)=>`2026-11-14T00:${String(i).padStart(2,'0')}:00Z`)];
    for(const date of dates){const sent=await send(1);await db.update(sevkiyatlar).set({sevk_tarihi:new Date(date)}).where(eq(sevkiyatlar.id,sent.sevkiyat.id));}
    setSystemTime(new Date('2026-11-19T12:00:00Z'));
    try{
      for(const [period,total] of [['week',14],['month',16],['today',2],['yesterday',1],['all',17]] as const){
        const result=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({period,group:'yok',limit:10}));
        expect(result.total).toBe(total);expect(result.items.length).toBe(Math.min(total,10));
        expect(result.items.every(x=>new Date(x.tarih).getTime()<=Date.now())).toBe(true);
        expect(result.items.map(x=>x.tarih)).toEqual(result.items.map(x=>x.tarih).sort().reverse());
      }
      const second=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({period:'week',group:'yok',limit:10,offset:10}));
      expect(second.items.length).toBe(4);expect(second.items.at(-1)!.tarih).toBe('2026-11-12T21:00:00Z');
    }finally{setSystemTime();}
  });
  it('941: all groupings preserve unique physical lines and historical units after administrative closure',async()=>{
    await setTarget(600);
    const one=await send(174),two=await send(116);
    await db.update(sevkiyatlar).set({sevk_tarihi:new Date('2026-11-10T21:30:00Z')}).where(eq(sevkiyatlar.id,one.sevkiyat.id));
    await db.update(sevkiyatlar).set({sevk_tarihi:new Date('2026-11-11T21:15:00Z')}).where(eq(sevkiyatlar.id,two.sevkiyat.id));
    await db.update(sevkiyatKalemleri).set({birim:'adet'}).where(eq(sevkiyatKalemleri.sevkiyat_id,one.sevkiyat.id));
    await db.update(satisSiparisleri).set({durum:'kapali',is_active:0}).where(eq(satisSiparisleri.id,order));
    let expected:string[]=[];
    for(const group of ['tarih','musteri','siparis','yok']){
      const r=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({group,q:'IT-00873-S'}));
      expect(r.total).toBe(2);expect(new Set(r.items.map(x=>x.id)).size).toBe(2);
      if(!expected.length)expected=r.items.map(x=>x.id).sort();else expect(r.items.map(x=>x.id).sort()).toEqual(expected);
      expect(r.items.map(x=>[x.miktar,x.birim])).toEqual([[116,'takim'],[174,'adet']]);
    }
    const day=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({dateFrom:'2026-11-11',dateTo:'2026-11-11'}));
    expect(day.total).toBe(1);expect(day.items[0].miktar).toBe(174);expect(day.items[0].fizikselGun).toBe('2026-11-11');
    const first=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({limit:1,offset:0})),second=await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({limit:1,offset:1}));
    expect(first.total).toBe(2);expect(first.items[0].id).not.toBe(second.items[0].id);
  });
  it('941: history searches actual physical rows; cancelled plans are never shipments',async()=>{
    await send(2);await setShipmentSettings(true);const p=await repoCreateSevkEmri({siparisId:order,siparisKalemId:line,musteriId:customer,urunId:product,miktar:1},null);
    await repoPatchSevkEmri(p.id,{durum:'iptal'});
    expect((await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({q:'IT-00873-U'}))).total).toBe(1);
    expect((await listShipmentLineHistory(shipmentLineHistoryQuerySchema.parse({q:'no-such-shipment'}))).total).toBe(0);
    expect(shipmentLineHistoryQuerySchema.safeParse({dateFrom:'2026-11-20',dateTo:'2026-11-10'}).success).toBe(false);
  });
  it('D35: 600 ordered, dispatch 200 then 150 on separate dates; remaining 250, partial is in history',async()=>{
    await setTarget(600);
    const first=await send(200);await db.update(sevkiyatlar).set({sevk_tarihi:new Date('2026-11-01T12:00:00Z')}).where(eq(sevkiyatlar.id,first.sevkiyat.id));
    const second=await send(150);await db.update(sevkiyatlar).set({sevk_tarihi:new Date('2026-11-05T12:00:00Z')}).where(eq(sevkiyatlar.id,second.sevkiyat.id));
    const pending=await list();expect(pending.total).toBe(1);expect(pending.items[0].kalemler[0].sevkEdilenMiktar).toBe(350);expect(pending.items[0].kalemler[0].kalanMiktar).toBe(250);
    const history=await list({kapsam:'gecmis',dateFrom:'2026-11-05',dateTo:'2026-11-05'});
    expect(history.total).toBe(1);expect(history.items[0].sevkiyatlar).toHaveLength(1);expect(history.items[0].sevkiyatlar[0].miktar).toBe(150);expect(history.items[0].kalemler[0].kalanMiktar).toBe(250);
    expect((await list({kapsam:'gecmis',dateFrom:'2026-11-02',dateTo:'2026-11-04'})).total).toBe(0);
    await send(250);expect((await list()).total).toBe(0);expect((await list({kapsam:'gecmis'})).items[0].kalemler[0].kalanMiktar).toBe(0);
  });
  it('D35: carton/team alternatives all produce the authoritative total and keep the historical ratio',async()=>{
    await setTarget(600);await ratio();
    for(const [koli,takim,total] of [[10,3,63],[0,63,63],[10,0,60],[0,15,15]]) {
      const result=await performPhysicalShipment({requestId:randomUUID(),siparisId:order,kalemler:[{siparisKalemId:line,koli,takim,miktar:total,beklenenKoliCarpan:6}]},null);
      expect(Number(result.kalemler[0].miktar)).toBe(total);expect(Number(result.kalemler[0].koli_ici_miktar)).toBe(6);
    }
    await db.update(urunBirimDonusumleri).set({carpan:'8'}).where(eq(urunBirimDonusumleri.urun_id,product));
    const history=await list({kapsam:'gecmis'});expect(history.items[0].sevkiyatlar.every(h=>h.koliCarpan===6)).toBe(true);
  });
  it('D35: missing conversion allows teams, rejects cartons; stale or tampered totals have no writes',async()=>{
    await setTarget(600);const original=await stock();
    const input=(koli:number,takim:number,miktar:number,factor:number|null=null)=>({requestId:randomUUID(),siparisId:order,kalemler:[{siparisKalemId:line,koli,takim,miktar,beklenenKoliCarpan:factor}]});
    await expect(performPhysicalShipment(input(10,3,63),null)).rejects.toThrow('koli_donusumu_tanimsiz');
    await ratio();await expect(performPhysicalShipment(input(10,3,64,6),null)).rejects.toThrow('koli_takim_toplami');
    await expect(performPhysicalShipment(input(10,3,53,5),null)).rejects.toThrow('koli_donusumu_degisti');
    expect(await stock()).toBe(original);
    await db.delete(urunBirimDonusumleri).where(eq(urunBirimDonusumleri.urun_id,product));
    await performPhysicalShipment(input(0,63,63),null);expect(await stock()).toBe(original-63);
  });
  it('D35: reserve entitlement belongs only to the selected approved plans',async()=>{
    await setTarget(100,100);await db.update(urunler).set({rezerve_stok:'80'}).where(eq(urunler.id,product));
    const view=await list();expect(view.items[0].kalemler[0].stokMiktar).toBe(100);expect(view.items[0].kalemler[0].kullanilabilirStok).toBe(20);
    await expect(send(21)).rejects.toThrow('kullanilabilir_stok_yetersiz');
    await send(20);await setShipmentSettings(true);
    const p=await repoCreateSevkEmri({siparisId:order,siparisKalemId:line,musteriId:customer,urunId:product,miktar:10},null);
    await repoPatchSevkEmri(p.id,{durum:'onaylandi'},null);
    // Existing 80 is reserved elsewhere; selected plan's extra 10 cannot borrow it.
    await expect(repoPatchSevkEmri(p.id,{durum:'sevk_edildi',miktar:1},null)).rejects.toThrow('kullanilabilir_stok_yetersiz');
    await db.update(urunler).set({stok:'90'}).where(eq(urunler.id,product));
    await repoPatchSevkEmri(p.id,{durum:'sevk_edildi',miktar:10},null);
    expect(await stock()).toBe(80);
  });
  it('D35: planned bulk shipping is atomic, approved-only and idempotent',async()=>{
    await setTarget(100,100);await ratio();await setShipmentSettings(true);
    const p1=await repoCreateSevkEmri({siparisId:order,siparisKalemId:line,musteriId:customer,urunId:product,miktar:10},null);
    const p2=await repoCreateSevkEmri({siparisId:order,siparisKalemId:line,musteriId:customer,urunId:product,miktar:20},null);
    await repoPatchSevkEmri(p1.id,{durum:'onaylandi'},null);
    const input={requestId:randomUUID(),siparisId:order,planIds:[p1.id,p2.id],kalemler:[{planId:p1.id,siparisKalemId:line,miktar:10,koli:1,takim:4,beklenenKoliCarpan:6},{planId:p2.id,siparisKalemId:line,miktar:20,koli:0,takim:20,beklenenKoliCarpan:6}]};
    await expect(performPhysicalShipment(input,null)).rejects.toThrow('onay_bekliyor');expect(await stock()).toBe(100);
    await repoPatchSevkEmri(p2.id,{durum:'onaylandi'},null);
    const results=await Promise.all([performPhysicalShipment(input,null),performPhysicalShipment(input,null)]);
    expect(results[0].sevkiyat.id).toBe(results[1].sevkiyat.id);expect(await stock()).toBe(70);
    const tasks=await db.select().from(gorevler).where(inArray(gorevler.ilgili_kayit_id,[p1.id,p2.id]));expect(tasks.length).toBeGreaterThan(0);expect(tasks.every(t=>t.durum==='tamamlandi')).toBe(true);
    const view=await list({kapsam:'gecmis'});expect(view.items[0].sevkiyatlar).toHaveLength(2);expect(new Set(view.items[0].sevkiyatlar.map(h=>h.sevkiyatId)).size).toBe(1);expect(view.items[0].kalemler[0].sevkEdilenMiktar).toBe(30);
  });
  it('D35: legacy completed plans never double count physical history; cancelled plans are not shipments',async()=>{
    await send(4);
    await db.insert(sevkEmirleri).values([{id:randomUUID(),sevk_emri_no:'OLD-DONE',siparis_id:order,siparis_kalem_id:line,musteri_id:customer,urun_id:product,miktar:'4',durum:'sevk_edildi',tarih:new Date()},
      {id:randomUUID(),sevk_emri_no:'OLD-CANCEL',siparis_id:order,siparis_kalem_id:line,musteri_id:customer,urun_id:product,miktar:'6',durum:'iptal',tarih:new Date()}]);
    const view=await list({kapsam:'gecmis'});expect(view.items[0].sevkiyatlar).toHaveLength(1);expect(view.items[0].kalemler[0].sevkEdilenMiktar).toBe(4);
    expect((await list({kapsam:'tumu',planDurum:'iptal'})).items[0].planlar).toHaveLength(2);
    expect((await list({kapsam:'gecmis',q:'OLD-CANCEL'})).items[0].sevkiyatlar).toHaveLength(1);
  });
  it('D35: physical date filters use the same Turkey day as history rendering',async()=>{
    const result=await send(2);await db.update(sevkiyatlar).set({sevk_tarihi:new Date('2026-11-04T21:30:00Z')}).where(eq(sevkiyatlar.id,result.sevkiyat.id));
    expect((await list({kapsam:'gecmis',dateFrom:'2026-11-05',dateTo:'2026-11-05'})).total).toBe(1);
    expect((await list({kapsam:'gecmis',dateFrom:'2026-11-04',dateTo:'2026-11-04'})).total).toBe(0);
  });
  it('D35: concurrent single and bulk shipments never overship the shared order line',async()=>{
    const other=randomUUID();await db.insert(siparisKalemleri).values({id:other,siparis_id:order,urun_id:product,miktar:'5',birim_fiyat:'1',sira:2});
    const results=await Promise.allSettled([send(7),performPhysicalShipment({requestId:randomUUID(),siparisId:order,kalemler:[{siparisKalemId:line,miktar:7},{siparisKalemId:other,miktar:1}]},null)]);
    expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    const view=await list({kapsam:'tumu'});expect(view.items[0].kalemler.find(l=>l.id===line)?.sevkEdilenMiktar).toBe(7);expect(view.items[0].kalemler.find(l=>l.id===line)?.kalanMiktar).toBe(3);
  });
  it('D35: cancelled-only plans are reachable but never become physical history',async()=>{
    await db.insert(sevkEmirleri).values({id:randomUUID(),sevk_emri_no:'CANCEL-ONLY',siparis_id:order,siparis_kalem_id:line,musteri_id:customer,urun_id:product,miktar:'4',durum:'iptal',tarih:new Date()});
    expect((await list({kapsam:'gecmis'})).total).toBe(0);expect((await list({kapsam:'tumu',planDurum:'iptal'})).total).toBe(1);
  });

  it('D35: searches product, customer, order and shipment numbers at order grain',async()=>{
    const result=await send(2);
    for(const q of ['Test müşteri','Test ürün','IT-00873-S',result.sevkiyat.sevk_no])expect((await list({kapsam:'tumu',q})).total).toBe(1);
    expect((await list({kapsam:'gecmis',q:'nonexistent'})).total).toBe(0);
  });
  it('D35: physical history whose old order was removed remains in the customer archive',async()=>{
    const result=await send(2);await db.update(sevkiyatKalemleri).set({siparis_id:'missing-historical-order',siparis_kalem_id:'missing-historical-line'}).where(eq(sevkiyatKalemleri.sevkiyat_id,result.sevkiyat.id));
    const view=await list({kapsam:'gecmis'});expect(view.total).toBe(1);expect(view.items[0].siparisId).toBeNull();expect(view.items[0].musteriAd).toBe('Test müşteri');expect(view.items[0].sevkiyatlar).toHaveLength(1);expect(view.items[0].sevkiyatlar[0].urunAd).toBe('Test ürün');
    expect((await list({kapsam:'gecmis',q:result.sevkiyat.sevk_no})).items[0].sevkiyatlar).toHaveLength(1);
    expect((await list({kapsam:'tumu'})).items.some(o=>o.siparisId===null&&o.sevkiyatlar.length===1)).toBe(true);
  });

  it('D35: orderless historical rows remain accessible with product/customer/date',async()=>{
    const result=await send(2);await db.update(sevkiyatKalemleri).set({siparis_id:null,siparis_kalem_id:null}).where(eq(sevkiyatKalemleri.sevkiyat_id,result.sevkiyat.id));
    const view=await list({kapsam:'gecmis'});expect(view.total).toBe(1);expect(view.items[0].siparisId).toBeNull();expect(view.items[0].musteriAd).toBe('Test müşteri');expect(view.items[0].sevkiyatlar[0].urunAd).toBe('Test ürün');
  });

  it("ships partially, updates stock/movement/order atomically, then completes", async () => {
    await send(4);
    expect(await stock()).toBe(96);
    expect((await db.select().from(hareketler)).length).toBe(1);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kismen_sevk");
    expect((await repoListBekleyenler({ stokFiltre: "tumu", limit: 200, offset: 0 })).items[0].kalanMiktar).toBe(6);
    await send(6);
    expect(await stock()).toBe(90);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kapali");
    expect((await db.select().from(sevkiyatIslemleri)).every((x) => x.kaynak === "siparis")).toBe(true);
  });
  it("deduplicates concurrent identical requests, rejects a changed payload for same key", async () => {
    const key = randomUUID();
    const r = await Promise.all([send(4, key), send(4, key)]);
    expect(r[0].sevkiyat.id).toBe(r[1].sevkiyat.id);
    expect(await stock()).toBe(96);
    expect((await db.select().from(sevkiyatlar)).length).toBe(1);
    await expect(send(5, key)).rejects.toThrow("islem_anahtari_farkli_icerik");
  });
  it("serializes different concurrent requests against remaining quantity", async () => {
    const r = await Promise.allSettled([send(7), send(7)]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
    expect(await stock()).toBe(93);
    expect((await db.select().from(sevkiyatKalemleri)).length).toBe(1);
  });
  it("rejects insufficient stock and rolls back all state", async () => {
    await db.update(urunler).set({ stok: "2.0000" }).where(eq(urunler.id, product));
    await expect(send(4)).rejects.toThrow("stok_yetersiz");
    expect(await stock()).toBe(2);
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
    expect((await db.select().from(hareketler)).length).toBe(0);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("onaylandi");
  });
  it("rejects aggregate stock overdraw across two lines using the same product", async () => {
    const second = randomUUID();
    await db
      .insert(siparisKalemleri)
      .values({ id: second, siparis_id: order, urun_id: product, miktar: "10.0000", birim_fiyat: "1.0000", sira: 2 });
    await db.update(urunler).set({ stok: "10.0000" });
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 7 },
            { siparisKalemId: second, miktar: 7 },
          ],
        },
        null,
      ),
    ).rejects.toThrow("stok_yetersiz");
    expect(await stock()).toBe(10);
  });
  it("blocks stale plan creation in off mode, and direct shipping in planned mode", async () => {
    await expect(plan()).rejects.toThrow("sevkiyat_planlama_kapali");
    await setShipmentSettings(true);
    await expect(send(1)).rejects.toThrow("dogrudan_sevk_kapali");
  });
  it("requires approval, blocks disabling with open plans, completes existing planned physical shipment", async () => {
    await setShipmentSettings(true);
    const p = await plan();
    await expect(repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null)).rejects.toThrow(
      "sevk_emri_onay_bekliyor",
    );
    await expect(setShipmentSettings(false)).rejects.toThrow("acik_sevk_planlari_var");
    expect((await getShipmentSettings()).acikPlanlar[0].id).toBe(p.id);
    await repoPatchSevkEmri(p.id, { durum: "onaylandi" }, null);
    await repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null);
    await repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null);
    expect(await stock()).toBe(96);
    expect((await db.select().from(sevkiyatlar)).length).toBe(1);
    await setShipmentSettings(false);
    await send(6);
    expect(await stock()).toBe(90);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kapali");
    expect((await db.select().from(sevkiyatIslemleri)).map((x) => x.kaynak).sort()).toEqual(["plan", "siparis"]);
  });
  it("cancels a plan explicitly, releases reservation, allows toggling again", async () => {
    await setShipmentSettings(true);
    const p = await plan();
    await repoPatchSevkEmri(p.id, { durum: "iptal" }, null);
    expect(Number((await db.select().from(urunler))[0].rezerve_stok)).toBe(0);
    await setShipmentSettings(false);
    expect((await getShipmentSettings()).planlamaAktif).toBe(false);
    await setShipmentSettings(true);
    expect((await getShipmentSettings()).planlamaAktif).toBe(true);
  });
  it("makes disabling and concurrent plan creation mutually consistent", async () => {
    await setShipmentSettings(true);
    const r = await Promise.allSettled([setShipmentSettings(false), plan()]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
    const s = await getShipmentSettings();
    expect(!s.planlamaAktif && s.acikPlanlar.length > 0).toBe(false);
  });
  it("rolls back when a later invalid line follows a valid line", async () => {
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 1 },
            { siparisKalemId: randomUUID(), miktar: 1 },
          ],
        },
        null,
      ),
    ).rejects.toThrow();
    expect(await stock()).toBe(100);
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
  });
  it("rejects duplicate line IDs and invalid precision", async () => {
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 1 },
            { siparisKalemId: line, miktar: 1 },
          ],
        },
        null,
      ),
    ).rejects.toThrow("gecersiz_sevk_kalemleri");
    await expect(send(0.00001)).rejects.toThrow("gecersiz_sevk_miktari");
    expect(
      directShipmentSchema.safeParse({
        requestId: "bad",
        siparisId: order,
        kalemler: [{ siparisKalemId: line, miktar: 1 }],
      }).success,
    ).toBe(false);
  });
  it("enforces real HTTP roles, rejects legacy bypass, and allows the shipping role in direct mode", async () => {
    const app = Fastify();
    await app.register(jwt, { secret: "isolated-http-test" });
    await app.register(registerSevkiyat, { prefix: "/admin" });
    await app.register(registerOperator, { prefix: "/admin" });
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    const httpRequest = async (input: { method: string; url: string; headers?: Record<string,string>; payload?: unknown }) => {
      const response = await fetch(origin + input.url, {
        method: input.method, headers: { ...(input.payload === undefined ? {} : { 'Content-Type': 'application/json' }), ...input.headers },
        ...(input.payload === undefined ? {} : { body: JSON.stringify(input.payload) }),
      });
      const body = await response.text();
      return { statusCode: response.status, json: () => JSON.parse(body) };
    };
    const auth = (role: string) => ({
      authorization: `Bearer ${app.jwt.sign({ sub: "http-test", role, roles: [role] })}`,
    });
    try {
      expect((await httpRequest({ method: "GET", url: "/admin/sevkiyat/ayarlar" })).statusCode).toBe(401);
      expect(
        (
          await httpRequest({
            method: "PATCH",
            url: "/admin/sevkiyat/ayarlar",
            headers: auth("sevkiyatci"),
            payload: { planlamaAktif: true },
          })
        ).statusCode,
      ).toBe(403);
      const body = { requestId: randomUUID(), siparisId: order, kalemler: [{ siparisKalemId: line, miktar: 2 }] };
      expect(
        (
          await httpRequest({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("operator"),
            payload: body,
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await httpRequest({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("sevkiyatci"),
            payload: body,
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await httpRequest({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("sevkiyatci"),
            payload: body,
          })
        ).statusCode,
      ).toBe(200);
      await setShipmentSettings(true);
      const bypass = await httpRequest({
        method: "POST",
        url: "/admin/operator/sevkiyat",
        headers: auth("admin"),
        payload: { ...body, requestId: randomUUID() },
      });
      expect(bypass.statusCode).toBe(409);
      expect(bypass.json().error.message).toBe("dogrudan_sevk_kapali");
      expect(
        (
          await httpRequest({
            method: "POST",
            url: "/admin/sevkiyat/emri",
            headers: auth("sevkiyatci"),
            payload: { musteriId: customer, urunId: product, miktar: 1 },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await app.close();
    }
  });
  it("rejects mismatched/overbooked order plans and preserves reservations", async () => {
    await setShipmentSettings(true);
    await expect(
      repoCreateSevkEmri(
        { siparisId: order, siparisKalemId: line, musteriId: customer, urunId: product, miktar: 11 },
        null,
      ),
    ).rejects.toThrow("siparis_kalan_miktari_asildi");
    expect((await db.select().from(sevkEmirleri)).length).toBe(0);
    const p = await plan();
    await repoPatchSevkEmri(p.id, { durum: "onaylandi" }, null);
    await db.update(urunler).set({ stok: "2.0000" });
    await expect(repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 3 }, null)).rejects.toThrow("stok_yetersiz");
    expect((await db.select().from(sevkEmirleri))[0].durum).toBe("onaylandi");
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
  });
});
