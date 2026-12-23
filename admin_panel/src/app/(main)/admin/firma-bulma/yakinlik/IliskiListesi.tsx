"use client";

import { useState } from "react";

import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BankaKarari, YakinlikIliskisi } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useYakinlikKarariMutation } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { IliskiFormu } from "./IliskiFormu";
import { KanitListesi } from "./KanitListesi";
import { KararDugmeleri } from "./KararDugmeleri";
import { DURUM_ETIKET, errorMessage, YAKINLIK_ETIKET } from "./labels";

function coverageText({ kapsam, komsuAile, urunGrubu }: YakinlikIliskisi): string {
  if (!kapsam.incelenenFirma) return "Henüz firma incelenmedi.";
  return `${kapsam.incelenenFirma} firma incelendi. ${kapsam.komsuFirma} firmada ${komsuAile} kanıtı var (satış ${kapsam.komsuSatis}, ithalat ${kapsam.komsuIthalat}). ${kapsam.ikisiBirden} firmada ${urunGrubu} kanıtı da var.`;
}

export function IliskiListesi({ items, gruplar }: { items: YakinlikIliskisi[]; gruplar: string[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [decide, { isLoading }] = useYakinlikKarariMutation();

  async function handleDecision(id: string, durum: BankaKarari) {
    try {
      await decide({ id, durum }).unwrap();
      toast.success(durum === "onayli" ? "İlişki onaylandı." : "İlişki pasife alındı.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  if (!items.length)
    return <p className="p-6 text-center text-sm text-muted-foreground">Bu seçimde ilişki kaydı yok.</p>;
  return (
    <ul className="space-y-3">
      {items.map((item) =>
        editId === item.id ? (
          <li key={item.id}>
            <IliskiFormu gruplar={gruplar} current={item} onDone={() => setEditId(null)} />
          </li>
        ) : (
          <li key={item.id} className="space-y-2 rounded border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <strong>
                  {item.urunGrubu} · {item.komsuAile}
                </strong>
                <Badge variant="outline">Yakınlık: {YAKINLIK_ETIKET[item.yakinlik]}</Badge>
                <Badge variant={item.durum === "onayli" ? "default" : "secondary"}>{DURUM_ETIKET[item.durum]}</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-expanded={openId === item.id}
                  onClick={() => setOpenId(openId === item.id ? null : item.id)}
                >
                  Kanıtlar ({item.kanitlar.length})
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setEditId(item.id)}>
                  Düzenle
                </Button>
                <KararDugmeleri
                  durum={item.durum}
                  subject={`${item.urunGrubu} ${item.komsuAile}`}
                  disabled={isLoading}
                  onDecide={(durum) => void handleDecision(item.id, durum)}
                />
              </div>
            </div>
            <p className="text-sm">{item.gerekce}</p>
            <p className="text-xs text-muted-foreground">{coverageText(item)}</p>
            {openId === item.id ? <KanitListesi items={item.kanitlar} /> : null}
          </li>
        ),
      )}
    </ul>
  );
}
