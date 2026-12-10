import { describe, expect, it } from 'bun:test';
import { robotsAllows } from '../cron-reader';

describe('Firma araştırması kaynak izinleri', () => {
  it('firma yolundaki daha özel izin kuralını uygular', () => {
    const body = 'User-agent: *\nDisallow: /veri/*\nAllow: /veri/iletisim$';
    expect(robotsAllows(body, new URL('https://example.com/veri/iletisim'))).toBe(true);
    expect(robotsAllows(body, new URL('https://example.com/veri/gizli'))).toBe(false);
    expect(robotsAllows(body, new URL('https://example.com/veri/iletisim?abc=1'))).toBe(false);
  });

  it('araştırma kullanıcısına ait kurala öncelik verir', () => {
    const body = 'User-agent: *\nAllow: /\nUser-agent: PromatsResearch\nDisallow: /';
    expect(robotsAllows(body, new URL('https://example.com/iletisim'))).toBe(false);
  });
});
