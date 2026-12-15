#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
(async()=>{
 const config=JSON.parse(fs.readFileSync('/root/.config/paspas/promats-desk.json','utf8'));
 const base='https://panel.avrasyaotomotiv.net/api';
 const [methodArg='GET',pathArg='/auth/user',...extra]=process.argv.slice(2);
 const threadIds=methodArg==='--thread-status'?[pathArg,...extra]:null;
 if(threadIds&&(threadIds.length>6||threadIds.some(id=>!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))){
  throw Error('Use --thread-status with one to six thread UUIDs');
 }
 const login=await fetch(base+'/auth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:config.email,password:config.password,grant_type:'password'})});
 const auth=await login.json();if(!login.ok)throw Error('Promats Desk login failed: HTTP '+login.status);
 if(auth.user?.id!==config.userId||auth.user?.full_name!=='Promats Desk'||Number(auth.user?.is_active)!==1||!auth.user?.roles?.includes('admin'))throw Error('Promats Desk identity/admin mismatch; refusing request');
 const cookieHeaders=login.headers.getSetCookie();
 const cookies=cookieHeaders.map(value=>{const pair=value.split(';')[0];const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),domain:'panel.avrasyaotomotiv.net',path:'/',httpOnly:!pair.startsWith('promats_auth='),secure:true,sameSite:'Lax'};});
 const cookie=cookies.map(c=>c.name+'='+c.value).join('; ');
 if(methodArg==='--browser-state'){
  if(!pathArg.startsWith('/tmp/')||extra.length)throw Error('Use --browser-state /tmp/unique-private-file.json');
  fs.writeFileSync(pathArg,JSON.stringify({cookies,origins:[{origin:'https://panel.avrasyaotomotiv.net',localStorage:[{name:'mh_access_token',value:auth.access_token}]}]}),{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({userId:auth.user.id,name:auth.user.full_name,stateFile:pathArg}));return;
 }
 try{
  if(threadIds){
   const rows=[];
   for(const id of new Set(threadIds)){
    const response=await fetch(base+'/admin/page-feedback/'+id,{
     headers:{Authorization:'Bearer '+auth.access_token},redirect:'error',signal:AbortSignal.timeout(3000)
    }).catch(()=>null);
    if(!response?.ok){await response?.body?.cancel();continue;}
    const row=await response.json().catch(()=>null);
    if(row?.id===id)rows.push({id,status:row.status,updated:row.updatedAt});
   }
   process.stdout.write(JSON.stringify(rows)+'\n');
   return;
  }
  let url,options;
  if(methodArg==='--upload'){
   const [bucket='page-feedback',folder='promats-desk']=extra;
   const mime=/\.csv$/i.test(pathArg)?'text/csv':/\.md$/i.test(pathArg)?'text/markdown':/\.png$/i.test(pathArg)?'image/png':'application/octet-stream';
   const form=new FormData();form.set('file',new Blob([fs.readFileSync(pathArg)],{type:mime}),pathArg.split('/').at(-1));form.set('bucket',bucket);form.set('folder',folder);
   url=base+'/admin/storage/assets';options={method:'POST',headers:{Authorization:'Bearer '+auth.access_token},body:form};
  }else{
   const method=methodArg.toUpperCase();if(!['GET','POST','PATCH','PUT','DELETE'].includes(method))throw Error('Unsupported method');
   const path=pathArg.replace(/^\/api\//,'/');if(!path.startsWith('/admin/')&&path!=='/auth/user')throw Error('Only this panel admin API and /auth/user are allowed');
   let body;if(!['GET','DELETE'].includes(method)){const raw=fs.readFileSync(0,'utf8').trim();body=raw?JSON.parse(raw):undefined;}
   if(body&&/\/page-feedback\/[^/]+\/comments(?:\?|$)/.test(path)){if(body.authorName&&body.authorName!=='Promats Desk')throw Error('Invalid comment author');body.authorName='Promats Desk';}
   url=base+path;options={method,headers:{Authorization:'Bearer '+auth.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})};
  }
  const res=await fetch(url,options);const text=await res.text();if(!res.ok)throw Error('Promats Desk request HTTP '+res.status+': '+text.slice(0,1000));process.stdout.write(text+'\n');
 }finally{await fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+auth.access_token,Cookie:cookie}}).catch(()=>{});}
})().catch(error=>{console.error(error.message);process.exit(1)});
