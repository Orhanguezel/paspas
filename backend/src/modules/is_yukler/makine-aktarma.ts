export function assertIsMakinelerArasiTasinabilir(is: {
  durum: string;
  gercekBaslangic: Date | string | null;
}): void {
  if (is.gercekBaslangic || ['calisiyor', 'duraklatildi', 'tamamlandi'].includes(is.durum)) {
    throw new Error('calisan_is_tasinamaz');
  }
}
