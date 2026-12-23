"use client";

import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import type { BankaKarari, YakinlikKaniti } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useKanitKarariMutation } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { countryDisplay } from "../countries";
import { KararDugmeleri } from "./KararDugmeleri";
import { DURUM_ETIKET, errorMessage, ROL_ETIKET } from "./labels";

function findingLabel(item: YakinlikKaniti): string {
  if (item.sonuc === "yok") return "Ürün bulunmadı";
  if (item.yalnizGtip) return "Yalnız GTİP kaydı";
  return item.kanitTuru === "satis" ? "Satış kanıtı" : "İthalat kanıtı";
}

export function KanitListesi({ items }: { items: YakinlikKaniti[] }) {
  const [decide, { isLoading }] = useKanitKarariMutation();

  async function handleDecision(id: string, durum: BankaKarari) {
    try {
      await decide({ id, durum }).unwrap();
      toast.success(durum === "onayli" ? "Kanıt onaylandı." : "Kanıt pasife alındı.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  if (!items.length) return <p className="text-xs text-muted-foreground">Henüz firma kanıtı yok.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 rounded border p-2 text-xs">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong>{item.firmaAdi}</strong>
              <span className="text-muted-foreground">
                {countryDisplay(item.ulke)} · {ROL_ETIKET[item.rol]}
              </span>
              <Badge variant="outline">
                {item.aileAdi}: {findingLabel(item)}
              </Badge>
              {item.durum !== "onayli" ? <Badge variant="secondary">{DURUM_ETIKET[item.durum]}</Badge> : null}
            </div>
            <p className="break-words">{item.kanitMetni}</p>
            <p className="break-all text-muted-foreground">
              {item.kaynakUrl ? (
                <a href={item.kaynakUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  {item.kaynakUrl}
                </a>
              ) : (
                "Gümrük kaydı"
              )}
              {" · "}
              {new Date(`${item.incelemeTarihi}T00:00:00`).toLocaleDateString("tr-TR")}
            </p>
          </div>
          <KararDugmeleri
            durum={item.durum}
            subject={`${item.firmaAdi} kanıt`}
            disabled={isLoading}
            onDecide={(durum) => void handleDecision(item.id, durum)}
          />
        </li>
      ))}
    </ul>
  );
}
