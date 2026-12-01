import { expect, it } from 'bun:test';

import { assertIsMakinelerArasiTasinabilir } from '../makine-aktarma';

it.each(['calisiyor', 'duraklatildi', 'tamamlandi'])('%s işi başka makineye taşımaz', (durum) => {
  expect(() => assertIsMakinelerArasiTasinabilir({ durum, gercekBaslangic: null }))
    .toThrow('calisan_is_tasinamaz');
});

it('durumu bekliyor olan eski kayıtta gerçek başlangıcı dikkate alır', () => {
  expect(() => assertIsMakinelerArasiTasinabilir({ durum: 'bekliyor', gercekBaslangic: new Date() }))
    .toThrow('calisan_is_tasinamaz');
});

it('henüz başlamamış bekleyen işi aktarmaya izin verir', () => {
  expect(() => assertIsMakinelerArasiTasinabilir({ durum: 'bekliyor', gercekBaslangic: null }))
    .not.toThrow();
});
