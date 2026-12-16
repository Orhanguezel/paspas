"use client";

import { useState } from "react";
import { PackageCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCheckYeterlilikAdminQuery } from "@/integrations/endpoints/admin/erp/stoklar_admin.endpoints";
import { operasyonelYmKalemi, receteGrubunaGoreSirala } from "@/lib/recete-grup-sirasi";

const fmt = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 4 });

export function MalzemeYeterlilikButton({ urunId, miktar, receteId }: { urunId: string; miktar: number; receteId: string | null }) {
  const [open, setOpen] = useState(false);
  const { currentData, isLoading, isError } = useCheckYeterlilikAdminQuery(
    { urunId, miktar, receteId: receteId ?? undefined },
    { skip: !receteId || miktar <= 0 },
  );
  const groups = new Map<string, { ad: string; kod: string; birim: string; urunGrubu: string | null; ihtiyac: number; stok: number; aciklamalar: Set<string> }>();
  for (const kalem of currentData?.kalemler ?? []) {
    if (operasyonelYmKalemi(kalem)) continue;

    const group = groups.get(kalem.malzemeId) ?? {
      ad: kalem.malzemeAd, kod: kalem.malzemeKod, birim: kalem.birim,
      urunGrubu: kalem.malzemeUrunGrubu ?? null, ihtiyac: 0, stok: kalem.mevcutStok, aciklamalar: new Set<string>(),
    };
    group.ihtiyac += kalem.gerekliMiktar;
    if (kalem.aciklama) group.aciklamalar.add(kalem.aciklama);
    groups.set(kalem.malzemeId, group);
  }
  const rows = Array.from(groups, ([id, group]) => ({ id, ...group, eksik: Math.max(0, group.ihtiyac - group.stok) }));
  rows.sort((a, b) => Number(b.eksik > 0) - Number(a.eksik > 0));
  const displayedRows = receteGrubunaGoreSirala(rows, (row) => row.urunGrubu);
  const eksik = rows.filter((row) => row.eksik > 0).length;
  const label = `Malzeme Yeterliliği${currentData ? `, ${eksik} eksik kalem` : ""}`;
  return (
    <>
      <Button variant="ghost" size="sm" className={`ml-1 h-7 gap-1 px-1.5 ${eksik ? "text-destructive" : "text-muted-foreground"}`}
        aria-label={label} title={label} onClick={() => setOpen(true)}>
        <PackageCheck className="size-4" />{eksik > 0 && <span>{eksik}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] w-[calc(100vw-2rem)] overflow-auto p-4 sm:max-w-4xl sm:p-5">
          <DialogHeader>
            <DialogTitle>Malzeme Yeterliliği</DialogTitle>
            <DialogDescription>Stok sütunu rezerve miktar düşüldükten sonra kullanılabilir stoku gösterir.</DialogDescription>
          </DialogHeader>
          {isLoading ? <p role="status" className="text-sm">Malzeme bilgisi yükleniyor…</p>
            : isError ? <p role="alert" className="text-sm text-destructive">Malzeme bilgisi alınamadı.</p>
            : !rows.length ? <p className="text-sm text-muted-foreground">Bu pencerede gösterilecek malzeme bulunamadı.</p>
            : <div className="rounded-lg border bg-card">
              <Table className="min-w-[34rem] text-xs [&_td]:px-2 [&_td]:py-1.5 [&_th]:h-8 [&_th]:px-2 [&_th]:whitespace-normal">
                <TableHeader className="bg-muted"><TableRow>
                  <TableHead>Malzeme</TableHead><TableHead className="text-right">Toplam İhtiyaç</TableHead>
                  <TableHead>Birim</TableHead><TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">Eksik Miktar</TableHead><TableHead>Açıklama</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {displayedRows.map((row) => <TableRow key={row.id} className={row.eksik > 0 ? "bg-destructive/5" : undefined}>
                    <TableCell className="min-w-36 whitespace-normal"><strong>{row.ad || row.kod || "—"}</strong>{row.ad && row.kod && <p className="text-muted-foreground">{row.kod}</p>}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt.format(row.ihtiyac)}</TableCell><TableCell>{row.birim}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt.format(row.stok)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${row.eksik > 0 ? "font-semibold text-destructive" : ""}`}>{fmt.format(row.eksik)}</TableCell>
                    <TableCell className="whitespace-normal">{Array.from(row.aciklamalar).join(" · ") || "—"}</TableCell>
                  </TableRow>)}
                </TableBody>
              </Table>
            </div>}
        </DialogContent>
      </Dialog>
    </>
  );
}
