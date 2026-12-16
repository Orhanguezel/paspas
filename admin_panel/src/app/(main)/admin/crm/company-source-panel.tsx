'use client';
import {useState} from 'react';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {useCompanySourceQuery,type SourceItem} from '@/integrations/endpoints/admin/erp/crm_source.endpoints';
import {SourceValues} from './source-values';
const sections=[['company','Firma bilgileri'],['contact','Yetkililer'],['product_opportunity','Ürün fırsatları'],['research_product','Ürünler ve fiyatlar'],['sales_channel','Satış kanalları'],['supplier_relation','Tedarik bağlantıları'],['supplier','Tedarikçi kimlikleri'],['source','Kaynaklar'],['history','Geçmiş ve planlar']] as const;
const companyFields=['Yasal unvan','Kısa ad','Ülke kodu','Bölge','Adres','Firma genel bilgisi','Öncelik','İletişim durumu','İlgili ürün grupları','Web sitesi','companyEmail','companyPhone','fit','fitReason','scale','scaleEvidence','activity','reach','salesSummary','sourcing','reason','wait','importStatus','extraDetails','fieldEvidence'];
function renderValue(item:SourceItem){if(item.kind==='company'){
 const c=item.payload.data?.company;if(c)return Object.fromEntries(companyFields.filter(k=>c[k]!=null&&c[k]!=='').map(k=>[k,c[k]]));
 }return item.payload.values??item.payload;}
export default function CompanySourcePanel({id,mode}:{id:string;mode?:'research'}){
 const q=useCompanySourceQuery(id);const [tab,setTab]=useState(mode === 'research' ? 'research_product' : 'company');
 const visibleSections = mode === 'research' ? sections.filter(([kind]) => ['research_product','sales_channel','supplier_relation','supplier'].includes(kind)) : sections;
 if(q.isFetching)return <p>Kaynak kayıtları yükleniyor…</p>;
 if(q.isError)return <p role="alert">Kaynak kayıtları yüklenemedi. <Button variant="outline" onClick={()=>q.refetch()}>Yeniden dene</Button></p>;
 if(!q.currentData?.links.length)return null;
 const data=q.currentData;const items=(kind:string)=>data.items.filter(i=>kind==='history'?['event','plan'].includes(i.kind):i.kind===kind);
 return <Card className="min-w-0"><CardHeader><CardTitle>Kaynak araştırması</CardTitle><CardDescription>{data.links.map(l=>l.sourceRef).join(' · ')} · Aktarılan kaynak bilgileri ve geçmiş. Kaynak beyanı, doğrulanmış güncel bilgi olarak kabul edilmez.</CardDescription></CardHeader><CardContent className="min-w-0"><Tabs value={tab} onValueChange={setTab} className="min-w-0"><TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1">{visibleSections.map(([value,label])=><TabsTrigger key={value} value={value}>{label} ({items(value).length})</TabsTrigger>)}</TabsList>{visibleSections.map(([value,label])=><TabsContent key={value} value={value} className="min-w-0"><div className="flex min-w-0 flex-col gap-4">{items(value).length===0?<p className="text-muted-foreground">Bu bölümde kaynak kaydı yok.</p>:items(value).map(item=><article className="min-w-0 rounded-lg border p-4" key={item.id}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="break-words font-semibold">{item.label}</h3><Badge variant="outline">{item.sourceRef}{item.payload.excel_row?' · Excel satır '+item.payload.excel_row:''}</Badge></div><SourceValues value={renderValue(item)}/>{item.kind==='company'&&<details className="mt-4"><summary className="cursor-pointer text-sm">Özgün kaynak kaydının tüm alanları</summary><div className="mt-3"><SourceValues value={item.payload.data??item.payload.values}/></div></details>}</article>)}</div></TabsContent>)}</Tabs></CardContent></Card>;
}
