import { expect, test } from 'bun:test';
import { crmProductRange, crmVerifiedMarketplaces } from '../crm-list-summary';

test('known mat coverage is summarized independently of PROMATS buying interest', () => {
  expect(crmProductRange(JSON.stringify({
    coverage: 'Universal / Araca özel',
    groups: ['Kış ürünleri; Aksesuar', 'Kış ürünleri'],
  }))).toEqual({
    matSale: 'yes', matCoverage: 'Her ikisi', productGroups: ['Kış ürünleri', 'Aksesuar'],
  });
  expect(crmProductRange({ sale: 'Hayır' })).toEqual({
    matSale: 'no', matCoverage: null, productGroups: [],
  });
});

test('missing and legacy free-text product data do not imply mat sales', () => {
  expect(crmProductRange(null)).toEqual({ matSale: null, matCoverage: null, productGroups: [] });
  expect(crmProductRange({ coverage: 'Araştırılacak', groups: null })).toEqual({
    matSale: null, matCoverage: 'Araştırılacak', productGroups: [],
  });
});

test('only explicitly verified marketplace profile links appear in the summary', () => {
  const verified = { type: 'Pazaryeri', status: 'Doğrulandı', name: 'Pazar', url: 'https://example.test/shop' };
  expect(crmVerifiedMarketplaces(JSON.stringify([
    verified, verified,
    { ...verified, status: 'Doğrulanmadı', url: 'https://example.test/other-shop' },
    { ...verified, type: 'B2B', url: 'https://example.test/b2b' },
    { ...verified, url: 'javascript:alert(1)' },
    { ...verified, url: 'https://?q=shop' },
  ]))).toEqual([{ name: 'Pazar', url: 'https://example.test/shop' }]);
  expect(crmVerifiedMarketplaces(null)).toEqual([]);
});
