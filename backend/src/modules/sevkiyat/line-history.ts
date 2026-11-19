import {reportingRange} from '@/modules/_shared/reporting-period';
import type {RowDataPacket} from 'mysql2/promise';
import {pool} from '@/db/client';
import type {ShipmentLineHistoryQuery} from './validation';
const utcDay=(s:string)=>new Date(s+'T00:00:00+03:00').toISOString().slice(0,19).replace('T',' ');
export async function listShipmentLineHistory(q:ShipmentLineHistoryQuery){
 const connection=await pool.getConnection();try{
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const where:string[]=['1=1'],args:unknown[]=[];
  if(q.period){const range=reportingRange(q.period);if(range.start){where.push('s.sevk_tarihi>=?');args.push(range.start.toISOString().slice(0,19).replace('T',' '));}where.push('s.sevk_tarihi<=?');args.push(range.end.toISOString().slice(0,23).replace('T',' '));}
  if(q.dateFrom){where.push('s.sevk_tarihi>=?');args.push(utcDay(q.dateFrom));}
  if(q.dateTo){where.push('s.sevk_tarihi<?');args.push(new Date(new Date(q.dateTo+'T00:00:00+03:00').getTime()+86400000).toISOString().slice(0,19).replace('T',' '));}
  if(q.q){where.push('(m.ad LIKE ? OR p.ad LIKE ? OR p.kod LIKE ? OR o.siparis_no LIKE ? OR s.sevk_no LIKE ?)');args.push(...Array(5).fill('%'+q.q+'%'));}
  const from=`FROM sevkiyat_kalemleri sk JOIN sevkiyatlar s ON s.id=sk.sevkiyat_id
   LEFT JOIN satis_siparisleri o ON o.id=sk.siparis_id LEFT JOIN musteriler m ON m.id=sk.musteri_id LEFT JOIN urunler p ON p.id=sk.urun_id WHERE ${where.join(' AND ')}`;
  const groups={tarih:"DATE(CONVERT_TZ(s.sevk_tarihi,'+00:00','+03:00'))",musteri:'sk.musteri_id',siparis:"COALESCE(sk.siparis_id,CONCAT('baglantisiz:',sk.musteri_id))",yok:"''"};
  const key=groups[q.group];
  const [count]=await connection.query<RowDataPacket[]>('SELECT COUNT(*) total '+from,args);
  const [rows]=await connection.query<RowDataPacket[]>(`SELECT sk.id,sk.sevkiyat_id sevkiyatId,sk.siparis_kalem_id siparisKalemId,s.sevk_no sevkNo,s.sevk_tarihi tarih,
   COALESCE(m.ad,'Müşteri kaydı yok') musteriAd,sk.musteri_id musteriId,sk.siparis_id siparisId,COALESCE(o.siparis_no,'Sipariş bağlantısı yok') siparisNo,
   COALESCE(p.ad,'Ürün kaydı yok') urunAd,COALESCE(p.kod,'') urunKod,sk.miktar,sk.birim,sk.koli_sayisi koli,sk.takim_miktari takim,sk.koli_ici_miktar koliCarpan,s.notlar,
   DATE_FORMAT(CONVERT_TZ(s.sevk_tarihi,'+00:00','+03:00'),'%Y-%m-%d') fizikselGun,
   ${key} groupKey,MAX(s.sevk_tarihi) OVER(PARTITION BY ${key}) groupLast
   ${from} ORDER BY groupLast DESC,groupKey,s.sevk_tarihi DESC,sk.id LIMIT ? OFFSET ?`,[...args,q.limit,q.offset]);
  const result={total:Number(count[0].total),items:rows.map(r=>({...r,
   tarih:r.tarih instanceof Date?r.tarih.toISOString():String(r.tarih).replace(' ','T')+'Z',
   groupKey:r.groupKey instanceof Date?r.fizikselGun:String(r.groupKey??''),miktar:Number(r.miktar),
   koli:r.koli==null?null:Number(r.koli),takim:r.takim==null?null:Number(r.takim),koliCarpan:r.koliCarpan==null?null:Number(r.koliCarpan),
   groupLast:undefined,
  }))};await connection.commit();return result;
 }catch(e){await connection.rollback();throw e;}finally{connection.release();}
}
