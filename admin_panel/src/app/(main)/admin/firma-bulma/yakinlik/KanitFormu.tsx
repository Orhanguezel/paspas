"use client";

import { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  FirmaRolu,
  KanitGirdisi,
  YakinlikIliskisi,
} from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useKanitEkleMutation } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { countryOptions } from "../countries";
import { LabelSelect } from "./LabelSelect";
import { errorMessage, ROL_ETIKET } from "./labels";

type Props = { gruplar: string[]; iliskiler: YakinlikIliskisi[]; onDone: () => void };
type FamilyKey = `${"hedef" | "komsu"}:${string}`;

const COUNTRIES = countryOptions().map((item): [string, string] => [item.iso, item.label]);
const ROLES = Object.entries(ROL_ETIKET) as Array<[FirmaRolu, string]>;
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());

export function KanitFormu({ gruplar, iliskiler, onDone }: Props) {
  const [addEvidence, { isLoading }] = useKanitEkleMutation();
  const [family, setFamily] = useState<FamilyKey | "">("");
  const [form, setForm] = useState<Omit<KanitGirdisi, "aileTuru" | "aileAdi">>({
    firmaAdi: "",
    ulke: "",
    kanitTuru: "satis",
    sonuc: "var",
    yalnizGtip: false,
    rol: "belirsiz",
    kaynakUrl: "",
    kanitMetni: "",
    incelemeTarihi: today(),
  });
  const set = (patch: Partial<typeof form>) => setForm((old) => ({ ...old, ...patch }));
  const families = useMemo(
    (): Array<[FamilyKey, string]> => [
      ...gruplar.map((item): [FamilyKey, string] => [`hedef:${item}`, `${item} (hedef ürün)`]),
      ...[...new Set(iliskiler.map((item) => item.komsuAile))].map((item): [FamilyKey, string] => [
        `komsu:${item}`,
        item,
      ]),
    ],
    [gruplar, iliskiler],
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const separator = family.indexOf(":");
    try {
      const result = await addEvidence({
        ...form,
        kaynakUrl: form.kaynakUrl || null,
        aileTuru: family.slice(0, separator) as "hedef" | "komsu",
        aileAdi: family.slice(separator + 1),
      }).unwrap();
      toast.success(result.yeni ? "Kanıt kaydedildi." : "Bu kanıt zaten kayıtlı.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <form className="space-y-3 rounded border p-3" onSubmit={(event) => void handleSubmit(event)}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="kanit-firma" className="text-xs">
            Firma
          </Label>
          <Input
            id="kanit-firma"
            required
            minLength={2}
            maxLength={255}
            value={form.firmaAdi}
            onChange={(event) => set({ firmaAdi: event.target.value })}
          />
        </div>
        <LabelSelect label="Ülke" value={form.ulke} options={COUNTRIES} onChange={(ulke) => set({ ulke })} />
        <LabelSelect label="Firma rolü" value={form.rol} options={ROLES} onChange={(rol) => set({ rol })} />
        <LabelSelect label="Ürün ailesi" value={family} options={families} onChange={setFamily} />
        <LabelSelect
          label="Kanıt türü"
          value={form.kanitTuru}
          options={[
            ["satis", "Satış (katalog)"],
            ["ithalat", "İthalat (gümrük)"],
          ]}
          onChange={(kanitTuru) => set({ kanitTuru, ...(kanitTuru === "satis" ? { yalnizGtip: false } : {}) })}
        />
        <LabelSelect
          label="Sonuç"
          value={form.sonuc}
          options={[
            ["var", "Ürün görüldü"],
            ["yok", "İncelendi, ürün bulunmadı"],
          ]}
          onChange={(sonuc) => set({ sonuc })}
        />
        <div className="space-y-1">
          <Label htmlFor="kanit-tarih" className="text-xs">
            İnceleme tarihi
          </Label>
          <Input
            id="kanit-tarih"
            type="date"
            required
            max={today()}
            value={form.incelemeTarihi}
            onChange={(event) => set({ incelemeTarihi: event.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="kanit-url" className="text-xs">
            Kaynak adresi
          </Label>
          <Input
            id="kanit-url"
            type="url"
            required={form.kanitTuru === "satis"}
            maxLength={1000}
            placeholder="https://"
            value={form.kaynakUrl ?? ""}
            onChange={(event) => set({ kaynakUrl: event.target.value })}
          />
        </div>
      </div>
      {form.kanitTuru === "ithalat" ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id="kanit-gtip"
            checked={form.yalnizGtip}
            onCheckedChange={(checked) => set({ yalnizGtip: checked === true })}
          />
          <Label htmlFor="kanit-gtip" className="text-xs">
            Kayıtta yalnız GTİP kodu var, ürün tanımı yok
          </Label>
        </div>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor="kanit-metin" className="text-xs">
          Kısa kanıt
        </Label>
        <Textarea
          id="kanit-metin"
          required
          minLength={2}
          maxLength={1000}
          rows={2}
          value={form.kanitMetni}
          onChange={(event) => set({ kanitMetni: event.target.value })}
        />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isLoading || !family || !form.ulke}>
          Kanıtı kaydet
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
