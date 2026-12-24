import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {makeAdminPermissionGuard} from '@/common/middleware/permissions';
import {applyPackage,companySource,getBatch,listBatches,previewPackage,sourceLibrary} from './service';
import {writeCrmAudit} from '@/modules/crm/audit';
export async function registerCrmSource(app:FastifyInstance){
 const read=makeAdminPermissionGuard('admin.crm_pipeline');
 const actor=(req:FastifyRequest)=>(req.user as {sub:string}).sub;
 const admin=async(req:any,reply:any)=>{await read(req,reply);if(reply.sent)return reply;if(req.user.role!=='admin'&&!req.user.roles?.includes('admin'))return reply.code(403).send({error:{message:'forbidden'}});};
 const route=(fn:(req:any)=>Promise<unknown>)=>async(req:any,reply:any)=>{if(reply.sent)return reply;reply.header('Cache-Control','private, no-store');try{return await fn(req);}catch(e){return reply.code(e instanceof z.ZodError?400:409).send({error:{message:e instanceof Error?e.message:'İşlem yapılamadı.'}});}};
 app.post('/crm/kaynak-paketi/onizle',{preHandler:admin},route(async req=>{const b=z.object({assetId:z.string().guid()}).strict().parse(req.body);return previewPackage(b.assetId,actor(req));}));
 app.post('/crm/kaynak-paketi/:id/uygula',{preHandler:admin},route(async req=>{const {id}=z.object({id:z.string().guid()}).parse(req.params);const b=z.object({revision:z.string().length(64),confirm:z.literal(true)}).strict().parse(req.body);const result=await applyPackage(id,b.revision,actor(req));await writeCrmAudit({actorUserId:actor(req),action:'CRM_SOURCE_PACKAGE_APPLIED',resource:'source-package',resourceId:id,after:{status:result.status,archiveSha:result.archiveSha,result:result.result}});return result;}));
 app.get('/crm/kaynak-paketi',{preHandler:read},route(async()=>({items:await listBatches()})));
 app.get('/crm/kaynak-paketi/:id',{preHandler:read},route(async req=>getBatch(z.string().guid().parse(req.params.id))));
 app.get('/crm/sirketler/:id/kaynaklar',{preHandler:read},route(async req=>companySource(z.string().guid().parse(req.params.id))));
 app.get('/crm/kaynak-kitapligi',{preHandler:read},route(async req=>sourceLibrary(z.enum(['supplier','research_report']).optional().parse(req.query.kind))));
}
