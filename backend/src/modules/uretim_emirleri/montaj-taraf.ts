type Kalem = {
  urun_id: string;
  kod: string | null;
  ad: string | null;
  miktar: string | number;
};

type Taraf = 'sag' | 'sol' | 'parca';

function parcaTarafi(kalem: Kalem) {
  const tokens = (kalem.kod ?? '').concat(' ', kalem.ad ?? '')
    .normalize('NFC').toLocaleUpperCase('tr').split(/[^\p{L}\p{N}]+/u);
  const sol = tokens.includes('SOL') || /-L$/i.test(kalem.kod?.trim() ?? '');
  const sag = /-R$/i.test(kalem.kod?.trim() ?? '') || tokens.includes('SAĞ') || tokens.includes('SAG');
  return sol === sag ? null : sol ? 'sol' : 'sag';
}

export function montajTaraflari(kalemler: Kalem[]): Map<string, Taraf> | null {
  const [a, b] = kalemler;
  if (kalemler.length === 1 && a && Number(a.miktar) === 2) return new Map([[a.urun_id, 'parca']]);
  if (kalemler.length !== 2 || !a || !b || a.urun_id === b.urun_id ||
      Number(a.miktar) !== 1 || Number(b.miktar) !== 1) return null;
  // X taraf değildir. Yalnız aynı ürün ailesinin 1+1 reçetesinde açık L eşini tamamlar.
  const ortakSag = (part: Kalem, other: Kalem): Taraf | null => {
    const x = /^(\d+)\s+\d+-X$/i.exec(part.kod?.trim() ?? '');
    const l = /^(\d+)\s+\d+-L$/i.exec(other.kod?.trim() ?? '');
    return x && l && x[1] === l[1] && parcaTarafi(other) === 'sol' &&
      !/(?:^|\s)(?:sağ|sag|sol)(?:\s|$)/iu.test(part.ad ?? '') ? 'sag' : null;
  };
  const first = parcaTarafi(a) ?? ortakSag(a, b);
  const second = parcaTarafi(b) ?? ortakSag(b, a);
  if (!first || !second || first === second) return null;
  return new Map([[a.urun_id, first], [b.urun_id, second]]);
}

type Operasyon = { id: string; uretilen_urun_id: string | null };

export function varsayilanMontaj(kalemler: Kalem[], mamul: string, urun: string, ops: Operasyon[]) {
  const taraflar = montajTaraflari(kalemler);
  if (!taraflar) return null;
  const flags = new Map<string, number>();
  const seen = new Set<string>();
  for (const op of ops) {
    const part = op.uretilen_urun_id ?? urun;
    const taraf = taraflar.get(part);
    if (!taraf || seen.has(part) || (urun !== mamul && part !== urun)) return null;
    seen.add(part);
    flags.set(op.id, taraf === 'sag' ? 0 : 1);
  }
  if (urun === mamul && seen.size !== taraflar.size) return null;
  return flags;
}

type Satir = Operasyon & {
  parti_no: string | null;
  mamul_urun_id: string;
  urun_id: string;
  uretim_emri_id: string;
};

export function karsiOperasyon(kalemler: Kalem[], rows: Satir[], id: string) {
  const target = rows.find(row => row.id === id);
  const taraflar = montajTaraflari(kalemler);
  if (!target?.parti_no?.trim() || !target.mamul_urun_id || taraflar?.size !== 2) return null;
  const mamul = target.mamul_urun_id;
  const group = rows.filter(row => row.parti_no === target.parti_no && row.mamul_urun_id === mamul &&
    (target.urun_id === mamul ? row.uretim_emri_id === target.uretim_emri_id : taraflar.has(row.urun_id)));
  const other = group.find(row => row.id !== id);
  if (group.length !== 2 || !other) return null;
  if (target.urun_id === mamul) {
    return varsayilanMontaj(kalemler, mamul, mamul, group) ? other.id : null;
  }
  if (!taraflar.has(target.urun_id) || target.urun_id === other.urun_id ||
      target.uretim_emri_id === other.uretim_emri_id ||
      group.some(row => (row.uretilen_urun_id ?? row.urun_id) !== row.urun_id)) return null;
  return other.id;
}
