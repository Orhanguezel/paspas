export type PackagePolicy = 'allow' | 'warn' | 'enforce';
export type PackagingIssue = {
  kalemId: string;
  urun: string;
  paket: 'koli' | 'palet';
  neden: 'eksik_donusum' | 'paket_kati_degil';
  zorunlu: boolean;
};

export const canonicalPackageUnit = (unit: string) => unit.trim().toLocaleLowerCase('tr-TR').replaceAll('ı', 'i');
const scaled = (value: string | number) => BigInt(Math.round(Number(value) * 10_000));

export function quotePackagingIssues(
  lines: { id: string; productId: string | null; name: string; unit: string; amount: string | number }[],
  products: Map<string, { unit: string; factors: Map<string, number | null> }>,
  policies: Record<PackagingIssue['paket'], PackagePolicy>,
): PackagingIssue[] {
  return lines.flatMap(line => {
    const product = line.productId ? products.get(line.productId) : undefined;
    const unit = canonicalPackageUnit(line.unit);
    const amount = scaled(line.amount);
    return (['koli', 'palet'] as const).flatMap(paket => {
      const policy = policies[paket];
      if (policy === 'allow') return [];
      let valid: boolean | null = null;
      if (unit === paket) {
        valid = amount % 10_000n === 0n;
      } else if (product) {
        const target = product.factors.get(paket);
        const source = canonicalPackageUnit(product.unit) === unit ? 1 : product.factors.get(unit);
        if (source && target) valid = (amount * scaled(source)) % (scaled(target) * 10_000n) === 0n;
      }
      return valid === true ? [] : [{
        kalemId: line.id,
        urun: line.name,
        paket,
        neden: valid === null ? 'eksik_donusum' : 'paket_kati_degil',
        zorunlu: policy === 'enforce',
      }];
    });
  });
}
