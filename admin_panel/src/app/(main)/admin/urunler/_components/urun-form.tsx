"use client";

// =============================================================
// FILE: src/app/(main)/admin/urunler/_components/urun-form.tsx
// Paspas ERP — Ürün oluştur / düzenle formu (3 sekme)
// =============================================================

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import type { Resolver } from "react-hook-form";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AdminImageUploadField } from "@/app/(main)/admin/_components/common/AdminImageUploadField";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetBody, SheetForm, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { useListCategoriesAdminQuery } from "@/integrations/endpoints/admin/categories_admin.endpoints";
import {
  useListBirimlerAdminQuery,
  useListKaliplarAdminQuery,
} from "@/integrations/endpoints/admin/erp/tanimlar_admin.endpoints";
import {
  useCreateUrunAdminMutation,
  useDeleteUrunReceteAdminMutation,
  useGetNextCodeAdminQuery,
  useGetUrunReceteAdminQuery,
  useListUrunlerAdminQuery,
  useListUrunMedyaAdminQuery,
  useSaveUrunMedyaAdminMutation,
  useSaveUrunReceteAdminMutation,
  useUpdateUrunAdminMutation,
} from "@/integrations/endpoints/admin/erp/urunler_admin.endpoints";
import { useListSubCategoriesAdminQuery } from "@/integrations/endpoints/admin/subcategories_admin.endpoints";
import type { CategoryDto } from "@/integrations/shared/category.types";
import type { ReceteKalemDto } from "@/integrations/shared/erp/receteler.types";
import { receteGrubunaGoreSirala } from "@/lib/recete-grup-sirasi";
import type {
  OperasyonTipi,
  TedarikTipi,
  UrunCreatePayload,
  UrunDto,
  UrunKategori,
} from "@/integrations/shared/erp/urunler.types";

// ── Schema ────────────────────────────────────────────────────
const operasyonSchema = z.object({
  operasyonAdi: z.string().min(1, "required"),
  sira: z.coerce.number().int().min(1).default(1),
  uretilenUrunId: z.string().nullable().optional(),
  kalipId: z.string().optional(),
  hazirlikSuresiDk: z.coerce.number().int().min(0).default(60),
  cevrimSuresiSn: z.coerce.number().min(0).default(45),
  montaj: z.boolean().default(false),
  isActive: z.boolean().optional(),
  makineler: z.array(z.object({ makineId: z.string(), oncelikSira: z.number().int().min(1) })).optional(),
});

const birimDonusumSchema = z.object({
  hedefBirim: z.string().min(1, "required"),
  carpan: z.coerce.number().min(0.0001),
});

const schema = z.object({
  kategori: z.string().min(1).max(32).default("urun"),
  tedarikTipi: z.enum(["uretim", "satin_alma", "fason"]).default("uretim"),
  urunGrubu: z.string().optional(),
  altGrup: z.string().optional(),
  kod: z.string().min(1, "kodRequired"),
  ad: z.string().min(1, "adRequired"),
  aciklama: z.string().optional(),
  birim: z.string().min(1, "birimRequired"),
  renk: z.string().optional(),
  stok: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().min(0).default(0)),
  kritikStok: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().min(0).default(0)),
  stokTakipAktif: z.boolean().default(true),
  birimFiyat: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number().positive("positive").optional(),
  ),
  kdvOrani: z.preprocess((v) => (v === "" || v == null ? 20 : Number(v)), z.number().min(0).max(100).default(20)),
  operasyonTipi: z.enum(["tek_tarafli", "cift_tarafli"]).nullable().optional(),
  isActive: z.boolean().default(true),
  operasyonlar: z.array(operasyonSchema).optional(),
  birimDonusumleri: z.array(birimDonusumSchema).optional(),
});

type FormValues = z.infer<typeof schema>;

function getApiErrorMessage(error: unknown, tError: (key: string) => string): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const data = (error as { data?: unknown }).data;
  if (!data || typeof data !== "object") return undefined;
  const apiError = (data as { error?: unknown }).error;
  if (!apiError || typeof apiError !== "object") return undefined;
  const message = (apiError as { message?: unknown }).message;
  if (typeof message !== "string") return undefined;
  const knownKeys = new Set([
    "urun_kodu_zaten_var",
    "gecersiz_urun_grubu",
    "gecersiz_recete_malzeme",
    "urun_kategorisi_operasyon_desteklemiyor",
    "urun_kategorisi_recete_desteklemiyor",
  ]);
  return knownKeys.has(message) ? tError(message) : message;
}

function getValidationMessage(message: string | undefined, tValidation: (key: string) => string): string | undefined {
  if (!message) return undefined;
  const knownKeys = new Set(["required", "kodRequired", "adRequired", "birimRequired", "positive"]);
  return knownKeys.has(message) ? tValidation(message) : message;
}

// ── Props ─────────────────────────────────────────────────────
interface UrunFormProps {
  open: boolean;
  onClose: () => void;
  urun?: UrunDto | null;
  copyMode?: boolean;
}

function nextCopyCode(code: string): string {
  const match = /^(.*?)(\d+)$/.exec(code);
  if (!match) return `${code}-1`;
  const value = Number(match[2]);
  if (!Number.isSafeInteger(value)) return `${code}-1`;
  return `${match[1]}${String(value + 1).padStart(match[2].length, "0")}`;
}

const TEDARIK_OPTIONS: TedarikTipi[] = ["uretim", "satin_alma", "fason"];
const OPERASYON_OPTIONS: OperasyonTipi[] = ["tek_tarafli", "cift_tarafli"];

// ── Component ─────────────────────────────────────────────────
export default function UrunForm({ open, onClose, urun, copyMode = false }: UrunFormProps) {
  const { t } = useLocaleContext();
  const isEdit = !!urun && !copyMode;
  const isPrefilled = !!urun;
  const [create, createState] = useCreateUrunAdminMutation();
  const [update, updateState] = useUpdateUrunAdminMutation();
  const [saveDraftMedya, saveDraftMedyaState] = useSaveUrunMedyaAdminMutation();
  const [saveDraftRecete, saveDraftReceteState] = useSaveUrunReceteAdminMutation();
  const busy =
    createState.isLoading || updateState.isLoading || saveDraftMedyaState.isLoading || saveDraftReceteState.isLoading;
  const [activeTab, setActiveTab] = useState("bilgiler");
  const [draftReceteRows, setDraftReceteRows] = useState<ReceteRow[]>([]);
  const [draftReceteAciklama, setDraftReceteAciklama] = useState("");
  const [draftReceteHedefMiktar, setDraftReceteHedefMiktar] = useState(1);
  const [draftMediaUrls, setDraftMediaUrls] = useState<string[]>([]);
  const [draftCoverUrl, setDraftCoverUrl] = useState("");

  const { data: kalipData } = useListKaliplarAdminQuery({});
  const { data: categoryData } = useListCategoriesAdminQuery({ limit: 50, sort: "display_order", order: "asc" });
  const { data: birimlerData } = useListBirimlerAdminQuery();
  // V20/R1 — operasyonun "Üretilen yarımamul" seçenekleri: ürünün aktif reçetesindeki
  // operasyonel_ym kalemleri. Yalnız düzenleme modunda (ürünün id'si varsa) çekilir.
  const { currentData: receteForOps, isFetching: copyRecipeLoading, isError: copyRecipeError } = useGetUrunReceteAdminQuery(urun?.id ?? "", { skip: !urun?.id });
  const { currentData: copyMedia, isFetching: copyMediaLoading, isError: copyMediaError } = useListUrunMedyaAdminQuery(urun?.id ?? "", { skip: !copyMode || !urun?.id });
  const copyPrefilledId = useRef<string | null>(null);
  const restoredAltGroupId = useRef<string | null>(null);
  const operasyonelYmSecenekleri = (receteForOps?.items ?? [])
    .filter((k) => k.malzemeKategori === "operasyonel_ym" && k.urunId)
    .map((k) => ({ id: k.urunId, ad: k.malzemeAd ?? k.malzemeKod ?? k.urunId }));
  const kaliplar = kalipData?.items ?? [];
  const categories = (categoryData ?? []) as CategoryDto[];
  const birimler = birimlerData?.items ?? [];
  const birimKodlari = birimler.map((b) => b.kod);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      kategori: "urun",
      tedarikTipi: "uretim",
      urunGrubu: "",
      altGrup: "",
      kod: "",
      ad: "",
      aciklama: "",
      birim: "adet",
      renk: "",
      stok: 0,
      kritikStok: 0,
      stokTakipAktif: true,
      kdvOrani: 20,
      operasyonTipi: "tek_tarafli",
      isActive: true,
      operasyonlar: [],
      birimDonusumleri: [],
    },
  });

  const { fields: opFields, replace: replaceOps } = useFieldArray({
    control: form.control,
    name: "operasyonlar",
  });

  const {
    fields: donusumFields,
    append: appendDonusum,
    remove: removeDonusum,
  } = useFieldArray({
    control: form.control,
    name: "birimDonusumleri",
  });

  const watchKategori = form.watch("kategori");

  // Auto-suggest next product code for new products
  const { data: nextCodeData, refetch: refetchNextCode } = useGetNextCodeAdminQuery(
    { kategori: watchKategori },
    { skip: isPrefilled },
  );
  const watchTedarikTipi = form.watch("tedarikTipi");
  const watchOperasyonTipi = form.watch("operasyonTipi");
  const watchUrunGrubu = form.watch("urunGrubu");
  const watchAd = form.watch("ad");
  const watchRenk = form.watch("renk");
  const selectedCategory = categories.find((item) => item.kod === watchKategori);
  const { currentData: subCategoryData, isFetching: subCategoriesFetching } = useListSubCategoriesAdminQuery(
    selectedCategory
      ? { category_id: selectedCategory.id, is_active: true, sort: "display_order", order: "asc", limit: 200 }
      : { is_active: true, sort: "display_order", order: "asc", limit: 200 },
    { skip: !selectedCategory },
  );
  const allCategorySubGroups = subCategoryData ?? [];
  const categorySubGroups = allCategorySubGroups.filter((item) => !item.parent_id);
  const selectedGroup = categorySubGroups.find((item) => item.name === watchUrunGrubu);
  const categoryAltGroups = selectedGroup
    ? allCategorySubGroups.filter((item) => item.parent_id === selectedGroup.id)
    : [];
  const receteKategoriKodlari = useMemo(
    () =>
      Array.from(
        new Set([...categories.filter((item) => item.recetede_kullanilabilir).map((item) => item.kod), "operasyonel_ym"]),
      ),
    [categories],
  );
  const productionFieldsEnabled = selectedCategory?.uretim_alanlari_aktif ?? false;
  const operationTypeRequired = selectedCategory?.operasyon_tipi_gerekli ?? false;
  const recipeOwnerEnabled = productionFieldsEnabled;
  const showProductionFields = productionFieldsEnabled && watchTedarikTipi === "uretim";
  const isRecipeDrivenFinalProduct = watchKategori === "urun" && showProductionFields;
  const showOperasyonTipi = operationTypeRequired && showProductionFields && !isRecipeDrivenFinalProduct;

  useEffect(() => {
    if (activeTab === "operasyonlar" && !showProductionFields) {
      setActiveTab("bilgiler");
      return;
    }
    if (activeTab === "recete" && !recipeOwnerEnabled) {
      setActiveTab("bilgiler");
    }
  }, [activeTab, recipeOwnerEnabled, showProductionFields]);

  // Auto-generate operation names for NEW products
  useEffect(() => {
    if (isPrefilled) return;
    if (!showProductionFields) {
      replaceOps([]);
      return;
    }

    const rawName = watchAd || tForm("defaultProductName");
    const renk = watchRenk?.trim();
    const name = renk && !rawName.toLowerCase().includes(renk.toLowerCase()) ? `${rawName} ${renk}` : rawName;
    if (!operationTypeRequired) {
      replaceOps([{ operasyonAdi: name, sira: 1, hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false }]);
    } else if (watchOperasyonTipi === "cift_tarafli") {
      replaceOps([
        { operasyonAdi: `${name} - Sol`, sira: 1, hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false },
        { operasyonAdi: `${name} - Sağ`, sira: 2, hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false },
      ]);
    } else {
      replaceOps([{ operasyonAdi: name, sira: 1, hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- replaceOps identity changes every render, safe to omit
  }, [watchOperasyonTipi, watchAd, watchRenk, showProductionFields, isPrefilled, operationTypeRequired]);

  // Handle operasyonTipi change for EXISTING products — event-driven, not effect-based
  const prevKategoriRef = useRef<string | null>(null);
  function handleOperasyonTipiChange(newTipi: OperasyonTipi) {
    form.setValue("operasyonTipi", newTipi, { shouldDirty: true });

    if (!showOperasyonTipi) return;
    const currentOps = form.getValues("operasyonlar") ?? [];
    const baseName = form.getValues("ad") || tForm("defaultProductName");

    if (newTipi === "cift_tarafli") {
      const first = currentOps[0] ?? { hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false };
      replaceOps([
        { ...first, operasyonAdi: `${baseName} - Sol`, sira: 1 },
        {
          operasyonAdi: `${baseName} - Sağ`,
          sira: 2,
          kalipId: first.kalipId,
          hazirlikSuresiDk: first.hazirlikSuresiDk,
          cevrimSuresiSn: first.cevrimSuresiSn,
          montaj: false,
        },
      ]);
    } else {
      const first = currentOps[0] ?? { hazirlikSuresiDk: 60, cevrimSuresiSn: 45, montaj: false };
      replaceOps([{ ...first, operasyonAdi: baseName, sira: 1 }]);
    }
  }

  useEffect(() => {
    if (!selectedCategory) return;

    const currentKategori = selectedCategory.kod;
    const previousKategori = prevKategoriRef.current;
    prevKategoriRef.current = currentKategori;

    if (!isPrefilled) {
      const nextTedarik = selectedCategory.varsayilan_tedarik_tipi as TedarikTipi;
      if (form.getValues("tedarikTipi") !== nextTedarik) {
        form.setValue("tedarikTipi", nextTedarik, { shouldDirty: true });
      }

      const nextOperation = selectedCategory.varsayilan_operasyon_tipi as OperasyonTipi | null;
      if (!operationTypeRequired) {
        if (form.getValues("operasyonTipi") !== null) {
          form.setValue("operasyonTipi", null, { shouldDirty: true });
        }
      } else if (nextOperation && form.getValues("operasyonTipi") !== nextOperation) {
        form.setValue("operasyonTipi", nextOperation, { shouldDirty: true });
      }

      const nextBirim = selectedCategory.varsayilan_birim?.trim() || "adet";
      if (form.getValues("birim") !== nextBirim) {
        form.setValue("birim", nextBirim, { shouldDirty: true });
      }
      return;
    }

    if (previousKategori === null || previousKategori === currentKategori) {
      return;
    }

    const nextTedarik = selectedCategory.varsayilan_tedarik_tipi as TedarikTipi;
    if (form.getValues("tedarikTipi") !== nextTedarik) {
      form.setValue("tedarikTipi", nextTedarik, { shouldDirty: true });
    }

    const nextOperation = selectedCategory.varsayilan_operasyon_tipi as OperasyonTipi | null;
    if (!operationTypeRequired) {
      if (form.getValues("operasyonTipi") !== null) {
        form.setValue("operasyonTipi", null, { shouldDirty: true });
      }
    } else if (nextOperation && form.getValues("operasyonTipi") !== nextOperation) {
      form.setValue("operasyonTipi", nextOperation, { shouldDirty: true });
    }

    const nextBirim = selectedCategory.varsayilan_birim?.trim() || "adet";
    if (form.getValues("birim") !== nextBirim) {
      form.setValue("birim", nextBirim, { shouldDirty: true });
    }
  }, [selectedCategory, isPrefilled, form, operationTypeRequired]);

  useEffect(() => {
    if (!open || subCategoriesFetching || !subCategoryData) return;
    const currentGroup = (form.getValues("urunGrubu") || "").trim();
    if (!currentGroup) return;

    if (categorySubGroups.length === 0) {
      form.setValue("urunGrubu", "", { shouldDirty: true });
      form.setValue("altGrup", "", { shouldDirty: true });
      return;
    }

    const isValid = categorySubGroups.some((item) => item.name === currentGroup);
    if (!isValid) {
      form.setValue("urunGrubu", "", { shouldDirty: true });
      form.setValue("altGrup", "", { shouldDirty: true });
    }
  }, [categorySubGroups, form, open, subCategoryData, subCategoriesFetching]);

  useEffect(() => {
    if (!open || subCategoriesFetching || !subCategoryData || !selectedGroup) return;
    const currentAltGroup = (form.getValues("altGrup") || "").trim();
    if (!currentAltGroup) return;
    const isValid = categoryAltGroups.some((item) => item.name === currentAltGroup);
    if (!isValid) form.setValue("altGrup", "", { shouldDirty: true });
  }, [categoryAltGroups, form, open, selectedGroup, subCategoryData, subCategoriesFetching]);

  useEffect(() => {
    if (!open || isPrefilled || categories.length === 0) return;
    const currentKategori = form.getValues("kategori");
    if (categories.some((item) => item.kod === currentKategori)) return;

    const nextKategori = categories[0]?.kod;
    if (!nextKategori) return;

    form.setValue("kategori", nextKategori, { shouldDirty: false });
  }, [categories, open, isPrefilled, form]);

  // Auto-fill kod from next-code suggestion (only for new products, only if user hasn't typed)
  useEffect(() => {
    if (isPrefilled || !nextCodeData?.kod) return;
    const currentKod = form.getValues("kod");
    // Only auto-fill if empty or matches a previous auto-suggestion pattern
    if (!currentKod || /^(URN|YM|HM)-\d{4}$/.test(currentKod)) {
      form.setValue("kod", nextCodeData.kod);
    }
  }, [nextCodeData, isPrefilled, form]);

  // Reset form when sheet opens or urun changes
  useEffect(() => {
    if (!open) return;
    prevKategoriRef.current = null;
    setActiveTab("bilgiler");
    setDraftReceteRows([]);
    setDraftReceteHedefMiktar(1);
    setDraftMediaUrls([]);
    setDraftCoverUrl("");
    copyPrefilledId.current = null;
    restoredAltGroupId.current = null;
    if (urun) {
      // Reset ref so the edit effect doesn't trigger on form load
      form.reset({
        kategori: urun.kategori ?? "urun",
        tedarikTipi: urun.tedarikTipi ?? "uretim",
        urunGrubu: urun.urunGrubu ?? "",
        altGrup: urun.altGrup ?? "",
        kod: copyMode ? nextCopyCode(urun.kod) : urun.kod,
        ad: urun.ad,
        aciklama: urun.aciklama ?? "",
        birim: urun.birim,
        renk: urun.renk ?? "",
        stok: copyMode ? 0 : (urun.stok ?? 0),
        kritikStok: urun.kritikStok ?? 0,
        stokTakipAktif: urun.stokTakipAktif ?? true,
        birimFiyat: urun.birimFiyat ?? undefined,
        kdvOrani: urun.kdvOrani ?? 20,
        operasyonTipi:
          urun.operasyonTipi ??
          (categories.find((item) => item.kod === (urun.kategori ?? "urun"))
            ?.varsayilan_operasyon_tipi as OperasyonTipi | null) ??
          "tek_tarafli",
        isActive: urun.isActive,
        operasyonlar:
          urun.operasyonlar?.map((op) => ({
            operasyonAdi: op.operasyonAdi,
            sira: op.sira,
            uretilenUrunId: op.uretilenUrunId ?? null,
            kalipId: op.kalipId ?? undefined,
            hazirlikSuresiDk: op.hazirlikSuresiDk,
            cevrimSuresiSn: op.cevrimSuresiSn,
            montaj: op.montaj,
            isActive: op.isActive,
            makineler: op.makineler.map((machine) => ({ makineId: machine.makineId, oncelikSira: machine.oncelikSira })),
          })) ?? [],
        birimDonusumleri:
          urun.birimDonusumleri?.map((d) => ({
            hedefBirim: d.hedefBirim,
            carpan: d.carpan,
          })) ?? [],
      });
    } else {
      form.reset({
        kategori: categories[0]?.kod ?? "urun",
        tedarikTipi: (categories[0]?.varsayilan_tedarik_tipi as TedarikTipi | undefined) ?? "uretim",
        urunGrubu: "",
        altGrup: "",
        kod: "",
        ad: "",
        aciklama: "",
        birim: categories[0]?.varsayilan_birim?.trim() || "adet",
        renk: "",
        stok: 0,
        kritikStok: 0,
        stokTakipAktif: true,
        kdvOrani: 20,
        operasyonTipi: (categories[0]?.varsayilan_operasyon_tipi as OperasyonTipi | null | undefined) ?? null,
        isActive: true,
        operasyonlar: [],
        birimDonusumleri: [],
      });
    }
  }, [open, urun, categories, form.reset, copyMode]);

  useEffect(() => {
    if (!open || !urun || !subCategoryData || subCategoriesFetching || restoredAltGroupId.current === urun.id) return;
    const sourceAltGroup = urun.altGrup?.trim();
    if (sourceAltGroup && !categoryAltGroups.some((item) => item.name === sourceAltGroup)) return;
    restoredAltGroupId.current = urun.id;
    if (sourceAltGroup) form.setValue("altGrup", sourceAltGroup, { shouldDirty: false });
  }, [open, urun, subCategoryData, subCategoriesFetching, categoryAltGroups, form]);

  useEffect(() => {
    if (!open || !copyMode || !urun || copyPrefilledId.current === urun.id || copyRecipeLoading || copyMediaLoading || receteForOps === undefined || copyMedia === undefined) return;
    if (copyRecipeError || copyMediaError) return;
    setDraftReceteAciklama(receteForOps?.aciklama ?? "");
    setDraftReceteHedefMiktar(receteForOps?.hedefMiktar ?? 1);
    setDraftReceteRows((receteForOps?.items ?? []).map((item) => ({
      key: crypto.randomUUID(), urunId: item.urunId, miktar: item.miktar,
      aciklama: item.aciklama ?? "", sira: item.sira, fireOrani: item.fireOrani,
    })));
    setDraftMediaUrls((copyMedia ?? []).map((item) => item.url));
    setDraftCoverUrl((copyMedia ?? []).find((item) => item.isCover)?.url ?? copyMedia?.[0]?.url ?? "");
    copyPrefilledId.current = urun.id;
  }, [open, copyMode, urun, copyRecipeLoading, copyMediaLoading, copyRecipeError, copyMediaError, receteForOps, copyMedia]);

  async function onSubmit(values: FormValues) {
    if (copyMode && (!urun || copyRecipeLoading || copyMediaLoading || copyRecipeError || copyMediaError || receteForOps === undefined || copyMedia === undefined || copyPrefilledId.current !== urun.id)) {
      toast.error("Kopyalanacak ürünün reçete ve medya bilgileri yüklenemedi.");
      return;
    }
    const coverUrl = draftCoverUrl || draftMediaUrls[0];
    const shouldWarnMissingRecipe = recipeOwnerEnabled;
    const payload: UrunCreatePayload = {
      ...values,
      aciklama: values.aciklama?.trim() || undefined,
      renk: values.renk?.trim() || undefined,
      imageUrl: !isEdit && coverUrl ? coverUrl : undefined,
      imageAlt: !isEdit && coverUrl ? (copyMode ? (urun?.imageAlt ?? undefined) : values.ad.trim()) : undefined,
      operasyonTipi: showOperasyonTipi ? values.operasyonTipi : null,
      operasyonlar: values.operasyonlar?.map((op) => ({
        ...op,
        kalipId: op.kalipId === "none" ? undefined : op.kalipId,
        uretilenUrunId: op.uretilenUrunId === "none" ? null : (op.uretilenUrunId ?? null),
      })),
    };

    try {
      if (isEdit && urun) {
        await update({ id: urun.id, body: payload }).unwrap();
        toast.success(t("admin.erp.common.updated", { item: t("admin.erp.urunler.singular") }));
      } else {
        const created = await create(payload).unwrap();
        const draftValidRows = recipeOwnerEnabled ? draftReceteRows.filter((row) => row.urunId) : [];
        const validRows = draftValidRows.map(({ key: _key, aciklama, ...row }, idx) => ({
          ...row,
          aciklama: aciklama.trim() || undefined,
          fireOrani: row.fireOrani ?? 0,
          sira: copyMode ? idx + 1 : draftValidRows.length - idx,
        }));
        if (validRows.length > 0 || draftReceteAciklama.trim()) {
          await saveDraftRecete({
            urunId: created.id,
            aciklama: draftReceteAciklama.trim() || undefined,
            hedefMiktar: draftReceteHedefMiktar,
            items: validRows,
          }).unwrap();
        }
        if (copyMode && payload.operasyonlar?.length) {
          await update({ id: created.id, body: { operasyonTipi: urun?.operasyonTipi ?? null, operasyonlar: payload.operasyonlar } }).unwrap();
        }
        if (draftMediaUrls.length > 0) {
          await saveDraftMedya({
            urunId: created.id,
            items: draftMediaUrls.map((url, idx) => ({
              tip: copyMedia?.find((item) => item.url === url)?.tip ?? "image",
              url,
              storageAssetId: copyMedia?.find((item) => item.url === url)?.storageAssetId ?? undefined,
              baslik: copyMode ? (copyMedia?.find((item) => item.url === url)?.baslik ?? undefined) : values.ad.trim(),
              sira: idx + 1,
              isCover: url === (coverUrl || draftMediaUrls[0]),
            })),
          }).unwrap();
        }
        toast.success(t("admin.erp.common.created", { item: t("admin.erp.urunler.singular") }));
        if (shouldWarnMissingRecipe && validRows.length === 0) {
          toast.warning("Urun olusturuldu. Bu urune recete olusturun.", { duration: 7000 });
        }
        // Reset form and draft states for next create
        form.reset({
          kategori: categories[0]?.kod ?? "urun",
          tedarikTipi: (categories[0]?.varsayilan_tedarik_tipi as TedarikTipi | undefined) ?? "uretim",
          urunGrubu: "",
          altGrup: "",
          kod: "",
          ad: "",
          aciklama: "",
          birim: categories[0]?.varsayilan_birim ?? "adet",
          renk: "",
          stok: 0,
          kritikStok: 0,
          stokTakipAktif: true,
          birimFiyat: undefined,
          kdvOrani: 20,
          operasyonTipi: (categories[0]?.varsayilan_operasyon_tipi as OperasyonTipi | null | undefined) ?? null,
          isActive: true,
          operasyonlar: [],
          birimDonusumleri: [],
        });
        setDraftReceteRows([]);
        setDraftReceteAciklama("");
        setDraftMediaUrls([]);
        setDraftCoverUrl("");
        // Refetch next code so the new product gets a fresh code suggestion
        if (!isPrefilled) refetchNextCode();
      }
      onClose();
    } catch (err: unknown) {
      toast.error(
        getApiErrorMessage(err, (key) => t(`admin.erp.urunler.errors.${key}`)) ?? t("admin.erp.common.operationFailed"),
      );
    }
  }

  const tForm = (key: string) => t(`admin.erp.urunler.form.${key}`);
  const tValidation = (key: string) => t(`admin.erp.urunler.validation.${key}`);
  const formatKategoriFallback = (k: string) => {
    const categoryName = categories.find((item) => item.kod === k)?.name?.trim();
    if (categoryName) return categoryName;
    return k
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };
  const tKategori = (k: string) => t(`admin.erp.urunler.kategoriLabel.${k}`, undefined, formatKategoriFallback(k));
  const tTedarik = (k: string) => t(`admin.erp.urunler.tedarikTipiLabel.${k}`);
  const tOperasyon = (k: string) => t(`admin.erp.urunler.operasyonTipiLabel.${k}`);
  const handleDraftMediaChange = (nextUrls: string[]) => {
    setDraftMediaUrls(nextUrls);
    if (nextUrls.length === 0) {
      setDraftCoverUrl("");
      return;
    }
    if (!draftCoverUrl || !nextUrls.includes(draftCoverUrl)) {
      setDraftCoverUrl(nextUrls[0]);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        scroll="body"
        style={isEdit && activeTab === "recete" ? { "--panel-sheet-width": "72rem" } as CSSProperties : undefined}
      >
        <SheetHeader>
          <SheetTitle>{copyMode ? "Ürünü Kopyala" : isEdit ? t("admin.erp.urunler.editItem") : t("admin.erp.urunler.newItem")}</SheetTitle>
        </SheetHeader>

        <SheetForm onSubmit={form.handleSubmit(onSubmit)}>
          <SheetBody className="space-y-5">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="w-full">
              <TabsTrigger value="bilgiler" className="flex-1">
                {tForm("tabBilgiler")}
              </TabsTrigger>
              {showProductionFields && (
                <TabsTrigger value="operasyonlar" className="flex-1">
                  {tForm("tabOperasyonlar")}
                </TabsTrigger>
              )}
              {recipeOwnerEnabled && (
                <TabsTrigger value="recete" className="flex-1">
                  {tForm("tabRecete")}
                </TabsTrigger>
              )}
              <TabsTrigger value="medya" className="flex-1">
                {tForm("tabMedya")}
              </TabsTrigger>
            </TabsList>

            {/* ── Tab 1: Ürün Bilgileri ─────────────────────── */}
            <TabsContent value="bilgiler" className="mt-4 space-y-5">
              {/* Kategori + Tedarik Tipi */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("kategori")}</Label>
                  <Select
                    value={form.watch("kategori")}
                    onValueChange={(v) => form.setValue("kategori", v as UrunKategori, { shouldDirty: true })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.length === 0 && (
                        <SelectItem value="__empty" disabled>
                          {tForm("kategoriYok")}
                        </SelectItem>
                      )}
                      {categories
                        .map((item) => item.kod)
                        .map((k) => (
                          <SelectItem key={k} value={k}>
                            {tKategori(k)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>{tForm("tedarikTipi")}</Label>
                  <Select
                    value={form.watch("tedarikTipi")}
                    onValueChange={(v) => form.setValue("tedarikTipi", v as TedarikTipi, { shouldDirty: true })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TEDARIK_OPTIONS.map((k) => (
                        <SelectItem key={k} value={k}>
                          {tTedarik(k)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Kod + Birim */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("kod")} *</Label>
                  <Input {...form.register("kod")} placeholder={tForm("kodPlaceholder")} />
                  {form.formState.errors.kod && (
                    <p className="text-destructive text-xs">
                      {getValidationMessage(form.formState.errors.kod.message, tValidation)}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>{tForm("birim")} *</Label>
                  <Select
                    value={form.watch("birim")}
                    onValueChange={(v) => form.setValue("birim", v, { shouldDirty: true })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tForm("birimPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {birimler.map((b) => (
                        <SelectItem key={b.kod} value={b.kod}>
                          {b.ad}
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">{tForm("digerBirim")}</SelectItem>
                    </SelectContent>
                  </Select>
                  {!birimKodlari.includes(form.watch("birim")) && (
                    <Input
                      className="mt-1"
                      placeholder={tForm("ozelBirimAdi")}
                      value={form.watch("birim")}
                      onChange={(e) => form.setValue("birim", e.target.value, { shouldDirty: true })}
                    />
                  )}
                </div>
              </div>

              {/* Ad */}
              <div className="space-y-1">
                <Label>{tForm("ad")} *</Label>
                <Input {...form.register("ad")} placeholder={tForm("adPlaceholder")} />
                {form.formState.errors.ad && (
                  <p className="text-destructive text-xs">
                    {getValidationMessage(form.formState.errors.ad.message, tValidation)}
                  </p>
                )}
              </div>

              {/* Ürün Grubu + Renk */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("urunGrubu")}</Label>
                  <Select
                    value={form.watch("urunGrubu") || "none"}
                    onValueChange={(v) => {
                      form.setValue("urunGrubu", v === "none" ? "" : v, { shouldDirty: true });
                      form.setValue("altGrup", "", { shouldDirty: true });
                    }}
                    disabled={categorySubGroups.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={categorySubGroups.length > 0 ? tForm("urunGrubuSec") : tForm("urunGrubuYok")}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {categorySubGroups.map((sc) => (
                        <SelectItem key={sc.id} value={sc.name}>
                          {sc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Ürün Alt Grubu</Label>
                  <Select
                    value={form.watch("altGrup") || "none"}
                    onValueChange={(v) => form.setValue("altGrup", v === "none" ? "" : v, { shouldDirty: true })}
                    disabled={categoryAltGroups.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={categoryAltGroups.length > 0 ? "Ürün alt grubu seçin" : "Alt grup yok"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {categoryAltGroups.map((sc) => (
                        <SelectItem key={sc.id} value={sc.name}>
                          {sc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Renk */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("renk")}</Label>
                  <Input {...form.register("renk")} placeholder={tForm("renkPlaceholder")} />
                </div>
              </div>

              {/* Stok + Kritik Stok */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("stok")}</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    {...form.register("stok")}
                    placeholder={tForm("stokPlaceholder")}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{tForm("kritikStok")}</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    {...form.register("kritikStok")}
                    placeholder={tForm("kritikStokPlaceholder")}
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Switch
                  checked={form.watch("stokTakipAktif")}
                  onCheckedChange={(v) => form.setValue("stokTakipAktif", v, { shouldDirty: true })}
                />
                <Label>Stok takibi</Label>
              </div>

              {/* Birim Fiyat + KDV */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{tForm("birimFiyat")}</Label>
                  <Input
                    type="number"
                    step="0.01"
                    {...form.register("birimFiyat")}
                    placeholder={tForm("birimFiyatPlaceholder")}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{tForm("kdvOrani")}</Label>
                  <Input
                    type="number"
                    step="1"
                    {...form.register("kdvOrani")}
                    placeholder={tForm("kdvOraniPlaceholder")}
                  />
                </div>
              </div>

              {/* Açıklama */}
              <div className="space-y-1">
                <Label>{tForm("aciklama")}</Label>
                <Textarea
                  {...form.register("aciklama")}
                  placeholder={tForm("aciklamaPlaceholder")}
                  className="min-h-[var(--panel-appearance-min-h-461c79188)] resize-y"
                />
              </div>

              {/* Birim Dönüşümleri */}
              <Separator />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm">{tForm("birimDonusumleriTitle")}</h3>
                    <p className="mt-0.5 text-muted-foreground text-xs">{tForm("birimDonusumleriHelper")}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => appendDonusum({ hedefBirim: watchKategori === "urun" ? "koli" : "", carpan: 1 })}
                  >
                    <Plus className="mr-1 size-3" /> {tForm("donusumEkle")}
                  </Button>
                </div>
                {donusumFields.map((field, idx) => {
                  const hedefVal = form.watch(`birimDonusumleri.${idx}.hedefBirim`);
                  const carpanVal = form.watch(`birimDonusumleri.${idx}.carpan`);
                  const anaBirim = form.watch("birim") || "birim";
                  return (
                    <div key={field.id} className="space-y-2 rounded-md border p-3">
                      <div className="grid grid-cols-5 items-end gap-2">
                        <div className="col-span-2 space-y-1">
                          <Label className="text-xs">{tForm("hedefBirim")}</Label>
                          <Select
                            value={hedefVal || "custom"}
                            onValueChange={(v) =>
                              form.setValue(`birimDonusumleri.${idx}.hedefBirim`, v === "custom" ? "" : v, {
                                shouldDirty: true,
                              })
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder={tForm("hedefBirimPlaceholder")} />
                            </SelectTrigger>
                            <SelectContent>
                              {birimler
                                .filter((b) => b.kod !== anaBirim)
                                .map((b) => (
                                  <SelectItem key={b.kod} value={b.kod}>
                                    {b.ad}
                                  </SelectItem>
                                ))}
                              <SelectItem value="custom">{tForm("digerBirim")}</SelectItem>
                            </SelectContent>
                          </Select>
                          {hedefVal === "" && (
                            <Input
                              {...form.register(`birimDonusumleri.${idx}.hedefBirim`)}
                              placeholder={tForm("ozelBirimAdi")}
                              className="mt-1"
                            />
                          )}
                        </div>
                        <div className="col-span-2 space-y-1">
                          <Label className="text-xs">{tForm("carpan")}</Label>
                          <Input
                            type="number"
                            step="0.0001"
                            {...form.register(`birimDonusumleri.${idx}.carpan`)}
                            placeholder={tForm("carpanPlaceholder")}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => removeDonusum(idx)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      {/* Visual chain preview */}
                      {hedefVal && Number(carpanVal) > 0 && (
                        <div className="rounded bg-muted/[var(--panel-appearance-color-opacity-28fdae8de)] px-2 py-1 text-muted-foreground text-xs">
                          1 <span className="font-medium text-foreground">{hedefVal}</span>
                          {" = "}
                          <span className="font-medium text-foreground">{carpanVal}</span>{" "}
                          <span className="font-medium text-foreground">{anaBirim}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Aktif */}
              <div className="flex items-center gap-3">
                <Switch checked={form.watch("isActive")} onCheckedChange={(v) => form.setValue("isActive", v)} />
                <Label>{tForm("aktif")}</Label>
              </div>
            </TabsContent>

            {/* ── Tab 2: Operasyonlar ──────────────────────── */}
            {showProductionFields && (
              <TabsContent value="operasyonlar" className="mt-4 space-y-5">
                {/* Operasyon Tipi */}
                {showOperasyonTipi && (
                  <div className="space-y-1">
                    <Label>{tForm("operasyonTipi")}</Label>
                    <Select
                      value={form.watch("operasyonTipi") ?? undefined}
                      onValueChange={(v) => handleOperasyonTipiChange(v as OperasyonTipi)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OPERASYON_OPTIONS.map((k) => (
                          <SelectItem key={k} value={k}>
                            {tOperasyon(k)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {isRecipeDrivenFinalProduct && (
                  <p className="rounded-md border border-dashed bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] px-3 py-2 text-muted-foreground text-sm">
                    Nihai urun operasyonlari recetedeki operasyonel YM kayitlarindan otomatik beslenir. Reçeteyi
                    kaydettiğinizde kalıp, çevrim ve operasyon sayısı buna göre güncellenir.
                  </p>
                )}

                {/* Operasyonlar */}
                {opFields.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="font-semibold text-sm">{tForm("operasyonlarTitle")}</h3>
                    {opFields.map((field, idx) => (
                      <div key={field.id} className="space-y-3 rounded-lg border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">{tForm("operasyonAdi")}</Label>
                            <Input
                              {...form.register(`operasyonlar.${idx}.operasyonAdi`)}
                              disabled={isRecipeDrivenFinalProduct}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">{tForm("kalip")}</Label>
                            <Select
                              value={form.watch(`operasyonlar.${idx}.kalipId`) || "none"}
                              disabled={isRecipeDrivenFinalProduct}
                              onValueChange={(v) =>
                                form.setValue(`operasyonlar.${idx}.kalipId`, v === "none" ? undefined : v, {
                                  shouldDirty: true,
                                })
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder={tForm("kalipSec")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">—</SelectItem>
                                {kaliplar.map((k) => (
                                  <SelectItem key={k.id} value={k.id}>
                                    {k.kod} — {k.ad}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {/* V20/R1 — Üretilen yarımamul: bu operasyon hangi parçayı basar? */}
                        {operasyonelYmSecenekleri.length > 0 && (
                          <div className="space-y-1">
                            <Label className="text-xs">{tForm("uretilenYarimamul")}</Label>
                            <Select
                              value={form.watch(`operasyonlar.${idx}.uretilenUrunId`) || "none"}
                              disabled={isRecipeDrivenFinalProduct}
                              onValueChange={(v) =>
                                form.setValue(
                                  `operasyonlar.${idx}.uretilenUrunId`,
                                  v === "none" ? null : v,
                                  { shouldDirty: true },
                                )
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder={tForm("uretilenYarimamulSec")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">—</SelectItem>
                                {operasyonelYmSecenekleri.map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.ad}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <p className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">
                              {tForm("uretilenYarimamulNot")}
                            </p>
                          </div>
                        )}
                        <div className="grid grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs">{tForm("hazirlikSuresi")}</Label>
                            <Input
                              type="number"
                              {...form.register(`operasyonlar.${idx}.hazirlikSuresiDk`)}
                              disabled={isRecipeDrivenFinalProduct}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">{tForm("cevrimSuresi")}</Label>
                            <Input
                              type="number"
                              step="0.01"
                              {...form.register(`operasyonlar.${idx}.cevrimSuresiSn`)}
                              disabled={isRecipeDrivenFinalProduct}
                            />
                          </div>
                          {/* V2: Montaj toggle — makine atama ekranında gösterilecek */}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {opFields.length === 0 && (
                  <p className="py-4 text-center text-muted-foreground text-sm">{tForm("operasyonYok")}</p>
                )}
              </TabsContent>
            )}

            {/* ── Tab 3: Reçete ────────────────────────────── */}
            {recipeOwnerEnabled && (
              <TabsContent value="recete" className="mt-4">
                {isEdit && urun ? (
                  <ReceteSection
                    key={urun.id}
                    urunId={urun.id}
                    allowedCategoryCodes={receteKategoriKodlari}
                    categoryIds={categories.filter((category) => receteKategoriKodlari.includes(category.kod)).map((category) => category.id)}
                  />
                ) : (
                  <DraftReceteSection
                    birim={form.watch("birim")}
                    allowedCategoryCodes={receteKategoriKodlari}
                    sourceItems={copyMode ? receteForOps?.items : undefined}
                    rows={draftReceteRows}
                    onRowsChange={setDraftReceteRows}
                    aciklama={draftReceteAciklama}
                    onAciklamaChange={setDraftReceteAciklama}
                  />
                )}
              </TabsContent>
            )}

            {/* ── Tab 4: Medya ─────────────────────────────── */}
            <TabsContent value="medya" className="mt-4">
              {isEdit && urun ? (
                <MedyaSection urunId={urun.id} />
              ) : (
                <DraftMedyaSection
                  urls={draftMediaUrls}
                  coverUrl={draftCoverUrl}
                  onUrlsChange={handleDraftMediaChange}
                  onCoverChange={setDraftCoverUrl}
                  disabled={busy}
                />
              )}
            </TabsContent>
          </Tabs>

          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {t("admin.common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || (copyMode && (!urun || copyRecipeLoading || copyMediaLoading || copyRecipeError || copyMediaError || receteForOps === undefined || copyMedia === undefined || copyPrefilledId.current !== urun.id))}>
              {busy ? t("admin.erp.common.saving") : t("admin.common.save")}
            </Button>
          </SheetFooter>
        </SheetForm>
      </SheetContent>
    </Sheet>
  );
}

// ── MedyaSection ──────────────────────────────────────────────
interface DraftMedyaSectionProps {
  urls: string[];
  coverUrl: string;
  onUrlsChange: (urls: string[]) => void;
  onCoverChange: (url: string) => void;
  disabled?: boolean;
}

function DraftMedyaSection({ urls, coverUrl, onUrlsChange, onCoverChange, disabled }: DraftMedyaSectionProps) {
  const { t } = useLocaleContext();
  const tForm = (key: string) => t(`admin.erp.urunler.form.${key}`);

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold text-sm">{tForm("medyaTitle")}</h3>
        <p className="mt-1 text-muted-foreground text-xs">{tForm("medyaDraftHelper")}</p>
      </div>

      <AdminImageUploadField
        label={tForm("medyaTitle")}
        helperText={tForm("medyaHelper")}
        multiple
        bucket="public"
        folder="product-media"
        values={urls}
        onChangeMultiple={onUrlsChange}
        coverValue={coverUrl || urls[0] || ""}
        onSelectAsCover={onCoverChange}
        disabled={disabled}
      />
    </div>
  );
}

interface MedyaSectionProps {
  urunId: string;
}

function MedyaSection({ urunId }: MedyaSectionProps) {
  const { t } = useLocaleContext();
  const tForm = (key: string) => t(`admin.erp.urunler.form.${key}`);
  const { data: medyaData, isLoading, refetch } = useListUrunMedyaAdminQuery(urunId);
  const [saveMedya, saveState] = useSaveUrunMedyaAdminMutation();

  // Derive URLs and cover from server data
  const serverUrls = useMemo(() => (medyaData ?? []).map((m) => m.url).filter(Boolean), [medyaData]);
  const serverValueTypes = useMemo(() => Object.fromEntries((medyaData ?? []).map((m) => [m.url, m.tip])), [medyaData]);
  const serverValueAssetIds = useMemo(
    () =>
      Object.fromEntries(
        (medyaData ?? []).filter((m) => m.storageAssetId).map((m) => [m.url, m.storageAssetId as string]),
      ),
    [medyaData],
  );
  const serverCover = useMemo(
    () => (medyaData ?? []).find((m) => m.isCover)?.url ?? serverUrls[0] ?? "",
    [medyaData, serverUrls],
  );

  // Local UI state for instant feedback
  const [uiUrls, setUiUrls] = useState<string[]>([]);
  const [uiCover, setUiCover] = useState("");

  // Sync from server
  useEffect(() => {
    setUiUrls(serverUrls);
  }, [serverUrls]);

  useEffect(() => {
    setUiCover(serverCover);
  }, [serverCover]);

  // Gallery change: save immediately to backend
  const handleGalleryChange = async (nextUrls: string[]) => {
    setUiUrls(nextUrls);

    const items = nextUrls.map((url, idx) => {
      const existing = (medyaData ?? []).find((m) => m.url === url);
      const isPdf = url.toLowerCase().endsWith(".pdf") || existing?.tip === "pdf";
      return {
        id: existing?.id,
        tip: isPdf ? ("pdf" as const) : ("image" as const),
        url,
        storageAssetId: existing?.storageAssetId ?? undefined,
        baslik: existing?.baslik ?? undefined,
        sira: idx + 1,
        isCover: isPdf ? false : url === (uiCover || nextUrls[0]),
      };
    });

    try {
      await saveMedya({ urunId, items }).unwrap();
      toast.success(tForm("medyaKaydedildi"));
      refetch();
    } catch {
      toast.error(t("admin.erp.common.operationFailed"));
      refetch();
    }
  };

  // Cover change: save immediately
  const handleCoverChange = async (url: string) => {
    setUiCover(url);

    const items = uiUrls.map((u, idx) => {
      const existing = (medyaData ?? []).find((m) => m.url === u);
      return {
        id: existing?.id,
        tip: "image" as const,
        url: u,
        storageAssetId: existing?.storageAssetId ?? undefined,
        baslik: existing?.baslik ?? undefined,
        sira: idx + 1,
        isCover: u === url,
      };
    });

    try {
      await saveMedya({ urunId, items }).unwrap();
      refetch();
    } catch {
      toast.error(t("admin.erp.common.operationFailed"));
      refetch();
    }
  };

  const busy = saveState.isLoading || isLoading;

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-sm">{tForm("medyaTitle")}</h3>

      <AdminImageUploadField
        label={tForm("medyaTitle")}
        helperText={tForm("medyaHelper")}
        multiple
        bucket="public"
        folder="product-media"
        values={uiUrls}
        valueTypes={serverValueTypes}
        valueAssetIds={serverValueAssetIds}
        onChangeMultiple={handleGalleryChange}
        coverValue={uiCover}
        onSelectAsCover={handleCoverChange}
        disabled={busy}
      />
    </div>
  );
}

// ── ReceteSection ─────────────────────────────────────────────
interface ReceteSectionProps {
  urunId: string;
  allowedCategoryCodes: string[];
  categoryIds: string[];
}

interface DraftReceteSectionProps {
  birim: string;
  allowedCategoryCodes: string[];
  sourceItems?: ReceteKalemDto[];
  rows: ReceteRow[];
  onRowsChange: (rows: ReceteRow[]) => void;
  aciklama: string;
  onAciklamaChange: (value: string) => void;
}

interface ReceteRow {
  key: string;
  urunId: string;
  miktar: number;
  aciklama: string;
  sira: number;
  fireOrani?: number;
}

type ReceteMalzemeOption = Pick<UrunDto, "id" | "kategori" | "kod" | "ad" | "birim" | "birimFiyat" | "urunGrubu">;

interface ReceteDuzenlemeSatiri extends Omit<ReceteRow, "urunId"> {
  malzeme: ReceteMalzemeOption | null;
  grupFiltresi: string;
}

interface MalzemeComboboxProps {
  malzemeOptions: ReceteMalzemeOption[];
  value: string;
  onChange: (value: ReceteMalzemeOption | null) => void;
  placeholder: string;
  label: string;
  selectedOption?: ReceteMalzemeOption | null;
  tableCell?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSearchChange?: (query: string) => void;
  loading?: boolean;
  searchFailed?: boolean;
}

function MalzemeCombobox({
  malzemeOptions, value, onChange, placeholder, label, selectedOption, tableCell = false,
  onOpenChange, onSearchChange, loading = false, searchFailed = false,
}: MalzemeComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = selectedOption ?? malzemeOptions.find((m) => m.id === value);

  function changeOpen(nextOpen: boolean) {
    setOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (!nextOpen) onSearchChange?.("");
  }

  return (
    <div className="min-w-0 space-y-1">
      {!tableCell && <Label className="text-xs">{label}</Label>}
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            aria-label={tableCell ? [label, selected?.ad ?? placeholder].join(" · ") : undefined}
            className={tableCell
              ? "h-auto min-h-9 w-full justify-start whitespace-normal py-1.5 text-left font-normal"
              : "w-full justify-between font-normal"}
          >
            {tableCell ? (
              <span className="min-w-0 wrap-anywhere">
                <span className="block">{selected?.ad ?? placeholder}</span>
                {selected?.kod && <span className="block font-mono text-xs text-muted-foreground">{selected.kod}</span>}
              </span>
            ) : (
              <>
                {selected ? `${selected.kod} — ${selected.ad}` : placeholder}
                <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-[var(--panel-appearance-opacity-d2cbad71f)]" />
              </>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command shouldFilter={!onSearchChange}>
            <CommandInput placeholder={placeholder} onValueChange={onSearchChange} />
            <CommandList>
              {loading ? (
                <p className="p-3 text-center text-sm text-muted-foreground" role="status">Malzemeler yükleniyor…</p>
              ) : (
                <CommandEmpty>{searchFailed ? "Malzemeler alınamadı." : "Sonuç bulunamadı."}</CommandEmpty>
              )}
              <CommandGroup>
                {value && (!onSearchChange || malzemeOptions.length > 0) && (
                  <CommandItem
                    value="__clear__"
                    onSelect={() => {
                      onChange(null);
                      changeOpen(false);
                    }}
                  >
                    —
                  </CommandItem>
                )}
                {malzemeOptions.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={`${option.kod} ${option.ad}`}
                    onSelect={() => {
                      onChange(option);
                      changeOpen(false);
                    }}
                  >
                    <Check className={`mr-2 size-4 ${value === option.id ? "opacity-[var(--panel-appearance-opacity-6b86b273f)]" : "opacity-[var(--panel-appearance-opacity-5feceb66f)]"}`} />
                    {option.kod} — {option.ad} ({option.birim})
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function createReceteRow(partial?: Partial<Omit<ReceteRow, "key">>): ReceteRow {
  return {
    key: crypto.randomUUID(),
    urunId: partial?.urunId ?? "",
    miktar: partial?.miktar ?? 1,
    aciklama: partial?.aciklama ?? "",
    sira: partial?.sira ?? 0,
  };
}

function receteKalemToMalzemeOption(item: ReceteKalemDto): ReceteMalzemeOption | null {
  if (!item.urunId) return null;
  return {
    id: item.urunId,
    kategori: item.malzemeKategori ?? "",
    urunGrubu: item.malzemeUrunGrubu ?? null,
    kod: item.malzemeKod || item.urunId,
    ad: item.malzemeAd || item.urunId,
    birim: item.malzemeBirim || "",
    birimFiyat: item.malzemeBirimFiyat,
  };
}

function mergeReceteMalzemeOptions(
  options: ReceteMalzemeOption[],
  receteItems: ReceteKalemDto[] | undefined,
): ReceteMalzemeOption[] {
  if (!receteItems?.length) return options;
  const byId = new Map(options.map((option) => [option.id, option]));
  for (const item of receteItems) {
    const option = receteKalemToMalzemeOption(item);
    if (option && !byId.has(option.id)) {
      byId.set(option.id, option);
    }
  }
  return Array.from(byId.values());
}

function useReceteMalzemeOptions(
  allowedCategoryCodes: string[],
  receteItems: ReceteKalemDto[] | undefined,
  excludeUrunId?: string,
): ReceteMalzemeOption[] {
  const { data: genelMalzeme } = useListUrunlerAdminQuery({ limit: 500, sort: "kod", order: "asc" });
  const { data: operasyonelYmMalzeme } = useListUrunlerAdminQuery({
    kategori: "operasyonel_ym",
    limit: 500,
    sort: "kod",
    order: "asc",
  });

  return useMemo(() => {
    const allowed = new Set([...allowedCategoryCodes, "hammadde", "yarimamul", "operasyonel_ym"]);
    const byId = new Map<string, ReceteMalzemeOption>();

    for (const u of [...(genelMalzeme?.items ?? []), ...(operasyonelYmMalzeme?.items ?? [])]) {
      if (allowed.has(u.kategori) && u.id !== excludeUrunId) {
        byId.set(u.id, u);
      }
    }

    return mergeReceteMalzemeOptions(Array.from(byId.values()), receteItems);
  }, [allowedCategoryCodes, excludeUrunId, genelMalzeme?.items, operasyonelYmMalzeme?.items, receteItems]);
}

function DraftReceteSection({
  birim,
  allowedCategoryCodes,
  sourceItems,
  rows,
  onRowsChange,
  aciklama,
  onAciklamaChange,
}: DraftReceteSectionProps) {
  const { t } = useLocaleContext();
  const tForm = (key: string) => t(`admin.erp.urunler.form.${key}`);
  const malzemeOptions = useReceteMalzemeOptions(allowedCategoryCodes, sourceItems);

  useEffect(() => {
    const validIds = new Set(malzemeOptions.map((item) => item.id));
    const nextRows = rows.map((row) => (row.urunId && !validIds.has(row.urunId) ? { ...row, urunId: "" } : row));
    const changed = nextRows.some((row, index) => row.urunId !== rows[index]?.urunId);
    if (changed) onRowsChange(nextRows);
  }, [malzemeOptions, onRowsChange, rows]);

  const updateRow = (idx: number, field: keyof ReceteRow, value: string | number) => {
    onRowsChange(rows.map((row, rowIdx) => (rowIdx === idx ? { ...row, [field]: value } : row)));
  };

  const addRow = () => {
    onRowsChange([
      createReceteRow({ sira: 1 }),
      ...rows.map((row, idx) => ({ ...row, sira: idx + 2 })),
    ]);
  };

  const removeRow = (idx: number) => {
    onRowsChange(rows.filter((_, rowIdx) => rowIdx !== idx).map((row, rowIdx) => ({ ...row, sira: rowIdx + 1 })));
  };

  const getRowCost = (row: ReceteRow): number => {
    const malzeme = malzemeOptions.find((u) => u.id === row.urunId);
    if (!malzeme?.birimFiyat) return 0;
    return row.miktar * malzeme.birimFiyat;
  };

  const toplamMaliyet = rows.reduce((sum, row) => sum + getRowCost(row), 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-sm">{tForm("receteTitle")}</h3>
          <p className="mt-1 text-muted-foreground text-xs">{tForm("receteDraftHelper")}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          {tForm("receteSatirEkle")}
        </Button>
      </div>

      {rows.length === 0 && <p className="py-2 text-muted-foreground text-sm">{tForm("receteYok")}</p>}

      <div className="space-y-1">
        <Label className="text-xs">Reçete Açıklaması</Label>
        <Textarea
          rows={3}
          value={aciklama}
          onChange={(e) => onAciklamaChange(e.target.value)}
          placeholder="Bu ürüne ait genel reçete açıklaması"
        />
      </div>

      {rows.map((row, idx) => {
        const malzeme = malzemeOptions.find((u) => u.id === row.urunId);
        const rowCost = getRowCost(row);

        return (
          <div key={row.key} className="border-b py-3 last:border-b-0">
            <div className="grid grid-cols-1 items-end gap-2 md:grid-cols-[minmax(12rem,2fr)_7rem_minmax(9rem,1fr)_7rem_7rem_2.5rem]">
              <MalzemeCombobox
                malzemeOptions={malzemeOptions}
                value={row.urunId}
                onChange={(value) => updateRow(idx, "urunId", value?.id ?? "")}
                placeholder={tForm("receteMalzemeSec")}
                label={tForm("receteMalzeme")}
              />
              <div className="space-y-1">
                <Label className="text-xs">{tForm("receteMiktar")} ({birim || "—"})</Label>
                <Input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={row.miktar}
                  onChange={(e) => updateRow(idx, "miktar", Number(e.target.value))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Açıklama</Label>
                <Input
                  value={row.aciklama}
                  onChange={(e) => updateRow(idx, "aciklama", e.target.value)}
                  placeholder="Satır açıklaması"
                />
              </div>
              <div className="space-y-1 text-xs">
                <Label className="text-xs">{tForm("receteSonAlis")}</Label>
                <div className="flex h-9 items-center tabular-nums text-muted-foreground">
                  {malzeme?.birimFiyat?.toLocaleString("tr-TR", { style: "currency", currency: "TRY" }) ?? "—"}
                </div>
              </div>
              <div className="space-y-1 text-xs">
                <Label className="text-xs">{tForm("receteSatirMaliyet")}</Label>
                <div className="flex h-9 items-center font-medium tabular-nums">
                  {malzeme ? rowCost.toLocaleString("tr-TR", { style: "currency", currency: "TRY" }) : "—"}
                </div>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-destructive"
                  onClick={() => removeRow(idx)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        );
      })}

      {rows.length > 0 && (
        <div className="pt-2 font-medium text-sm">
          {tForm("receteToplamMaliyet")}:{" "}
          {toplamMaliyet.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
        </div>
      )}
    </div>
  );
}

function ReceteMiktarInput({ miktar, label, onChange }: { miktar: number; label: string; onChange: (value: number) => void }) {
  const [text, setText] = useState(() => String(miktar).replace(".", ","));
  return (
    <Input
      aria-label={label}
      className="tabular-nums"
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        if (!/^\d*(?:[.,]\d*)?$/.test(next)) return;
        const parsed = Number(next.replace(",", "."));
        setText(next);
        onChange(Number.isFinite(parsed) ? parsed : 0);
      }}
    />
  );
}

function ReceteMalzemeSecici({
  urunId, row, allowedCategoryCodes, onSelect, label, placeholder,
}: {
  urunId: string;
  row: ReceteDuzenlemeSatiri;
  allowedCategoryCodes: string[];
  onSelect: (option: ReceteMalzemeOption | null) => void;
  label: string;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const { currentData, isFetching, isError } = useListUrunlerAdminQuery({
    q: q || undefined,
    urunGrubu: row.grupFiltresi || undefined,
    isActive: true,
    limit: 500,
    sort: "kod",
    order: "asc",
  }, { skip: !open });
  const loading = open && (isFetching || q !== search.trim());
  const options = loading ? [] : (currentData?.items ?? []).filter((item) =>
    item.isActive && item.id !== urunId && allowedCategoryCodes.includes(item.kategori)
    && (item.urunGrubu?.trim() ?? "") === row.grupFiltresi,
  );

  return (
    <MalzemeCombobox
      malzemeOptions={options}
      selectedOption={row.malzeme}
      value={row.malzeme?.id ?? ""}
      onChange={onSelect}
      onSearchChange={setSearch}
      onOpenChange={setOpen}
      loading={loading}
      searchFailed={isError}
      label={label}
      placeholder={placeholder}
      tableCell
    />
  );
}

function ReceteSection({ urunId, allowedCategoryCodes, categoryIds }: ReceteSectionProps) {
  const { t } = useLocaleContext();
  const tForm = (key: string) => t(`admin.erp.urunler.form.${key}`);

  const { currentData: receteData, isLoading: receteLoading } = useGetUrunReceteAdminQuery(urunId);
  const { data: subCategories } = useListSubCategoriesAdminQuery({
    is_active: true, sort: "display_order", order: "asc", limit: 200,
  });
  const [saveRecete, saveState] = useSaveUrunReceteAdminMutation();
  const [deleteRecete, deleteState] = useDeleteUrunReceteAdminMutation();

  const [rows, setRows] = useState<ReceteDuzenlemeSatiri[]>([]);
  const [receteAciklama, setReceteAciklama] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  useEffect(() => {
    if (receteData === undefined || initialized) return;
    setReceteAciklama(receteData?.aciklama ?? "");
    setRows((receteData?.items ?? []).map((item) => ({
      key: item.id,
      malzeme: receteKalemToMalzemeOption(item),
      grupFiltresi: item.malzemeUrunGrubu?.trim() ?? "",
      miktar: item.miktar,
      aciklama: item.aciklama ?? "",
      fireOrani: item.fireOrani,
      sira: item.sira,
    })));
    setInitialized(true);
  }, [receteData, initialized]);

  const groups = useMemo(() => Array.from(new Set([
    ...(subCategories ?? []).filter((group) => !group.parent_id && categoryIds.includes(group.category_id))
      .map((group) => group.name.trim()),
    ...rows.map((row) => row.grupFiltresi),
  ])).filter(Boolean).sort((a, b) => a.localeCompare(b, "tr")), [subCategories, categoryIds, rows]);

  const displayedRows = useMemo(
    () => receteGrubunaGoreSirala(rows, (row) => row.malzeme?.urunGrubu),
    [rows],
  );

  function addRow() {
    setRows((prev) => [...prev, {
      key: crypto.randomUUID(), malzeme: null, grupFiltresi: "", miktar: 1, aciklama: "",
      sira: Math.max(0, ...prev.map((row) => row.sira)) + 1,
    }]);
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((row) => row.key !== key));
  }

  function updateRow(key: string, patch: Partial<ReceteDuzenlemeSatiri>) {
    setRows((prev) => prev.map((row) => row.key === key ? { ...row, ...patch } : row));
  }

  const getRowCost = (row: ReceteDuzenlemeSatiri) => row.miktar * (row.malzeme?.birimFiyat ?? 0);
  const toplamMaliyet = rows.reduce((sum, row) => sum + getRowCost(row), 0);

  async function handleSave() {
    const items = rows.flatMap(({ malzeme, miktar, fireOrani, aciklama, sira }) => malzeme ? [{
      urunId: malzeme.id, miktar, fireOrani: fireOrani ?? 0, aciklama: aciklama.trim() || undefined, sira,
    }] : []);
    if (items.length === 0) {
      toast.error(t("admin.erp.common.operationFailed"));
      return;
    }
    try {
      await saveRecete({ urunId, aciklama: receteAciklama.trim(), items }).unwrap();
      toast.success(tForm("receteKaydedildi"));
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: { message?: string } } })?.data?.error?.message;
      toast.error(msg ?? t("admin.erp.common.operationFailed"));
    }
  }

  async function handleDelete() {
    try {
      await deleteRecete(urunId).unwrap();
      setRows([]);
      setReceteAciklama("");
      setDeleteConfirm(false);
      toast.success(t("admin.erp.common.deleted", { item: tForm("receteEntity") }));
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: { message?: string } } })?.data?.error?.message;
      toast.error(msg ?? t("admin.erp.common.deleteFailed"));
    }
  }

  const busy = saveState.isLoading || deleteState.isLoading;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-sm">{tForm("receteTitle")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {receteData && rows.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setDeleteConfirm(true)}
              disabled={busy}
            >
              <Trash2 className="mr-1 size-3" /> {tForm("receteSil")}
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={addRow} disabled={busy}>
            {tForm("receteSatirEkle")}
          </Button>
          {rows.length > 0 && (
            <Button type="button" size="sm" onClick={handleSave} disabled={busy} className="ml-auto">
              {saveState.isLoading ? t("admin.erp.common.saving") : tForm("receteKaydet")}
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Reçete Açıklaması</Label>
        <Textarea
          rows={3}
          value={receteAciklama}
          onChange={(e) => setReceteAciklama(e.target.value)}
          placeholder="Bu ürüne ait genel reçete açıklaması"
          disabled={busy}
        />
      </div>

      {rows.length === 0 && !receteLoading && (
        <p className="py-2 text-muted-foreground text-sm">{tForm("receteYok")}</p>
      )}

      {rows.length > 0 && (
        <div className="min-w-0 rounded-lg border">
          <Table className="min-w-[58rem] table-fixed">
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="w-36">{tForm("urunGrubu")}</TableHead>
                <TableHead className="w-[28%]">{tForm("receteMalzeme")}</TableHead>
                <TableHead className="w-28">{tForm("receteMiktar")}</TableHead>
                <TableHead className="w-20">{tForm("birim")}</TableHead>
                <TableHead>Açıklama</TableHead>
                <TableHead className="w-28 whitespace-normal text-right">{tForm("receteSonAlis")}</TableHead>
                <TableHead className="w-28 whitespace-normal text-right">{tForm("receteSatirMaliyet")}</TableHead>
                <TableHead className="w-12"><span className="sr-only">İşlem</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayedRows.map((row) => {
                const { malzeme } = row;
                const miktarEtiketi = [tForm("receteMiktar"), malzeme?.birim].filter(Boolean).join(" · ");
                return (
                  <TableRow key={row.key}>
                    <TableCell>
                      <Select
                        value={row.grupFiltresi ? `grup:${row.grupFiltresi}` : "grupsuz"}
                        onValueChange={(value) => updateRow(row.key, { grupFiltresi: value === "grupsuz" ? "" : value.slice(5) })}
                        disabled={busy}
                      >
                        <SelectTrigger aria-label={tForm("urunGrubu")} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="grupsuz">Grupsuz</SelectItem>
                          {groups.map((group) => <SelectItem key={group} value={`grup:${group}`}>{group}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <ReceteMalzemeSecici
                        urunId={urunId}
                        row={row}
                        allowedCategoryCodes={allowedCategoryCodes}
                        onSelect={(value) => updateRow(row.key, { malzeme: value })}
                        placeholder={tForm("receteMalzemeSec")}
                        label={tForm("receteMalzeme")}
                      />
                    </TableCell>
                    <TableCell>
                      <ReceteMiktarInput
                        label={miktarEtiketi}
                        miktar={row.miktar}
                        onChange={(value) => updateRow(row.key, { miktar: value })}
                      />
                    </TableCell>
                    <TableCell className="whitespace-normal break-words text-sm">{malzeme?.birim || "—"}</TableCell>
                    <TableCell>
                      <Input
                        aria-label="Satır açıklaması"
                        value={row.aciklama}
                        onChange={(e) => updateRow(row.key, { aciklama: e.target.value })}
                        placeholder="Satır açıklaması"
                        disabled={busy}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {malzeme?.birimFiyat?.toLocaleString("tr-TR", { style: "currency", currency: "TRY" }) ?? "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {malzeme ? getRowCost(row).toLocaleString("tr-TR", { style: "currency", currency: "TRY" }) : "—"}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Satırı sil"
                        className="text-destructive"
                        onClick={() => removeRow(row.key)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={6} className="text-right">{tForm("receteToplamMaliyet")}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {toplamMaliyet.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}

      <AlertDialog open={deleteConfirm} onOpenChange={setDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tForm("receteSil")}</AlertDialogTitle>
            <AlertDialogDescription>{tForm("receteSilOnay")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("admin.common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleteState.isLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)]"
            >
              {deleteState.isLoading ? t("admin.erp.common.deleting") : t("admin.common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
