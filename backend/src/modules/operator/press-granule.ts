export type PressOrder = {
  urunId: string; mamulUrunId: string; receteId: string | null; stokHedefUrunId: string | null;
};
export type PressOperation = { id: string; montaj: number; uretilenUrunId: string | null };
export type GranuleLine = { urunId: string; miktar: number };
export type GranuleRecipe = {
  id: string; urunId: string | null; aktif: boolean; hedefMiktar: number;
  granuller: GranuleLine[];
  /** Reçetedeki sağ/sol parçalar. */
  parcalar: { urunId: string; miktar: number }[];
};
export type GranulePerPart = { urunId: string; perPart: number };

/**
 * Parçası belli emirlerde granül yalnız baskıda düşer; üretim reçetesi ve montaj granülü atlar.
 * Parçası belli olmayan mamul emrinde baskı ayırt edilemez, granül mamul reçetesinden düşer.
 */
export function granuleDropsAtPress(order: PressOrder, operations: PressOperation[]): boolean {
  return order.urunId !== order.mamulUrunId || operations.some((operation) => operation.uretilenUrunId);
}

/** Bu operasyonda basılan parça ve kaydın bir takımı mı yoksa tek parçayı mı saydığı. */
export function pressedPart(
  order: PressOrder, operations: PressOperation[], operationId: string | null,
): { partId: string; countsSets: boolean } | null {
  const current = operations.find((operation) => operation.id === operationId);
  if (current?.uretilenUrunId) return { partId: current.uretilenUrunId, countsSets: false };
  if (order.urunId === order.mamulUrunId || operations.some((operation) => operation.uretilenUrunId)) return null;
  // Çok operasyonlu parça emrinde adet yalnız montaj operasyonunda kesinleşir.
  if (operations.length > 1 && current?.montaj !== 1) return null;
  // Doğrudan mamul stoğuna yazılan montajlı emirde giriş takım sayısıdır.
  return { partId: order.urunId, countsSets: current?.montaj === 1 && order.stokHedefUrunId === order.mamulUrunId };
}

function singleActive(recipes: GranuleRecipe[], urunId: string): GranuleRecipe | null {
  const matches = recipes.filter((recipe) => recipe.aktif && recipe.urunId === urunId && recipe.hedefMiktar > 0);
  return matches.length === 1 ? matches[0] : null;
}

function finishedRecipe(order: PressOrder, recipes: GranuleRecipe[]): GranuleRecipe | null {
  return recipes.find((recipe) => recipe.id === order.receteId && recipe.urunId === order.mamulUrunId && recipe.hedefMiktar > 0)
    ?? singleActive(recipes, order.mamulUrunId);
}

/** Bir mamulde bu parçadan kaç adet kullanıldığı. */
export function partsPerSet(order: PressOrder, partId: string, recipes: GranuleRecipe[]): number {
  const recipe = finishedRecipe(order, recipes);
  const count = recipe?.parcalar.filter((part) => part.urunId === partId).reduce((sum, part) => sum + part.miktar, 0) ?? 0;
  return recipe && count > 0 ? count / recipe.hedefMiktar : 1;
}

/**
 * Basılan tek parçanın granülü. Mamul reçetesinde granül yazılıysa miktarı o belirler ve
 * parçalara, parça reçetelerindeki ağırlık oranıyla (yoksa eşit) paylaştırılır; bir takımın
 * parçaları toplamda tam mamul reçetesindeki kadar düşer. Yazılı değilse parça reçetesi geçerlidir.
 * İki reçete hiçbir zaman toplanmaz.
 */
export function granulePerPart(order: PressOrder, partId: string, recipes: GranuleRecipe[]): GranulePerPart[] {
  const finished = finishedRecipe(order, recipes);
  if (finished?.granuller.length && finished.parcalar.some((part) => part.urunId === partId)) {
    const partWeight = (id: string) => {
      const recipe = singleActive(recipes, id);
      return recipe ? recipe.granuller.reduce((sum, line) => sum + line.miktar, 0) / recipe.hedefMiktar : 0;
    };
    const weighted = finished.parcalar.every((part) => partWeight(part.urunId) > 0);
    const weight = (id: string) => (weighted ? partWeight(id) : 1);
    const total = finished.parcalar.reduce((sum, part) => sum + part.miktar * weight(part.urunId), 0);
    if (total > 0) {
      return finished.granuller.map((line) => ({ urunId: line.urunId, perPart: line.miktar * weight(partId) / total }));
    }
  }
  const own = singleActive(recipes, partId);
  return own ? own.granuller.map((line) => ({ urunId: line.urunId, perPart: line.miktar / own.hedefMiktar })) : [];
}
