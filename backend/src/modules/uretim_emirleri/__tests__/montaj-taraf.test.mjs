import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = name => readFileSync(new URL('../' + name + '.ts', import.meta.url), 'utf8');
const load = code => import('data:text/javascript;charset=utf-8,' + encodeURIComponent(stripTypeScriptTypes(code)));
const logic = await load(source('montaj-taraf'));
const left = { urun_id: 'l', kod: 'A-SOL', ad: 'Parça', miktar: '1', kategori: 'operasyonel_ym' };
const right = { ...left, urun_id: 'r', kod: 'B', ad: 'Sağ parça' };
const pair = [left, right];
const single = [{ ...left, kod: 'X', miktar: '2' }];
const row = (id, part, order = id) => ({
  id, urun_id: part, uretilen_urun_id: null, uretim_emri_id: order, parti_no: 'P', mamul_urun_id: 'M',
});
const l = row('a', 'l'), r = row('b', 'r');
const together = [l,r].map(o => ({ ...o, urun_id: 'M', uretilen_urun_id: o.urun_id, uretim_emri_id: 'one' }));

test('iki yönde yalnız aynı parti ve mamuldeki eş kapanır', () => {
  for (const [a,b] of [[l,r],together]) {
    const rows = [a,b,{ ...b,id:'c',parti_no:'Q' },{ ...a,id:'d',mamul_urun_id:'N' }];
    assert.equal(logic.karsiOperasyon(pair, rows, a.id), b.id);
    assert.equal(logic.karsiOperasyon(pair, rows, b.id), a.id);
  }
  for (const change of [{parti_no:'Q'}, {mamul_urun_id:'N'}])
    assert.equal(logic.karsiOperasyon(pair, [l,{...r,...change}], l.id), null);
  assert.equal(logic.karsiOperasyon(pair, [l,r,{...r,id:'dup'}], l.id), null);
});

test('belirsiz, çelişkili veya yinelenen parçalar korunur', () => {
  for (const items of [[{...left,kod:'SOLID'},right],[{...left,ad:'SAG'},right],[left,left], [...pair,...single]]) {
    assert.equal(logic.montajTaraflari(items), null);
    assert.equal(logic.karsiOperasyon(items, [l,r], r.id), null);
  }
});

// Seyrek ağaçta yalnız sorgu sınırını taklit et.
const noop = () => {};
function database(results) {
  const query = { then(resolve) { resolve(results.shift()); } };
  for (const key of ['select','from','where','innerJoin','limit','orderBy']) query[key] = () => query;
  return query;
}
const deps = { ...logic, eq:noop, and:noop, inArray:noop, asc:noop, urunler:{}, receteler:{}, receteKalemleri:{},
  siparisKalemleri:{}, urunOperasyonlari:{}, uretimEmriOperasyonlari:{}, randomUUID:()=> 'synthetic' };
function bind(code, name, extra) {
  const vars = {...deps,...extra};
  return Function(...Object.keys(vars), stripTypeScriptTypes(code.replaceAll('export ','')) + '\nreturn '+name)(...Object.values(vars));
}
test('siparişten ortak parti, gerçek taraf, miktar ve tek tahsis', async () => {
  const s = source('service');
  const name = 'createUretimEmirleriFromSiparisKalemi';
  for (const items of [pair,[right,left],single]) {
    const sets = items === single ? 594 : 360;
    let counter = 0;
    const create = bind(s.slice(s.indexOf('const OPERASYON_KAYNAGI'),s.indexOf('export class Siparis')) +
      s.slice(s.indexOf('export async function '+name),s.indexOf('export type MontajSonuc')), name, {
      db: database([[{id:'k',miktar:sets}],[{id:'M',kategori:'urun'}],[{id:'recipe'}],items]),
      canTransitionKalem:()=>true, repoGetNextPartiNo:()=> ++counter, repoGetNextEmirNo:noop, repoCreate:x=>x });
    const orders = await create('k');
    assert.equal(new Set(orders.map(o=>o.partiNo)).size,1);
    assert.equal(counter,1);
    assert.deepEqual(orders.map(o=>o.taraf),items.map(i=>items===single?'parca':i===left?'sol':'sag'));
    assert.deepEqual(orders.map(o=>o.planlananMiktar),items===single?[1188]:[360,360]);
    assert.deepEqual(orders.map(o=>o.siparisTahsisleri[0].miktar),items===single?[594]:[360,0]);
  }
});
test('autoPopulateOperasyonlar yalnız SOL veya tek çift adetli parçayı seçer', async () => {
  const s = source('repository');
  const code = s.slice(s.indexOf('async function autoPopulateOperasyonlar'),s.indexOf('/** Emir operasyonlarini listele'));
  for (const [items, rows, expected] of [[pair,together,[1,0]],[pair,[r],[0]],[pair,[l],[1]],
    [single,[l],[1]],[[left,left],together,[0,1]],[pair,[l,l],[0,1]]]) {
    const db = database([rows.map((o,i)=>({...o,montaj:i}))]);
    let saved;
    db.insert = ()=>({values:values=>{saved=values;}});
    await bind(code,'autoPopulateOperasyonlar',{db, readMontajKalemleri:()=>items})('e',rows[0].urun_id,'360','M');
    assert.deepEqual(saved.map(o=>o.montaj),expected);
  }
});

test('repoAtaOperasyon karşı montajı ve makinesini hedefle aynı işlemde günceller', async () => {
  const s = source('../makine_havuzu/repository');
  const code = s.slice(s.indexOf('async function lockMontajGroup'), s.indexOf('export async function removeQueueInTransaction'));
  for (const [target,other] of [[r,l], [l,r], together]) {
    const orders = [...new Map([target, other].map(o => [o.uretim_emri_id, {
      id:o.uretim_emri_id, parti_no:o.parti_no, mamul_urun_id:o.mamul_urun_id, urun_id:o.urun_id,
    }])).values()];
    const scope = { parti:'P', mamul:'M', emir:target.uretim_emri_id, urun:target.urun_id };
    const ops = [target,other].map((o,i)=>({...o,durum:'bekliyor',montaj:i}));
    const tx = database([[{ is_active:1,durum:'aktif' }], [scope], orders, ops, [ops[0]],
      [{is_active:1,durum:'planlandi'}], [], [], [{durum:'planlandi'}],
      // Kapanış denetimi: atanan emrin partisi ve o partide tek montaj operasyonu.
      [{batch:'P',product:'M'}], [{batch:'P',product:'M',side:'sag',assembly:1},{batch:'P',product:'M',side:'sol',assembly:0}]]);
    const writes = [];
    tx.for = () => tx;
    tx.update = () => ({ set: patch => ({ where: condition => writes.push({patch,condition}) }) });
    tx.insert = () => ({values:noop});
    const assign = bind(code, 'repoAtaOperasyon', {
      db:{transaction:callback=>callback(tx)}, readMontajKalemleri:()=>pair,
      uretimEmirleri:{}, uretimEmriOperasyonlari:{id:'op',uretim_emri_id:'order'},
      makineler:{}, makineKuyrugu:{}, sql:noop, desc:noop, or:noop, ne:noop,
      and:(...conditions)=>conditions, eq:(key,value)=>[key,value],
      recalcMakineKuyrukTarihleri:noop, assertKalipMakineUyumlu:noop,
    });
    await assign({emirOperasyonId:target.id, makineId:'machine', montaj:true});
    assert.deepEqual(writes,[
      {patch:{montaj:0,montaj_makine_id:null},condition:[['order',other.uretim_emri_id],['op',other.id]]},
      {patch:{makine_id:'machine',montaj:1,montaj_makine_id:'machine'},condition:['op',target.id]},
    ]);
  }
});

test('ortak X tek başına iki parça, L ile aynı ailedeki çiftte sağdır', () => {
  for (const prefix of ['1101','1102','1103']) {
    const x = { ...left, urun_id:'x', kod:prefix+' 101-X' };
    const l = { ...left, kod:prefix+' 201-L', ad:'Aramamul Sol' };
    for (const parts of [[l,x],[x,l]]) {
      assert.equal(logic.montajTaraflari(parts).get('x'),'sag');
      assert.equal(logic.montajTaraflari(parts).get('l'),'sol');
    }
    assert.equal(logic.montajTaraflari([x,{...l,kod:'9999 201-L'}]),null);
    assert.equal(logic.montajTaraflari([{...x,miktar:2}]).get('x'),'parca');
  }
});
