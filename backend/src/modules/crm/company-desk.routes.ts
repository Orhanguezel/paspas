import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { patchOf } from '../_shared/patch-schema';
import { companySupplierSchema, saveCompanySupplier } from './company-suppliers';
import { planCompanyContact } from './contact-plans';
import { planContactSchema } from './contact-plan.validation';
import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { addCompanyContact, addCompanyResearch, editCompanyContact, getCompanyDesk, saveCompanyWhatsapp, listCompanyResearch, saveCompanyProduct, saveCompanyProfile } from './company-desk.repository';
import { writeCrmAudit } from './audit';
import { snapshot } from '@/modules/crm-enrichment/repository';
import { crmFirmaAdaylari } from '@/modules/firma-bulma/ihracat-motoru';
import { customsFilters } from '@/modules/firma-bulma/crm-customs';
import { companyCustomsBatch, customsBatchSearch, customsCompanySearch, lastCompanyCustomsSearch } from './customs';
import { pool } from '@/db/client';
import { structuredCompanyFields, structuredCompanyState, writeStructuredCompany } from './structured-profile';

const idSchema = z.object({ id: z.string().guid() });
const profileSchema = z.object({
  buyerType: z.string().trim().max(100).nullable().optional(),
  companyNote: z.string().trim().max(5000).nullable().optional(),
  companySummary: z.string().trim().max(10000).nullable().optional(),
});
const linkedInUrl = z.string().url().max(500).refine((url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      /(^|\.)linkedin\.com$/i.test(parsed.hostname) && /^\/(in|pub)\//i.test(parsed.pathname);
  } catch { return false; }
}, 'Geçerli bir LinkedIn profil adresi girin.');
const contactSchema = z.object({
  name: z.string().trim().min(1).max(255),
  title: z.string().trim().max(160).nullable().optional(),
  email: z.string().email().max(255).nullable().optional(),
  phone: z.string().trim().max(64).nullable().optional(),
  linkedinUrl: linkedInUrl.nullable().optional(),
  note: z.string().trim().max(5000).nullable().optional(),
  whatsappEnabled: z.boolean().nullable().optional(),
  whatsappPhone: z.string().trim().max(32).nullable().optional(),
});
const contactParams = idSchema.extend({ contactId: z.string().guid() });
const whatsappSchema = z.object({ whatsappEnabled: z.boolean().nullable(), whatsappPhone: z.string().trim().max(32).nullable() });
function contactError(error: unknown, reply: FastifyReply) {
  if (error instanceof Error && error.message === 'gecersiz_whatsapp_numarasi') {
    return reply.code(422).send({ error: { message: error.message } });
  }
  throw error;
}
const researchSchema = z.object({ finding: z.string().trim().min(1).max(10000), informationType: z.enum(['research', 'customer_statement']), sourceUrl: z.string().url().max(1000).nullable().optional(), sourceLabel: z.string().trim().max(255).nullable().optional(), observedAt: z.string().date().nullable().optional(), verificationStatus: z.enum(['unverified', 'verified', 'disputed']).default('unverified') })
  .refine(v => v.informationType === 'customer_statement' || Boolean(v.sourceUrl || v.sourceLabel), 'Araştırma kaynağı gerekli');
const productSchema = z.object({ productGroup: z.enum(['PROMATS', 'MEFATECH', 'WOGEN']), interestStatus: z.enum(['unknown', 'possible', 'confirmed', 'not_interested']), currentSupplier: z.string().trim().max(255).nullable().optional(), blocker: z.string().trim().max(500).nullable().optional(), purchaseTiming: z.string().trim().max(255).nullable().optional(), evidenceNote: z.string().trim().max(5000).nullable().optional() });

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown, reply: FastifyReply): z.infer<T> | null {
  const p = schema.safeParse(body);
  if (!p.success) { reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: p.error.flatten() } }); return null; }
  return p.data;
}
function customerId(req: FastifyRequest, reply: FastifyReply) { const p = idSchema.safeParse(req.params); if (!p.success) { reply.code(400).send({error:{message:'gecersiz_firma_id'}}); return null; } return p.data.id; }
function actor(req: FastifyRequest) { return (req as {user?: {sub?: string}}).user?.sub ?? null; }
async function record(req: FastifyRequest, action: string, resource: string, result: Record<string, unknown>) {
  await writeCrmAudit({actorUserId:actor(req),action,resource,resourceId:String(result.id ?? result.customer_id),before:null,after:result}).catch(error=>req.log.warn({error},'crm_company_audit_failed'));
}
export async function registerCompanyDesk(app: FastifyInstance) {
  const guard = makeAdminPermissionGuard('admin.crm_pipeline');
  app.get('/crm/sirketler/:id/ticari-profil', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (!id) return;
    const { state, details, revision } = await structuredCompanyState(id);
    return { code: state.company.kod, name: state.company.ad, fields: details, revision };
  });
  app.put('/crm/sirketler/:id/ticari-profil', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    const input = parse(z.object({ revision: z.string().length(64), fields: structuredCompanyFields }).strict(), req.body, reply);
    if (!id || !input) return;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await writeStructuredCompany(connection, id, input.revision, input.fields);
      await connection.commit();
      await record(req, 'CRM_STRUCTURED_PROFILE_UPDATED', 'company-profile', { id, ...result });
      return reply.send(result);
    } catch (error) {
      await connection.rollback();
      return reply.code(409).send({ error: { message: error instanceof Error ? error.message : 'Firma alanları kaydedilemedi.' } });
    } finally { connection.release(); }
  });
  app.get('/crm/sirketler/:id/gumruk-son-sorgu', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (id) return reply.send(await lastCompanyCustomsSearch(id));
  });
  app.post('/crm/sirketler/:id/gumruk-sorgula', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (!id) return;
    const filters = parse(customsFilters, req.body ?? {}, reply);
    if (!filters) return;
    try { return await customsCompanySearch(actor(req), id, filters); }
    catch (error) {
      req.log.warn({ error }, 'crm_company_customs_search_failed');
      return reply.code(503).send({ error: { message: 'Gümrük sorgusu tamamlanamadı.' } });
    }
  });
  app.post('/crm/sirketler/gumruk-toplu-sorgula', { preHandler: guard }, async (req, reply) => {
    const body = parse(companyCustomsBatch, req.body, reply);
    if (body) return customsBatchSearch(actor(req), body.ids);
  });
  const supplierParams = idSchema.extend({ supplierId: z.string().guid().optional() });
  app.route({
    method: 'POST',
    url: '/crm/sirketler/:id/tedarikciler',
    preHandler: guard,
    handler: writeSupplier,
  });
  app.route({
    method: 'PUT',
    url: '/crm/sirketler/:id/tedarikciler/:supplierId',
    preHandler: guard,
    handler: writeSupplier,
  });
  async function writeSupplier(req: FastifyRequest, reply: FastifyReply) {
    const params = supplierParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: { message: 'gecersiz_tedarikci_id' } });
    const body = parse(companySupplierSchema, req.body, reply);
    if (!body) return;
    const { id, supplierId } = params.data;
    try {
      const { before, after } = await saveCompanySupplier(id, supplierId ?? null, body);
      await writeCrmAudit({
        actorUserId: actor(req), action: supplierId ? 'CRM_COMPANY_SUPPLIER_UPDATED' : 'CRM_COMPANY_SUPPLIER_CREATED',
        resource: 'company-supplier', resourceId: String(after.id), before, after,
      }).catch(error => req.log.warn({ error }, 'crm_company_audit_failed'));
      return reply.code(supplierId ? 200 : 201).send(after);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'firma_bulunamadi' || message === 'tedarikci_bulunamadi' || message === 'tedarikci_urun_zaten_kayitli') {
        return reply.code(message === 'tedarikci_urun_zaten_kayitli' ? 409 : 404).send({ error: { message } });
      }
      throw error;
    }
  }
  app.post('/crm/sirketler/:id/temas-planlari', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (!id) return;
    const body = parse(planContactSchema, req.body, reply);
    if (!body) return;
    try {
      const task = await planCompanyContact(id, actor(req), body);
      return reply.code(201).send(task);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'firma_bulunamadi' || message === 'firma_yetkilisi_uyumsuz') {
        return reply.code(message === 'firma_bulunamadi' ? 404 : 422).send({ error: { message } });
      }
      throw error;
    }
  });
  app.get('/crm/arastirmalar', { preHandler: guard }, async (req,reply) => { const p=z.object({q:z.string().trim().max(160).optional()}).safeParse(req.query); if(!p.success)return reply.code(400).send({error:{message:'gecersiz_sorgu_parametreleri'}}); return reply.send(await listCompanyResearch(p.data.q)); });
  app.get('/crm/sirketler/:id/masa', { preHandler: guard }, async (req, reply) => { const id=customerId(req,reply); if(!id)return; const data=await getCompanyDesk(id); return data?reply.send(data):reply.code(404).send({error:{message:'firma_bulunamadi'}}); });
  app.get('/crm/sirketler/:id/gtip-adaylari', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply); if (!id) return;
    const data = await getCompanyDesk(id);
    if (!data) return reply.code(404).send({ error: { message: 'firma_bulunamadi' } });
    const company = await snapshot(id);
    return reply.send(await crmFirmaAdaylari(String(data.company.ad), company.identity.country_code,
      [company.identity.legal_name, ...company.identity.aliases].filter((value): value is string => typeof value === 'string')));
  });
  app.put('/crm/sirketler/:id/profil', { preHandler: guard }, async (req,reply) => { const id=customerId(req,reply),body=parse(profileSchema,req.body,reply); if(!id||!body)return; const result=await saveCompanyProfile(id,body); if(!result)return reply.code(404).send({error:{message:'firma_bulunamadi'}}); await record(req,'CRM_COMPANY_PROFILE_UPDATED','company-profile',result); return reply.send(result); });
  app.post('/crm/sirketler/:id/kisiler', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (!id) return;
    const body = parse(contactSchema, req.body, reply);
    if (!body) return;
    try {
      const result = await addCompanyContact(id, body);
      if (!result) return reply.code(404).send({ error: { message: 'firma_bulunamadi' } });
      await record(req, 'CRM_CONTACT_CREATED', 'company-contacts', result);
      return reply.code(201).send(result);
    } catch (error) { return contactError(error, reply); }
  });
  app.patch('/crm/sirketler/:id/kisiler/:contactId', { preHandler: guard }, async (req, reply) => {
    const params = parse(contactParams, req.params, reply);
    if (!params) return;
    const body = parse(patchOf(contactSchema).refine((value) => Object.keys(value).length > 0), req.body, reply);
    if (!body) return;
    try {
      const result = await editCompanyContact(params.id, params.contactId, body);
      if (!result) return reply.code(404).send({ error: { message: 'yetkili_bulunamadi' } });
      await writeCrmAudit({ actorUserId: actor(req), action: 'CRM_CONTACT_UPDATED', resource: 'company-contacts',
        resourceId: params.contactId, before: result.before, after: result.after,
      }).catch((error) => req.log.warn({ error }, 'crm_company_audit_failed'));
      return reply.send(result.after);
    } catch (error) { return contactError(error, reply); }
  });
  app.put('/crm/sirketler/:id/whatsapp', { preHandler: guard }, async (req, reply) => {
    const id = customerId(req, reply);
    if (!id) return;
    const body = parse(whatsappSchema, req.body, reply);
    if (!body) return;
    try {
      const result = await saveCompanyWhatsapp(id, body.whatsappEnabled, body.whatsappPhone);
      if (!result) return reply.code(404).send({ error: { message: 'firma_bulunamadi' } });
      await record(req, 'CRM_COMPANY_WHATSAPP_UPDATED', 'company-profile', result);
      return reply.send(result);
    } catch (error) { return contactError(error, reply); }
  });
  app.post('/crm/sirketler/:id/arastirmalar', { preHandler: guard }, async (req,reply) => { const id=customerId(req,reply),body=parse(researchSchema,req.body,reply); if(!id||!body)return; const result=await addCompanyResearch(id,body); if(!result)return reply.code(404).send({error:{message:'firma_bulunamadi'}}); await record(req,'CRM_RESEARCH_CREATED','company-research',result); return reply.code(201).send(result); });
  app.put('/crm/sirketler/:id/urun-ilgisi', { preHandler: guard }, async (req,reply) => { const id=customerId(req,reply),body=parse(productSchema,req.body,reply); if(!id||!body)return; const result=await saveCompanyProduct(id,body); if(!result)return reply.code(404).send({error:{message:'firma_bulunamadi'}}); await record(req,'CRM_PRODUCT_INTEREST_UPDATED','company-product-interest',result); return reply.send(result); });
}
