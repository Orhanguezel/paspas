import type { FastifyReply, FastifyRequest, RouteHandler } from 'fastify';
import { createDeal, deleteDeal, getDeal, listDeals, listPipelines, moveDeal, updateDeal, convertTalepToDeal, listDealProducts, createDealProduct, updateDealProduct, deleteDealProduct, upsertDealNeed, convertDealToOffer } from './repository';
import { dealCreateSchema, dealListSchema, dealMoveSchema, dealPatchSchema, talepToDealSchema, dealProductSchema, dealProductPatchSchema, dealNeedSchema, dealToOfferSchema } from './validation';
import { activityCreateSchema, activityListSchema, activityPatchSchema } from './validation';
import { createActivity, deleteActivity, getActivity, listActivities, timeline, updateActivity } from './activities.repository';
import { cancelReminder, createReminder, createStaleStageReminders, listReminders, processDueReminders } from './reminders.repository';
import { reminderCreateSchema, reminderListSchema } from './validation';
import { createCommunication, listCommunications } from './communications.repository';
import { communicationCreateSchema, communicationListSchema } from './validation';
import { createLossReason, deleteLossReason, listLossReasons, updateLossReason } from './loss-reasons.repository';
import { lossReasonCreateSchema, lossReasonPatchSchema } from './validation';
import { createAutomationRule, emitAutomationEvent, listAutomationRules, setAutomationRuleActive } from './automation.repository';
import { automationEmitSchema, automationRuleCreateSchema } from './validation';
import { crmDashboard } from './dashboard.repository';import { dashboardQuerySchema } from './validation';
import { crmReports } from './reports.repository';import { reportQuerySchema } from './validation';
import { createSavedView, deleteSavedView, listSavedViews, updateSavedView } from './saved-views.repository';import { savedViewCreateSchema, savedViewListSchema, savedViewPatchSchema } from './validation';
import { writeCrmAudit } from './audit';
import { crmScope } from './scope';
import { stageNameSchema, taskOutcomeSchema } from './validation';
import { taskContactPlan } from './contact-plans';
import { recordTaskOutcome, taskOutcomes } from './task-outcomes.repository';
import { addCrmStage, crmStage, renameCrmStage } from './stages.repository';

function userId(req: FastifyRequest) { return ((req as { user?: { sub?: string } }).user?.sub) ?? null; }
async function audit(req:FastifyRequest,action:string,resource:string,resourceId:string,before:unknown,after:unknown){await writeCrmAudit({actorUserId:userId(req),action,resource,resourceId,before,after}).catch(error=>req.log.warn({error},'crm_domain_audit_failed'));}
function error(reply: FastifyReply, err: unknown) {
  const message = err instanceof Error ? err.message : 'sunucu_hatasi';
  const status: Record<string, number> = { asama_adi_kullanimda:409, bagli_temas_degistirilemez:409, gercek_temas_gerekli:422, gerceklesme_tarihi_gerekli:422, gecersiz_temas_plani:422, temas_tarihi_gelecekte:422, firma_yetkilisi_uyumsuz:422, gorev_zaten_tamamlandi:409, gorev_istegi_cakismasi:409, forbidden:403, aktivite_bulunamadi:404, pipeline_bulunamadi:404, firsat_asamasi_degisti:409, firma_urun_ilgisi_uyumsuz:400, erteleme_takip_tarihi_gerekli:400, kaybetme_nedeni_gecersiz:400, kazanilan_firsat_musterisi_gerekli:400, kaybetme_nedeni_kullanimda:409, hatirlatma_kaynagi_bulunamadi:404, gecersiz_hatirlatma_kaynagi:400, talep_bulunamadi:404, firsat_bulunamadi:404, aktivite_kaynagi_bulunamadi:404, asama_bulunamadi:404, gecersiz_aktivite_kaynagi:400, musteri_gerekli:400, firsat_musterisi_gerekli:400, firsat_urunu_gerekli:400, asama_pipeline_uyumsuz:400, kaybetme_nedeni_gerekli:400, varsayilan_pipeline_bulunamadi:409, talep_zaten_firsata_donustu:409, firsat_zaten_teklife_donustu:409 };
  return reply.code(status[message] ?? 500).send({ error: { message } });
}
export const pipelines: RouteHandler = async (_req, reply) => reply.send(await listPipelines());
function stageError(reply: FastifyReply, err: unknown) {
  if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'ER_DUP_ENTRY') {
    return error(reply, new Error('asama_adi_kullanimda'));
  }
  return error(reply, err);
}
export const stageCreate: RouteHandler = async (req, reply) => {
  const body = stageNameSchema.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: { message: 'asama_adi_gecersiz' } });
  try {
    const row = await addCrmStage((req.params as { pipelineId: string }).pipelineId, body.data.name);
    if (row) await audit(req, 'CRM_STAGE_CREATED', 'stages', String(row.id), null, row);
    return reply.code(201).send(row);
  } catch (err) { return stageError(reply, err); }
};
export const stageRename: RouteHandler = async (req, reply) => {
  const body = stageNameSchema.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: { message: 'asama_adi_gecersiz' } });
  const { id } = req.params as { id: string };
  try {
    const before = await crmStage(id);
    if (!before) return reply.code(404).send({ error: { message: 'asama_bulunamadi' } });
    const row = await renameCrmStage(id, body.data.name);
    if (row) await audit(req, 'CRM_STAGE_RENAMED', 'stages', id, before, row);
    return reply.send(row);
  } catch (err) { return stageError(reply, err); }
};
export const deals: RouteHandler = async (req, reply) => { const p=dealListSchema.safeParse(req.query); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const s=crmScope(req),query=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined};const r=await listDeals(query);reply.header('x-total-count',String(r.total));return r.items; };
export const dealGet: RouteHandler = async (req, reply) => { const r=await getDeal((req.params as {id:string}).id); return r?reply.send(r):reply.code(404).send({error:{message:'firsat_bulunamadi'}}); };
export const dealCreate: RouteHandler = async (req, reply) => { const p=dealCreateSchema.safeParse(req.body); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}}); try{const s=crmScope(req),body=s.isTeam?p.data:{...p.data,ownerUserId:s.userId};const r=await createDeal(body,userId(req));await audit(req,'CRM_DEAL_CREATED','deals',String(r?.id),null,r);return reply.code(201).send(r);}catch(e){return error(reply,e);} };
export const dealUpdate: RouteHandler = async (req, reply) => { const p=dealPatchSchema.safeParse(req.body); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}}); try{const s=crmScope(req),body=s.isTeam?p.data:{...p.data,ownerUserId:s.userId},id=(req.params as{id:string}).id,before=await getDeal(id),r=await updateDeal(id,body);if(r)await audit(req,'CRM_DEAL_UPDATED','deals',id,before,r);return r?reply.send(r):reply.code(404).send({error:{message:'firsat_bulunamadi'}});}catch(e){return error(reply,e);} };
export const dealMove: RouteHandler = async (req, reply) => { const p=dealMoveSchema.safeParse(req.body); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}}); try{const id=(req.params as{id:string}).id,before=await getDeal(id),r=await moveDeal(id,p.data.stageId,p.data.lostReasonId,p.data.nextActionDate,p.data.expectedStageId,{...p.data,actor:userId(req),ownOnly:!crmScope(req).isTeam});if(r && before?.stage_id !== r.stage_id)await audit(req,'CRM_DEAL_STAGE_CHANGED','deals',id,before,r);return r?reply.send(r):reply.code(404).send({error:{message:'firsat_bulunamadi'}});}catch(e){return error(reply,e);} };
export const dealDelete: RouteHandler = async (req, reply) => (await deleteDeal((req.params as {id:string}).id))?reply.code(204).send():reply.code(404).send({error:{message:'firsat_bulunamadi'}});
export const talepConvert: RouteHandler = async (req, reply) => { const p=talepToDealSchema.safeParse(req.body); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}}); try{const s=crmScope(req),body=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined},id=(req.params as{id:string}).id,r=await convertTalepToDeal(id,body,userId(req));await audit(req,'CRM_LEAD_CONVERTED','leads',id,null,r);return reply.code(201).send(r);}catch(e){return error(reply,e);} };
export const products: RouteHandler=async(req,reply)=>reply.send(await listDealProducts((req.params as {id:string}).id));
export const productCreate:RouteHandler=async(req,reply)=>{const p=dealProductSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{const dealId=(req.params as{id:string}).id,r=await createDealProduct(dealId,p.data);if(r)await audit(req,'CRM_DEAL_PRODUCT_CREATED','deal-products',String(r.id),null,r);return reply.code(201).send(r);}catch(e){return error(reply,e);}};
export const productUpdate:RouteHandler=async(req,reply)=>{const p=dealProductPatchSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});const {id,productId}=req.params as {id:string;productId:string},before=(await listDealProducts(id)).find(x=>x.id===productId),r=await updateDealProduct(id,productId,p.data);if(r)await audit(req,'CRM_DEAL_PRODUCT_UPDATED','deal-products',productId,before,r);return r?reply.send(r):reply.code(404).send({error:{message:'firsat_urunu_bulunamadi'}});};
export const productDelete:RouteHandler=async(req,reply)=>{const {id,productId}=req.params as {id:string;productId:string},before=(await listDealProducts(id)).find(x=>x.id===productId),ok=await deleteDealProduct(id,productId);if(ok)await audit(req,'CRM_DEAL_PRODUCT_DELETED','deal-products',productId,before,null);return ok?reply.code(204).send():reply.code(404).send({error:{message:'firsat_urunu_bulunamadi'}});};
export const needUpdate:RouteHandler=async(req,reply)=>{const p=dealNeedSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{return reply.send(await upsertDealNeed((req.params as {id:string}).id,p.data));}catch(e){return error(reply,e);}};
export const dealToOffer:RouteHandler=async(req,reply)=>{const p=dealToOfferSchema.safeParse(req.body??{});if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{const dealId=(req.params as{id:string}).id,r=await convertDealToOffer(dealId,p.data,userId(req));await audit(req,'CRM_OFFER_CREATED','offers',r.teklifId,null,r);return reply.code(201).send(r);}catch(e){return error(reply,e);}};
export const activities:RouteHandler=async(req,reply)=>{const p=activityListSchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const s=crmScope(req),query=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined};const r=await listActivities(query);reply.header('x-total-count',String(r.total));if(r.viewCounts)reply.header('x-task-counts',JSON.stringify(r.viewCounts));return reply.send(r.items);};
export const activityGet:RouteHandler=async(req,reply)=>{const r=await getActivity((req.params as{id:string}).id);return r?reply.send(r):reply.code(404).send({error:{message:'aktivite_bulunamadi'}});};
export const activityCreate:RouteHandler=async(req,reply)=>{const p=activityCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{const s=crmScope(req),body=s.isTeam?p.data:{...p.data,ownerUserId:s.userId};return reply.code(201).send(await createActivity(body,userId(req)));}catch(e){return error(reply,e);}};
export const activityUpdate:RouteHandler=async(req,reply)=>{const p=activityPatchSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{const s=crmScope(req),body=s.isTeam?p.data:{...p.data,ownerUserId:s.userId},r=await updateActivity((req.params as{id:string}).id,body);return r?reply.send(r):reply.code(404).send({error:{message:'aktivite_bulunamadi'}});}catch(e){return error(reply,e);}};
export const getTaskContactPlan: RouteHandler = async (req, reply) => {
  return reply.send(await taskContactPlan((req.params as {id:string}).id));
};
export const taskOutcomeList: RouteHandler = async (req, reply) => {
  const { id } = req.params as { id: string };
  return reply.send(await taskOutcomes(id));
};
export const taskOutcomeCreate: RouteHandler = async (req, reply) => {
  const body = taskOutcomeSchema.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: { message: 'gecersiz_gorev_sonucu' } });
  const { id } = req.params as { id: string };
  try {
    await recordTaskOutcome(id, userId(req), body.data, !crmScope(req).isTeam);
    return reply.code(204).send();
  } catch (err) { return error(reply, err); }
};
export const activityDelete: RouteHandler = async (req, reply) => {
  try {
    return await deleteActivity((req.params as {id:string}).id)
      ? reply.code(204).send() : reply.code(404).send({error:{message:'aktivite_bulunamadi'}});
  } catch (err) { return error(reply, err); }
};
export const activityTimeline:RouteHandler=async(req,reply)=>{const{refType,refId}=req.params as{refType:string;refId:string};try{return reply.send(await timeline(refType,refId));}catch(e){return error(reply,e);}};
export const reminders:RouteHandler=async(req,reply)=>{const p=reminderListSchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});const r=await listReminders(uid,p.data);reply.header('x-total-count',String(r.total));return reply.send(r.items);};
export const reminderCreate:RouteHandler=async(req,reply)=>{const p=reminderCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});try{return reply.code(201).send(await createReminder(uid,p.data));}catch(e){return error(reply,e);}};
export const reminderCancel:RouteHandler=async(req,reply)=>{const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});return(await cancelReminder((req.params as{id:string}).id,uid))?reply.code(204).send():reply.code(404).send({error:{message:'hatirlatma_bulunamadi'}});};
export const remindersProcess:RouteHandler=async(req,reply)=>{const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});const generated=await createStaleStageReminders();return reply.send({generated,...await processDueReminders(uid)});};
export const remindersGenerate:RouteHandler=async(_req,reply)=>reply.send(await createStaleStageReminders());
export const communications:RouteHandler=async(req,reply)=>{const p=communicationListSchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const s=crmScope(req),query=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined};const r=await listCommunications(query);reply.header('x-total-count',String(r.total));return reply.send(r.items);};
export const communicationCreate:RouteHandler=async(req,reply)=>{const p=communicationCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{return reply.code(201).send(await createCommunication(p.data,userId(req)));}catch(e){return error(reply,e);}};
export const lossReasons:RouteHandler=async(req,reply)=>reply.send(await listLossReasons(['true','1'].includes(String((req.query as{includeInactive?:string}).includeInactive??''))));
export const lossReasonCreate:RouteHandler=async(req,reply)=>{const p=lossReasonCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{return reply.code(201).send(await createLossReason(p.data));}catch(e){return error(reply,e);}};
export const lossReasonUpdate:RouteHandler=async(req,reply)=>{const p=lossReasonPatchSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});try{const r=await updateLossReason((req.params as{id:string}).id,p.data);return r?reply.send(r):reply.code(404).send({error:{message:'kaybetme_nedeni_bulunamadi'}});}catch(e){return error(reply,e);}};
export const lossReasonDelete:RouteHandler=async(req,reply)=>{try{return(await deleteLossReason((req.params as{id:string}).id))?reply.code(204).send():reply.code(404).send({error:{message:'kaybetme_nedeni_bulunamadi'}});}catch(e){return error(reply,e);}};
export const automationRules:RouteHandler=async(_req,reply)=>reply.send(await listAutomationRules());
export const automationRuleCreate:RouteHandler=async(req,reply)=>{const p=automationRuleCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});return reply.code(201).send({id:await createAutomationRule(p.data)});};
export const automationRuleActive:RouteHandler=async(req,reply)=>{const active=(req.body as{isActive?:unknown})?.isActive;if(typeof active!=='boolean')return reply.code(400).send({error:{message:'gecersiz_istek_govdesi'}});return(await setAutomationRuleActive((req.params as{id:string}).id,active))?reply.code(204).send():reply.code(404).send({error:{message:'otomasyon_kurali_bulunamadi'}});};
export const automationEmit:RouteHandler=async(req,reply)=>{const p=automationEmitSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});return reply.send(await emitAutomationEvent(p.data.triggerType,p.data.entityType,p.data.entityId,userId(req),p.data.payload,p.data.eventKey));};
export const dashboard:RouteHandler=async(req,reply)=>{const p=dashboardQuerySchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const s=crmScope(req),query=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined};return reply.send(await crmDashboard(query));};
export const reports:RouteHandler=async(req,reply)=>{const p=reportQuerySchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const s=crmScope(req),query=s.isTeam?p.data:{...p.data,ownerUserId:s.userId??undefined};return reply.send(await crmReports(query));};
export const savedViews:RouteHandler=async(req,reply)=>{const p=savedViewListSchema.safeParse(req.query);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri',issues:p.error.flatten()}});const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});return reply.send(await listSavedViews(uid,p.data.viewType));};
export const savedViewCreate:RouteHandler=async(req,reply)=>{const p=savedViewCreateSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});try{return reply.code(201).send(await createSavedView(uid,p.data));}catch(e){if((e as{code?:string}).code==='ER_DUP_ENTRY')return reply.code(409).send({error:{message:'gorunum_adi_zaten_var'}});throw e;}};
export const savedViewUpdate:RouteHandler=async(req,reply)=>{const p=savedViewPatchSchema.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'gecersiz_istek_govdesi',issues:p.error.flatten()}});const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});try{const r=await updateSavedView((req.params as{id:string}).id,uid,p.data);return r?reply.send(r):reply.code(404).send({error:{message:'gorunum_bulunamadi'}});}catch(e){if((e as{code?:string}).code==='ER_DUP_ENTRY')return reply.code(409).send({error:{message:'gorunum_adi_zaten_var'}});throw e;}};
export const savedViewDelete:RouteHandler=async(req,reply)=>{const uid=userId(req);if(!uid)return reply.code(401).send({error:{message:'yetkisiz'}});return(await deleteSavedView((req.params as{id:string}).id,uid))?reply.code(204).send():reply.code(404).send({error:{message:'gorunum_bulunamadi'}});};
