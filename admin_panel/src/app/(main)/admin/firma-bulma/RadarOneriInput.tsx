'use client';
import { Input as UiInput } from "./ui/Controls";

import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Package, Search } from './ui/icons';
import { useFirmaBulma } from './firma-bulma-api';

const ONERI_MIN = 3;
const BEKLEME_MS = 180;
type Secenek = { tur:'gtip'|'firma'; deger:string; baslik:string; alt:string };
const sayi = (deger:number) => deger.toLocaleString('tr-TR');

/** ERP ihracat motorunun üç karakterli HS/firma autocomplete sözleşmesi. */
export function RadarOneriInput({ value, onChange }: { value:string; onChange:(value:string)=>void }) {
  const firmaBulma = useFirmaBulma();
  const listId = useId();
  const [oneriler,setOneriler] = useState<Secenek[]>([]);
  const [acik,setAcik] = useState(false);
  const [yukleniyor,setYukleniyor] = useState(false);
  const [imlec,setImlec] = useState(-1);
  const kutuRef = useRef<HTMLDivElement|null>(null);
  const secilenRef = useRef('');

  useEffect(() => {
    const temiz=value.trim();
    if (temiz.length<ONERI_MIN || temiz===secilenRef.current) {
      setOneriler([]); setYukleniyor(false); return;
    }
    const controller=new AbortController();
    setOneriler([]); setImlec(-1); setYukleniyor(true);
    const zamanlayici=setTimeout(() => {
      firmaBulma.oneriler(temiz,controller.signal).then((yanit) => {
        const liste:Secenek[] = [
          ...(yanit.gtip??[]).filter((g)=>/^\d{6,12}$/.test(g.kod)).map((g)=>({
            tur:'gtip' as const,deger:g.kod,baslik:g.kod,
            alt:`${g.sektor||g.aciklama||'Sektör belirtilmemiş'} · ${sayi(g.kayit)} kayıt`,
          })),
          ...(yanit.firmalar??[]).map((firma)=>({
            tur:'firma' as const,deger:firma.ad,baslik:firma.ad,
            alt:`${firma.rol==='tedarikci'?'tedarikçi':'alıcı'} · ${sayi(firma.kayit)} kayıt${firma.ulke?` · ${firma.ulke}`:''}`,
          })),
        ];
        setOneriler(liste); setImlec(-1);
      }).catch((hata)=>{ if ((hata as Error).name!=='AbortError') setOneriler([]); })
        .finally(()=>{ if (!controller.signal.aborted) setYukleniyor(false); });
    },BEKLEME_MS);
    return () => { clearTimeout(zamanlayici); controller.abort(); };
  },[value]);

  useEffect(() => {
    if (!acik) return;
    const disarida=(event:MouseEvent)=>{if(kutuRef.current&&!kutuRef.current.contains(event.target as Node))setAcik(false);};
    document.addEventListener('mousedown',disarida);
    return()=>document.removeEventListener('mousedown',disarida);
  },[acik]);

  const sec=(secenek:Secenek)=>{secilenRef.current=secenek.deger;onChange(secenek.deger);setAcik(false);};
  const listeAcik=acik&&(yukleniyor||oneriler.length>0);

  return (
    <div ref={kutuRef} className="relative">
      <label className="sr-only" htmlFor="radar-query">HS Code veya firma adı</label>
      <div className="relative flex items-center">
        <UiInput
          id="radar-query"
          role="combobox"
          aria-expanded={listeAcik}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={imlec>=0?`${listId}-${imlec}`:undefined}
          autoComplete="off"
          value={value}
          onChange={(event)=>{secilenRef.current='';onChange(event.target.value);setAcik(true);}}
          onFocus={()=>setAcik(true)}
          onKeyDown={(event)=>{
            if(event.key==='Escape'){setAcik(false);return;}
            if(!listeAcik||!oneriler.length)return;
            if(event.key==='ArrowDown'){event.preventDefault();setImlec((i)=>(i+1)%oneriler.length);}
            else if(event.key==='ArrowUp'){event.preventDefault();setImlec((i)=>i<=0?oneriler.length-1:i-1);}
            else if(event.key==='Enter'&&imlec>=0){event.preventDefault();sec(oneriler[imlec]!);}
          }}
        placeholder="HS Code veya firma adı · örn. 391, üretici"
          className="h-14 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface px-4 pr-11 text-base font-bold outline-none focus:border-sunplex-action"
        />
        {yukleniyor?<Loader2 size={16} className="absolute right-4 animate-spin text-sunplex-muted-content" aria-hidden="true"/>:null}
      </div>
      {listeAcik?<ul id={listId} role="listbox" aria-label="HS Code ve firma önerileri" className="absolute left-0 right-0 top-full z-sunplex-popover mt-1 max-h-[300px] overflow-y-auto rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface py-1 shadow-2xl">
        {!oneriler.length&&yukleniyor?<li className="px-4 py-3 text-xs font-semibold text-sunplex-muted-content">Aranıyor…</li>:null}
        {oneriler.map((secenek,index)=><li key={`${secenek.tur}-${secenek.deger}`} id={`${listId}-${index}`} role="option" aria-selected={index===imlec} onMouseDown={(event)=>{event.preventDefault();sec(secenek);}} onMouseEnter={()=>setImlec(index)} className={`flex cursor-pointer items-center gap-2.5 px-4 py-3 ${index===imlec?'bg-sunplex-action-soft':''}`}><span className={`rounded-sunplex-control p-1.5 ${secenek.tur==='gtip'?'bg-sunplex-action-soft text-sunplex-action-ink':'bg-sunplex-muted text-sunplex-muted-content'}`}>{secenek.tur==='gtip'?<Package size={13}/>:<Search size={13}/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-sunplex-content">{secenek.baslik}</span><span className="block truncate text-[11px] font-semibold text-sunplex-muted-content">{secenek.alt}</span></span></li>)}
      </ul>:null}
    </div>
  );
}
