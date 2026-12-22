import { describe, expect, it } from 'bun:test';
import * as XLSX from 'xlsx';
import {
  evaluateAgainstBank,
  parseKeywordWorkbook,
  type ActiveResearchBank,
} from '../kelime-bankasi';

const TEST_BANK: ActiveResearchBank = {
  strategies: [
    {
      id: 's1',
      urunGrubu: 'Promats',
      birincilYontem: 'kelime',
      birincilHs: ['392690', '392690979029'],
      ikincilHs: ['401691'],
      baglamTerimleri: ['oto', 'araç', 'car', 'auto', 'automotive', 'vehicle'],
      elemeTerimleri: ['banyo paspası', 'bath mat', 'door mat', 'yoga mat'],
      notlar: 'Paspas stratejisi',
      aktif: true,
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 's2',
      urunGrubu: 'Mefatech',
      birincilYontem: 'gtip',
      birincilHs: ['731520'],
      ikincilHs: ['731589'],
      baglamTerimleri: ['araç', 'kar', 'patinaj', 'snow', 'tire', 'skid', 'car'],
      elemeTerimleri: ['sanayi zinciri', 'çekme zinciri', 'industrial chain', 'lifting chain'],
      notlar: 'Metal kar zinciri stratejisi',
      aktif: true,
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 's3',
      urunGrubu: 'SmartPalet',
      birincilYontem: 'kelime',
      birincilHs: [],
      ikincilHs: ['392390'],
      baglamTerimleri: ['palet', 'pallet', 'kompozit', 'composite'],
      elemeTerimleri: ['boya paleti', 'makeup palette'],
      notlar: 'HS doğrulama bekliyor',
      aktif: true,
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 's4',
      urunGrubu: 'Wogen',
      birincilYontem: 'birlikte',
      birincilHs: ['420212', '871410'],
      ikincilHs: ['420292', '392690', '420239'],
      baglamTerimleri: ['motosiklet', 'motorcycle', 'topcase', 'top case', 'arka bagaj', 'scooter'],
      elemeTerimleri: ['valiz', 'suitcase', 'luggage', 'el çantası', 'handbag', 'giyim'],
      notlar: 'Wogen topcase stratejisi',
      aktif: true,
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
  ],
  keywords: [
    {
      id: 'k1', kelimeId: 'PRM-001', urunGrubu: 'Promats', dil: 'TR', kelime: 'oto paspası',
      kelimeNorm: 'oto paspasi', sinif: 'olumlu', oncelik: 'yuksek', altGrup: '3D Paspas',
      eslesmeKurali: 'OR', kaynakDurum: 'onayli', aktif: true, updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 'k2', kelimeId: 'PRM-002', urunGrubu: 'Promats', dil: 'EN', kelime: 'car floor mat',
      kelimeNorm: 'car floor mat', sinif: 'olumlu', oncelik: 'yuksek', altGrup: 'Rubber Mat',
      eslesmeKurali: 'OR', kaynakDurum: 'onayli', aktif: true, updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 'k3', kelimeId: 'PRM-PASIF', urunGrubu: 'Promats', dil: 'EN', kelime: 'secret passive mat',
      kelimeNorm: 'secret passive mat', sinif: 'olumlu', oncelik: 'orta', altGrup: '',
      eslesmeKurali: '', kaynakDurum: 'pasif', aktif: false, updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 'k4', kelimeId: 'MEF-001', urunGrubu: 'Mefatech', dil: 'EN', kelime: 'snow chain',
      kelimeNorm: 'snow chain', sinif: 'olumlu', oncelik: 'yuksek', altGrup: 'Metal',
      eslesmeKurali: 'HS731520 AND snow', kaynakDurum: 'onayli', aktif: true, updatedAt: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 'k5', kelimeId: 'WOG-001', urunGrubu: 'Wogen', dil: 'EN', kelime: 'motorcycle topcase',
      kelimeNorm: 'motorcycle topcase', sinif: 'olumlu', oncelik: 'yuksek', altGrup: 'Topcase',
      eslesmeKurali: 'HS 420212/871410 + moto', kaynakDurum: 'onayli', aktif: true, updatedAt: '2026-12-22T00:00:00.000Z',
    },
  ],
};

describe('Anahtar Kelime ve GTIP Bankasi', () => {
  it('paspas kabul eder, banyo paspasini eler', () => {
    const ok = evaluateAgainstBank(
      { urunGrubu: 'Promats', aciklama: 'PVC car floor mat universal 4pcs', hsCode: '392690979029' },
      TEST_BANK,
    );
    expect(ok.eslesti).toBe(true);
    expect(ok.eslesenKelimeler).toContain('car floor mat');
    expect(ok.eslesenHs).toBe('392690');

    const rejected = evaluateAgainstBank(
      { urunGrubu: 'Promats', aciklama: 'Non-slip PVC bath mat for bathroom', hsCode: '392690' },
      TEST_BANK,
    );
    expect(rejected.eslesti).toBe(false);
    expect(rejected.elenenTerimler).toContain('bath mat');
  });

  it('kar zincirini kabul eder, sanayi ve cekme zincirini eler', () => {
    const ok = evaluateAgainstBank(
      { urunGrubu: 'Mefatech', aciklama: 'Steel snow chain for passenger car tires', hsCode: '73152000' },
      TEST_BANK,
    );
    expect(ok.eslesti).toBe(true);
    expect(ok.eslesenHs).toBe('731520');

    const rejected = evaluateAgainstBank(
      { urunGrubu: 'Mefatech', aciklama: 'Heavy duty industrial chain lifting chain', hsCode: '73152000' },
      TEST_BANK,
    );
    expect(rejected.eslesti).toBe(false);
    expect(rejected.elenenTerimler.length).toBeGreaterThan(0);
  });

  it('Wogen topcase 420212 ve 871410 kabul eder, siradan valiz/cantayi eler', () => {
    const topcase4202 = evaluateAgainstBank(
      { urunGrubu: 'Wogen', aciklama: 'ABS motorcycle topcase 45L rear trunk', hsCode: '42021299' },
      TEST_BANK,
    );
    expect(topcase4202.eslesti).toBe(true);
    expect(topcase4202.eslesenHs).toBe('420212');

    const topcase8714 = evaluateAgainstBank(
      { urunGrubu: 'Wogen', aciklama: 'Motorcycle top case mounting plate and rear box', hsCode: '87141090' },
      TEST_BANK,
    );
    expect(topcase8714.eslesti).toBe(true);
    expect(topcase8714.eslesenHs).toBe('871410');

    const suitcase = evaluateAgainstBank(
      { urunGrubu: 'Wogen', aciklama: 'Hard shell travel suitcase luggage 28 inch', hsCode: '42021210' },
      TEST_BANK,
    );
    expect(suitcase.eslesti).toBe(false);
    expect(suitcase.elenenTerimler).toContain('suitcase');
  });

  it('pasif kayitlari eslesmede kullanmaz', () => {
    const res = evaluateAgainstBank(
      { urunGrubu: 'Promats', aciklama: 'secret passive mat', hsCode: '' },
      TEST_BANK,
    );
    expect(res.eslesti).toBe(false);
  });

  describe('urun eslesmesi siniflari', () => {
    const term = (urunGrubu: string, kelime: string, sinif: ActiveResearchBank['keywords'][number]['sinif'], aktif = true) => ({
      ...TEST_BANK.keywords[0], id: kelime, kelimeId: kelime, urunGrubu, dil: 'EN', kelime, kelimeNorm: kelime.toLowerCase(), sinif, aktif,
    });
    const bank: ActiveResearchBank = {
      strategies: TEST_BANK.strategies,
      keywords: [
        ...TEST_BANK.keywords,
        term('SmartPalet', 'emergency tire traction devices', 'olumlu'),
        term('SmartPalet', 'snow traction mats', 'yakin'),
        term('SmartPalet', 'tire traction aid', 'kosullu'),
        term('SmartPalet', 'plastic shipping pallets', 'eleme'),
        term('MEFATECH', 'snow traction mats', 'yakin', false),
        term('WOGEN', 'motorcycle top case', 'olumlu'),
        term('WOGEN', 'motorcycle luggage top case', 'olumlu'),
        term('WOGEN', 'motorcycle top case mounting plate', 'yakin'),
      ],
    };
    const run = (aciklama: string, urunGrubu?: string, hsCode = '') => evaluateAgainstBank({ aciklama, urunGrubu, hsCode }, bank);

    it.each([
      ['emergency tire traction devices', 'hedef'],
      ['snow traction mats', 'yakin'],
      ['tire traction aid', 'kosullu'],
      ['plastic shipping pallets', 'elendi'],
      ['garden furniture', 'yok'],
    ] as const)('SmartPalet %s -> %s', (aciklama, beklenen) => {
      const res = run(aciklama, 'SmartPalet');
      expect(res.urunEslesmesi).toBe(beklenen);
      expect(res.eslesti).toBe(beklenen === 'hedef');
    });

    it('otomatik urun grubunda yakin terimi hedef saymaz', () => {
      const res = run('snow traction mats');
      expect(res.urunEslesmesi).toBe('yakin');
      expect(res.urunGrubu).toBe('SmartPalet');
    });

    it('uzun yakin terimin icindeki olumlu terimi hedef saymaz, ayri gecen olumluyu korur', () => {
      expect(run('motorcycle top case mounting plate', 'Wogen').urunEslesmesi).toBe('yakin');
      expect(run('motorcycle top case mounting plate; motorcycle top case 45L', 'Wogen').urunEslesmesi).toBe('hedef');
    });

    it('olumlu terimin icindeki eleme kelimesi urunu elemez', () => {
      const res = run('motorcycle luggage top case', 'Wogen', '420212');
      expect(res.urunEslesmesi).toBe('hedef');
      expect(res.elenenTerimler).toEqual([]);
    });

    it('oto paspasi ile banyo paspasi birlikteyse kaniti korur ve incelemeye alir', () => {
      const res = run('car floor mat and bath mat', 'Promats');
      expect(res.urunEslesmesi).toBe('kosullu');
      expect(res.incelemeGerekli).toBe(true);
      expect(res.eslesenKelimeler).toContain('car floor mat');
      expect(res.elenenTerimler).toContain('bath mat');
    });

    it('yalniz motosiklet baglamini topcase adayi saymaz', () => {
      expect(run('motorcycle helmet').urunEslesmesi).toBe('yok');
    });

    it('bir gruptaki eleme baska gruptaki hedef urunu dusurmez', () => {
      const res = run('luggage area car floor mat');
      expect(res.urunGrubu).toBe('Promats');
      expect(res.urunEslesmesi).toBe('hedef');
    });
  });

  it('Excel dosyasini 1.326 terim ve GTIP stratejisiyle ayristirir, dosya ici mukerreri sayar', () => {
    const rows: Array<Record<string, string>> = [];
    const counts: Array<[string, number]> = [
      ['Promats', 534],
      ['Mefatech', 227],
      ['SmartPalet', 73],
      ['Wogen', 262],
      ['Ortak B2B', 230],
    ];
    let seq = 1;
    for (const [grup, count] of counts) {
      for (let i = 0; i < count; i += 1) {
        rows.push({
          'Kelime ID': `K-${seq++}`,
          'Marka/Grup': grup,
          Dil: i % 2 === 0 ? 'TR' : 'EN',
          'Özgün Anahtar Kelime': `${grup.toLowerCase()} term ${i + 1}`,
          Sınıf: 'Olumlu',
          Öncelik: 'Yüksek',
          'Alt Grup': 'Genel',
          'Ajan Eşleşme Kuralı': 'OR',
          'Kaynak/Durum': 'Onaylı',
          Aktif: 'Evet',
        });
      }
    }
    // Add 1 duplicate row
    rows.push({ ...rows[0] });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Kelime Bankası');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      {
        'Marka/Grup': 'Wogen',
        'Birincil Yöntem': 'birlikte',
        'Birincil HS': '420212, 871410',
        'İkincil HS': '420292, 392690, 420239',
        'Bağlam Terimleri': 'motosiklet, topcase, arka bagaj',
        'Eleme Terimleri': 'valiz, çanta',
        Notlar: 'Test',
        Aktif: 'Evet',
      },
    ]), 'GTİP Stratejisi');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const parsed = parseKeywordWorkbook(buf);
    expect(parsed.keywords.length).toBe(1326);
    expect(parsed.dosyaIciMukerrer).toBe(1);
    expect(parsed.hatalar.length).toBe(0);
    expect(parsed.gtipStratejileri.length).toBe(1);
    expect(parsed.gtipStratejileri[0].birincilHs).toEqual(['420212', '871410']);
  });
});
