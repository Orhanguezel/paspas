"use client";

import { useState } from "react";
import { PackageCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCheckYeterlilikAdminQuery } from "@/integrations/endpoints/admin/erp/stoklar_admin.endpoints";
import type { UretimEmriDto } from "@/integrations/shared/erp/uretim_emirleri.types";
import { componentRequests, materialRows, productionRequest, recipeRequest } from "@/lib/production-materials";
import type { MaterialStage } from "@/lib/production-materials";

const fmt = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 4 });
type Rows = ReturnType<typeof materialRows>;

function Materials({ rows }: { rows: Rows }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Bu seviyede doğrudan malzeme yok.</p>;
  return <Table className="min-w-[40rem] text-xs [&_td]:px-2 [&_td]:py-1.5 [&_th]:px-2">
    <TableHeader><TableRow>
      <TableHead>Malzeme</TableHead>
      {["İhtiyaç", "Stok", "Rezerve", "Kullanılabilir", "Eksik"].map(label =>
        <TableHead key={label} className="text-right">{label}</TableHead>)}
    </TableRow></TableHeader>
    <TableBody>{rows.map(row => {
      const tracked = row.stokTakipAktif !== false;
      return <TableRow key={row.malzemeId}>
        <TableCell className="whitespace-normal">
          <strong>{row.malzemeAd || row.malzemeKod}</strong>
          <div className="text-muted-foreground">{row.malzemeKod} {row.aciklama}</div>
        </TableCell>
        <TableCell className="text-right tabular-nums">{fmt.format(row.gerekliMiktar)} {row.birim}</TableCell>
        {tracked ? <>
          <TableCell className="text-right tabular-nums">{fmt.format(row.toplamStok)}</TableCell>
          <TableCell className="text-right tabular-nums">{fmt.format(row.rezerveStok)}</TableCell>
          <TableCell className="text-right tabular-nums">{fmt.format(row.mevcutStok)}</TableCell>
          <TableCell className={row.eksikMiktar > 0 ? "text-right font-semibold text-destructive" : "text-right"}>{fmt.format(row.eksikMiktar)}</TableCell>
        </> : <TableCell colSpan={4} className="text-center text-muted-foreground">Stok takibi kapalı</TableCell>}
      </TableRow>;
    })}</TableBody>
  </Table>;
}

function RecipeDetail({ label, params, stage }: {
  label: string; params: ReturnType<typeof recipeRequest>; stage: Exclude<MaterialStage, "product">;
}) {
  const [expanded, setExpanded] = useState(false);
  const { currentData, isError } = useCheckYeterlilikAdminQuery(params, {
    skip: !expanded || params.miktar <= 0, refetchOnMountOrArgChange: true,
  });
  const rows = materialRows(currentData?.kalemler ?? [], stage);
  return <details onToggle={event => {
    if (event.target === event.currentTarget) setExpanded(event.currentTarget.open);
  }} className="rounded border p-3">
    <summary className="cursor-pointer text-sm font-medium">{label}</summary>
    {expanded && (!params.miktar || isError ? <p role="alert">Reçete veya miktar doğrulanamadı.</p>
      : !currentData ? <p role="status">Reçete yükleniyor…</p>
      : <><Materials rows={rows} />
        {stage === "component" && rows.map(row =>
          <RecipeDetail key={row.malzemeId} label={"Ekstrüzyon · " + row.malzemeKod}
            params={recipeRequest(row.malzemeId, row.gerekliMiktar)} stage="extrusion" />)}
      </>)}
  </details>;
}

export function MalzemeYeterlilikButton({ orders, sets, ayrintili = false }: {
  orders: UretimEmriDto[]; sets: number; ayrintili?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const params = productionRequest(orders, sets);
  const { currentData, isError } = useCheckYeterlilikAdminQuery(params, {
    skip: !params.urunId || sets <= 0, refetchOnMountOrArgChange: true,
  });
  const lines = currentData?.kalemler ?? [];
  const rows = materialRows(lines, "product");
  const count = rows.filter(r => r.stokTakipAktif !== false && r.eksikMiktar > 0).length;
  const label = count ? "Malzeme Yeterliliği, " + count + " eksik kalem" : "Malzeme Yeterliliği";
  const missing = rows.filter(r => r.stokTakipAktif !== false && r.eksikMiktar > 0);
  return <>
    {ayrintili ? <div className="space-y-1 text-sm">
      {isError || !params.urunId || sets <= 0 ? <p className="text-muted-foreground">Malzeme ihtiyacı hesaplanamadı.</p>
        : !currentData ? <p aria-live="polite" className="text-muted-foreground">Malzeme bilgisi yükleniyor…</p>
        : missing.length === 0 ? <p>{rows.length} malzeme kalemi, eksik yok.</p>
        : <ul className="space-y-0.5 text-destructive">{missing.map(row =>
          <li key={row.malzemeId}>{row.malzemeAd || row.malzemeKod}: {fmt.format(row.eksikMiktar)} {row.birim} eksik</li>)}</ul>}
      <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
        <PackageCheck className="size-4" /> Malzeme Yeterliliği
      </Button>
    </div> : <Button variant="ghost" size="sm" className={count ? "h-7 text-destructive" : "h-7 text-muted-foreground"}
      aria-label={label} title={label} onClick={() => setOpen(true)}>
      <PackageCheck className="size-4" />{count > 0 && <span>{count}</span>}
    </Button>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] w-[calc(100vw-2rem)] overflow-auto p-4 sm:max-w-4xl sm:p-5">
        <DialogHeader>
          <DialogTitle>Malzeme Yeterliliği</DialogTitle>
          <DialogDescription>Mamul malzemeleri {fmt.format(sets)} birim için bir kez hesaplanır. Kullanılabilir stoktan rezerv düşülmüştür.</DialogDescription>
        </DialogHeader>
        {isError || !params.urunId || sets <= 0 ? <p role="alert">Mamul reçetesi veya planlanan miktar doğrulanamadı.</p>
          : !currentData ? <p role="status">Malzeme bilgisi yükleniyor…</p> : <Materials rows={rows} />}
        {componentRequests(orders, lines).map(item =>
          <RecipeDetail key={item.id} params={item.params} stage="component" label={"Yarı mamul · " + item.label} />)}
      </DialogContent>
    </Dialog>
  </>;
}
