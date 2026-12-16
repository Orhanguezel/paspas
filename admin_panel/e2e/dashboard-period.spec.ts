import { expect, test } from '@playwright/test';

const cards = [
  {
    title: 'Gerçekleşen Üretim',
    endpoint: '/admin/vardiya-analizi',
    params: { baslangicTarih: '2026-11-25', bitisTarih: '2026-12-01' },
  },
  {
    title: 'Sevkiyat',
    endpoint: '/admin/sevkiyat/kalem-gecmisi',
    params: { period: 'week' },
  },
  {
    title: 'Mal Kabul',
    endpoint: '/admin/mal-kabul',
    params: { dateFrom: '2026-11-25', dateTo: '2026-12-01' },
  },
] as const;

test('Dashboard açılış ve yenilemede hafta seçimini ilk sorguya uygular', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T21:15:00Z'));

  for (const load of [() => page.goto('/admin/dashboard'), () => page.reload()]) {
    const firstRequests = cards.map(({ endpoint }) =>
      page.waitForRequest((request) =>
        request.method() === 'GET' &&
        ['fetch', 'xhr'].includes(request.resourceType()) &&
        new URL(request.url()).pathname.endsWith(endpoint),
      ),
    );

    await load();

    for (const [index, request] of (await Promise.all(firstRequests)).entries()) {
      const { title, params } = cards[index]!;
      const card = page.locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
      await expect(card.getByRole('button', { name: 'Hafta', exact: true })).toHaveAttribute('aria-pressed', 'true');
      const search = new URL(request.url()).searchParams;
      for (const [key, value] of Object.entries(params)) {
        expect(search.get(key), title).toBe(value);
      }
    }

    const production = page.locator('[data-slot="card"]').filter({
      has: page.getByText('Gerçekleşen Üretim', { exact: true }),
    });
    await expect(production.getByRole('button', { name: 'Tümü', exact: true, pressed: true })).toHaveCount(1);
  }
});
