import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import * as XLSX from 'xlsx';
export const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const allowed=new Set(['OKU_ONCE.md','Romanya_Alici_Arastirmasi_CRM.xlsx','company_index.csv','crm_records_snapshot.json','crm_research_snapshot.json','manifest.json','representative_records.json','romania_tables.json']);
// Bounded, flat ZIP reader: no extraction, code execution, symlinks, ZIP64 or encrypted files.
export function readArchive(buffer:Buffer){
 if(buffer.length>5*1024*1024)throw Error('Paket 5 MB sınırını aşıyor.');
 let e=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(buffer.readUInt32LE(i)===0x06054b50){e=i;break;}
 if(e<0)throw Error('Geçersiz ZIP.');
 const count=buffer.readUInt16LE(e+10);let at=buffer.readUInt32LE(e+16),total=0;const files=new Map<string,Buffer>();
 if(count!==8||buffer.readUInt16LE(e+4)!==0||buffer.readUInt16LE(e+6)!==0)throw Error('Paket dosya listesi geçersiz.');
 for(let i=0;i<count;i++){
  if(at+46>buffer.length||buffer.readUInt32LE(at)!==0x02014b50)throw Error('Geçersiz ZIP dizini.');
  const flags=buffer.readUInt16LE(at+8),method=buffer.readUInt16LE(at+10),size=buffer.readUInt32LE(at+24),compressed=buffer.readUInt32LE(at+20),nameLen=buffer.readUInt16LE(at+28),extra=buffer.readUInt16LE(at+30),comment=buffer.readUInt16LE(at+32),offset=buffer.readUInt32LE(at+42);
  const name=buffer.subarray(at+46,at+46+nameLen).toString('utf8');total+=size;
  if(!allowed.has(name)||files.has(name)||flags&1||total>30*1024*1024||size>10*1024*1024||((buffer.readUInt32LE(at+38)>>>16)&0xf000)===0xa000)throw Error('Güvensiz veya yinelenen ZIP girdisi.');
  if(offset+30>buffer.length||buffer.readUInt32LE(offset)!==0x04034b50)throw Error('Geçersiz ZIP girdisi.');
  const start=offset+30+buffer.readUInt16LE(offset+26)+buffer.readUInt16LE(offset+28);if(start+compressed>buffer.length)throw Error('Eksik ZIP girdisi.');
  const raw=buffer.subarray(start,start+compressed);const data=method===0?raw:method===8?inflateRawSync(raw,{maxOutputLength:10*1024*1024}):null;
  if(!data||data.length!==size)throw Error('ZIP sıkıştırması desteklenmiyor.');files.set(name,data);at+=46+nameLen+extra+comment;
 }
 const parse=(name:string)=>JSON.parse(files.get(name)!.toString('utf8'));
 const manifest=parse('manifest.json');
 if(!Array.isArray(manifest.files)||manifest.files.length!==7)throw Error('Manifest eksik.');
 const verified=new Set<string>();
 for(const f of manifest.files){const b=files.get(f.name);if(!b||f.name==='manifest.json'||verified.has(f.name)||b.length!==f.bytes||sha(b)!==f.sha256)throw Error('Kaynak dosya bütünlük kontrolü başarısız.');verified.add(f.name);}
 const crm=parse('crm_records_snapshot.json'),tables=parse('romania_tables.json');
 if(!Array.isArray(crm.records)||crm.records.length>1000||crm.records.some((r:any)=>r.isError||!r.recordRef||!r.data?.company))throw Error('CRM kaydı geçersiz.');
 if(new Set(crm.records.map((r:any)=>r.recordRef)).size!==crm.records.length)throw Error('Mükerrer kaynak referansı.');
 const workbook=XLSX.read(files.get('Romanya_Alici_Arastirmasi_CRM.xlsx')!,{type:'buffer',cellFormula:true,cellDates:false});
 for(const [name,t]of Object.entries(tables) as [string,any][]){
  if(!manifest.romania?.counts||t.records.length!==manifest.romania.counts[name]||!workbook.Sheets[name])throw Error('Excel tablosu/satır sayısı uyuşmuyor.');
  for(const r of t.records){const first=Object.values(r.values)[0];if(workbook.Sheets[name][`A${r.excel_row}`]?.v!==first)throw Error('Excel kaynak satırı uyuşmuyor.');}
 }
 return{manifest,crm,tables,research:parse('crm_research_snapshot.json'),archiveSha:sha(buffer)};
}
export type SourcePackage=ReturnType<typeof readArchive>;
