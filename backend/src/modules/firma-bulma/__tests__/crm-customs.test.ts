import { describe, expect, it } from 'bun:test';
import { productPatterns } from '../crm-customs';
import { requireCustomsTransferPolicy } from '@/modules/crm-enrichment/customs-transfer';

describe('CRM gümrük araması', () => {
  it('oto paspası terimlerini diller arasında eşler ve PVC koşulunu korur', () => {
    const turkish = productPatterns('oto paspası');
    expect(turkish).toEqual(productPatterns('car floor mats'));
    expect(turkish).toEqual(productPatterns('covorașe auto'));
    expect(turkish.descriptions).not.toContain('paspas');
    expect(productPatterns('PVC oto paspası').material).toContain('PVC');
    expect(productPatterns('tambur kapağı').descriptions).toEqual(['tambur kapağı']);
  });

  it('gümrük aktarımında her kaynağın alan iznini ayrı kontrol eder', () => {
    const previous = process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS;
    try {
      delete process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS;
      const source = [{ source: 'fixture', fields: ['buyer', 'period', 'hsCode'] }];
      expect(() => requireCustomsTransferPolicy(source)).toThrow('aktar');
      process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS = JSON.stringify({ fixture: source[0].fields });
      expect(() => requireCustomsTransferPolicy(source)).not.toThrow();
      expect(() => requireCustomsTransferPolicy([{ source: 'fixture', fields: ['seller'] }])).toThrow('aktar');
    } finally {
      if (previous === undefined) delete process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS;
      else process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS = previous;
    }
  });
});
