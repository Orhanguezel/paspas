import {baseApi} from '@/integrations/baseApi';
export type SourceItem={id:string;customerId?:string|null;batchId?:string;sourceSystem?:string;sourceRef:string;kind:string;label:string;payload:any};
export type SourceBatch={id:string;status:string;revision:string;archiveSha:string;summary:{companies:number;existing:number;newCompanies:number;needsReview:number;unidentified:number;crmRecords:number;excel:Record<string,number>;completeExport:boolean};companies:Array<{key:string;name:string;sourceRef:string;action:string;customerId:string|null;reason:string;nameDifference?:{current:string;source:string}|null}>;result?:{createdCompanies:number;linkedCompanies:number;contacts:number;research:number;items:number;activities:number}|null};
const root='/admin/crm';
export const sourceApi=baseApi.enhanceEndpoints({addTagTypes:['CrmCompanyDesk']}).injectEndpoints({endpoints:b=>({
 sourceBatches:b.query<{items:SourceBatch[]},void>({query:()=>root+'/kaynak-paketi',providesTags:[{type:'Musteriler',id:'SOURCE'}]}),
 previewSource:b.mutation<SourceBatch,{assetId:string}>({query:body=>({url:root+'/kaynak-paketi/onizle',method:'POST',body}),invalidatesTags:[{type:'Musteriler',id:'SOURCE'}]}),
 applySource:b.mutation<SourceBatch,{id:string;revision:string;confirm:true}>({query:({id,...body})=>({url:root+'/kaynak-paketi/'+id+'/uygula',method:'POST',body}),invalidatesTags:[{type:'Musteriler',id:'LIST'},{type:'Musteriler',id:'SOURCE'},{type:'CrmCompanyDesk',id:'RESEARCH_LIST'}]}),
 companySource:b.query<{links:Array<{sourceRef:string;sourceSystem:string;batchId:string}>;items:SourceItem[]},string>({query:id=>root+'/sirketler/'+id+'/kaynaklar',providesTags:[{type:'Musteriler',id:'SOURCE'}]}),
 sourceLibrary:b.query<{counts:Array<{kind:string;count:number}>;items:SourceItem[]},void>({query:()=>root+'/kaynak-kitapligi',providesTags:[{type:'Musteriler',id:'SOURCE'}]}),
}),overrideExisting:false});
export const{useSourceBatchesQuery,usePreviewSourceMutation,useApplySourceMutation,useCompanySourceQuery,useSourceLibraryQuery}=sourceApi;
