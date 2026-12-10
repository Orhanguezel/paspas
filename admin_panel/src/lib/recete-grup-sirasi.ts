const grupSirasi = [
  "opr_ym", "granül", "şaft", "klips", "arma", "kartela", "poşet",
  "askı", "kutu", "koli", "koli etiketi", "barkod etiketi", "çember",
];
const grupEsAdlari: Readonly<Record<string, string>> = {
  "etiket barkod": "barkod etiketi",
  "paspas poşeti": "poşet",
};

function grupAnahtari(grup: string | null | undefined) {
  return grup?.trim().toLocaleLowerCase("tr") ?? "";
}

function grupKonumu(grup: string | null | undefined) {
  const ad = grupAnahtari(grup);
  const konum = grupSirasi.indexOf(grupEsAdlari[ad] ?? ad);
  return konum === -1 ? grupSirasi.length : konum;
}

export function receteGrubunaGoreSirala<T>(
  satirlar: readonly T[],
  grup: (satir: T) => string | null | undefined,
): T[] {
  return satirlar
    .map((satir) => ({ satir, konum: grupKonumu(grup(satir)) }))
    .sort((a, b) => a.konum - b.konum)
    .map(({ satir }) => satir);
}

export function operasyonelYmKalemi(kalem: {
  malzemeKategori?: string | null;
  malzemeUrunGrubu?: string | null;
}) {
  return kalem.malzemeKategori === "operasyonel_ym" || grupAnahtari(kalem.malzemeUrunGrubu) === "opr_ym";
}
