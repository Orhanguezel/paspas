"use client";

import { useState } from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Yakinlik, YakinlikIliskisi } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import {
  useYakinlikGuncelleMutation,
  useYakinlikOnerMutation,
} from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { LabelSelect } from "./LabelSelect";
import { errorMessage, YAKINLIK_ETIKET } from "./labels";

type Props = { gruplar: string[]; current?: YakinlikIliskisi; onDone: () => void };

/** Creates a proposal, or edits an existing relation. Editing sends it back to approval. */
export function IliskiFormu({ gruplar, current, onDone }: Props) {
  const [urunGrubu, setUrunGrubu] = useState(current?.urunGrubu ?? "");
  const [komsuAile, setKomsuAile] = useState(current?.komsuAile ?? "");
  const [yakinlik, setYakinlik] = useState<Yakinlik>(current?.yakinlik ?? "orta");
  const [gerekce, setGerekce] = useState(current?.gerekce ?? "");
  const [propose, proposing] = useYakinlikOnerMutation();
  const [update, updating] = useYakinlikGuncelleMutation();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    try {
      if (current) await update({ id: current.id, yakinlik, gerekce }).unwrap();
      else await propose({ urunGrubu, komsuAile, yakinlik, gerekce }).unwrap();
      toast.success(current ? "İlişki güncellendi, yeniden onay bekliyor." : "Öneri eklendi, onay bekliyor.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <form className="space-y-3 rounded border p-3" onSubmit={(event) => void handleSubmit(event)}>
      <div className="grid gap-3 sm:grid-cols-3">
        {current ? (
          <p className="self-end text-sm font-medium sm:col-span-2">
            {current.urunGrubu} · {current.komsuAile}
          </p>
        ) : (
          <>
            <LabelSelect
              label="Hedef ürün grubu"
              value={urunGrubu}
              options={gruplar.map((item) => [item, item])}
              onChange={setUrunGrubu}
            />
            <div className="space-y-1">
              <Label htmlFor="yakinlik-komsu-aile" className="text-xs">
                Komşu ürün ailesi
              </Label>
              <Input
                id="yakinlik-komsu-aile"
                required
                minLength={2}
                maxLength={160}
                value={komsuAile}
                onChange={(event) => setKomsuAile(event.target.value)}
              />
            </div>
          </>
        )}
        <LabelSelect
          label="Yakınlık"
          value={yakinlik}
          options={Object.entries(YAKINLIK_ETIKET) as Array<[Yakinlik, string]>}
          onChange={setYakinlik}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="yakinlik-gerekce" className="text-xs">
          Gerekçe
        </Label>
        <Textarea
          id="yakinlik-gerekce"
          required
          minLength={10}
          maxLength={2000}
          rows={2}
          value={gerekce}
          onChange={(event) => setGerekce(event.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!urunGrubu || proposing.isLoading || updating.isLoading}>
          {current ? "Kaydet" : "Öneri ekle"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
