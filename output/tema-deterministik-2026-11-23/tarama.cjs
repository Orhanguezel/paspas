const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const [root, dependencyRoot = root + '/admin_panel/package.json', out = __dirname] = process.argv.slice(2);
const requireApp = createRequire(dependencyRoot);
const ts = requireApp('typescript');
const postcss = requireApp('postcss');
const head = execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const names = execFileSync('git',['-C',root,'ls-files','-z','admin_panel/src','frontend/src','admin_panel/public','frontend/public'],{encoding:'utf8'}).split('\0').filter(Boolean);
const files = names.filter(f => /\.(tsx?|jsx?|css|scss|svg)$/.test(f) && !/(^|\/)(__tests__|node_modules)\/|\.(test|spec|stories)\./.test(f));
const manifest = new Set(files);
const sources = new Map(files.map(f => [f,fs.readFileSync(path.join(root,f),'utf8')]));
const findings = new Map(), edges = new Map(), errors = [];
const semantic = new Set('background foreground card card-foreground popover popover-foreground primary primary-foreground secondary secondary-foreground muted muted-foreground accent accent-foreground destructive destructive-foreground border input ring sidebar sidebar-foreground sidebar-primary sidebar-primary-foreground sidebar-accent sidebar-accent-foreground sidebar-border sidebar-ring'.split(' '));
const palette = /^(?:black|white|transparent|current|inherit|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?)$/;
const colorLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch|color)\(/i;
const themeRefs = /(?:\bvar\(--|(?:^|\[|:|\s)--(?:panel|theme|color|font)-)/;
const dimensions = /(?:^|[^\w-])-?(?:\d*\.)?\d+(?:px|rem|em|vh|vw|vmin|vmax|ch|%|ms|s)\b|(?:^|[^\w-])\d+(?:\.\d+)?%/i;
const visualProperty = /^(color|background(?:-.+)?|font(?:-.+)?|letter-spacing|line-height|text-(?:decoration.*|indent|shadow|transform)|border(?:-.+)?|outline(?:-.+)?|box-shadow|fill|stroke(?:-.+)?|opacity|filter|backdrop-filter|transition(?:-.+)?|animation(?:-.+)?|transform(?:-.+)?|translate|rotate|scale|scroll-behavior|accent-color|caret-color|mask(?:-.+)?|clip-path|offset(?:-.+)?)$/i;
const dimensionsProperty = /^(?:width|min-width|max-width|height|min-height|max-height|padding(?:-.+)?|margin(?:-.+)?|gap|(?:row|column)-gap|inset(?:-.+)?|top|right|left|bottom|z-index|grid-template-(?:columns|rows)|flex-basis)$/i;
const inline = /^(?:color|background(?:Color|Image|Size|Position)?|border(?:Radius|Width|Color|Style)?|outline(?:Width|Color)?|boxShadow|textShadow|font(?:Size|Weight|Family|Style)|letterSpacing|lineHeight|transition(?:Duration|Delay|TimingFunction)?|animation(?:Duration|Delay|TimingFunction)?|fill(?:Opacity)?|stroke(?:Width|Opacity|Dasharray)?|opacity|filter|backdropFilter|transform|translate|rotate|scale|staggerChildren|delayChildren|duration|delay|stiffness|damping|easing|ease|dotSize|radius|cornerRadius|axisColor|tickColor|areaColor|fontSize|innerRadius|outerRadius|barSize|barGap|strokeDasharray|themeColor)$/i;
const localDim = /^(?:width|height|minWidth|maxWidth|minHeight|maxHeight|padding|margin|gap|top|right|bottom|left|zIndex|size)$/;
const kind = (prop, val) => {
  const p = prop.toLowerCase();
  if (/font|letter|lineheight|line-height|text-indent|tracking|leading/.test(p)) return 'Tipografi';
  if (/animation|transition|duration|delay|stagger|damping|stiffness|eas(?:e|ing)|scroll-behavior|transform|^(?:rotate|translate|scale)$/.test(p)) return 'Hareket';
  if (/^(?:fill|stroke)|(?:bar.?size|axis|tick|corner|inner.?radius|outer.?radius)/.test(p)) return 'SVG / grafik';
  if (/shadow|filter|opacity|blur|glow/.test(p)) return 'Gölge / efekt';
  if (/radius|rounded|border|outline|ring/.test(p) && !colorLiteral.test(val)) return 'Kenar / köşe';
  if (/color|^bg|^from-|^via-|^to-|background|accent|caret/.test(p) || colorLiteral.test(val)) return 'Renk / yüzey';
  if (dimensionsProperty.test(p) || localDim.test(prop)) return 'Boyut / yoğunluk';
  return 'Görsel ayrıntı';
};
function owner(f) {
  if (/\/public\//.test(f)) return /\.(?:css|scss|js)$/.test(f) ? 'Statik varlık kütüphanesi' : 'Görsel varlık';
  if (/\/styles\/presets\/|\/lib\/preferences\/|\/scripts\/theme-boot|\/fonts\//.test(f) || /\/app\/globals\.css$/.test(f)) return 'Merkezi başlangıç';
  if (/\/app\/.+\/_(?:components|lib)\//.test(f)) return 'Sayfa bileşeni';
  if (/\/app\//.test(f)) return 'Rota / kabuk';
  return 'Paylaşılan kaynak';
}
function add(f,line,col,mechanism,category,value,policy) {
  if (!value?.trim()) return;
  const key = [f,line,col,mechanism,category,value,policy].join('\u0000');
  findings.set(key,{file:f,line,col,mechanism,category,value:value.trim(),policy,owner:owner(f)});
}
function candidates(s) {
  const re = /(?:[^\s"'\x60\[\]]|\[(?:[^\[\]]|\[[^\]]*\])*\])+/gu;
  return [...s.matchAll(re)].map(x=>({token:x[0],index:x.index}));
}
function baseUtility(raw) {
  let parts=raw.split(/:(?![^\[]*\])/);
  return parts.at(-1).replace(/^(?:[!*-])+|!$/g,'');
}
function utility(raw) {
  const token=baseUtility(raw);
  if (!token || /^(?:https?|mailto)\b/i.test(token)) return null;
  const arb=token.match(/^([a-z][\w-]*?)-\[(.*)\](?:\/(.*))?$/i);
  if (arb) {
    const [,head,body,opacity]=arb;
    if (!/^(?:bg|text|font|tracking|leading|indent|border(?:-\w+)?|rounded(?:-\w+)?|ring(?:-\w+)?|outline(?:-\w+)?|shadow|drop-shadow|fill|stroke|opacity|transition|animate|duration|delay|ease|translate(?:-[xy])?|rotate|scale(?:-[xy])?|w|h|size|min-w|max-w|min-h|max-h|gap(?:-[xy])?|[pm][xytrblse]?|grid-cols|grid-rows|basis|top|bottom|left|right|inset(?:-[xy])?|z|aspect|blur|backdrop-[\w-]+|from|via|to|decoration|accent|caret)$/.test(head)) return null;
    const local = !themeRefs.test(body) || /var\(--[^,]+,/.test(body) || opacity !== undefined;
    return [kind(head,body),local ? 'Aday sabit' : 'Tema / hesap bağı'];
  }
  const [main, alpha] = token.split('/');
  const pal = main.match(/^(bg|text|border(?:-[xytrblse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|decoration|accent|caret|placeholder|divide)-(.+)$/);
  if (pal) {
    const [,prefix,color] = pal;
    if (semantic.has(color) || /^(?:chart-[1-5]|logo-[\w-]+)$/.test(color)) return [kind(prefix,color)==='Görsel ayrıntı'?'Renk / yüzey':kind(prefix,color),alpha ? 'Aday sabit' : 'Tema / hesap bağı'];
    if (palette.test(color) && !['current','inherit'].includes(color)) return ['Renk / yüzey','Aday sabit'];
  }
  if (/^(?:text-(?:xs|sm|base|lg|xl|[2-9]xl)|font-(?:sans|serif|mono|thin|extralight|light|normal|medium|semibold|bold|extrabold|black)|(?:leading|tracking|indent)-[\w.-]+|antialiased|subpixel-antialiased|italic|not-italic|uppercase|lowercase|capitalize|tabular-nums)(?:\/.*)?$/.test(token))
    return ['Tipografi', /^font-(?:sans|mono)$/.test(token) ? 'Tema / hesap bağı' : 'Yerel ölçek seçimi'];
  if (/^(?:(?:animate|duration|delay|ease|transition|rotate|scale|translate|will-change|scroll-smooth)(?:-[\w.-]+)?|transition-all)$/.test(token)) return ['Hareket','Yerel ölçek seçimi'];
  if (/^(?:(?:rounded|border|divide|ring|outline)(?:-[\w.-]+)?)(?:\/.*)?$/.test(token)) return ['Kenar / köşe','Yerel ölçek seçimi'];
  if (/^(?:(?:shadow|drop-shadow|opacity|blur|backdrop-(?:blur|brightness|contrast)|brightness|contrast|grayscale|invert)(?:-[\w.-]+)?)$/.test(token)) return ['Gölge / efekt','Yerel ölçek seçimi'];
  if (/^(?:bg-(?:gradient|linear|radial|conic)(?:-[\w-]+)?|(?:stroke|fill)-\d+)$/.test(token)) return ['Renk / yüzey','Yerel ölçek seçimi'];
  if (/^(?:gap(?:-[xy])?|space-[xy]|[wh]|size|min-[wh]|max-[wh]|basis|[pm][xytrblse]?|inset(?:-[xy])?|top|bottom|left|right|start|end|z|aspect|grid-cols|grid-rows|col-span|row-span)-[\w./-]+$/.test(token)) return ['Boyut / yoğunluk','Ölçü veya yapı'];
  return null;
}
function publicAsset(f, ref) {
  const value=ref.split(/[?#]/)[0].replace(/^\/promats(?=\/)/,'');
  if (!/^\/(?:assets|userfiles|images|styles|css|js|logo|favicon)\//.test(value)) return null;
  const candidate=f.split('/')[0]+'/public'+value;
  return manifest.has(candidate) ? candidate : null;
}
function stripScssComments(input) {
  let quote='', block=false, out='';
  for(let i=0;i<input.length;i++){
    const c=input[i],n=input[i+1];
    if(block){out+=c;if(c==='*'&&n==='/'){out+=n;i++;block=false;}continue;}
    if(quote){out+=c;if(c==='\\'&&n){out+=n;i++;}else if(c===quote)quote='';continue;}
    if(c==='\''||c==='"'){quote=c;out+=c;continue;}
    if(c==='/'&&n==='*'){block=true;out+=c+n;i++;continue;}
    if(c==='/'&&n==='/'&&input[i-1]!==':'){
      let end=input.indexOf('\n',i);
      if(end===-1)end=input.length;
      out+=' '.repeat(end-i);i=end-1;continue;
    }
    out+=c;
  }
  return out;
}
function resolve(from, spec, css=false) {
  const asset=publicAsset(from,spec);
  if(asset)return asset;
  if (!(spec.startsWith('.')||spec.startsWith('@/')||spec.startsWith('~/'))) return null;
  const prefix=from.split('/')[0]+'/src/';
  const b = path.posix.normalize(spec.startsWith('.') ? path.posix.join(path.posix.dirname(from),spec) : prefix+spec.slice(2));
  for (const ext of ['', '.ts','.tsx','.js','.jsx','.css','.scss','.svg','/index.ts','/index.tsx','/index.js']) if (manifest.has(b+ext)) return b+ext;
  if (!/\.(?:json|png|jpg|webp|avif|woff2?|gif|mjs|d\.ts)$/.test(b)) errors.push({file:from,kind:'çözülemeyen yerel bağımlılık',value:spec});
  return null;
}
for (const [f, src] of sources) {
  const deps=new Set();
  edges.set(f,deps);
  if (f.endsWith('.svg')) {
    src.split('\n').forEach((line,index)=>{
      for (const m of line.matchAll(/\b(?:fill|stroke|stroke-width|stop-color|font-family|font-size|opacity)=["']([^"']+)["']/gi))
        if (!/^none$|^currentColor$|^url\(/i.test(m[1])) add(f,index+1,m.index+1,'SVG özniteliği','SVG / grafik',m[0],'Varlık içi stil');
    });
    continue;
  }
  if (/\.(css|scss)$/.test(f)) {
    try {
      const parsed=postcss.parse(f.endsWith('.scss') ? stripScssComments(src) : src,{from:f});
      parsed.walkAtRules('import',rule=>{
        const m=rule.params.match(/^["']([^"']+)["']/);
        const d=m&&resolve(f,m[1],true); if(d)deps.add(d);
      });
      parsed.walkAtRules(rule=>{
        if (/^(?:media|container|supports)$/.test(rule.name) && dimensions.test(rule.params))
          add(f,rule.source.start.line,rule.source.start.column,'CSS koşulu','Boyut / yoğunluk','@'+rule.name+' '+rule.params,'Ölçü veya yapı');
      });
      parsed.walkDecls(d=>{
        const p=d.prop,v=d.value;
        if (!(visualProperty.test(p)||dimensionsProperty.test(p)||p.startsWith('--'))) return;
        const variable=themeRefs.test(v), fallback=/var\(--[^,]+,/.test(v);
        const policy=p.startsWith('--') && owner(f)==='Merkezi başlangıç' && !variable ? 'Merkezi sabit'
          : variable && !fallback ? 'Tema / hesap bağı'
          : dimensionsProperty.test(p) ? 'Ölçü veya yapı' : 'Aday sabit';
        add(f,d.source.start.line,d.source.start.column,'CSS bildirimi',kind(p,v),p+': '+v,policy);
      });
    } catch (e) {
      if (!f.endsWith('.scss')) errors.push({file:f,kind:'CSS ayrıştırma',value:e.reason??e.message});
      else {
        errors.push({file:f,kind:'Sass sözcüksel tarama (kütüphane)',value:e.reason??e.message});
        stripScssComments(src).split('\n').forEach((line,index)=>{
          for(const match of line.matchAll(/(?:^|[;{])\s*([$-]?[a-z][\w-]*)\s*:\s*([^;{}]+)/gi)){
            const [,property,value]=match;
            if(visualProperty.test(property)||dimensionsProperty.test(property)||property.startsWith('$')){
              const policy=dimensionsProperty.test(property)?'Ölçü veya yapı':themeRefs.test(value)?'Tema / hesap bağı':'Aday sabit';
              add(f,index+1,(match.index??0)+1,'Sass kaynak değeri',kind(property,value),property+': '+value,policy);
            }
          }
          for(const match of line.matchAll(/@include\s+(?:transition|box-shadow|border-radius|font-size|gradient[^ (]*|animation)\([^;]+/gi))
            add(f,index+1,(match.index??0)+1,'Sass mixin kullanımı','Görsel ayrıntı',match[0],'Aday sabit');
        });
      }
    }
    continue;
  }
  const ast=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true,f.endsWith('x')?ts.ScriptKind.TSX:undefined);
  const at = (node,offset=0) => {const p=ast.getLineAndCharacterOfPosition(Math.min(src.length,node.getStart(ast)+offset));return [p.line+1,p.character+1];};
  const lineAdd=(n,mechanism,category,value,policy,offset=0)=>add(f,...at(n,offset),mechanism,category,value,policy);
  function classes(node,text,offset=0) {
    for(const {token,index} of candidates(text)) {
      const d=utility(token);
      if(d)lineAdd(node,'Sınıf',d[0],token,d[1],offset+index+1);
    }
  }
  function visualValue(node,property,init,mechanism) {
    if (!init) return;
    const value=init.getText(ast);
    const staticValue=ts.isStringLiteralLike(init)||ts.isNumericLiteral(init)||ts.isArrayLiteralExpression(init)||/^-?\d+(?:\.\d+)?$/.test(value)||/[#][\da-f]{3,8}\b|\b(?:rgba?|oklch)\(/i.test(value);
    if (staticValue || themeRefs.test(value)) lineAdd(node,mechanism,kind(property,value),property+' = '+value,themeRefs.test(value)&&! /var\(--[^,]+,/.test(value)?'Tema / hesap bağı':localDim.test(property)?'Ölçü veya yapı':'Aday sabit');
  }
  function visit(n) {
    if ((ts.isImportDeclaration(n)||ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && !(n.importClause?.isTypeOnly||n.isTypeOnly)) { const d=resolve(f,n.moduleSpecifier.text); if(d)deps.add(d); }
    if (ts.isCallExpression(n) && (n.expression.kind===ts.SyntaxKind.ImportKeyword||n.expression.getText(ast)==='require') && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {const d=resolve(f,n.arguments[0].text);if(d)deps.add(d);}
    if (ts.isJsxAttribute(n)) {
      const p=n.name.getText(ast), init=n.initializer;
      if ((inline.test(p)||localDim.test(p))&&init) visualValue(n,p,ts.isJsxExpression(init)?init.expression:init,'JSX özniteliği');
      if (p==='className'&&!init) errors.push({file:f,kind:'JSX sınıf ayrıştırma',value:String(at(n)[0])});
    }
    if (ts.isPropertyAssignment(n)) {
      const property=n.name.getText(ast).replace(/^["']|["']$/g,'');
      if (inline.test(property)||localDim.test(property)&&n.parent?.parent?.parent?.name?.getText(ast)==='style') visualValue(n,property,n.initializer,'JS / stil nesnesi');
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind===ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left) && inline.test(n.left.name.text)) visualValue(n,n.left.name.text,n.right,'JS / görsel atama');
    if (ts.isStringLiteralLike(n)||ts.isTemplateHead(n)||ts.isTemplateMiddle(n)||ts.isTemplateTail(n)) {
      const text=n.text;
      const asset=publicAsset(f,text); if(asset)deps.add(asset);
      if (/<[a-z][\s>]/i.test(text)) {
        for(const match of text.matchAll(/\bclass(?:Name)?=["']([^"']+)["']/g)) classes(n,match[1],match.index+match[0].indexOf(match[1]));
        for(const match of text.matchAll(/\bstyle=["']([^"']+)["']/g)) lineAdd(n,'Üretilen HTML / inline CSS','Görsel ayrıntı',match[1],'Çıktı stili',match.index);
      } else classes(n,text);
      if (/^\s*(?:#[\da-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|hwb)\([^\n]+\))\s*$/i.test(text)
        && !ts.isJsxAttribute(n.parent) && !(ts.isPropertyAssignment(n.parent)&&inline.test(n.parent.name.getText(ast))))
        lineAdd(n,'JS / renk değeri','Renk / yüzey',text,'Aday sabit',1);
    }
    ts.forEachChild(n,visit);
  }
  visit(ast);
  for(const d of ast.parseDiagnostics??[]) errors.push({file:f,kind:'TS ayrıştırma',value:ts.flattenDiagnosticMessageText(d.messageText,' ')});
}
const csv = (name,header,rows) => fs.writeFileSync(path.join(out,name),'\uFEFF'+[header,...rows].map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
const all=[...findings.values()].sort((a,b)=>a.file.localeCompare(b.file)||a.line-b.line||a.col-b.col||a.value.localeCompare(b.value));
const reportable=all.filter(x=>x.policy!=='Tema / hesap bağı');
const byFile=new Map();
for(const x of reportable){const a=byFile.get(x.file)??[];a.push(x);byFile.set(x.file,a);}
const routeRe=/^(admin_panel|frontend)\/src\/app\/(.+\/)?page\.(?:tsx?|jsx?)$/;
function walkGraph(entries) {
  const visited=new Set(), queue=entries;
  while(queue.length){const f=queue.pop();if(visited.has(f))continue;visited.add(f);for(const d of edges.get(f)??[])queue.push(d);}
  return visited;
}
const routes=files.filter(f=>routeRe.test(f)).map(f=>{
  const [_,app,dir='']=routeRe.exec(f);
  const segments=dir.split('/').filter(part=>part&&!/^\(.+\)$|^@/.test(part));
  const route='/'+segments.join('/');
  const shell=[];
  let dirName=path.posix.dirname(f);
  while(dirName.startsWith(app+'/src/app')){
    for(const n of ['layout','template','loading','error','not-found','default']) for(const ext of ['tsx','ts','jsx','js']){
      const candidate=dirName+'/'+n+'.'+ext;
      if(manifest.has(candidate))shell.push(candidate);
    }
    dirName=path.posix.dirname(dirName);
  }
  const linked=walkGraph([f,...shell]);
  const direct=byFile.get(f)??[], hits=[...linked].flatMap(x=>byFile.get(x)??[]).filter(x=>x.policy!=='Varlık içi stil');
  const hard = hits.filter(x=>['Aday sabit','Yerel ölçek seçimi'].includes(x.policy));
  return {app,route,file:f,param:segments.some(p=>p.includes('[')),direct:direct.length,hard:hard.length,shared:hard.filter(x=>x.file!==f).length,files:[...linked].sort(),findings:hits.length};
}).sort((a,b)=>a.app.localeCompare(b.app)||a.route.localeCompare(b.route));
const routeUses=new Map();
for(const r of routes)for(const f of r.files){const group=routeUses.get(f)??[];group.push(r.route);routeUses.set(f,group);}
const counts = (a,k) => Object.fromEntries(Object.entries(a.reduce((g,x)=>(g[x[k]]=(g[x[k]]??0)+1,g),{})).sort((x,y)=>y[1]-x[1]));
const stats={commit:head,files:files.length,filesByAppLayer:counts(files.map(f=>({layer:f.split('/').slice(0,2).join('/')})),'layer'),bindingsByLayer:counts(reportable.map(f=>({layer:f.file.split('/').slice(0,2).join('/')+' · '+f.policy})),'layer'),byApp:Object.fromEntries(['admin_panel','frontend'].map(app=>{
  const data=all.filter(x=>x.file.startsWith(app+'/')), r=routes.filter(x=>x.app===app), hard=data.filter(x=>['Aday sabit','Yerel ölçek seçimi'].includes(x.policy));
  return [app,{files:files.filter(f=>f.startsWith(app+'/')).length,routeCount:r.length,dynamic:r.filter(x=>x.param).length,routesWithHard:r.filter(x=>x.hard).length,byPolicy:counts(data,'policy'),hardByCategory:counts(hard,'category'),hardFiles:counts(hard,'file')}];
})),errors,detected:all.length,exported:reportable.length,routeCount:routes.length};
csv('sabit-stil-envanteri.csv',['Yüzey','Dosya','Satır','Sütun','Mekanizma','Kategori','Değer','Karar sınıfı','Dosya katmanı','Eriştiği rota sayısı','Rotalar'],
  reportable.map(x=>[x.file.split('/')[0],x.file,x.line,x.col,x.mechanism,x.category,x.value,x.policy,x.owner,routeUses.get(x.file)?.length??0,(routeUses.get(x.file)??[]).join(' | ')]));
csv('rota-kapsami.csv',['Yüzey','Rota','Giriş dosyası','Parametreli','Doğrudan bulgu','Sabit aday ve yerel ölçek','Ortak bağımlılıkta sabit aday ve yerel ölçek','İzlenen dosyalar','Tüm sınıflı bulgular'],routes.map(r=>[r.app,r.route,r.file,r.param?'Evet':'Hayır',r.direct,r.hard,r.shared,r.files.length,r.findings]));
csv('rota-bagimliliklari.csv',['Yüzey','Rota','Dosya','Giriş'],routes.flatMap(r=>r.files.map(f=>[r.app,r.route,f,f===r.file?'Evet':'Hayır'])));
fs.writeFileSync(path.join(out,'ozet.json'),JSON.stringify(stats,null,2)+'\n');
console.log(JSON.stringify({commit:head,files:files.length,detected:all.length,exported:reportable.length,routes:stats.routeCount,errors:errors.length,apps:Object.fromEntries(Object.entries(stats.byApp).map(([k,{hardFiles,...v}])=>[k,v]))},null,2));
