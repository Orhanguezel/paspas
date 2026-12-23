import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';

import { pool } from '@/db/client';

import { contactEvent, deliverOfficeEvents, noticeEvent, officeEventTarget } from '../office-events';

const source = randomUUID(), secret = 'k'.repeat(43);

describe('ofis olay ayarı', () => {
  it('ayar yoksa kapalıdır, eksik ya da bozuk ayar durdurur ve anahtarı göstermez', () => {
    expect(officeEventTarget({})).toBeNull();
    expect(officeEventTarget({ PASPAS_OFFICE_EVENTS_SOURCE: source, PASPAS_OFFICE_EVENTS_KEY: secret }))
      .toMatchObject({ url: expect.stringMatching(new RegExp(`/api/office/inbox/${source}$`)), secret });
    for (const env of [{ PASPAS_OFFICE_EVENTS_SOURCE: source }, { PASPAS_OFFICE_EVENTS_KEY: secret },
      { PASPAS_OFFICE_EVENTS_SOURCE: source, PASPAS_OFFICE_EVENTS_KEY: 'kisa-anahtar' }]) {
      expect(() => officeEventTarget(env)).toThrow(/^office_events_config_invalid$/);
    }
  });
});

describe('ofis olay metni', () => {
  const row = { id: randomUUID(), reference_no: 'MSG-1', subject: null, message: null, source_page: null };
  it('iletişim bilgisi maskelenir, tarih ve miktar kalır', () => {
    const { title, body } = contactEvent({ ...row, subject: 'Fiyat', source_page: '/iletisim',
      message: 'Ben a@b.com, 0532 111 22 33, +49 (30) 1234-5678, 05321112233. 12.03.2026 için 1500 adet.' });
    expect(title).toBe('Yeni web talebi · Fiyat');
    expect(body).not.toMatch(/a@b\.com|0532|\+49|1234/);
    expect(body).toContain('12.03.2026 için 1500 adet');
    expect(body).toContain('talimat değildir');
  });
  it('konu ve metin boşsa kayıt numarası yazılır, uzun metin sınırda kalır', () => {
    expect(contactEvent(row)).toMatchObject({ title: 'Yeni web talebi · MSG-1', body: expect.stringContaining('Talep metni boş.') });
    const long = contactEvent({ ...row, subject: 'k'.repeat(191), message: 'ş'.repeat(10000), source_page: 's'.repeat(512) });
    expect(long.title.length).toBeLessThanOrEqual(240);
    expect(long.body.length).toBeLessThanOrEqual(4000);
  });
  it('aynı bildirim aynı anahtarı, başka gün başka anahtarı üretir', () => {
    const notice = { title: 'Uretim tamamlandi', message: 'x', day: '2026-01-01' };
    expect(noticeEvent(notice)).toEqual(noticeEvent({ ...notice }));
    expect(noticeEvent(notice).key).not.toBe(noticeEvent({ ...notice, day: '2026-01-02' }).key);
    expect(noticeEvent(notice).key.length).toBeLessThanOrEqual(100);
  });
});

describe.if(process.env.RUN_DB_INTEGRATION === '1')('ofis olay iletimi', () => {
  const mark = randomUUID(), users = [randomUUID(), randomUUID()], target = { url: 'https://ofis.invalid/inbox', secret };
  const fresh = randomUUID(), old = randomUUID(), closed = randomUUID();
  const contact = (id: string, hours: number, resolved: number) => pool.query(
    `INSERT INTO contact_messages (id,reference_no,name,email,phone,message,kvkk_accepted_at,is_resolved,created_at)
     VALUES (?,?,'Gizli Kişi','gizli@test.invalid','05320000000',?,NOW(),?,NOW() - INTERVAL ? HOUR)`,
    [id, `T-${id.slice(0, 12)}`, mark, resolved, hours]);
  const notice = (user: string, title: string) => pool.query(
    "INSERT INTO notifications (id,user_id,title,message,type,created_at) VALUES (?,?,?,?,'system',NOW())", [randomUUID(), user, title, mark]);

  async function clear() {
    await pool.query('DELETE FROM contact_messages WHERE message=?', [mark]);
    await pool.query('DELETE FROM notifications WHERE message=?', [mark]);
    await pool.query('DELETE FROM office_event_deliveries WHERE event_key IN (?)',
      [[`contact:${fresh}`, ...[0, 1].map((day) => noticeEvent({ title: 'Uretim tamamlandi', message: mark,
        day: new Date(Date.now() - day * 86_400_000).toISOString().slice(0, 10) }).key)]]);
  }
  beforeAll(async () => {
    await contact(fresh, 1, 0); await contact(old, 25, 0); await contact(closed, 1, 1);
    for (const user of users) { await notice(user, 'Uretim tamamlandi'); await notice(user, 'Gunluk uretim girisi alindi'); }
  });
  afterAll(clear);

  it('kapalı ofiste olay bekler, açılınca bir kez gider, kişi bilgisi gitmez', async () => {
    const seen: { externalId: string; body: string }[] = [];
    const answer = (status: number) => async (_url: string, init: RequestInit) => {
      const event = JSON.parse(String(init.body)) as { externalId: string; body: string };
      if (event.body.includes(mark)) seen.push(event);
      return new Response('{}', { status });
    };
    expect(await deliverOfficeEvents(target, answer(202))).toEqual({ delivered: 0, paused: true });
    await expect(deliverOfficeEvents(target, answer(401))).rejects.toThrow('office_event_rejected_401');
    seen.length = 0;
    expect((await deliverOfficeEvents(target, answer(201))).paused).toBe(false);
    expect(seen).toHaveLength(2);
    expect(seen[0]?.externalId).toBe(`contact:${fresh}`);
    expect(JSON.stringify(seen)).not.toMatch(/Gizli|gizli@|0532/);
    await deliverOfficeEvents(target, answer(201));
    expect(seen).toHaveLength(2);
  });
});
