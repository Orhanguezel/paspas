import { createHash } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import { publishNotification } from '@/modules/notifications/realtime';
import { baglantiTestVerisi } from './jeton';
import type { JetonBaglami } from './jeton';

export function officeReader(ctx: JetonBaglami) {
  return !!ctx.userId && ctx.adminBinding?.userId === ctx.userId &&
    !!ctx.jetonId && ctx.adminBinding.jetonId === ctx.jetonId &&
    ctx.jetonId === process.env.PASPAS_OFFICE_CONNECTION &&
    ctx.kapsamlar.includes('ofis_oku');
}
export function officeWriter(ctx: JetonBaglami) {
  return officeReader(ctx) && ctx.kapsamlar.includes('ofis_yaz') && !!process.env.PASPAS_OFFICE_MCP;
}

// Koordinatör kuralının kaynağı deploy/lola/paspas.json. Sohbet bu özetle aynı kararı uygular.
export const officeTriage = [
  'Ajan Ofisi, araştırma veya yazılımla ilgili yeni bir istekte önce Genel Koordinatör gibi değerlendir ve kararını kullanıcıya söyle.',
  'Mevcut araçlarla, kayıtlarla ve ajan görevleriyle yapılabiliyorsa ilgili ajana görev aç veya izinli işlemi önizle.',
  'Yeni ekran, tablo, araç, kural motoru, hata düzeltmesi veya canlı sürüm gerekiyorsa bunu yapılmış gösterme.',
  'notlari_listele ile aynı konuda açık not ara. Varsa not_yorum_onizle, yoksa not_ac_onizle ile yazılımcıya ilet.',
  'Bir istek iki türü de içeriyorsa ayır, yapılabilen bölümü bekletme.',
  'Kayıt yalnız kullanıcının açık onayından sonra oluşur.',
].join(' ');

export const refreshSteps = [
  'ChatGPT’yi bilgisayarda açın. Ayarlar → Eklentiler (Plugins) veya Uygulamalar bölümünden mevcut Promats bağlantısını seçin. Araçlar bölümünde Yenile (Refresh) ile değişiklikleri inceleyin. Bağlantıyı silmeyin.',
  'Yenile görünmüyorsa çalışma alanı yöneticisi, Yönetim Konsolu → Eklentiler → Manage Legacy Apps altında Promats’ın ••• menüsünden Tool control → Refresh ile yeni araçları inceleyip etkinleştirebilir.',
  'Yeni bir sohbette @ ile Promats’ı seçip “Ajan Ofisi’ndeki ajanları listele” yazın. Listede Üretim Planlama ve Stok Sorumlusu gibi ajanları görmelisiniz.'
].join('\n\n');
export const officeNote = {
  title:'Promats araçlarını yenileyin ve Ajan Ofisi’ni keşfedin',
  message:[
    'Merhaba, Paspas panelinde Ajan Ofisi’ni açtık. 13 ajan ve 7 uzmanla üretim, stok ve müşteri işlerini takip edebilirsiniz. Panelde Ajan Ofisi → Sandbox ile örnek veriler üzerinde deneme yapabilirsiniz.',
    refreshSteps,
    'Ofisi adım adım tanımak ister misiniz? Promats sohbetinde “Evet, ofisi anlat” yazabilirsiniz. “Sonra” veya “İstemiyorum” da diyebilirsiniz. Eğitim tercihiniz bu ofiste hesabınız için saklanır. Eğitim hiçbir görevi başlatmaz.',
    'Promats Desk'
  ].join('\n\n')
};

// Keep the original notification on retries, even if its greeting has changed.
export async function notifyOfficeOwner(connection:string) {
  const data=await baglantiTestVerisi(connection);
  if(!data || data.iptal || !data.gecerli || !data.hesapAktif || !data.yonetici ||
    data.baglam.onek!=='chatgpt' || !officeWriter(data.baglam))return;
  const user=data.baglam.userId;
  const digest=createHash('sha256').update('promats-office-tour-v1/'+user+'/'+connection).digest('hex');
  const id=[digest.slice(0,8),digest.slice(8,12),'5'+digest.slice(13,16),'a'+digest.slice(17,20),digest.slice(20,32)].join('-');
  const row={...officeNote,id,user_id:user,type:'system',is_read:false,created_at:new Date()};
  try {
    await pool.execute(`INSERT INTO notifications(id,user_id,title,message,type,is_read,created_at)
      VALUES (?,?,?,?,'system',0,NOW())`,[id,user,row.title,row.message]);
    publishNotification(row);
  } catch(error) {
    if((error as {code?:string}).code!=='ER_DUP_ENTRY')throw error;
  }
  const [[saved]]=await pool.execute<RowDataPacket[]>(
    'SELECT id FROM notifications WHERE id=? AND user_id=? AND title=?',[id,user,row.title]);
  if(!saved)throw Error('office_notice_not_verified');
  return {id};
}
