// admin_panel içinde bun --no-env-file scripts/test-panel-entry.mjs
// Gerçek sayfalar, erişim denetimi ve API istemcisi. Gezinme ve ağ yanıtları tarayıcıda yalıtılır.
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';


const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { baseApi } from '@/integrations/baseApi';
import AdminAuthGate from '@/app/(main)/admin/_components/admin-auth-gate';
import Office from '@/app/(main)/admin/(admin)/ajan-ofisi/page';
import Desk from '@/app/(main)/admin/(admin)/yazilim-gorevleri/page';
const store = configureStore({ reducer: { [baseApi.reducerPath]:baseApi.reducer }, middleware: get => get().concat(baseApi.middleware) });
const Page = location.pathname.endsWith('ajan-ofisi') ? Office : Desk;
createRoot(document.getElementById('root')).render(<React.StrictMode><Provider store={store}><AdminAuthGate><Page /></AdminAuthGate></Provider></React.StrictMode>);`;

const navigation = `
import { useMemo, useSyncExternalStore } from 'react';
const router = {replace(url) { location.replace(url); }};
export const useRouter = () => router;
export const usePathname = () => location.pathname;
for (const key of ['replaceState','pushState']) {
  const original = history[key].bind(history);
  history[key] = (...args) => { original(...args); window.dispatchEvent(new Event('locationchange')); };
}
function subscribe(f) {
  addEventListener('popstate',f);
  addEventListener('locationchange',f);
  return () => { removeEventListener('popstate',f); removeEventListener('locationchange',f); };
}
export function useSearchParams() {
  const query = useSyncExternalStore(subscribe, () => location.search);
  return useMemo(() => new URLSearchParams(query), [query]);
}`;

const mocks = {
  'next/navigation': navigation,
  'next/link': 'export default props => <a {...props}/>;',
  'next/image': 'export default () => null;',
  '@/integrations/hooks': ['users/auth_public','admin/page_feedback','admin/storage_admin']
    .map(name => "export * from '@/integrations/endpoints/"+name+".endpoints';").join('\n'),
};
const result = await Bun.build({
  entrypoints:['qa:pages'], target:'browser',format:'iife',
  define: { 'process.env.NODE_ENV': '"development"', 'process.env.NEXT_PUBLIC_API_BASE': '"/api"', 'process.env':'{}' },
  plugins: [{ name:'page', setup(b) {
    b.onResolve({filter:/^qa:pages$/},()=>({path:'pages',namespace:'qa'}));
    b.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:entry,loader:'tsx'}));
    b.onResolve({filter: /^(?:next\/(?:navigation|link|image)|@\/integrations\/hooks)$/}, args => ({path:args.path,namespace:'test'}));
    b.onLoad({filter:/.*/,namespace:'test'}, args => ({contents:mocks[args.path],loader:'tsx'}));
  } }],
});
const bundle = await result.outputs.find(file=>file.path.endsWith('.js')).text();
const from = resolve('src/app/globals.css');
const { css } = await postcss([tailwind()]).process(await readFile(from,'utf8'),{from});
const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH, headless: true});
const origin='https://panel.example.test';
const office='/admin/ajan-ofisi', desk='/admin/yazilim-gorevleri';
const id='193d1a67-7277-4e56-a366-b2a3efb36c05';
const note={id,sourceApp:'paspas',pagePath:'/admin/test',subject:'Örnek iş',status:'open',priority:'normal',comments:[],updatedAt:'2026-01-01T10:00:00Z'};

try {
for (const width of [390,1366]) {
  const page=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror', error => errors.push(error.message));
  let role='admin', allowed=true, configured=true, sessionStatus=200, panelUrl=origin+office, detailAllowed=true;
  const calls=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url()), path=url.pathname;
    if(url.origin!==origin) return route.abort();
    if(path==='/') return route.fulfill({contentType:'text/html; charset=utf-8',body:'<a href="'+office+'">Ofis</a><a href="'+desk+'">Görevler</a>'});
    if(path===office || path===desk) return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/local.css"><div id="root"></div><script src="/local.js"></script>'});
    if(path==='/local.css') return route.fulfill({contentType:'text/css',body:css});
    if(path==='/local.js') return route.fulfill({contentType:'text/javascript',body:bundle});
    if(path==='/admin/operator') return route.fulfill({contentType:'text/html; charset=utf-8',body:'Yetkisiz'});
    calls.push(path);
    if(path==='/paspas-lola') return route.fulfill({contentType:'text/html; charset=utf-8',body:'Ofis hazır'});
    if(path==='/api/auth/token/refresh')return route.fulfill({json:{}});
    if(path==='/api/auth/status')return route.fulfill({json:{authenticated:true,user:{id:'qa',role,roles:[role]}}});
    if(path==='/api/admin/ajan-ofisi/status')return route.fulfill({json:{allowed,configured,panelUrl}});
    if(path==='/api/admin/ajan-ofisi/session')return route.fulfill({status:sessionStatus,json:{ready:sessionStatus===200}});
    if(path==='/api/admin/page-feedback')return route.fulfill({json:{items:[note],total:1}});
    if(path==='/api/admin/page-feedback/'+id)return route.fulfill({status:detailAllowed?200:403,json:detailAllowed?note:{}});
    if(path.startsWith('/api/admin/page-feedback/'))return route.fulfill({json:{items:[]}});
    return route.abort();
  });
  const sessionCount=()=>calls.filter(path=>path.endsWith('/session')).length;
  const frame=page.locator('iframe');
  await page.goto(origin);
  const activate = locator => width < 600 ? locator.tap() : locator.click();
  await activate(page.getByText('Ofis'));
  await expect(frame).toHaveAttribute('src','/paspas-lola');
  await expect(page.frameLocator('iframe').getByText('Ofis hazır')).toBeVisible();
  expect(sessionCount()).toBe(1);
  await page.reload();
  await expect(frame).toHaveAttribute('src','/paspas-lola');
  expect(sessionCount()).toBe(2);
  await page.getByRole('button',{name:'Sandbox'}).click();
  await expect(frame).toHaveAttribute('src','/paspas-lola?view=sandbox');
  await page.getByRole('button',{name:'Ofise dön'}).click();
  await expect(frame).toHaveAttribute('src','/paspas-lola');
  expect(sessionCount()).toBe(4);
  allowed=false; await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(frame).toHaveCount(0);
  allowed=true; configured=false; await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  configured=true; panelUrl='https://other.example.test'+office; await page.reload();
  await expect(page.getByRole('link')).toBeVisible();
  expect(sessionCount()).toBe(4);
  panelUrl=origin+office; sessionStatus=403; await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(frame).toHaveCount(0);
  expect(sessionCount()).toBe(5);
  sessionStatus=200;
  await page.getByRole('button',{name:'Tekrar dene'}).click();
  await expect(frame).toHaveAttribute('src','/paspas-lola');
  expect(sessionCount()).toBe(6);
  console.log('PASS',width,'office');
  const dialog=page.getByRole('dialog');
  const detail=dialog.getByRole('heading',{name:note.subject});
  await page.goto(origin);
  await page.getByText('Görevler').click();
  await activate(page.getByRole('button',{name:note.subject+' notunu aç'}));
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(origin+desk+'?thread='+id);
  await dialog.getByLabel('Mesaj yaz').fill('Gönderilmemiş taslak');
  const refreshed=page.waitForResponse(r=>r.request().method()==='GET' && r.url().endsWith('/page-feedback/'+id));
  await dialog.getByLabel('Görev durumu').selectOption('in_review');
  await refreshed;
  await expect(dialog.getByLabel('Mesaj yaz')).toHaveValue('Gönderilmemiş taslak');
  await page.reload();
  await expect(detail).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(origin+desk);
  await page.goForward();
  await expect(detail).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(origin+desk);
  await page.goto(origin+desk+'?view=tasks&thread='+id+'#desk');
  await expect(detail).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(origin+desk+'?view=tasks#desk');
  calls.length=0;
  detailAllowed=false;
  await page.goto(origin+desk+'?thread='+id);
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(detail).toHaveCount(0);
  expect(calls.filter(path=>path.includes('/'+id+'/'))).toEqual([]);
  console.log('PASS',width,'desk');
  role='operator'; calls.length=0;
  for (const path of [office,desk+'?thread='+id]) {
    await page.goto(origin+path);
    await expect(page).toHaveURL(origin+'/admin/operator');
  }
  expect(calls.filter(path=>path.includes('/admin/')||path==='/paspas-lola')).toEqual([]);
  expect(errors).toEqual([]);
  console.log('PASS',width,'denied');
  await page.close();
}
} finally { await browser.close(); }