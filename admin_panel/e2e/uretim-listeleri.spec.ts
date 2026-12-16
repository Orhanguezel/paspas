import { expect, test, type Locator, type Page } from '@playwright/test';

const product = 'OTO PASPAS 3D PROFESYONEL 4 PARÇA';
const customer = 'ŞOK MARKETLER TİCARET ANONİM ŞİRKETİ';
const commonOrder = {
  partiNo: 'PARTİ-1',
  mamulUrunId: 'mamul-1',
  mamulAd: product,
  musteriAd: customer,
  siparisPlanlananMiktar: 9000,
  planlananMiktar: 18000,
  durum: 'uretimde',
};
const orders = [
  {
    ...commonOrder,
    id: 'sag-1',
    emirNo: 'UE-TEST-SAĞ',
    taraf: 'sag',
    uretilenMiktar: 5580,
    montajMiktarlari: { takim: 2790, parcaPerTakim: 2 },
    operasyonlar: [{ operasyonAdi: 'Enjeksiyon', planlananMiktar: 18000, uretilenMiktar: 5580 }],
  },
  {
    ...commonOrder,
    id: 'sol-1',
    emirNo: 'UE-TEST-SOL',
    taraf: 'sol',
    uretilenMiktar: 0,
    montajMiktarlari: { takim: 0, parcaPerTakim: 2 },
    operasyonlar: [{ operasyonAdi: 'Paketleme', montaj: true, planlananMiktar: 9000, uretilenMiktar: 0 }],
  },
];
const legacyOrder = {
  id: 'eski-1',
  emirNo: 'UE-TEST-ESKİ',
  urunAd: 'Eski ürün kaydı',
  planlananMiktar: '100',
  uretilenMiktar: '0',
  durum: 'planlandi',
};
const extraOrders = Array.from({ length: 18 }, (_, index) => ({
  ...legacyOrder,
  id: `extra-${index}`,
  urunId: `urun-extra-${index}`,
  mamulUrunId: `mamul-extra-${index}`,
  partiNo: 'PARTİ-2',
  emirNo: `UE-TEST-${index}`,
  urunAd: `Kurgusal ürün ${index}`,
}));

async function mockLists(page: Page) {
  const fixtures: Record<string, unknown> = {
    '/admin/uretim-emirleri': { items: [...orders, legacyOrder, ...extraOrders], total: 3 + extraOrders.length },
    '/admin/uretim-emirleri/sag-1/mamul-group': orders,
    '/admin/makine-havuzu': { items: [{ id: 'm1', kod: 'M01', ad: 'Enjeksiyon', isActive: true, durum: 'aktif', isYuklerindeGoster: true }], total: 1 },
    '/admin/is-yukler': {
      items: [{
        kuyrukId: 'k1',
        makineId: 'm1',
        uretimEmriId: 'sag-1',
        emirNo: 'UE-TEST-SAĞ',
        urunAd: product,
        mamulAd: product,
        urunKod: 'PS-TEST',
        sira: 1,
        planlananMiktar: '18000',
        uretilenMiktar: '5580',
        planlananSureDk: 120,
        planlananBaslangic: '2026-12-02T10:00:00Z',
        planlananBitis: '2026-12-02T12:00:00Z',
        tahminiBitis: '2026-12-02T12:15:00Z',
        tahminAciklama: 'Test tahmini',
        durum: 'calisiyor',
      }],
      total: 1,
    },
  };
  await page.route(/\/admin\/(uretim-emirleri|makine-havuzu|is-yukler)(\/[^?]*)?(\?.*)?$/, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*(?=\/admin\/)/, '');
    if (route.request().isNavigationRequest() || !(path in fixtures)) return route.fallback();
    expect(route.request().method()).toBe('GET');
    await route.fulfill({ json: fixtures[path] });
  });
}

async function expectReadable(locator: Locator, boundary: string) {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  expect(await locator.evaluate((element, selector) => {
    const box = element.closest(selector)!.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(element);
    return [...text.getClientRects()].every((rect) =>
      rect.left >= Math.max(0, box.left) - 1 &&
      rect.right <= Math.min(window.innerWidth, box.right) + 1 &&
      rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1,
    ) && element.scrollHeight <= element.clientHeight + 1;
  }, boundary)).toBe(true);
}

for (const width of [1440, 390]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('üretim emrinde tek başlık, tam adlar, mamul miktarları ve sağ/sol detayları okunur', async ({ page }, testInfo) => {
      await mockLists(page);
      await page.goto('/admin/uretim-emirleri');
      const list = page.getByRole('region', { name: 'Üretim emirleri', exact: true });
      await expect(list.getByRole('table')).toHaveCount(1);
      await expect(list.getByRole('columnheader', { name: 'Hedef Üretim' })).toHaveCount(1);
      await expect(list.getByText('PARTİ-2', { exact: true })).toBeVisible();
      const sticky = await list.evaluate((element) => {
        const head = element.querySelector('thead')!;
        const start = head.getBoundingClientRect().top;
        element.scrollTop = 320;
        const end = head.getBoundingClientRect().top;
        const scroll = element.scrollTop;
        element.scrollTop = 0;
        return { scroll, headerOffset: Math.abs(start - end) };
      });
      expect(sticky.scroll).toBeGreaterThan(80);
      expect(sticky.headerOffset).toBeLessThan(2);
      const row = list.getByRole('row').filter({ has: page.getByText(product, { exact: true }) });
      await expectReadable(row.getByText(product, { exact: true }), 'td');
      await expectReadable(row.getByText(customer, { exact: true }), 'td');
      await expectReadable(row.getByText('9.000 Takım', { exact: true }), 'td');
      await expectReadable(row.getByText('2.790 Takım', { exact: true }), 'td');
      await expect(row.getByText(/yarı mamul/i)).toHaveCount(0);

      const detailsResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith('/sag-1/mamul-group') && response.ok(),
      );
      await row.getByRole('button', { name: 'Detayı aç' }).click();
      await detailsResponse;
      await expect(row.getByRole('button', { name: 'Detayı kapat' })).toHaveAttribute('aria-expanded', 'true');
      const right = list.getByRole('row').filter({ hasText: 'Sağ · Enjeksiyon' });
      await expectReadable(right.getByText('18.000 yarı mamul adedi', { exact: true }), 'td');
      await expectReadable(right.getByText('5.580 yarı mamul adedi', { exact: true }), 'td');
      const left = list.getByRole('row').filter({ hasText: 'Sol · Yarı mamul toplamı' });
      await expectReadable(left.getByText('18.000 adet', { exact: true }), 'td');
      await expectReadable(left.getByText('0 adet', { exact: true }), 'td');
      const assembly = list.getByRole('row').filter({ hasText: 'Sol · Paketleme' });
      await expect(assembly.getByText('9.000 Takım', { exact: true })).toBeVisible();
      await expect(assembly.getByText('0 Takım', { exact: true })).toBeVisible();
      const legacy = page.getByRole('row').filter({ hasText: 'UE-TEST-ESKİ' });
      await expect(legacy.getByText('Eski ürün kaydı', { exact: true })).toBeVisible();
      await expect(legacy.getByText('100 Adet', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({path:testInfo.outputPath('uretim-emirleri.png')});
    });

    test('iş yükü listesinde ortak başlıklar, tam ad ve plan ayrıntıları görünür', async ({ page }, testInfo) => {
      await mockLists(page);
      await page.goto('/admin/is-yukler');
      const workload = page.getByRole('region', { name: 'İş yükleri · M01 — Enjeksiyon' });
      const heading = workload.locator('[aria-hidden="true"]').getByText('Hedef Üretim', { exact: true });
      await expect(heading).toHaveCount(1);
      if (width === 1440) {
        await expect(heading).toBeVisible();
      } else {
        await expect(heading).toBeHidden();
        await expect(workload.locator('p').filter({ hasText: /^Hedef Üretim$/ })).toBeVisible();
      }
      await expect(page.getByRole('link', { name: 'UE-TEST-SAĞ' })).toHaveAttribute('href', '/admin/uretim-emirleri/sag-1');
      const name = page.getByText(product, { exact: true });
      await expect(name).toHaveCount(1);
      await expectReadable(name, 'section');
      for (const amount of ['18.000 adet', '5.580 adet', '12.420 adet']) {
        await expectReadable(page.getByText(amount, { exact: true }), 'section');
      }
      await expect(page.getByRole('paragraph').filter({ hasText: /^02\/12 15:15$/ })).toBeVisible();
      await page.getByText('Kaydedilmiş plan ve ayrıntılar', { exact: true }).click();
      await expect(page.getByText(/Plan başlangıcı:/)).toBeVisible();
      await page.getByText('Hesap ayrıntıları', { exact: true }).click();
      await expect(page.getByText('Test tahmini', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({path:testInfo.outputPath('is-yukleri.png')});
    });
  });
}
