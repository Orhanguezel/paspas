import { panelColorValid } from './admin-theme-colors';
import extraDefinitions from './admin-theme-design-tokens.json';

export type DesignValue = number | string | boolean;
export type DesignGroup = 'typography' | 'icons' | 'geometry' | 'surfaces' | 'motion' | 'charts' | 'extensions';
export type DesignField = { key: string; group: DesignGroup; label: string; kind: 'number' | 'color' | 'shadow' | 'select' | 'boolean'; default: DesignValue; min?: number; max?: number; step?: number; unit?: string; options?: readonly string[]; css?: string; alias?:string; deprecated?:boolean; scale?: 'body' | 'icon' | 'layout' | 'motion'; };
export type PanelDesign = { version: 1; values: Record<string, DesignValue>; dark: Record<string, DesignValue> };
const families = ['theme','systemMono','inter','roboto','poppins','geist','geistMono','jakarta','nunito','gabriela','outfit','manrope','dmSans','greatVibes'] as const;
const num = (key: string, group: DesignGroup, label: string, value: number, min: number, max: number, unit = 'px', scale?: DesignField['scale']): DesignField => ({key,group,label,kind:'number',default:value,min,max,step:unit === 'em' ? .005 : unit === '' ? .05 : 1,unit,scale});
export const PANEL_DESIGN_FIELDS: readonly DesignField[] = [
  ...[['h1',24],['h2',18],['h3',16],['label',14],['button',14],['tableHead',12],['tableCell',12],['tooltip',12],['caption',11],['chart',11]].map(([k,n])=>num('type.'+k,'typography',String(k)+' yazı boyutu',Number(n),8,64,'px','body')),
  ...[['thin',100],['extralight',200],['light',300],['normal',400],['medium',500],['semibold',600],['bold',700],['extrabold',800],['black',900]].map(([k,n])=>({...num('weight.'+k,'typography',String(k)+' kalınlık',Number(n),100,900,''),step:50})),
  ...[['tighter',-.05],['tight',-.025],['normal',0],['wide',.025],['wider',.05],['widest',.1]].map(([k,n])=>num('tracking.'+k,'typography',String(k)+' harf aralığı',Number(n),-.2,.5,'em')),
  ...[['none',1],['tight',1.25],['snug',1.375],['normal',1.5],['relaxed',1.625],['loose',2]].map(([k,n])=>num('leading.'+k,'typography',String(k)+' satır aralığı',Number(n),1,3,'')),
  num('type.headingWeight','typography','Başlık kalınlığı',600,100,900,''),
  num('type.tableWeight','typography','Tablo başlığı kalınlığı',600,100,900,''),
  num('type.headingLine','typography','Başlık satır aralığı',1.3,1,2.5,''),
  num('type.headingTracking','typography','Başlık harf aralığı',-.015,-.2,.5,'em'),
  {key:'font.code',group:'typography',label:'Kod / kimlik yazı tipi',kind:'select',default:'systemMono',options:families},
  {key:'font.display',group:'typography',label:'Başlık yazı tipi',kind:'select',default:'theme',options:families},
  num('density.scale','geometry','Genel boşluk ölçeği',1,.75,1.5,''),
  num('geometry.scale','geometry','Özel ölçü ölçeği',1,.75,1.5,''),
  num('table.paddingX','geometry','Tablo yatay boşluğu',12,0,32),num('table.paddingY','geometry','Tablo düşey boşluğu',8,0,24),
  num('table.headHeight','geometry','Tablo başlık yüksekliği',36,28,96),
  num('control.radius','geometry','Kontrol köşesi',6,0,48),
  num('control.textareaMinHeight','geometry','Metin alanı asgari yüksekliği',64,32,320),
  num('shape.pill','geometry','Yuvarlak / hap köşesi',9999,0,10000),num('shape.avatar','geometry','Avatar köşesi',9999,0,10000),num('shape.dialog','geometry','Pencere köşesi',8,0,48),num('shape.sheet','geometry','Sağ panel köşesi',0,0,48),num('shape.popover','geometry','Açılır alan köşesi',8,0,48),
  num('sheet.width','geometry','Sağ panel genişliği',704,420,1200,'px','layout'),
  num('sheet.padding','geometry','Sağ panel iç boşluğu',20,8,48,'px','layout'),
  num('border.normal','geometry','Standart kenarlık',1,0,6),num('border.thick','geometry','Kalın kenarlık',2,0,8),num('border.focus','geometry','Odak çizgisi',3,1,8),
  num('icon.scale','icons','İkon genel ölçeği',1,.5,2,''),
  ...[8,10,12,14,15,16,18,20,21,22,24,26,28,32,36,40,48,52,56,64,80,96,128].map(n=>num('icon.s'+n,'icons','İkon ölçeği '+n,n,8,128,'px','icon')),
  {key:'surface.overlay',group:'surfaces',label:'Perde / overlay rengi',kind:'color',default:'#00000080'},
  {key:'surface.scrollbar',group:'surfaces',label:'Kaydırma çubuğu rengi',kind:'color',default:'#cbd5e1b8'},
  {key:'shadow.sidebar',group:'surfaces',label:'Yan menü gölgesi',kind:'shadow',default:'10px 0 34px rgb(15 23 42 / 0.025)'},
  {key:'shadow.overlay',group:'surfaces',label:'Açılır panel gölgesi',kind:'shadow',default:'0 10px 30px rgb(0 0 0 / .15)'},
  {key:'motion.enabled',group:'motion',label:'Hareket açık',kind:'boolean',default:true},
  ...[['Linear','linear'],['In','ease-in'],['Out','ease-out'],['InOut','ease-in-out']].map(([name,value])=>({key:'motion.easing'+name,group:'motion' as const,label:name+' geçiş eğrisi',kind:'select' as const,default:value,options:['ease','linear','ease-in','ease-out','ease-in-out']})),
  num('motion.scale','motion','Hareket süre ölçeği',1,0,3,''),
  {key:'motion.easing',group:'motion',label:'Geçiş eğrisi',kind:'select',default:'ease',options:['ease','linear','ease-in','ease-out','ease-in-out']},
  ...[['fast',150],['normal',200],['panel',500],['close',300],['hoverClose',220],['tooltip',0],['chart',400]].map(([k,n])=>num('motion.'+k,'motion',String(k)+' süresi',Number(n),0,3000,'ms','motion')),
  num('motion.caret','motion','Yazı imleci hareket süresi',1250,100,10000,'ms','motion'),num('surface.blur','surfaces','Cam yüzey bulanıklığı',8,0,32),
  num('motion.spinner','motion','Yükleniyor simgesi tur süresi',1000,100,10000,'ms','motion'),num('motion.pulse','motion','Nabız süresi',2000,100,10000,'ms','motion'),
  num('motion.floatRise','motion','Yüzen simge üst hareketi',-3,-32,0),num('motion.floatFall','motion','Yüzen simge alt hareketi',1,0,32),num('motion.floatTilt','motion','Yüzen simge ilk eğimi',-2,-45,45,'deg'),num('motion.floatTiltReturn','motion','Yüzen simge son eğimi',2,-45,45,'deg'),num('motion.entranceDistance','motion','Giriş hareket mesafesi',16,0,80),
  num('motion.entranceScale','motion','Giriş başlangıç ölçeği',.82,.1,1,''),
  {key:'motion.easingWelcome',group:'motion',label:'Karşılama geçiş eğrisi',kind:'select',default:'cubic-bezier(0.2, 0.8, 0.2, 1)',options:['cubic-bezier(0.2, 0.8, 0.2, 1)','ease','linear','ease-in','ease-out','ease-in-out']},
  {key:'motion.easingPulse',group:'motion',label:'Nabız geçiş eğrisi',kind:'select',default:'cubic-bezier(.4,0,.6,1)',options:['cubic-bezier(.4,0,.6,1)','ease','linear','ease-in','ease-out','ease-in-out']},
  num('motion.hoverDistance','motion','Menü hover hareketi',2,0,12),
  num('chart.stroke','charts','Grafik çizgi kalınlığı',2,.5,8),num('chart.radius','charts','Grafik köşesi',3,0,24),
  ...[1,2,3,4].map(n=>num('chart.mapOpacity'+n,'charts','Harita yoğunluk '+n,n*.2,0,1,'')),
  ...(extraDefinitions as DesignField[]),
];
export const PANEL_DESIGN_BY_KEY = Object.fromEntries(PANEL_DESIGN_FIELDS.map(f=>[f.key,f]));
export const emptyPanelDesign = (): PanelDesign => ({version:1,values:Object.fromEntries(PANEL_DESIGN_FIELDS.filter(f=>!f.alias).map(f=>[f.key,f.default])),dark:{}});
export function panelDesignValue(design: PanelDesign | undefined, key: string, mode: 'light'|'dark'='light'): DesignValue { return (mode==='dark'?design?.dark[key]:undefined) ?? design?.values[key] ?? PANEL_DESIGN_BY_KEY[key]?.default ?? ''; }
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function panelShadowValid(v:unknown):v is string {return typeof v==='string'&&v.length<400&&/^(?:none|[\d.\s,%#()\-/a-z]+)$/.test(v)&&!/url|var|expression|import|javascript/i.test(v);}
export function parsePanelDesign(raw: unknown): PanelDesign|null {
 if(!record(raw)||raw.version!==1||Object.keys(raw).some(k=>!['version','values','dark'].includes(k))||!record(raw.values)||!record(raw.dark))return null;
 for(const values of [raw.values,raw.dark])for(const [key,v]of Object.entries(values)){
  const f=PANEL_DESIGN_BY_KEY[key];if(!Object.hasOwn(PANEL_DESIGN_BY_KEY,key)||!f)return null;
  if(f.kind==='number'&&(typeof v!=='number'||!Number.isFinite(v)||v<f.min!||v>f.max!))return null;
  if(f.kind==='boolean'&&typeof v!=='boolean')return null;
  if(f.kind==='select'&&(typeof v!=='string'||!f.options?.includes(v)))return null;
  if(f.kind==='color'&&!panelColorValid(v))return null;
  if(f.kind==='shadow'&&!panelShadowValid(v))return null;
 }
 return JSON.parse(JSON.stringify({version:1,values:{...emptyPanelDesign().values,...raw.values},dark:raw.dark}));
}
export const PANEL_FONT_VARIABLES: Record<string,string>={inter:'--font-inter',roboto:'--font-roboto',poppins:'--font-poppins',geist:'--font-geist',geistMono:'--font-geist-mono',jakarta:'--font-jakarta',nunito:'--font-nunito',gabriela:'--font-gabriela',outfit:'--font-outfit',manrope:'--font-manrope',dmSans:'--font-dm-sans',greatVibes:'--font-great-vibes'};
export function compilePanelDesign(design:PanelDesign, mode:'light'|'dark', bodySize:number):Record<string,string>{
 const vars:Record<string,string>={};const scale={body:bodySize/16,icon:Number(panelDesignValue(design,'icon.scale',mode)),layout:Number(panelDesignValue(design,'geometry.scale',mode)),motion:Number(panelDesignValue(design,'motion.scale',mode))};
 for(const f of PANEL_DESIGN_FIELDS){const value=panelDesignValue(design,f.alias??f.key,mode);vars[f.css??'--panel-'+f.key.replaceAll('.','-')]=typeof value==='number'?String(Number((value*(f.scale?scale[f.scale]:1)).toFixed(5)))+(f.unit??''):String(value);}
 for(const role of ['code','display']){const value=String(panelDesignValue(design,'font.'+role,mode));vars['--panel-font-'+role]=value==='theme'?'var(--font-sans)':value==='systemMono'?"ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace":`var(${PANEL_FONT_VARIABLES[value]})`;}
 vars['--animate-spin']=`spin ${vars['--panel-motion-spinner']} ${vars['--panel-motion-easingLinear']} infinite`;
 vars['--animate-pulse']=`pulse ${vars['--panel-motion-pulse']} ${vars['--panel-motion-easingPulse']} infinite`;
 vars['--default-transition-duration']=vars['--panel-motion-fast'];
 vars['--default-transition-timing-function']=vars['--panel-motion-easing'];
 vars['--spacing']=Number(panelDesignValue(design,'density.scale',mode))*4+'px';
 for(const [name,size]of Object.entries({xs:12,sm:14,base:16,lg:18,xl:20,'2xl':24,'3xl':30,'4xl':36,'5xl':48,'6xl':60,'7xl':72,'8xl':96,'9xl':128}))vars['--text-'+name]=size*bodySize/16+'px';
 for(const k of ['thin','extralight','light','normal','medium','semibold','bold','extrabold','black'])vars['--font-weight-'+k]=String(panelDesignValue(design,'weight.'+k,mode));
 for(const k of ['tighter','tight','normal','wide','wider','widest'])vars['--tracking-'+k]=String(panelDesignValue(design,'tracking.'+k,mode))+'em';
 for(const k of ['none','tight','snug','normal','relaxed','loose'])vars['--leading-'+k]=String(panelDesignValue(design,'leading.'+k,mode));
 return vars;
}

export function panelIconSizes(design:PanelDesign,mode:'light'|'dark') {const sizes:Record<string,number>={};for(const f of PANEL_DESIGN_FIELDS)if(f.group==='icons'&&f.unit==='px'&&!f.alias)sizes[String(f.default)]=Number(panelDesignValue(design,f.key,mode))*Number(panelDesignValue(design,'icon.scale',mode));return sizes;}
