"use client";

// =============================================================
// FILE: src/app/(main)/admin/satis-siparisleri/_components/siparis-form.tsx
// Paspas ERP — Sipariş oluştur / düzenle formu
// =============================================================

import { useCallback, useEffect, useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import type { Resolver } from "react-hook-form";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetBody, SheetForm, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { useGetMusteriAdminQuery, useListMusterilerAdminQuery } from "@/integrations/endpoints/admin/erp/musteriler_admin.endpoints";
import {
  useCreateSatisSiparisiAdminMutation,
  useGetNextSiparisNoAdminQuery,
  useGetSatisSiparisiAdminQuery,
  useUpdateSatisSiparisiAdminMutation,
} from "@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints";
import { useListUrunlerAdminQuery } from "@/integrations/endpoints/admin/erp/urunler_admin.endpoints";
import type { SatisSiparisDto } from "@/integrations/shared/erp/satis_siparisleri.types";

const durumValues = ["taslak", "planlandi", "onaylandi", "uretimde", "kismen_sevk", "tamamlandi", "kapali", "iptal"] as const;
// Only these statuses can be manually set; the rest are auto-derived
const durumManualValues = ["kapali", "iptal"] as const;

const kalemSchema = z.object({
  urunId: z.string().guid("Geçerli bir ürün seçiniz"),
  // DB: miktar decimal(12,4) → maks 99.999.999 · birim_fiyat decimal(12,2)
  miktar: z.coerce.number().positive("Pozitif olmalı").max(99_999_999.9999, "Miktar çok büyük (en fazla 99.999.999)"),
  birimFiyat: z.coerce.number().min(0).max(9_999_999_999.99, "Birim fiyat çok büyük").default(0),
  sira: z.coerce.number().int().min(0).default(0),
});

const schema = z.object({
  siparisNo: z.string().min(1, "Sipariş no zorunlu"),
  musteriId: z.string().guid("Geçerli bir müşteri seçiniz"),
  siparisTarihi: z.string().min(1, "Tarih zorunlu"),
  terminTarihi: z.string().optional(),
  durum: z.enum(durumValues).default("taslak"),
  ekstraIndirimOrani: z.coerce.number().min(0).max(100).default(0),
  aciklama: z.string().optional(),
  items: z.array(kalemSchema).min(1, "En az bir kalem ekleyin"),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  siparis?: SatisSiparisDto | null;
}

export default function SiparisForm({ open, onClose, siparis }: Props) {
  const { t } = useLocaleContext();
  const isEdit = !!siparis;
  const [create, createState] = useCreateSatisSiparisiAdminMutation();
  const [update, updateState] = useUpdateSatisSiparisiAdminMutation();
  const busy = createState.isLoading || updateState.isLoading;

  const { data: detailData } = useGetSatisSiparisiAdminQuery(siparis?.id ?? "", { skip: !isEdit || !siparis?.id });
  const siparisDetail = isEdit ? detailData : null;
  const isLocked = (siparisDetail ?? siparis)?.kilitli || (siparisDetail ?? siparis)?.durum === "tamamlandi";

  const { data: urunlerData } = useListUrunlerAdminQuery({
    kategori: "urun",
    isActive: true,
    limit: 500,
    sort: "kod",
    order: "asc",
  });
  const { data: nextNoData, refetch: refetchNextNo } = useGetNextSiparisNoAdminQuery(undefined, { skip: isEdit });

  const urunler = urunlerData?.items ?? [];

  const urunFiyatMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of urunler) {
      if (u.birimFiyat != null) map.set(u.id, u.birimFiyat);
    }
    return map;
  }, [urunler]);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      siparisNo: "",
      musteriId: "",
      siparisTarihi: "",
      terminTarihi: "",
      durum: "taslak",
      ekstraIndirimOrani: 0,
      aciklama: "",
      items: [{ urunId: "", miktar: 1, birimFiyat: 0, sira: 0 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
  const watchedItems = form.watch("items");

  const handleUrunChange = useCallback(
    (idx: number, urunId: string) => {
      form.setValue(`items.${idx}.urunId`, urunId, { shouldValidate: true });
      const fiyat = urunFiyatMap.get(urunId);
      if (fiyat != null) {
        form.setValue(`items.${idx}.birimFiyat`, fiyat);
      }
    },
    [form, urunFiyatMap],
  );

  useEffect(() => {
    if (isEdit && siparisDetail) {
      form.reset({
        siparisNo: siparisDetail.siparisNo,
        musteriId: siparisDetail.musteriId,
        siparisTarihi: siparisDetail.siparisTarihi,
        terminTarihi: siparisDetail.terminTarihi ?? "",
        durum: siparisDetail.durum,
        ekstraIndirimOrani: siparisDetail.ekstraIndirimOrani,
        aciklama: siparisDetail.aciklama ?? "",
        items: siparisDetail.items?.map((k) => ({
          urunId: k.urunId,
          miktar: k.miktar,
          birimFiyat: k.birimFiyat,
          sira: k.sira,
        })) ?? [{ urunId: "", miktar: 1, birimFiyat: 0, sira: 0 }],
      });
    } else if (!isEdit) {
      const today = new Date().toISOString().slice(0, 10);
      form.reset({
        siparisNo: nextNoData?.siparisNo ?? "",
        musteriId: "",
        siparisTarihi: today,
        terminTarihi: "",
        durum: "taslak",
        ekstraIndirimOrani: 0,
        aciklama: "",
        items: [{ urunId: "", miktar: 1, birimFiyat: 0, sira: 0 }],
      });
    }
  }, [form, isEdit, nextNoData, siparisDetail, open]);

  const selectedMusteriId = form.watch("musteriId");
  const { currentData: selectedMusteri } = useGetMusteriAdminQuery(selectedMusteriId, { skip: !open || !selectedMusteriId });
  const selectedMusteriIskonto = selectedMusteri?.iskonto ?? 0;

  // JSON.stringify ile deep comparison — watch referansı shallow olduğu için useMemo tetiklenmiyor
  const itemsJson = JSON.stringify(watchedItems);
  const selectedEkstraIskonto = form.watch("ekstraIndirimOrani");

  const totals = useMemo(() => {
    const items = JSON.parse(itemsJson) as typeof watchedItems;
    const araToplam = items.reduce(
      (sum: number, item: { miktar: number; birimFiyat: number }) => sum + (Number(item.miktar) || 0) * (Number(item.birimFiyat) || 0),
      0,
    );
    
    const mIskontoOrani = selectedMusteriIskonto / 100;
    const eIskontoOrani = selectedEkstraIskonto / 100;

    // Sirali indirim: AraToplam * (1 - m) * (1 - e)
    const indirimSonrasi = araToplam * (1 - mIskontoOrani) * (1 - eIskontoOrani);
    const toplamIndirimTutar = araToplam - indirimSonrasi;

    const kdvToplam = items.reduce((sum: number, item: { urunId: string; miktar: number; birimFiyat: number }) => {
      const urun = urunler.find((urunItem) => urunItem.id === item.urunId);
      const kdvOrani = urun?.kdvOrani ?? 20;
      const satirNet = (Number(item.miktar) || 0) * (Number(item.birimFiyat) || 0) * (1 - mIskontoOrani) * (1 - eIskontoOrani);
      return sum + satirNet * (kdvOrani / 100);
    }, 0);

    return {
      araToplam,
      iskontoTutar: toplamIndirimTutar,
      kdvToplam,
      genelToplam: indirimSonrasi + kdvToplam,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMusteriIskonto, selectedEkstraIskonto, urunler, itemsJson]);

  // Müşteri değiştiğinde birim fiyat güncellenmez — fiyat her zaman indirimsiz baz fiyattır.
  // İskonto, toplam hesaplamasında ayrıca gösterilir.

  async function onSubmit(values: FormValues) {
    const payload = {
      ...values,
      terminTarihi: values.terminTarihi || undefined,
      aciklama: values.aciklama || undefined,
    };
    try {
      if (isEdit && siparis) {
        await update({ id: siparis.id, body: payload }).unwrap();
        toast.success(t("admin.erp.common.updated", { item: t("admin.erp.satisSiparisleri.singular") }));
      } else {
        await create(payload).unwrap();
        toast.success(t("admin.erp.common.created", { item: t("admin.erp.satisSiparisleri.singular") }));
      }
      onClose();
    } catch (err: unknown) {
      const errorData =
        typeof err === "object" && err !== null && "data" in err && typeof err.data === "object" && err.data !== null
          ? (err.data as { error?: { message?: string; nextSiparisNo?: string; field?: string } })
          : undefined;
      const message =
        typeof errorData?.error?.message === "string"
          ? errorData.error.message
          : t("admin.erp.common.operationFailed");
      if (message === "siparis_no_zaten_var" && !isEdit) {
        const refreshed = errorData?.error?.nextSiparisNo ?? (await refetchNextNo()).data?.siparisNo;
        if (refreshed) form.setValue("siparisNo", refreshed, { shouldValidate: true });
        toast.error("Bu sipariş numarası kullanılmış. Yeni numara otomatik getirildi; tekrar kaydedebilirsiniz.");
        return;
      }
      if (errorData?.error?.field === "musteriId") form.setError("musteriId", { message });
      toast.error(message === "siparis_kilitli" ? t("admin.erp.satisSiparisleri.form.kilitliBilgi") : message);
    }
  }

  function onInvalid() {
    // Hangi alanın hatalı olduğunu net söyle — özellikle kalem (ürün) satırları
    // özel combobox olduğu için RHF otomatik odaklayamıyor; kullanıcı neyi
    // düzelteceğini görmüyordu. Somut mesaj + işaretli (kırmızı) combobox veriyoruz.
    const errs = form.formState.errors;
    const msgs: string[] = [];
    if (errs.siparisNo) msgs.push("Sipariş no zorunlu");
    if (errs.musteriId) msgs.push("Müşteri seçilmemiş");
    if (errs.siparisTarihi) msgs.push("Sipariş tarihi zorunlu");
    if (errs.ekstraIndirimOrani) msgs.push("Ekstra iskonto 0–100 arasında olmalı");
    const itemErrors = errs.items;
    if (itemErrors && !Array.isArray(itemErrors) && itemErrors.root?.message) {
      msgs.push(itemErrors.root.message);
    }
    if (Array.isArray(itemErrors)) {
      itemErrors.forEach((itemErr, idx) => {
        if (!itemErr) return;
        if (itemErr.urunId) msgs.push(`${idx + 1}. kalemde ürün seçilmemiş`);
        if (itemErr.miktar) msgs.push(`${idx + 1}. kalemde miktar geçersiz`);
        if (itemErr.birimFiyat) msgs.push(`${idx + 1}. kalemde fiyat geçersiz`);
      });
    }
    if (msgs.length === 0) {
      toast.error("Formda eksik veya hatalı alanlar var. Lütfen işaretli alanları kontrol edin.");
      return;
    }
    const shown = msgs.slice(0, 3).join(" · ");
    toast.error(`Kaydedilemedi — ${shown}${msgs.length > 3 ? " · …" : ""}`);
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent scroll="body">
        <SheetHeader>
          <SheetTitle>
            {isEdit ? t("admin.erp.satisSiparisleri.editItem") : t("admin.erp.satisSiparisleri.newItem")}
          </SheetTitle>
        </SheetHeader>

        <SheetForm onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
          <SheetBody className="space-y-4">
          {/* Üst alanlar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>{t("admin.erp.satisSiparisleri.form.siparisNo")} *</Label>
              <Input
                {...form.register("siparisNo")}
                placeholder={t("admin.erp.satisSiparisleri.form.siparisNoPlaceholder")}
                disabled={isLocked}
              />
              {form.formState.errors.siparisNo && (
                <p className="text-xs text-destructive">{form.formState.errors.siparisNo.message}</p>
              )}
            </div>
            {isEdit && (
              <div className="space-y-1">
                <Label>{t("admin.erp.satisSiparisleri.form.durum")}</Label>
                <Select
                  value={form.watch("durum")}
                  onValueChange={(v) => form.setValue("durum", v as FormValues["durum"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from(new Set([siparisDetail?.durum ?? siparis?.durum ?? "taslak", ...(["taslak", "planlandi"].includes(siparisDetail?.durum ?? siparis?.durum ?? "") ? ["onaylandi"] : []), ...durumManualValues])).map((d) => (
                      <SelectItem key={d} value={d}>
                        {t(`admin.erp.satisSiparisleri.statuses.${d}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Taslak veya planlanmış siparişi Onaylı seçerek kaydedebilirsiniz. Üretim ve sevk durumları işlemlerden otomatik güncellenir.
                </p>
              </div>
            )}
          </div>

          {/* Müşteri — SP-1: arama kutusu */}
          <div className="space-y-1">
            <Label>{t("admin.erp.satisSiparisleri.form.musteri")} *</Label>
            <MusteriCombobox
              selectedLabel={selectedMusteri ? `${selectedMusteri.ad} · ${selectedMusteri.kod}` : (siparisDetail ?? siparis)?.musteriAd}
              value={selectedMusteriId}
              onChange={(v) => form.setValue("musteriId", v, { shouldValidate: true })}
              placeholder={t("admin.erp.satisSiparisleri.form.musteriPlaceholder")}
              disabled={isLocked}
              error={!!form.formState.errors.musteriId}
            />
            {form.formState.errors.musteriId && (
              <p className="text-xs text-destructive">{form.formState.errors.musteriId.message}</p>
            )}
            {selectedMusteriId && (
              <p className="text-xs text-muted-foreground">
                {t("admin.erp.satisSiparisleri.form.musteriIskontoBilgi", {
                  oran: selectedMusteriIskonto,
                })}
              </p>
            )}
            {isLocked && <p className="text-xs text-amber-600">{t("admin.erp.satisSiparisleri.form.kilitliBilgi")}</p>}
          </div>

          {/* Tarihler */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>{t("admin.erp.satisSiparisleri.form.siparisTarihi")} *</Label>
              <Input type="date" {...form.register("siparisTarihi")} disabled={isLocked} />
              {form.formState.errors.siparisTarihi && (
                <p className="text-xs text-destructive">{form.formState.errors.siparisTarihi.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.satisSiparisleri.form.terminTarihi")}</Label>
              <Input type="date" {...form.register("terminTarihi")} disabled={isLocked} />
            </div>
          </div>

          {/* Kalemler */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{t("admin.erp.satisSiparisleri.form.kalemler")} *</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append({ urunId: "", miktar: 1, birimFiyat: 0, sira: fields.length })}
                disabled={isLocked}
              >
                <Plus className="mr-1 size-3" /> {t("admin.erp.satisSiparisleri.form.kalemEkle")}
              </Button>
            </div>
            {form.formState.errors.items?.root && (
              <p className="text-xs text-destructive">{form.formState.errors.items.root.message}</p>
            )}
            {fields.map((field, idx) => (
              <div
                key={field.id}
                className="grid grid-cols-1 sm:grid-cols-[minmax(220px,1fr)_100px_100px_36px] gap-2 items-end"
              >
                {/* Ürün */}
                <div className="space-y-1">
                  {idx === 0 && <Label className="text-xs">{t("admin.erp.satisSiparisleri.form.urun")}</Label>}
                  <UrunCombobox
                    urunler={urunler}
                    value={form.watch(`items.${idx}.urunId`)}
                    onChange={(v) => handleUrunChange(idx, v)}
                    placeholder={t("admin.erp.satisSiparisleri.form.urunPlaceholder")}
                    disabled={isLocked}
                    error={!!form.formState.errors.items?.[idx]?.urunId}
                  />
                  {form.formState.errors.items?.[idx]?.urunId && (
                    <p className="text-xs text-destructive">{form.formState.errors.items[idx]?.urunId?.message}</p>
                  )}
                </div>
                {/* Miktar */}
                <div className="space-y-1">
                  {idx === 0 && <Label className="text-xs">{t("admin.erp.satisSiparisleri.form.miktar")}</Label>}
                  <Input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    className="h-8 text-sm"
                    {...form.register(`items.${idx}.miktar`)}
                    disabled={isLocked}
                  />
                  {form.formState.errors.items?.[idx]?.miktar && (
                    <p className="text-xs text-destructive">{form.formState.errors.items[idx]?.miktar?.message}</p>
                  )}
                </div>
                {/* Fiyat */}
                <div className="space-y-1">
                  {idx === 0 && <Label className="text-xs">{t("admin.erp.satisSiparisleri.form.fiyat")}</Label>}
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 text-sm"
                    {...form.register(`items.${idx}.birimFiyat`)}
                    disabled={isLocked}
                  />
                  {form.formState.errors.items?.[idx]?.birimFiyat && (
                    <p className="text-xs text-destructive">{form.formState.errors.items[idx]?.birimFiyat?.message}</p>
                  )}
                </div>
                {/* Sil */}
                <div className="justify-self-end sm:justify-self-auto">
                  {idx === 0 && <div className="hidden sm:block h-4" />}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={() => remove(idx)}
                    disabled={fields.length === 1 || isLocked}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* İskonto ve Açıklama */}
          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4">
            <div className="space-y-1">
              <Label>Ekstra İskonto %</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.01"
                {...form.register("ekstraIndirimOrani")}
                disabled={isLocked}
              />
              {form.formState.errors.ekstraIndirimOrani && (
                <p className="text-xs text-destructive">{form.formState.errors.ekstraIndirimOrani.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.satisSiparisleri.form.aciklama")}</Label>
                <Input
                  {...form.register("aciklama")}
                  placeholder={t("admin.erp.satisSiparisleri.form.aciklamaPlaceholder")}
                  disabled={isLocked}
                />
            </div>
          </div>

          <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3">
            <div className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Ara Toplam</span>
                <span className="font-medium tabular-nums">
                  {totals.araToplam.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
                </span>
              </div>
              {totals.iskontoTutar > 0 && (
                <div className="flex items-center justify-between text-destructive">
                  <span>İskonto</span>
                  <span className="font-medium tabular-nums">
                    -{totals.iskontoTutar.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">KDV</span>
                <span className="font-medium tabular-nums">
                  {totals.kdvToplam.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
                </span>
              </div>
              <div className="flex items-center justify-between border-t pt-1">
                <span className="font-semibold">Genel Toplam</span>
                <span className="font-semibold tabular-nums">
                  {totals.genelToplam.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
                </span>
              </div>
            </div>
          </div>

          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {t("admin.common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || isLocked}>
              {busy ? t("admin.erp.common.saving") : isEdit ? t("admin.common.save") : t("admin.common.save")}
            </Button>

          </SheetFooter>
        </SheetForm>
      </SheetContent>
    </Sheet>
  );
}

// -- Müşteri arama Combobox (SP-1) --

interface MusteriComboboxProps {
  selectedLabel?: string | null;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  error?: boolean;
}

function MusteriCombobox({ selectedLabel, value, onChange, placeholder, disabled, error }: MusteriComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const term = search.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(term), 220);
    return () => window.clearTimeout(timer);
  }, [term]);
  const candidates = useListMusterilerAdminQuery(
    { tur: 'musteri', gorunum: 'musteriler', search: debouncedSearch || undefined, limit: 50 },
    { skip: !open },
  );
  const loading = term !== debouncedSearch || candidates.isFetching;
  const items = loading || candidates.isError ? [] : candidates.currentData?.items ?? [];

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) { setSearch(''); setDebouncedSearch(''); }
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={`h-9 w-full justify-between text-sm font-normal ${error ? "border-destructive ring-[length:var(--panel-appearance-ring-93e20626b)] ring-destructive" : ""}`}
          disabled={disabled}
        >
          <span className="truncate">{value ? selectedLabel ?? "Müşteri yükleniyor…" : placeholder}</span>
          <ChevronsUpDown className="ml-2 size-3.5 shrink-0 opacity-[var(--panel-appearance-opacity-d2cbad71f)]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Müşteri adı veya kodu…" value={search} onValueChange={setSearch} />
          <CommandList>
            {loading ? <p role="status" className="p-3 text-sm">Müşteriler aranıyor…</p>
              : candidates.isError ? <p role="alert" className="p-3 text-sm text-destructive">Müşteriler aranamadı. Yeniden deneyin.</p>
              : !items.length && <CommandEmpty>Müşteri bulunamadı.</CommandEmpty>}
            <CommandGroup>
              {items.map((m) => (
                <CommandItem
                  key={m.id}
                  value={m.id}
                  onSelect={() => { onChange(m.id); changeOpen(false); }}
                >
                  <Check className={`mr-2 size-4 ${value === m.id ? "opacity-[var(--panel-appearance-opacity-6b86b273f)]" : "opacity-[var(--panel-appearance-opacity-5feceb66f)]"}`} />
                  {m.ad} · {m.kod}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// -- Ürün arama Combobox --

interface UrunComboboxProps {
  urunler: { id: string; kod: string; ad: string }[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  error?: boolean;
}

function UrunCombobox({ urunler, value, onChange, placeholder, disabled, error }: UrunComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = urunler.find((u) => u.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={`h-8 w-full justify-between text-sm font-normal ${error ? "border-destructive ring-[length:var(--panel-appearance-ring-93e20626b)] ring-destructive" : ""}`}
          disabled={disabled}
        >
          <span className="truncate">{selected ? `${selected.kod} — ${selected.ad}` : placeholder}</span>
          <ChevronsUpDown className="ml-2 size-3.5 shrink-0 opacity-[var(--panel-appearance-opacity-d2cbad71f)]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder="Ürün ara..." />
          <CommandList>
            <CommandEmpty>Sonuç bulunamadı.</CommandEmpty>
            <CommandGroup>
              {urunler.map((u) => (
                <CommandItem
                  key={u.id}
                  value={`${u.kod} ${u.ad}`}
                  onSelect={() => { onChange(u.id); setOpen(false); }}
                >
                  <Check className={`mr-2 size-4 ${value === u.id ? "opacity-[var(--panel-appearance-opacity-6b86b273f)]" : "opacity-[var(--panel-appearance-opacity-5feceb66f)]"}`} />
                  {u.kod} — {u.ad}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
