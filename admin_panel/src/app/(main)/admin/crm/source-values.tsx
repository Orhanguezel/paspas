'use client';
import {Fragment} from 'react';
const labels:Record<string,string>={fit:'Uygunluk',fitReason:'Uygunluk gerekçesi',scale:'Firma büyüklüğü',scaleEvidence:'Büyüklük kanıtı',sourcing:'Tedarik yapısı',activity:'Faaliyet',reach:'Satış erişimi',salesSummary:'Satış özeti',reason:'Gerekçe',wait:'İşlem sırası',importStatus:'İthalat durumu',extraDetails:'Firma ayrıntıları',note:'Not',date:'Tarih',status:'Kaynak durumu',owner:'İşlem sırası',channel:'Kanal',operation:'İşlem',person:'Kişi',source:'Kaynak',ad:'Ad',görev:'Görev',eposta:'E-posta',telefon:'Telefon',wa:'WhatsApp',linkedin:'LinkedIn',observedAt:'Kontrol tarihi',dogrulama:'Doğrulama',notlar:'Notlar'};
const hidden=new Set(['id','contactId','activityId','dateMeaning','formulaPolicy','revision','excel_row']);
const sourceLinkLabels: Record<string, string> = {
 'Mağaza/profil linki': 'Mağaza/profili aç', 'Kanıt/örnek ilan linki': 'Örnek ilanı aç',
 'Paspas kategori linki': 'Paspas kategorisi', 'Kış ürünleri kategori linki': 'Kış ürünleri kategorisi',
 'Ürün linki': 'Ürünü aç', 'Kaynak bağlantısı': 'Kaynağı aç',
};
export function SourceValues({value,depth=0,compact=false,field}:{value:any;depth?:number;compact?:boolean;field?:string}){
 if(value==null||value==='')return null;
 if(typeof value!=='object'){
  const s=String(value);if(s.startsWith('='))return <span className="text-muted-foreground">Kaynak Excel’de formül; hesaplanmış fiyat değil.</span>;
  if(/^https?:\/\//i.test(s)&&!/[\s<>]/.test(s))return <a href={s} target="_blank" rel="noopener noreferrer" className="break-all underline">{compact ? sourceLinkLabels[field ?? ''] ?? 'Kaynağı aç' : s}</a>;
  return <span className={compact ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre-wrap break-words'}>{s}</span>;
 }
 if(depth>4)return <details><summary>Ayrıntı</summary><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-sm">{JSON.stringify(value,null,2)}</pre></details>;
 if(Array.isArray(value))return <div className="flex min-w-0 flex-col gap-2">{value.map((v,i)=><div key={i} className="min-w-0 border-b pb-2"><SourceValues value={v} depth={depth+1} compact={compact} field={field}/></div>)}</div>;
 const entries=Object.entries(value).filter(([k,v])=>!hidden.has(k)&&v!=null&&v!==''&&!(Array.isArray(v)&&!v.length));
 return <dl className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[minmax(100px,180px)_minmax(0,1fr)]">{entries.map(([k,v])=><Fragment key={k}><dt className={'break-words font-medium text-muted-foreground' + (compact ? '' : ' text-sm')}>{labels[k]||k}</dt><dd className={compact ? 'min-w-0' : 'min-w-0 text-sm'}><SourceValues value={v} depth={depth+1} compact={compact} field={k}/></dd></Fragment>)}</dl>;
}
