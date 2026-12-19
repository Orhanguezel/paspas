import type { YeterlilikQuery } from "./validation";

export function productionMaterial(view: YeterlilikQuery["view"], tracked: number | undefined) {
  return view === "production" || tracked !== 0;
}

export function stockFigures(stokTakipAktif: boolean, toplamStok: number, rezerveStok: number, demand: number) {
  const mevcutStok = toplamStok - rezerveStok;
  const fark = stokTakipAktif ? mevcutStok - demand : 0;
  return { stokTakipAktif, toplamStok, rezerveStok, mevcutStok, fark,
    eksikMiktar: fark < 0 ? -fark : 0, yeterli: stokTakipAktif && fark >= 0 };
}
