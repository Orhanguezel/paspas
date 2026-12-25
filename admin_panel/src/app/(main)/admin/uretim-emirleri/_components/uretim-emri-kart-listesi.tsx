"use client";

// =============================================================
// FILE: uretim-emri-kart-listesi.tsx
// Üretim Emirleri — sol paneldeki kompakt kart listesi
// =============================================================

import { AlertTriangle } from "lucide-react";

import { cn } from "@/lib/utils";
import type { UretimEmriDto } from "@/integrations/shared/erp/uretim_emirleri.types";

import { mamulOzeti, mamulUyarilari, miktarMetni } from "./uretim-emri-ozet";

export interface UretimUrunGrubu {
  id: string;
  label: string | null;
  products: Array<{ key: string; emirler: UretimEmriDto[] }>;
}

function UretimEmriKarti({ emirler, secili, onSec }: { emirler: UretimEmriDto[]; secili: boolean; onSec: () => void }) {
  const ozet = mamulOzeti(emirler);
  const uyarilar = mamulUyarilari(ozet);
  return (
    <button
      type="button"
      aria-pressed={secili}
      onClick={onSec}
      className={cn(
        "w-full rounded-md border bg-card p-3 text-left text-card-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        secili && "border-primary bg-accent ring-1 ring-primary",
      )}
    >
      <div className="font-medium text-sm wrap-anywhere">{ozet.urunAd}</div>
      <div className="text-muted-foreground text-xs wrap-anywhere">{ozet.uretimAmaci}</div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs">
        <span>Hedef: <strong className="tabular-nums">{miktarMetni(ozet.hedef, ozet.birim, "Belirlenmedi")}</strong></span>
        <span>Planlanan bitiş: <strong className="tabular-nums">{ozet.planlananBitis ?? "Belirlenmedi"}</strong></span>
      </div>
      {uyarilar.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-destructive">
          {uyarilar.map((uyari) => (
            <li key={uyari} className="flex items-start gap-1">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{uyari}
            </li>
          ))}
        </ul>
      )}
    </button>
  );
}

export function UretimEmriKartListesi({ gruplar, seciliKey, onSec }: {
  gruplar: UretimUrunGrubu[];
  seciliKey: string | null;
  onSec: (key: string) => void;
}) {
  return (
    <div className="space-y-3">
      {gruplar.map((grup) => (
        <section key={grup.id} aria-label={grup.label ?? "Ürün grubu"} className="space-y-2">
          {grup.label && <h2 className="sticky top-0 z-10 bg-background py-1 font-bold text-sm">{grup.label}</h2>}
          {grup.products.map((mamul) => (
            <UretimEmriKarti
              key={mamul.key}
              emirler={mamul.emirler}
              secili={mamul.key === seciliKey}
              onSec={() => onSec(mamul.key)}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
