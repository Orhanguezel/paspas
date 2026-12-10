import { describe, expect, it } from 'bun:test';
import { productDescriptionMatches, productPatterns } from '../crm-customs';
import { customsCompanyNamePrefixes } from '../ihracat-motoru';
import { requireCustomsTransferPolicy } from '@/modules/crm-enrichment/customs-transfer';

describe('CRM gümrük araması', () => {
  it('firma eki SRL, S R L ve S.R.L. biçimindeki aynı unvanı arar', () => {
    const variants = ['AUTO TIME SRL', 'AUTO TIME S R L', 'AUTO TIME S.R.L'];
    for (const recordedName of ['AUTO TIME SRL', 'AUTO TIME S.R.L.']) {
      expect(customsCompanyNamePrefixes(recordedName)).toEqual(expect.arrayContaining(variants));
    }
    expect(customsCompanyNamePrefixes('AUTO TIME MOTORS')).not.toContain('AUTO TIME');
  });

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

  it('araç bağlamı olan kaynak açıklamalarını genel paspas tarifelerinden ayırır', () => {
    const archivedRubberMat = 'RUBBER MATS WITHOUT TEXTILE COATING FOR CAR INTERIORS (FOR ADULTS), IN KMPL';
    expect(productDescriptionMatches('oto paspası', archivedRubberMat)).toBe(true);
    expect(productDescriptionMatches('car floor mats', archivedRubberMat)).toBe(true);
    expect(productDescriptionMatches('oto paspası', 'SET OF MATS/ RUBBER FLOORMATS LHD M1')).toBe(true);
    expect(productDescriptionMatches('oto paspası', 'DE LOS TIPOS UTILIZADOS EN LOS VEHÍCULOS AUTOMOTORES. REVESTIMIENTOS PARA EL SUELO Y ALFOMBRAS')).toBe(true);
    expect(productDescriptionMatches('oto paspası', 'FLOORING AND MATS')).toBe(false);
    expect(productDescriptionMatches('oto paspası', 'CAR MATERIAL AND RUBBER MOP')).toBe(false);
    expect(productDescriptionMatches('PVC oto paspası', archivedRubberMat)).toBe(false);
    expect(productDescriptionMatches('PVC oto paspası', 'PVC FLOOR MATS FOR CAR INTERIORS')).toBe(true);
  });
});
