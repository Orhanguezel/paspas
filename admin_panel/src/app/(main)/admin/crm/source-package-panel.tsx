'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectGroup,SelectItem} from '@/components/ui/select';
import {useListAssetsAdminQuery} from '@/integrations/endpoints/admin/storage_admin.endpoints';
import {Field,FieldLabel} from '@/components/ui/field';
import {toast} from 'sonner';
import {useSourceBatchesQuery,usePreviewSourceMutation,useApplySourceMutation,useSourceLibraryQuery,type SourceBatch} from '@/integrations/endpoints/admin/erp/crm_source.endpoints';
import {SourceValues} from './source-values';
function errorText(e:any){return e?.data?.error?.message||'İşlem tamamlanamadı.';}
export default function SourcePackagePanel({canImport}:{canImport:boolean}){
 const query=useSourceBatchesQuery();const [open,setOpen]=useState(false);const [assetId,setAssetId]=useState('');const [preview,setPreview]=useState<SourceBatch|null>(null);const [previewSource,previewState]=usePreviewSourceMutation();const [applySource,applyState]=useApplySourceMutation();
 const library=useSourceLibraryQuery(undefined,{skip:!open});
 const media=useListAssetsAdminQuery({mime:'application/zip',limit:50},{skip:!open||!canImport});
 const last=query.currentData?.items[0];
 async function prepare(){try{setPreview(await previewSource({assetId}).unwrap());}catch(e){toast.error(errorText(e));}}
 async function apply(){if(!preview)return;try{const result=await applySource({id:preview.id,revision:preview.revision,confirm:true}).unwrap();setPreview(result);toast.success('Kaynak paketi aktarıldı.');}catch(e){toast.error(errorText(e));}}
 return <div className="min-w-0 space-y-3">
  <Button variant="outline" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
    {open ? 'Aktarım geçmişini kapat' : 'Aktarım geçmişi ve kaynak kitaplığı'}
  </Button>
  {open&&<div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4">
  {query.isError && <p role="alert">Kaynak paketleri yüklenemedi.</p>}
  {last?.status === 'applied' && <p className="text-sm text-muted-foreground">Son paket aktarıldı. {last.summary.crmRecords ?? 0} CRM kaydı, {last.summary.excel?.['Firmalar'] ?? 0} Excel firması.</p>}
  {canImport&&<><Field><FieldLabel htmlFor="source-asset">Kaynak ZIP dosyası</FieldLabel><Select value={assetId} onValueChange={setAssetId}><SelectTrigger id="source-asset"><SelectValue placeholder="Medyalar’dan ZIP dosyası seçin"/></SelectTrigger><SelectContent><SelectGroup>{media.data?.items.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectGroup></SelectContent></Select></Field><div><Button variant="outline" onClick={prepare} disabled={!assetId||previewState.isLoading}>Aktarım önizlemesi</Button></div></>}{preview&&<div className="flex flex-col gap-3 rounded-lg border p-4"><p>{preview.summary.existing} mevcut firma · {preview.summary.newCompanies} yeni aday · {preview.summary.needsReview} eşleşme kontrolü · {preview.summary.unidentified} kimliği eksik kaynak kaydı</p><p className="text-sm text-muted-foreground">Mevcut değerler ve ticari veriler değiştirilmez. Aynı kaynak paketi ikinci kez aktarılmaz. Firma adı olmayan kayıtlar araştırma kitaplığında korunur. Tam CRM exportu: {preview.summary.completeExport?'doğrulanmış':'doğrulanmamış'}.</p><details><summary>Firma eşleştirmelerini incele</summary><div className="flex max-h-96 flex-col gap-2 overflow-auto">{preview.companies.map(c=><p key={c.key} className="text-sm">{c.sourceRef} · {c.name} · {c.reason}{c.nameDifference?' · Mevcut ad korunacak: '+c.nameDifference.current:''}</p>)}</div></details>{preview.status!=='applied'&&<Button onClick={apply} disabled={!!preview.summary.needsReview||applyState.isLoading}>Önizlemeyi onayla ve aktar</Button>}{preview.status==='applied'&&<p>Aktarım tamamlandı.</p>}</div>}{last&&<p className="text-sm">Araştırma kayıtları: {Object.entries(last.summary.excel ?? {}).map(([k,v])=>`${k}: ${v}`).join(' · ')}</p>}{library.isError?<p role="alert">Araştırma kitaplığı yüklenemedi.</p>:<details><summary>Ortak araştırma ve tedarikçi kayıtları ({library.data?.items.length??0})</summary><div className="flex min-w-0 flex-col gap-3 pt-3">{library.data?.items.map(i=><details key={i.id} className="min-w-0 rounded-lg border p-3"><summary className="cursor-pointer break-words">{i.label} · {i.sourceRef}</summary><div className="pt-3"><SourceValues value={i.payload.values??i.payload}/></div></details>)}</div></details>}</div>}</div>;
}
