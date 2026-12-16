"use client";
import {useEffect,useMemo,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {useShipmentLineHistoryQuery} from '@/integrations/endpoints/admin/erp/sevkiyat_admin.endpoints';
import type {ShipmentHistoryGrouping,ShipmentLineHistory} from '@/integrations/shared/erp/shipment-orders.types';
import {formatShipmentNumber as num,shipmentUnit as unit} from './physical-shipment-form';
const stamp=(s:string|null,timeOnly=false)=>s?new Date(s).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',...(timeOnly?{}:{day:'2-digit',month:'2-digit',year:'numeric'}),hour:'2-digit',minute:'2-digit'}):'Tarih kaydı yok';
const day=(s:string)=>new Date(s+'T12:00:00+03:00').toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',year:'numeric',weekday:'long'});
export function ShipmentLineHistoryList({q,dateFrom,dateTo}:{q:string;dateFrom:string;dateTo:string}){
 const [group,setGroup]=useState<ShipmentHistoryGrouping>('tarih');const [offset,setOffset]=useState(0);
 useEffect(()=>setOffset(0),[q,dateFrom,dateTo]);
 const query=useShipmentLineHistoryQuery({q:q||undefined,dateFrom:dateFrom||undefined,dateTo:dateTo||undefined,group,offset,limit:50},{pollingInterval:15000,refetchOnFocus:true});
 const data=query.currentData;
 const sections=useMemo(()=>{
  const sections=new Map<string,{label:string;rows:ShipmentLineHistory[]}>();
  for(const row of data?.items??[]){const key=group==='yok'?'all':row.groupKey;let item=sections.get(key);if(!item){item={label:group==='tarih'?day(row.fizikselGun):group==='musteri'?row.musteriAd:group==='siparis'?row.siparisNo:'',rows:[]};sections.set(key,item);}item.rows.push(row);}
  return [...sections];
 },[data,group]);
 return <div className="space-y-5" aria-busy={query.isFetching}>
  <div className="flex flex-wrap items-end justify-between gap-3"><div className="w-full space-y-1 sm:w-60"><Label htmlFor="shipment-group">Gruplama</Label><select id="shipment-group" className="h-12 w-full rounded-lg border bg-background px-3 text-base" value={group} onChange={e=>{setGroup(e.target.value as ShipmentHistoryGrouping);setOffset(0);}}><option value="tarih">Tarih</option><option value="musteri">Müşteri</option><option value="siparis">Sipariş</option><option value="yok">Gruplamasız</option></select></div><p className="text-sm text-muted-foreground">{data?.total??0} gerçekleşmiş sevkiyat kalemi</p></div>
  {query.isError?<div role="alert">Sevkiyat geçmişi yüklenemedi. <Button variant="outline" onClick={()=>query.refetch()}>Yeniden dene</Button></div>:!data?<p>Yükleniyor…</p>:!data.items.length?<p className="rounded-xl border p-6">Bu filtreye uygun kayıt yok.</p>:sections.map(([key,section])=><section key={key} className="space-y-2">
   {section.label&&<h2 className="rounded-lg bg-muted/[var(--panel-appearance-color-opacity-f35864389)] px-4 py-3 text-lg font-semibold">{section.label}</h2>}
   <div className="divide-y rounded-xl border bg-card">{section.rows.map(h=><article key={h.id} data-shipment-line-id={h.id} className="min-w-0 space-y-3 p-4 sm:p-5">
    <div className="grid min-w-0 gap-3 sm:grid-cols-[8rem_1fr_1fr_auto]">
     <time dateTime={h.tarih??undefined} className="text-sm font-medium text-muted-foreground">{stamp(h.tarih,group==='tarih')}</time>
     <div className="min-w-0"><p className="break-words text-base font-semibold">{h.musteriAd}</p><p className="mt-1 break-words text-sm text-muted-foreground">{h.siparisNo}</p></div>
     <div className="min-w-0"><p className="break-words text-base font-medium">{h.urunAd}</p><p className="mt-1 text-sm text-muted-foreground">{h.urunKod}</p></div>
     <p className="whitespace-nowrap text-lg font-bold tabular-nums">{num(h.miktar)} {unit(h.birim)}{h.miktar<0&&<span className="block text-sm font-normal">Ters kayıt</span>}</p>
    </div>
    <details className="text-sm"><summary className="flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground">Sevk ayrıntısı</summary><div className="space-y-2 rounded-lg bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3"><p>Sevk no: <strong>{h.sevkNo}</strong></p><p>Fiziksel sevk: {stamp(h.tarih)}</p>{h.koli!==null?<p>{num(h.koli)} koli + {num(h.takim??0)} takım{h.koliCarpan!==null?` · Kayıtlı oran: 1 koli = ${num(h.koliCarpan)} ${unit(h.birim)}`:''}</p>:<p>Bu eski kayıtta koli/takım giriş ayrıntısı bulunmuyor. Kayıtlı birim: {unit(h.birim)}.</p>}{h.notlar&&<p className="whitespace-pre-wrap break-words">{h.notlar}</p>}</div></details>
   </article>)}</div>
  </section>)}
  {!!data?.total&&<div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{offset+1}–{Math.min(offset+50,data.total)} / {data.total} sevkiyat kalemi</p><div className="flex gap-2"><Button variant="outline" disabled={!offset||query.isFetching} onClick={()=>setOffset(v=>Math.max(0,v-50))}>Önceki</Button><Button variant="outline" disabled={offset+50>=data.total||query.isFetching} onClick={()=>setOffset(v=>v+50)}>Sonraki</Button></div></div>}
 </div>;
}
