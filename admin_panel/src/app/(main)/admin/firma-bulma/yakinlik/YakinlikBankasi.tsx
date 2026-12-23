"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { BankaDurumu } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useYakinlikBankasiQuery } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { FirmaUygunlukListesi } from "./FirmaUygunlukListesi";
import { IliskiFormu } from "./IliskiFormu";
import { IliskiListesi } from "./IliskiListesi";
import { KanitFormu } from "./KanitFormu";
import { LabelSelect } from "./LabelSelect";
import { DURUM_ETIKET, errorMessage } from "./labels";

const ALL = "all";
const STATUS_OPTIONS: Array<[BankaDurumu | typeof ALL, string]> = [
  [ALL, "Tüm durumlar"],
  ...(Object.entries(DURUM_ETIKET) as Array<[BankaDurumu, string]>),
];

export default function YakinlikBankasi() {
  const { data, error, isLoading } = useYakinlikBankasiQuery();
  const [group, setGroup] = useState<string>(ALL);
  const [status, setStatus] = useState<BankaDurumu | typeof ALL>(ALL);
  const [openForm, setOpenForm] = useState<"iliski" | "kanit" | null>(null);

  if (isLoading)
    return (
      <p role="status" className="p-6 text-center text-sm text-muted-foreground">
        Yükleniyor…
      </p>
    );
  if (error || !data)
    return (
      <p role="alert" className="p-6 text-center text-sm text-destructive">
        {errorMessage(error)}
      </p>
    );

  const pending = data.iliskiler.filter((item) => item.durum === "oneri").length;
  const visible = data.iliskiler.filter(
    (item) => (group === ALL || item.urunGrubu === group) && (status === ALL || item.durum === status),
  );
  return (
    <div className="space-y-5">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">Müşteri Yakınlık Bankası</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Hedef ürünlerle aynı firmalarda satılan ürün aileleri. Yakınlık bir araştırma hipotezidir, satın alma
              niyeti göstermez. Sayılar yalnız incelenen firmaları anlatır.{" "}
              {pending ? `${pending} ilişki onay bekliyor.` : "Onay bekleyen ilişki yok."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => setOpenForm("iliski")}>
              İlişki öner
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpenForm("kanit")}>
              Firma kanıtı ekle
            </Button>
          </div>
        </div>
        {openForm === "iliski" ? <IliskiFormu gruplar={data.gruplar} onDone={() => setOpenForm(null)} /> : null}
        {openForm === "kanit" ? (
          <KanitFormu gruplar={data.gruplar} iliskiler={data.iliskiler} onDone={() => setOpenForm(null)} />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <LabelSelect
            label="Ürün grubu"
            value={group}
            options={[[ALL, "Tüm gruplar"], ...data.gruplar.map((item): [string, string] => [item, item])]}
            onChange={setGroup}
          />
          <LabelSelect label="İlişki durumu" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        </div>
        <IliskiListesi items={visible} gruplar={data.gruplar} />
      </Card>
      <FirmaUygunlukListesi urunGrubu={group === ALL ? undefined : group} />
    </div>
  );
}
