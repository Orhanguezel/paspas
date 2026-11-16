// Run from backend directory: node < scripts/ops/close-order-33be.cjs
// Default is a read-only dry run. Apply requires PASPAS_APPLY_33BE=1.
const mysql=require('mysql2/promise');
const fs=require('fs');const crypto=require('crypto');
require('dotenv').config();
(async()=>{
 const id='8aa3d2b3-4cd6-472f-9f05-f46ba8473dcc';
 const conn=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME});
 try{
 await conn.beginTransaction();
 const [orders]=await conn.query('SELECT * FROM satis_siparisleri WHERE id=? FOR UPDATE',[id]);
 if(orders.length!==1||orders[0].siparis_no!=='AVR_STS202600093')throw Error('Unexpected order');
 const [operations]=await conn.query(`SELECT op.* FROM uretim_emri_operasyonlari op JOIN uretim_emri_siparis_kalemleri j ON j.uretim_emri_id=op.uretim_emri_id JOIN siparis_kalemleri sk ON sk.id=j.siparis_kalem_id WHERE sk.siparis_id=? FOR UPDATE`,[id]);
 const [queue]=await conn.query(`SELECT k.* FROM makine_kuyrugu k JOIN uretim_emri_siparis_kalemleri j ON j.uretim_emri_id=k.uretim_emri_id JOIN siparis_kalemleri sk ON sk.id=j.siparis_kalem_id WHERE sk.siparis_id=? FOR UPDATE`,[id]);
 if(operations.some(o=>!['tamamlandi','iptal'].includes(o.durum))||queue.some(q=>!['tamamlandi','iptal'].includes(q.durum)))throw Error('Production is still active/pending; refusing closure');
 const [lines]=await conn.query('SELECT * FROM siparis_kalemleri WHERE siparis_id=?',[id]);
 const [history]=await conn.query('SELECT * FROM sevkiyat_kalemleri WHERE siparis_id=?',[id]);
 const before={order:orders[0],operations,queue,lines,history};
 if(orders[0].durum==='kapali'){await conn.rollback();console.log(JSON.stringify({alreadyClosed:true,before}));return;}
 const reason='33BE2B0E — Kullanıcı teyidiyle idari kapatma: fiziksel üretim ve sevkiyat bitmiştir. Eksik eski sevk/üretim girişleri tamamlanmış sayılmadı; miktarlar ve stok korunmuştur. 16.11.2026.';
 const note=[orders[0].aciklama,reason].filter(Boolean).join('\n');if(note.length>500)throw Error('Reason exceeds description capacity');
 if(process.env.PASPAS_APPLY_33BE!=='1'){await conn.rollback();console.log(JSON.stringify({dryRun:true,before,proposed:{durum:'kapali',aciklama:note}}));return;}
 const [admins]=await conn.query("SELECT u.id,u.email FROM users u JOIN user_roles r ON r.user_id=u.id WHERE r.role='admin' LIMIT 1");if(!admins[0])throw Error('No administrator identity');
 await conn.query("UPDATE satis_siparisleri SET durum='kapali',aciklama=? WHERE id=? AND durum=?",[note,id,orders[0].durum]);
 await conn.query('INSERT INTO admin_audit_logs (id,actor_user_id,actor_email,actor_role,action,resource,resource_id,method,path,status_code,payload) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[crypto.randomUUID(),admins[0].id,admins[0].email,'admin','administrative_close','satis_siparisleri',id,'PATCH','/ops/33BE2B0E',200,JSON.stringify({task:'33BE2B0E',reason,before,after:{durum:'kapali',aciklama:note},quantityChanges:false})]);
 const [after]=await conn.query('SELECT * FROM satis_siparisleri WHERE id=?',[id]);
 await conn.commit();console.log(JSON.stringify({applied:true,before,after:after[0]}));
 }catch(e){await conn.rollback();throw e;}finally{await conn.end();}
})().catch(e=>{console.error(e.message);process.exit(1)});
