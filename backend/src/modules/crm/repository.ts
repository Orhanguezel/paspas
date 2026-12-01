import { randomUUID } from 'node:crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from '@/db/client';
import { deliveryTerms, salesDefaults } from '@/modules/teklifler/defaults';
import type { DealCreate, DealList, DealPatch, TalepToDeal } from './validation';
import { emitAutomationEvent } from './automation.repository';

type Row = RowDataPacket & Record<string, unknown>;

async function defaultPipeline(connection: PoolConnection, pipelineId?: string) {
  const [rows] = await connection.execute<RowDataPacket[]>(
    `SELECT p.id pipeline_id,s.id stage_id,s.probability FROM crm_pipelines p
     JOIN crm_stages s ON s.pipeline_id=p.id
     WHERE s.archived_at IS NULL AND s.is_won=0 AND s.is_lost=0 AND s.is_postponed=0 AND (? IS NULL OR p.id=?)
     ORDER BY p.is_default DESC,p.sort,s.sort LIMIT 1 FOR UPDATE`, [pipelineId??null,pipelineId??null],
  );
  if (!rows[0]) throw new Error('varsayilan_pipeline_bulunamadi');
  return rows[0] as RowDataPacket & { pipeline_id: string; stage_id: string; probability: number };
}

async function recordStageUse(connection: PoolConnection, ...ids: string[]) {
  await connection.query('UPDATE crm_stages SET used_at=COALESCE(used_at,UTC_TIMESTAMP(6)) WHERE id IN (?)', [ids]);
}

export async function listPipelines() {
  const [pipelines] = await pool.execute<RowDataPacket[]>('SELECT * FROM crm_pipelines ORDER BY sort,created_at');
  const [stages] = await pool.execute<RowDataPacket[]>('SELECT * FROM crm_stages ORDER BY pipeline_id,sort');
  return pipelines.map((p) => ({ ...p, stages: stages.filter(s => s.pipeline_id === p.id && !s.archived_at), archivedStages: stages.filter(s => s.pipeline_id === p.id && s.archived_at) }));
}

export async function listDeals(q: DealList) {
  const where = ['1=1']; const values: unknown[] = [];
  for (const [column, value] of [['d.pipeline_id', q.pipelineId], ['d.stage_id', q.stageId], ['d.musteri_id', q.musteriId], ['d.owner_user_id', q.ownerUserId], ['d.status', q.status]] as const) {
    if (value) { where.push(`${column}=?`); values.push(value); }
  }
  if (q.followupMissing) where.push(`d.status IN ('open','on_hold') AND NULLIF(TRIM(d.next_action),'') IS NULL
    AND NOT EXISTS (SELECT 1 FROM crm_activities a WHERE a.ref_type='firsat' AND a.ref_id=d.id
      AND a.type='task' AND a.done=0 AND COALESCE(a.task_resolution,'') <> 'cancelled')`);
  if (q.q) { where.push('(d.title LIKE ? OR m.ad LIKE ?)'); values.push(`%${q.q}%`, `%${q.q}%`); }
  const from = `FROM crm_deals d LEFT JOIN musteriler m ON m.id=d.musteri_id JOIN crm_pipelines p ON p.id=d.pipeline_id JOIN crm_stages s ON s.id=d.stage_id LEFT JOIN crm_company_product_interest i ON i.id=d.company_product_interest_id WHERE ${where.join(' AND ')}`;
  const [items] = await pool.execute<Row[]>(`SELECT d.*,m.ad musteri_adi,p.name pipeline_name,s.name stage_name,s.renk stage_color,i.product_group ${from} ORDER BY d.updated_at DESC LIMIT ${q.limit} OFFSET ${q.offset}`, values);
  const [counts] = await pool.execute<Row[]>(`SELECT COUNT(*) count ${from}`, values);
  return { items, total: Number(counts[0]?.count ?? 0) };
}

export async function getDeal(id: string): Promise<(Record<string, unknown> & { id: string; erpAkisi: Awaited<ReturnType<typeof getDealErpFlow>> }) | null> {
  const [rows] = await pool.execute<Row[]>(
    `SELECT d.*,m.ad musteri_adi,p.name pipeline_name,s.name stage_name,s.renk stage_color,i.product_group
     FROM crm_deals d LEFT JOIN musteriler m ON m.id=d.musteri_id JOIN crm_pipelines p ON p.id=d.pipeline_id JOIN crm_stages s ON s.id=d.stage_id LEFT JOIN crm_company_product_interest i ON i.id=d.company_product_interest_id WHERE d.id=?`, [id],
  );
  if (!rows[0]) return null;
  return { ...(rows[0] as Record<string, unknown>), id: String(rows[0].id), erpAkisi: await getDealErpFlow(id) };
}

export async function getDealErpFlow(dealId: string) {
  const [offers] = await pool.execute<Row[]>(
    `SELECT t.id,t.teklif_no,t.durum,t.para_birimi,t.genel_toplam,t.donusen_siparis_id,t.created_at,t.updated_at
     FROM crm_deal_teklifleri dt JOIN teklifler t ON t.id=dt.teklif_id
     WHERE dt.firsat_id=? ORDER BY t.created_at`, [dealId],
  );
  const [orders] = await pool.execute<Row[]>(
    `SELECT ss.id,ss.siparis_no,ss.durum,ss.siparis_tarihi,ss.termin_tarihi,ss.created_at,ss.updated_at,t.id teklif_id
     FROM crm_deal_teklifleri dt JOIN teklifler t ON t.id=dt.teklif_id
     JOIN satis_siparisleri ss ON ss.id=t.donusen_siparis_id
     WHERE dt.firsat_id=? ORDER BY ss.created_at`, [dealId],
  );
  const [production] = await pool.execute<Row[]>(
    `SELECT DISTINCT ue.id,ue.emir_no,ue.durum,ue.planlanan_miktar,ue.uretilen_miktar,ue.baslangic_tarihi,ue.bitis_tarihi,ue.created_at,ue.updated_at,sk.siparis_id
     FROM crm_deal_teklifleri dt JOIN teklifler t ON t.id=dt.teklif_id
     JOIN siparis_kalemleri sk ON sk.siparis_id=t.donusen_siparis_id
     JOIN uretim_emri_siparis_kalemleri uesk ON uesk.siparis_kalem_id=sk.id
     JOIN uretim_emirleri ue ON ue.id=uesk.uretim_emri_id
     WHERE dt.firsat_id=? ORDER BY ue.created_at`, [dealId],
  );
  const [shipments] = await pool.execute<Row[]>(
    `SELECT DISTINCT se.id,se.sevk_emri_no,se.durum,se.miktar,se.tarih,se.siparis_id,se.kaynak_uretim_emri_id,se.created_at,se.updated_at
     FROM crm_deal_teklifleri dt JOIN teklifler t ON t.id=dt.teklif_id
     JOIN sevk_emirleri se ON se.siparis_id=t.donusen_siparis_id
     WHERE dt.firsat_id=? ORDER BY se.created_at`, [dealId],
  );
  return { offers, orders, production, shipments };
}

export async function createDeal(body: DealCreate, userId: string | null) {
  const id = body.requestId ?? randomUUID();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (body.preventDuplicateOpen && body.musteriId) {
      const [[company]] = await connection.execute<Row[]>('SELECT id FROM musteriler WHERE id=? AND tur=? FOR UPDATE', [body.musteriId, 'musteri']);
      if (!company) throw Error('firma_bulunamadi');
      const [[duplicate]] = await connection.execute<Row[]>(`SELECT id, created_by FROM crm_deals
        WHERE musteri_id=? AND status IN ('open','on_hold') AND TRIM(title)=? ORDER BY created_at LIMIT 1 FOR UPDATE`,
        [body.musteriId, body.title]);
      if (duplicate) {
        if (body.requestId && duplicate.id === id && duplicate.created_by === userId) {
          await connection.commit();
          return getDeal(id);
        }
        throw Error('Bu firmada aynı başlıkla açık bir fırsat var.');
      }
    }
    const defaults = body.stageId && body.pipelineId ? null : await defaultPipeline(connection, body.pipelineId);
    const pipelineId = body.pipelineId ?? defaults!.pipeline_id;
    const stageId = body.stageId ?? defaults!.stage_id;
    const [stage] = await connection.execute<Row[]>('SELECT probability FROM crm_stages WHERE id=? AND pipeline_id=? AND archived_at IS NULL FOR UPDATE', [stageId, pipelineId]);
    if (!stage[0]) throw new Error('asama_pipeline_uyumsuz');
    if (body.productInterestId) {
      const [interests] = await connection.execute<Row[]>(
        'SELECT id FROM crm_company_product_interest WHERE id = ? AND customer_id = ?', [body.productInterestId, body.musteriId ?? null],
      );
      if (!interests.length) throw new Error('firma_urun_ilgisi_uyumsuz');
    }
    await connection.execute(
      `INSERT INTO crm_deals(id,pipeline_id,stage_id,musteri_id,talep_id,title,amount,currency,probability,expected_close_date,next_action,next_action_date,owner_user_id,source,created_by,company_product_interest_id)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id,pipelineId,stageId,body.musteriId??null,body.talepId??null,body.title,body.amount,body.currency,body.probability??stage[0].probability,body.expectedCloseDate??null,body.nextAction??null,body.nextActionDate??null,body.ownerUserId??userId,body.source??null,userId,body.productInterestId??null],
    );
    await recordStageUse(connection, stageId);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
  await emitAutomationEvent('deal_created','deal',id,userId,{},`deal_created:${id}`);
  return getDeal(id);
}

async function activeLossReason(connection: PoolConnection, reasonId: string) {
  const [[reason]] = await connection.execute<Row[]>('SELECT name FROM crm_loss_reasons WHERE id=? AND is_active=1', [reasonId]);
  if (!reason) throw Error('kaybetme_nedeni_gecersiz');
  return String(reason.name);
}

export async function updateDeal(id: string, body: DealPatch) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[deal]] = await connection.execute<Row[]>('SELECT * FROM crm_deals WHERE id=? FOR UPDATE', [id]);
    if (!deal) { await connection.rollback(); return null; }
    if (body.musteriId !== undefined && deal.company_product_interest_id && deal.musteri_id !== body.musteriId) {
      throw Error('firma_urun_ilgisi_uyumsuz');
    }
    const map: Record<string, unknown> = {
      title: body.title, musteri_id: body.musteriId, amount: body.amount, currency: body.currency, probability: body.probability,
      expected_close_date: body.expectedCloseDate, next_action: body.nextAction, next_action_date: body.nextActionDate,
      owner_user_id: body.ownerUserId, source: body.source,
    };
    if (body.lostReasonId !== undefined || body.lostDescription !== undefined) {
      if (deal.status !== 'lost') throw Error('Kaybetme bilgileri yalnız kaybedilmiş fırsatlarda düzenlenebilir.');
      if (body.lostReasonId && deal.lost_reason_id !== body.lostReasonId) {
        map.lost_reason = await activeLossReason(connection, body.lostReasonId);
        map.lost_reason_id = body.lostReasonId;
      }
      if (body.lostDescription !== undefined) map.lost_description = body.lostDescription || null;
    }
    if (body.closedDate !== undefined) {
      if (deal.status !== 'won' && deal.status !== 'lost') throw Error('Kapanış tarihi yalnız kapanmış fırsatlarda düzenlenebilir.');
      map.closed_at = body.closedDate;
    }
    const entries = Object.entries(map).filter(([, value]) => value !== undefined);
    if (entries.length) {
      await connection.execute(`UPDATE crm_deals SET ${entries.map(([key]) => `${key}=?`).join(',')} WHERE id=?`,
        [...entries.map(([, value]) => value), id]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
  return getDeal(id);
}

type ClosingActions = { closedDate?: string; lostDescription?: string | null; cancelTaskIds?: string[];
  followup?: { subject: string; date: string }; actor?: string | null; ownOnly?: boolean };

async function applyClosingActions(connection: PoolConnection, id: string, deal: Row, actions: ClosingActions) {
  const ids = [...new Set(actions.cancelTaskIds ?? [])];
  if (ids.length) {
    const [tasks] = await connection.query<Row[]>(`SELECT id, result, due_at, due_date_only, owner_user_id FROM crm_activities
      WHERE ref_type='firsat' AND ref_id=? AND type='task' AND done=0
        AND COALESCE(task_resolution,'') <> 'cancelled' AND id IN (?) ORDER BY id FOR UPDATE`, [id, ids]);
    if (tasks.length !== ids.length || tasks.some((task) => actions.ownOnly && task.owner_user_id !== actions.actor)) {
      throw Error('Açık görevler değişti veya yetkiniz dışında. Listeyi yenileyin.');
    }
    const reason = 'Fırsat kapanışında kullanıcı tarafından iptal edildi.';
    for (const task of tasks) {
      await connection.execute("UPDATE crm_activities SET task_resolution='cancelled', waiting_on_customer=0, result=? WHERE id=?", [reason, task.id]);
      await connection.execute(`INSERT INTO crm_task_outcomes
        (id, activity_id, actor_user_id, outcome, result, previous_result, previous_due_at, previous_due_date_only)
        VALUES (?,?,?,'cancelled',?,?,?,?)`, [randomUUID(), task.id, actions.actor ?? null, reason, task.result, task.due_at, task.due_date_only]);
    }
  }
  if (actions.followup) {
    if (!deal.musteri_id) throw Error('Firma takibi planlamak için fırsata firma bağlayın.');
    await connection.execute(`INSERT INTO crm_activities
      (id, ref_type, ref_id, type, subject, due_at, due_date_only, owner_user_id, created_by)
      VALUES (?,'musteri',?,'task',?,?,1,?,?)`, [randomUUID(), deal.musteri_id, actions.followup.subject,
      actions.followup.date, actions.ownOnly ? actions.actor ?? null : deal.owner_user_id ?? actions.actor ?? null, actions.actor ?? null]);
  }
}

export async function moveDeal(id: string, stageId: string, lostReasonId: string | undefined, nextActionDate?: string,
  expectedStageId?: string, closing: ClosingActions = {}) {
  const connection = await pool.getConnection();
  let original: Row | undefined;
  let moved = false;
  try {
    await connection.beginTransaction();
    const [[stage]] = await connection.execute<Row[]>(
      'SELECT pipeline_id,probability,is_won,is_lost,is_postponed FROM crm_stages WHERE id=? AND archived_at IS NULL FOR UPDATE', [stageId],
    );
    if (!stage) throw new Error('asama_bulunamadi');
    const [[deal]] = await connection.execute<Row[]>(
      'SELECT musteri_id,owner_user_id,stage_id,updated_at FROM crm_deals WHERE id=? FOR UPDATE', [id]);
    original = deal;
    if (deal && deal.stage_id !== stageId) {
      if (expectedStageId && expectedStageId !== deal.stage_id) throw new Error('firsat_asamasi_degisti');
      const won = Number(stage.is_won) === 1;
      const lost = Number(stage.is_lost) === 1;
      const postponed = Number(stage.is_postponed) === 1;
      if (lost && !lostReasonId) throw new Error('kaybetme_nedeni_gerekli');
      if (won && !deal.musteri_id) throw new Error('kazanilan_firsat_musterisi_gerekli');
      if (postponed && !nextActionDate) throw new Error('erteleme_takip_tarihi_gerekli');
      if (!won && !lost && (closing.closedDate || closing.cancelTaskIds?.length || closing.followup)) {
        throw Error('Kapanış bilgileri yalnız kazanılan veya kaybedilen aşamada kullanılabilir.');
      }
      const lostReason = lost ? await activeLossReason(connection, lostReasonId!) : null;
      const status = won ? 'won' : lost ? 'lost' : postponed ? 'on_hold' : 'open';
      await connection.execute(`UPDATE crm_deals SET pipeline_id=?,stage_id=?,probability=?,status=?,lost_reason=?,lost_reason_id=?,
        lost_description=?,closed_at=?,next_action_date=IF(?, ?, next_action_date) WHERE id=?`,
        [stage.pipeline_id, stageId, stage.probability, status, lostReason, lost ? lostReasonId : null,
          lost ? closing.lostDescription || null : null, won || lost ? closing.closedDate ?? new Date() : null,
          postponed ? 1 : 0, nextActionDate ?? null, id],
      );
      if (won || lost) await applyClosingActions(connection, id, deal, closing);
      await recordStageUse(connection, String(deal.stage_id), stageId);
      moved = true;
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
  if (!original) return null;
  if (moved) await emitAutomationEvent('stage_changed','deal',id,null,
    {fromStageId:original.stage_id,toStageId:stageId}, `stage_changed:${id}:${original.updated_at}:${stageId}`);
  return getDeal(id);
}

export async function deleteDeal(id: string) {
  const [result] = await pool.execute<ResultSetHeader>('DELETE FROM crm_deals WHERE id=?', [id]);
  return result.affectedRows > 0;
}

export async function convertTalepToDeal(talepId: string, body: TalepToDeal, userId: string | null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<Row[]>('SELECT * FROM teklif_talepleri WHERE id=? FOR UPDATE', [talepId]);
    const talep = rows[0]; if (!talep) throw new Error('talep_bulunamadi');
    const [links] = await connection.execute<Row[]>('SELECT donusen_firsat_id FROM crm_talep_detaylari WHERE talep_id=? FOR UPDATE', [talepId]);
    if (links[0]?.donusen_firsat_id) throw new Error('talep_zaten_firsata_donustu');
    let musteriId = body.musteriId;
    if (!musteriId && body.yeniMusteri) {
      musteriId = randomUUID();
      const kod = `MUS-${musteriId.replaceAll('-', '').slice(0, 12).toUpperCase()}`;
      await connection.execute('INSERT INTO musteriler(id,tur,musteri_durumu,kod,ad,ilgili_kisi,telefon,email,adres) VALUES(?,\'musteri\',\'aday\',?,?,?,?,?,?)', [musteriId,kod,body.yeniMusteri.ad,String(talep.ad??''),body.yeniMusteri.telefon??talep.telefon??null,body.yeniMusteri.email??talep.email??null,body.yeniMusteri.adres??null]);
    }
    if (!musteriId) throw new Error('musteri_gerekli');
    const defaults = await defaultPipeline(connection);
    const dealId = randomUUID();
    await connection.execute(
      `INSERT INTO crm_deals(id,pipeline_id,stage_id,musteri_id,talep_id,title,amount,currency,probability,owner_user_id,source,created_by)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [dealId,defaults.pipeline_id,defaults.stage_id,musteriId,talepId,body.title??talep.firma??talep.ad,body.amount,body.currency,defaults.probability,body.ownerUserId??talep.atanan_user_id??userId,'teklif_talebi',userId],
    );
    await recordStageUse(connection, defaults.stage_id);
    await connection.execute(
      `INSERT INTO crm_talep_detaylari(talep_id,source,channel,product_interest,owner_user_id,donusen_firsat_id,converted_at)
       VALUES(?,'web','form',?,?,?,CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE owner_user_id=VALUES(owner_user_id),donusen_firsat_id=VALUES(donusen_firsat_id),converted_at=CURRENT_TIMESTAMP`,
      [talepId,talep.secili_urunler??null,body.ownerUserId??talep.atanan_user_id??userId,dealId],
    );
    await connection.execute('UPDATE teklif_talepleri SET durum=\'musteriye_donustu\',musteri_id=? WHERE id=?', [musteriId,talepId]);
    await connection.commit(); return { talepId, musteriId, dealId };
  } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
}

export async function listDealProducts(dealId: string) {
  const [rows] = await pool.execute<Row[]>(
    `SELECT f.*,u.kod urun_kodu,u.ad urun_adi,u.birim
     FROM firsat_urunleri f JOIN urunler u ON u.id=f.urun_id WHERE f.firsat_id=? ORDER BY f.sira,f.created_at`, [dealId],
  );
  return rows;
}

async function recalcDealAmount(dealId: string) {
  await pool.execute(
    `UPDATE crm_deals d SET d.amount=(SELECT COALESCE(SUM(f.miktar*COALESCE(f.birim_fiyat,0)),0) FROM firsat_urunleri f WHERE f.firsat_id=d.id) WHERE d.id=?`, [dealId],
  );
}

export async function createDealProduct(dealId: string, body: { urunId:string;miktar:number;birimFiyat?:number|null;paraBirimi:string;aciklama?:string|null;sira:number }) {
  if (!await getDeal(dealId)) throw new Error('firsat_bulunamadi');
  const id=randomUUID();
  await pool.execute('INSERT INTO firsat_urunleri(id,firsat_id,urun_id,miktar,birim_fiyat,para_birimi,aciklama,sira) VALUES(?,?,?,?,?,?,?,?)', [id,dealId,body.urunId,body.miktar,body.birimFiyat??null,body.paraBirimi,body.aciklama??null,body.sira]);
  await recalcDealAmount(dealId); return (await listDealProducts(dealId)).find((x)=>x.id===id);
}

export async function updateDealProduct(dealId:string,id:string,body:Record<string,unknown>) {
  const map:Record<string,unknown>={urun_id:body.urunId,miktar:body.miktar,birim_fiyat:body.birimFiyat,para_birimi:body.paraBirimi,aciklama:body.aciklama,sira:body.sira};
  const entries=Object.entries(map).filter(([,v])=>v!==undefined);
  const [result]=await pool.execute<ResultSetHeader>(`UPDATE firsat_urunleri SET ${entries.map(([k])=>`${k}=?`).join(',')} WHERE id=? AND firsat_id=?`,[...entries.map(([,v])=>v),id,dealId]);
  if(!result.affectedRows)return null; await recalcDealAmount(dealId); return (await listDealProducts(dealId)).find((x)=>x.id===id)??null;
}

export async function deleteDealProduct(dealId:string,id:string) {
  const [result]=await pool.execute<ResultSetHeader>('DELETE FROM firsat_urunleri WHERE id=? AND firsat_id=?',[id,dealId]);
  if(result.affectedRows)await recalcDealAmount(dealId); return result.affectedRows>0;
}

export async function upsertDealNeed(dealId:string,body:{ihtiyacNotu?:string|null;teslimBeklentisi?:string|null}) {
  if (!await getDeal(dealId)) throw new Error('firsat_bulunamadi');
  await pool.execute(`INSERT INTO crm_deal_ihtiyaclari(firsat_id,ihtiyac_notu,teslim_beklentisi) VALUES(?,?,?)
    ON DUPLICATE KEY UPDATE ihtiyac_notu=VALUES(ihtiyac_notu),teslim_beklentisi=VALUES(teslim_beklentisi)`,[dealId,body.ihtiyacNotu??null,body.teslimBeklentisi??null]);
  const [rows]=await pool.execute<Row[]>('SELECT * FROM crm_deal_ihtiyaclari WHERE firsat_id=?',[dealId]); return rows[0];
}

export async function convertDealToOffer(dealId:string,body:{dil:string;kdvOrani:number},userId:string|null) {
  const defaults = await salesDefaults();
  const connection=await pool.getConnection();
  try{
    await connection.beginTransaction();
    const [deals]=await connection.execute<Row[]>('SELECT * FROM crm_deals WHERE id=? FOR UPDATE',[dealId]); const deal=deals[0];
    if(!deal)throw new Error('firsat_bulunamadi'); if(!deal.musteri_id)throw new Error('firsat_musterisi_gerekli');
    const [linked]=await connection.execute<Row[]>('SELECT teklif_id FROM crm_deal_teklifleri WHERE firsat_id=?',[dealId]);
    if(linked[0])throw new Error('firsat_zaten_teklife_donustu');
    const [items]=await connection.execute<Row[]>(`SELECT f.*,u.kod urun_kodu,u.ad urun_adi,u.birim
      FROM firsat_urunleri f JOIN urunler u ON u.id=f.urun_id WHERE f.firsat_id=? ORDER BY f.sira FOR UPDATE`,[dealId]);
    if(!items.length)throw new Error('firsat_urunu_gerekli');
    const year=new Date().getFullYear();
    await connection.execute('INSERT INTO teklif_no_sayaclari(yil,son_no) VALUES(?,LAST_INSERT_ID(?)) ON DUPLICATE KEY UPDATE son_no=LAST_INSERT_ID(GREATEST(son_no+1,?))',[year,defaults.nextNumber,defaults.nextNumber]);
    const [numbers]=await connection.execute<Row[]>('SELECT LAST_INSERT_ID() no'); const teklifNo=`${defaults.prefix}-${year}-${String(numbers[0].no).padStart(4,'0')}`;
    const teklifId=randomUUID(); const paraBirimi=String(deal.currency||items[0].para_birimi||'TRY');
    const araToplam=items.reduce((sum,x)=>sum+Number(x.miktar)*Number(x.birim_fiyat??0),0); const kdv=araToplam*body.kdvOrani/100;
    await connection.execute(`INSERT INTO teklifler(id,teklif_no,musteri_id,durum,dil,para_birimi,ara_toplam,kdv_orani,kdv_tutari,genel_toplam,aciklama,gecerlilik_tarihi,odeme_kosullari,teslim_kosullari,goruntuleme_token,goruntuleme_token_expires_at,created_by)
      VALUES(?,?,?,'taslak',?,?,?,?,?,?,?,?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 DAY),?)`,[teklifId,teklifNo,deal.musteri_id,body.dil,paraBirimi,araToplam,body.kdvOrani,kdv,araToplam+kdv,`CRM fırsatı: ${deal.title}`,defaults.validityDays ? new Date(Date.now() + defaults.validityDays * 86_400_000) : null,defaults.paymentTerms,deliveryTerms(defaults,body.dil),randomUUID(),userId]);
    for(const item of items)await connection.execute(`INSERT INTO teklif_kalemleri(id,teklif_id,urun_id,urun_kod,urun_ad,aciklama,birim,miktar,birim_fiyat,iskonto_orani,satir_toplam,sira)
      VALUES(?,?,?,?,?,?,?,?,?,0,?,?)`,[randomUUID(),teklifId,item.urun_id,item.urun_kodu,item.urun_adi,item.aciklama??item.urun_adi,item.birim??'adet',item.miktar,item.birim_fiyat??0,Number(item.miktar)*Number(item.birim_fiyat??0),item.sira]);
    await connection.execute('INSERT INTO crm_deal_teklifleri(firsat_id,teklif_id) VALUES(?,?)',[dealId,teklifId]);
    await connection.commit(); return {dealId,teklifId,teklifNo};
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
