import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '@/db/client';
import type { ShipmentOrdersQuery } from './validation';

// Physical shipment rows are the only source of dispatched quantities. Legacy
// plans remain inspectable metadata, and are never added to shipment totals.
const factorSql = `(SELECT CASE WHEN COUNT(DISTINCT d.carpan)=1 AND MIN(d.carpan)>0 THEN MIN(d.carpan) ELSE NULL END
  FROM urun_birim_donusumleri d WHERE d.urun_id=p.id AND LOWER(TRIM(d.hedef_birim))='koli')`;
const dispatched = `(SELECT COALESCE(SUM(sk.miktar),0) FROM sevkiyat_kalemleri sk WHERE sk.siparis_kalem_id=l.id)`;
const placeholders = (values: unknown[]) => values.map(()=>'?').join(',');
const n = (x: unknown) => Number(x ?? 0);
const iso = (x: unknown) => x instanceof Date ? x.toISOString() : x == null ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x)+'T00:00:00Z' : String(x).replace(' ','T')+'Z';

export async function listShipmentOrders(q: ShipmentOrdersQuery) {
  const connection = await pool.getConnection();
  try {
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const dateConditions:string[]=[], dateArgs:unknown[]=[];
    if(q.dateFrom){ dateConditions.push('s.sevk_tarihi >= ?'); dateArgs.push(new Date(`${q.dateFrom}T00:00:00+03:00`)); }
    if(q.dateTo){ dateConditions.push('s.sevk_tarihi < ?'); dateArgs.push(new Date(new Date(`${q.dateTo}T00:00:00+03:00`).getTime()+86400000)); }
    const dateSql=dateConditions.length?' AND '+dateConditions.join(' AND '):'';
    const pending=`o.is_active=1 AND o.durum NOT IN ('iptal','kapali','taslak') AND EXISTS
      (SELECT 1 FROM siparis_kalemleri l WHERE l.siparis_id=o.id AND l.miktar>${dispatched})`;
    const physical=`EXISTS (SELECT 1 FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id WHERE sk.siparis_id=o.id${dateSql})`;
    const conditions:string[]=[], args:unknown[]=[];
    if(q.kapsam==='bekleyen') conditions.push(`(${pending})`);
    else if(q.kapsam==='gecmis'){conditions.push(physical);args.push(...dateArgs);}
    else {conditions.push(`((${pending}) OR ${physical} OR EXISTS (SELECT 1 FROM sevk_emirleri se WHERE se.siparis_id=o.id))`);args.push(...dateArgs);}
    if(q.kapsam!=='gecmis'&&dateSql){conditions.push(physical);args.push(...dateArgs);}
    if(q.siparisId){conditions.push('o.id=?');args.push(q.siparisId);}
    if(q.planDurum){conditions.push('EXISTS (SELECT 1 FROM sevk_emirleri se WHERE se.siparis_id=o.id AND se.durum=?)');args.push(q.planDurum);}
    if(q.q){const pattern=`%${q.q}%`;conditions.push(`(o.siparis_no LIKE ? OR m.ad LIKE ? OR EXISTS
      (SELECT 1 FROM siparis_kalemleri l JOIN urunler p ON p.id=l.urun_id WHERE l.siparis_id=o.id AND (p.kod LIKE ? OR p.ad LIKE ?))
      OR EXISTS (SELECT 1 FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id WHERE sk.siparis_id=o.id AND s.sevk_no LIKE ?)
      OR EXISTS (SELECT 1 FROM sevk_emirleri se WHERE se.siparis_id=o.id AND se.sevk_emri_no LIKE ?))`);args.push(...Array(6).fill(pattern));}
    let candidates=`SELECT o.id id,o.id siparisId,o.siparis_no siparisNo,o.musteri_id musteriId,m.ad musteriAd,o.durum,
      o.is_active isActive,COALESCE((SELECT MAX(s.sevk_tarihi) FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id WHERE sk.siparis_id=o.id),o.siparis_tarihi) sonHareket
      FROM satis_siparisleri o JOIN musteriler m ON m.id=o.musteri_id WHERE ${conditions.join(' AND ')}`;
    // Records without an order keep their original customer, products and dates
    // under an explicit orderless group, within the same list.
    if(q.kapsam!=='bekleyen'&&!q.siparisId){
      const orphanPhysical=`EXISTS (SELECT 1 FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id WHERE (sk.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=sk.siparis_id)) AND sk.musteri_id=m.id${dateSql})`;
      const orphanConditions=[q.kapsam==='gecmis'?orphanPhysical:`(${orphanPhysical} OR EXISTS(SELECT 1 FROM sevk_emirleri se WHERE (se.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=se.siparis_id)) AND se.musteri_id=m.id))`];args.push(...dateArgs);
      if(q.kapsam!=='gecmis'&&dateSql){orphanConditions.push(orphanPhysical);args.push(...dateArgs);}
      if(q.planDurum){orphanConditions.push('EXISTS(SELECT 1 FROM sevk_emirleri se WHERE (se.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=se.siparis_id)) AND se.musteri_id=m.id AND se.durum=?)');args.push(q.planDurum);}
      if(q.q){const pattern=`%${q.q}%`;orphanConditions.push(`(m.ad LIKE ? OR EXISTS(SELECT 1 FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id JOIN urunler p ON p.id=sk.urun_id WHERE (sk.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=sk.siparis_id)) AND sk.musteri_id=m.id AND (s.sevk_no LIKE ? OR p.kod LIKE ? OR p.ad LIKE ?)) OR EXISTS(SELECT 1 FROM sevk_emirleri se JOIN urunler p ON p.id=se.urun_id WHERE (se.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=se.siparis_id)) AND se.musteri_id=m.id AND (se.sevk_emri_no LIKE ? OR p.kod LIKE ? OR p.ad LIKE ?)))`);args.push(...Array(7).fill(pattern));}
      candidates+=` UNION ALL SELECT CONCAT('arsiv:',m.id),NULL,'Sipariş bağlantısı yok',m.id,m.ad,'arsiv',0,
        (SELECT MAX(s.sevk_tarihi) FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id WHERE (sk.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=sk.siparis_id)) AND sk.musteri_id=m.id)
        FROM musteriler m WHERE ${orphanConditions.join(' AND ')}`;
    }
    const [count]=await connection.query<RowDataPacket[]>(`SELECT COUNT(*) total FROM (${candidates}) c`,args);
    const [groups]=await connection.query<RowDataPacket[]>(`SELECT * FROM (${candidates}) c ORDER BY sonHareket DESC,id LIMIT ? OFFSET ?`,[...args,q.limit,q.offset]);
    if(!groups.length){await connection.commit();return {items:[],total:n(count[0].total)};}
    const orderIds=groups.filter(g=>g.siparisId).map(g=>g.siparisId), orphanIds=groups.filter(g=>!g.siparisId).map(g=>g.musteriId);
    const [lines]=orderIds.length?await connection.query<RowDataPacket[]>(`SELECT l.id,l.siparis_id siparisId,l.urun_id urunId,p.kod urunKod,p.ad urunAd,p.birim urunBirim,
      l.miktar siparisMiktar,${dispatched} sevkEdilenMiktar,p.stok stokMiktar,p.rezerve_stok rezerveStok,
      GREATEST(0,p.stok-GREATEST(0,p.rezerve_stok-(SELECT COALESCE(SUM(se.miktar),0) FROM sevk_emirleri se WHERE se.siparis_id=l.siparis_id AND se.urun_id=p.id AND se.durum='onaylandi'))) kullanilabilirStok,${factorSql} koliCarpan
      FROM siparis_kalemleri l JOIN urunler p ON p.id=l.urun_id WHERE l.siparis_id IN (${placeholders(orderIds)}) ORDER BY l.sira,l.id`,orderIds):[[] as RowDataPacket[]];
    const recordWhere=(alias:string)=>[orderIds.length?`${alias}.siparis_id IN (${placeholders(orderIds)})`:null,orphanIds.length?`((${alias}.siparis_id IS NULL OR NOT EXISTS (SELECT 1 FROM satis_siparisleri old_order WHERE old_order.id=${alias}.siparis_id)) AND ${alias}.musteri_id IN (${placeholders(orphanIds)}))`:null].filter(Boolean).join(' OR ');
    const recordArgs=[...orderIds,...orphanIds];
    const [history]=await connection.query<RowDataPacket[]>(`SELECT NOT EXISTS(SELECT 1 FROM satis_siparisleri source_order WHERE source_order.id=sk.siparis_id) siparisKaydiYok,sk.id,sk.sevkiyat_id sevkiyatId,sk.siparis_id siparisId,sk.musteri_id musteriId,
      sk.siparis_kalem_id siparisKalemId,s.sevk_no sevkNo,s.sevk_tarihi tarih,sk.urun_id urunId,p.kod urunKod,p.ad urunAd,
      sk.miktar,sk.birim,sk.koli_sayisi koli,sk.takim_miktari takim,sk.koli_ici_miktar koliCarpan
      FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id LEFT JOIN urunler p ON p.id=sk.urun_id
      WHERE (${recordWhere('sk')})${dateSql} ORDER BY s.sevk_tarihi DESC,sk.id`,[...recordArgs,...dateArgs]);
    const [plans]=await connection.query<RowDataPacket[]>(`SELECT NOT EXISTS(SELECT 1 FROM satis_siparisleri source_order WHERE source_order.id=se.siparis_id) siparisKaydiYok,se.id,se.siparis_id siparisId,se.musteri_id musteriId,se.siparis_kalem_id siparisKalemId,
      se.sevk_emri_no sevkEmriNo,se.durum,se.tarih,se.miktar,se.urun_id urunId,p.kod urunKod,p.ad urunAd,p.birim urunBirim,
      p.stok stokMiktar,p.rezerve_stok rezerveStok,GREATEST(0,p.stok-GREATEST(0,p.rezerve_stok-se.miktar)) kullanilabilirStok,${factorSql} koliCarpan
      FROM sevk_emirleri se LEFT JOIN urunler p ON p.id=se.urun_id WHERE (${recordWhere('se')}) ORDER BY se.created_at DESC`,recordArgs);
    const belongs=(row:RowDataPacket,group:RowDataPacket)=>group.siparisId?row.siparisId===group.siparisId:Number(row.siparisKaydiYok)===1&&row.musteriId===group.musteriId;
    const items=groups.map(group=>({
      id:String(group.id),siparisId:group.siparisId as string|null,siparisNo:String(group.siparisNo),musteriAd:String(group.musteriAd),durum:String(group.durum),
      sevkAcik:group.isActive===1&&!['iptal','kapali','taslak','arsiv'].includes(group.durum),
      kalemler:lines.filter(l=>l.siparisId===group.siparisId).map(l=>({id:String(l.id),urunId:String(l.urunId),urunKod:String(l.urunKod),urunAd:String(l.urunAd),urunBirim:String(l.urunBirim),
        siparisMiktar:n(l.siparisMiktar),sevkEdilenMiktar:n(l.sevkEdilenMiktar),kalanMiktar:Math.max(0,n(l.siparisMiktar)-n(l.sevkEdilenMiktar)),
        stokMiktar:n(l.stokMiktar),rezerveStok:n(l.rezerveStok),kullanilabilirStok:n(l.kullanilabilirStok),koliCarpan:l.koliCarpan==null?null:n(l.koliCarpan)})),
      sevkiyatlar:history.filter(h=>belongs(h,group)).map(h=>({id:String(h.id),sevkiyatId:String(h.sevkiyatId),siparisKalemId:h.siparisKalemId as string|null,
        sevkNo:String(h.sevkNo),tarih:iso(h.tarih),urunKod:String(h.urunKod??''),urunAd:String(h.urunAd??''),miktar:n(h.miktar),birim:String(h.birim),
        koli:h.koli==null?null:n(h.koli),takim:h.takim==null?null:n(h.takim),koliCarpan:h.koliCarpan==null?null:n(h.koliCarpan)})),
      planlar:plans.filter(p=>belongs(p,group)).map(p=>({id:String(p.id),siparisKalemId:p.siparisKalemId as string|null,sevkEmriNo:String(p.sevkEmriNo),durum:String(p.durum),
        tarih:iso(p.tarih),urunId:String(p.urunId),rezerveStok:n(p.rezerveStok),urunKod:String(p.urunKod??''),urunAd:String(p.urunAd??''),urunBirim:String(p.urunBirim??'takim'),miktar:n(p.miktar),stokMiktar:n(p.stokMiktar),kullanilabilirStok:n(p.kullanilabilirStok),koliCarpan:p.koliCarpan==null?null:n(p.koliCarpan)})),
    }));
    await connection.commit();return {items,total:n(count[0].total)};
  } catch(e){await connection.rollback();throw e;} finally {connection.release();}
}
