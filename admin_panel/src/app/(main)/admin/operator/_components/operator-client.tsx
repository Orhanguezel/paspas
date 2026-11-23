"use client";


// =============================================================
// Paspas ERP — Operatör Ekranı (makine-merkezli V2, 2 sekmeli)
// =============================================================

import { Fragment, useEffect, useRef, useState } from "react";

import { Clock, Pause, RefreshCcw, RotateCcw, Square } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import {
  useGeriAlAdminMutation,
  useDevamEtAdminMutation,
  useDuraklatAdminMutation,
  useGunlukUretimAdminMutation,
  useGetAcikVardiyalarAdminQuery,
  useKalipDegisimBaslatAdminMutation,
  useKalipDegisimBitirAdminMutation,
  useListAktifKalipDegisimleriAdminQuery,
  useListMakineKuyruguAdminQuery,
  useUretimBaslatAdminMutation,
  useUretimBitirAdminMutation,
} from "@/integrations/endpoints/admin/erp/operator_admin.endpoints";
import { useListDurusNedenleriAdminQuery } from "@/integrations/endpoints/admin/erp/tanimlar_admin.endpoints";
import type { MakineKuyruguDetayDto } from "@/integrations/shared/erp/operator.types";
import { ReceteDetayModal } from "../../uretim-emirleri/_components/recete-detay-modal";
import { VardiyaSecici, type VardiyaOption } from "./vardiya-secici";

const DURUM_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  bekliyor: "outline",
  calisiyor: "default",
  duraklatildi: "secondary",
  tamamlandi: "default",
  iptal: "destructive",
};

const DURUM_LABEL: Record<string, string> = {
  bekliyor: "Bekliyor",
  calisiyor: "Çalışıyor",
  duraklatildi: "Duraklatıldı",
  tamamlandi: "Tamamlandı",
  iptal: "İptal",
};

function useRealtimeClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function getJobTitle(job: MakineKuyruguDetayDto): string {
  return job.asilUrunAd || job.urunAd;
}

function getJobSubtitle(job: MakineKuyruguDetayDto): string {
  const title=getJobTitle(job).trim().toLocaleLowerCase('tr-TR');
  const seen=new Set([title]);
  return [job.urunKod,job.urunAd,job.operasyonAdi].filter((value):value is string=>!!value).filter(value=>{const key=value.trim().toLocaleLowerCase('tr-TR');if(seen.has(key))return false;seen.add(key);return true;}).join(' · ');
}

function formatQuantity(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

function queueContext(job: MakineKuyruguDetayDto) {
  return { makineId: job.makineId, uretimEmriId: job.uretimEmriId,
    emirOperasyonId: job.emirOperasyonId, beklenenSurum: job.islemSurumu };
}
function actionError(error: unknown) {
  const code = (error as { data?: { error?: { message?: string } } })?.data?.error?.message;
  const messages: Record<string, string> = {
    is_degisti_yenileyin: 'İş durumu değişmiş. Ekran yenilendi; işi tekrar kontrol edin.',
    siradaki_is_degisti: 'Önce duraklatılan işe devam edin veya farklı işe geçişi açıkça onaylayın.',
    makine_planli_kapali: 'Makine planlı kapalı aralıkta.',
    makine_bugun_calismiyor: 'Bu makine için bugün çalışma planı tanımlanmamış.',
    makinede_aktif_is_var: 'Makinede çalışan başka bir iş var. Önce onu duraklatın veya yanlış başlangıcı geri alın.',
    eksik_uretim_gunluk_giris_veya_duraklat: 'Hedef üretim tamamlanmadı. Günlük Üretim ile miktarı kaydedin; ara vermek için Duraklat kullanın.',
    uretim_var_duraklat_kullanin: 'Bu işte üretim kaydı var. Ara vermek için Duraklat kullanın.',
    stok_hareketleri_inceleme_gerektiriyor: 'Bağlı stok hareketleri inceleme gerektiriyor; geri alma uygulanmadı.',
    stok_geri_alma_yetersiz: 'Oluşan mamul stokta yeterli değil. Geri alma uygulanmadı.',
  };
  return messages[code ?? ''] ?? 'İşlem uygulanamadı. Ekranı yenileyip iş durumunu kontrol edin.';
}
function progressTarget(job: MakineKuyruguDetayDto): number {
  return job.montaj && job.planlananTakimMiktar != null
    ? job.planlananTakimMiktar
    : job.planlananMiktar;
}

function PreviousTotalsCard({ job, hint }: { job: MakineKuyruguDetayDto; hint?: string }) {
  return (
    <div className="rounded-xl border bg-muted p-4 text-sm">
      <div className="text-xs font-bold uppercase text-muted-foreground">Şu ana kadar</div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-card text-card-foreground p-3 shadow-sm">
          <div className="text-xs font-medium text-muted-foreground">Üretim</div>
          <div className="mt-1 text-2xl font-black tabular-nums text-slate-900">
            {formatQuantity(job.oncekiUretimToplam ?? 0)}
          </div>
        </div>
        <div className="rounded-lg bg-card text-card-foreground p-3 shadow-sm">
          <div className="text-xs font-medium text-muted-foreground">Fire</div>
          <div className="mt-1 text-2xl font-black tabular-nums text-rose-600">
            {formatQuantity(job.oncekiFireToplam ?? 0)}
          </div>
        </div>
      </div>
      {hint ? <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function OperatorClient() {
  const { t } = useLocaleContext();
  const now = useRealtimeClock();

  const timeStr = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString("tr-TR", { weekday: "short", day: "numeric", month: "short" });

  return (
    <div className="flex flex-col gap-6 min-h-[calc(100vh-12rem)] pb-10">
      {/* Premium Header - Industrial Glass Mode */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-slate-900 text-white p-6 rounded-2xl shadow-xl border border-slate-800">
        <div className="flex items-center gap-5">
          <div className="bg-primary/[var(--panel-appearance-color-opacity-dc934fe30)] p-4 rounded-xl border border-primary/[var(--panel-appearance-color-opacity-aa57740de)]">
            <Clock className="size-10 text-primary animate-pulse" />
          </div>
          <div>
            <div className="text-4xl font-black tracking-tighter tabular-nums leading-none mb-1">{timeStr}</div>
            <div className="text-sm font-medium text-slate-400 uppercase tracking-widest">{dateStr}</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <VardiyaStatusBadge />
        </div>
      </div>

      <MakineKuyruguTab />
    </div>
  );
}

function VardiyaStatusBadge() {
  const { data: vardiyaData } = useGetAcikVardiyalarAdminQuery();
  const makineler = vardiyaData ?? [];
  const acikSayisi = makineler.filter(m => m.acikVardiyaId).length;

  return (
    <div className="flex flex-col items-end gap-1 px-4 py-2 bg-slate-800/[var(--panel-appearance-color-opacity-28fdae8de)] rounded-xl border border-slate-700/[var(--panel-appearance-color-opacity-28fdae8de)]">
      <span className="text-[length:var(--panel-appearance-text-38cb6b4a2)] font-bold text-white uppercase">Aktif Makineler</span>
      <div className="flex items-center gap-2">
        <span className="size-2.5 rounded-full bg-emerald-500 animate-ping shadow-[var(--panel-appearance-shadow-b137b3398)]" />
        <span className="text-xl font-bold">{acikSayisi} / {makineler.length}</span>
      </div>
    </div>
  );
}

// ============================================================
// Tab 1: Makine Kuyruğu
// ============================================================

function MakineKuyruguTab() {
  const { t } = useLocaleContext();
  const { data, isLoading, isFetching, refetch } = useListMakineKuyruguAdminQuery({ limit: 500 }, { pollingInterval: 30_000, refetchOnFocus: true });
  const { data: vardiyaData } = useGetAcikVardiyalarAdminQuery();
  const { data: aktifKalipDegisimleri } = useListAktifKalipDegisimleriAdminQuery();
  const [geriAl] = useGeriAlAdminMutation();
  const actionLock = useRef(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [undoing, setUndoing] = useState<MakineKuyruguDetayDto | null>(null);
  const [undoNeden, setUndoNeden] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [switching, setSwitching] = useState<MakineKuyruguDetayDto | null>(null);
  const [baslat] = useUretimBaslatAdminMutation();
  const [bitir] = useUretimBitirAdminMutation();
  const [duraklat] = useDuraklatAdminMutation();
  const [devamEt] = useDevamEtAdminMutation();
  const [gunlukUretimGir] = useGunlukUretimAdminMutation();
  const [kalipDegisimBaslat] = useKalipDegisimBaslatAdminMutation();
  const [kalipDegisimBitir] = useKalipDegisimBitirAdminMutation();

  const [finishing, setFinishing] = useState<MakineKuyruguDetayDto | null>(null);
  const [uretilenMiktar, setUretilenMiktar] = useState("");
  const [fireMiktar, setFireMiktar] = useState("0");
  const [notlar, setNotlar] = useState("");
  const [finishVardiya, setFinishVardiya] = useState<{ vardiyaId: string } | null>(null);

  const [dailyEntry, setDailyEntry] = useState<MakineKuyruguDetayDto | null>(null);
  const [dailyUretilenMiktar, setDailyUretilenMiktar] = useState("");
  const [dailyFireMiktar, setDailyFireMiktar] = useState("0");
  const [dailyNotlar, setDailyNotlar] = useState("");
  const [dailyVardiya, setDailyVardiya] = useState<{ vardiyaId: string } | null>(null);
  const [receteDetayTarget, setReceteDetayTarget] = useState<{ emirId: string; urunId: string | null; urunAd: string; urunKod: string } | null>(null);

  const [resuming, setResuming] = useState<MakineKuyruguDetayDto | null>(null);
  const [resumeNotlar, setResumeNotlar] = useState("");
  const [resumeVardiya, setResumeVardiya] = useState<{ vardiyaId: string } | null>(null);

  const [pausing, setPausing] = useState<MakineKuyruguDetayDto | null>(null);
  const [pauseNedenId, setPauseNedenId] = useState("");
  const [pauseNeden, setPauseNeden] = useState("");
  const [pauseUretimMiktari, setPauseUretimMiktari] = useState("");
  const [pauseVardiya, setPauseVardiya] = useState<{ vardiyaId: string } | null>(null);

  const { data: durusNedenleriData } = useListDurusNedenleriAdminQuery();
  const durusNedenleri = (durusNedenleriData?.items ?? []).filter((d) => d.isActive);

  const items = data?.items ?? [];
  const vardiyaByMakine = new Map((vardiyaData ?? []).map((item) => [item.makineId, item]));
  const aktifKalipByMakine = new Map((aktifKalipDegisimleri ?? []).map((item) => [item.makineId, item]));

  function getVardiyaOptions(job: MakineKuyruguDetayDto | null): VardiyaOption[] {
    if (!job) return [];
    const machineVardiya = vardiyaByMakine.get(job.makineId);
    if (machineVardiya?.sonVardiyalar.length) return machineVardiya.sonVardiyalar;
    return job.acikVardiya
      ? [{ ...job.acikVardiya, bitis: null }]
      : [];
  }

  // Group by machine — exclude completed jobs (tamamlandi görünmemeli)
  const grouped = new Map<string, MakineKuyruguDetayDto[]>(
    (vardiyaData ?? []).map((machine) => [machine.makineId, []]),
  );
  for (const item of items) {
    if (!["calisiyor", "duraklatildi", "bekliyor"].includes(item.durum)) continue;
    const key = item.makineId;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)?.push(item);
  }

  function pct(planned: number, produced: number): number {
    if (!planned) return 0;
    return Math.min(100, Math.round((produced / planned) * 100));
  }

  async function handleBaslat(item: MakineKuyruguDetayDto, isDegisimiOnayi = false) {
    if (actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      await baslat({ makineKuyrukId: item.id, ...queueContext(item), isDegisimiOnayi }).unwrap();
      setSwitching(null);
      toast.success(t("admin.erp.operator.started"));
    } catch (error) { toast.error(actionError(error)); await refetch(); }
    finally { actionLock.current = false; setActionBusy(false); }
  }

  async function confirmUndo() {
    if (!undoing || undoNeden.trim().length < 5 || actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      const result = await geriAl({ makineKuyrukId: undoing.id, ...queueContext(undoing), neden: undoNeden.trim() }).unwrap();
      toast.success(result.durum === 'bekliyor' ? 'İş bekleyen sıraya geri alındı.' : 'İş yeniden açıldı. Kayıtlı miktarlar korundu.');
      setUndoing(null);
    } catch (error) { toast.error(actionError(error)); await refetch(); }
    finally { actionLock.current = false; setActionBusy(false); }
  }

  async function handleKalipDegisimBaslat(makineId: string, makineKuyrukId?: string) {
    try {
      await kalipDegisimBaslat({ makineId, makineKuyrukId }).unwrap();
      toast.success("Kalıp değişimi başladı.");
    } catch (error: unknown) {
      const message =
        typeof error === "object" && error && "data" in error
          ? (error as { data?: { error?: { message?: string } } }).data?.error?.message
          : undefined;
      if (message === "makinede_aktif_is_var") {
        toast.error("Bu makinede çalışan iş varken kalıp değişimi başlatılamaz.");
      } else if (message === "aktif_kalip_degisimi_var") {
        toast.error("Bu makinede zaten açık kalıp değişimi var.");
      } else {
        toast.error(t("admin.erp.common.operationFailed"));
      }
    }
  }

  async function handleKalipDegisimBitir(durusKayitId: string) {
    try {
      await kalipDegisimBitir({ durusKayitId }).unwrap();
      toast.success("Kalıp değişimi bitirildi. Sıradaki üretimi başlatabilirsiniz.");
    } catch {
      toast.error(t("admin.erp.common.operationFailed"));
    }
  }

  function openResume(item: MakineKuyruguDetayDto) {
    setResumeNotlar("");
    setResumeVardiya(null);
    setResuming(item);
  }

  async function confirmResume() {
    if (!resuming) return;
    if (actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      await devamEt({
        makineKuyrukId: resuming.id,
        ...queueContext(resuming),
        vardiyaKayitId: resumeVardiya?.vardiyaId,
        notlar: resumeNotlar.trim() || undefined,
      }).unwrap();
      toast.success(t("admin.erp.operator.resumed"));
      setResuming(null);
    } catch (error) {
      toast.error(actionError(error)); await refetch();
    } finally { actionLock.current = false; setActionBusy(false); }
  }

  function openFinish(item: MakineKuyruguDetayDto) {
    // Takım olarak izlenen emirde bu alan son ek üretimdir; planı otomatik
    // doldurmak önceki günlük kayıtların üzerine yanlışlıkla ekler.
    setUretilenMiktar("");
    setFireMiktar("0");
    setNotlar("");
    setFinishVardiya(null);
    setFinishing(item);
  }

  async function confirmFinish() {
    if (!finishing) return;
    if (!uretilenMiktar.trim()) {
      toast.error("Bu vardiyada ek üretilen takım sayısını girin.");
      return;
    }
    const u = parseFloat(uretilenMiktar || "0");
    const f = parseFloat(fireMiktar || "0");
    if (Number.isNaN(u) || u < 0) {
      toast.error(t("admin.erp.operator.invalidQuantity"));
      return;
    }
    if (!Number.isFinite(f) || f < 0 || f > u || (finishing.oncekiUretimToplam ?? 0) - (finishing.oncekiFireToplam ?? 0) + u - f + 0.0001 < progressTarget(finishing)) {
      toast.error('Hedef üretim tamamlanmadı. Günlük Üretim ile kayıt girin; ara vermek için Duraklat kullanın.');
      return;
    }
    if (actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      const result = await bitir({
        makineKuyrukId: finishing.id,
        ...queueContext(finishing),
        vardiyaKayitId: finishVardiya?.vardiyaId,
        uretilenMiktar: u,
        fireMiktar: f,
        birimTipi: finishing.montaj ? "takim" : "adet",
        notlar: notlar.trim() || undefined,
      }).unwrap();
      toast.success(t("admin.erp.operator.finished"));
      if (result.stokFarki !== undefined && result.stokFarki !== 0) {
        const farkStr = result.stokFarki > 0
          ? `+${result.stokFarki.toFixed(0)}`
          : `${result.stokFarki.toFixed(0)}`;
        toast.info(`Stok düzeltmesi uygulandı: ${farkStr} adet (ölçüm farkı giderildi)`);
      }
      setFinishing(null);
    } catch (error) {
      toast.error(actionError(error)); await refetch();
    } finally { actionLock.current = false; setActionBusy(false); }
  }

  function openDailyEntry(item: MakineKuyruguDetayDto) {
    setDailyUretilenMiktar("");
    setDailyFireMiktar("0");
    setDailyNotlar("");
    setDailyVardiya(null);
    setDailyEntry(item);
  }

  async function confirmDailyEntry() {
    if (!dailyEntry) return;
    const u = parseFloat(dailyUretilenMiktar || "0");
    const f = parseFloat(dailyFireMiktar || "0");
    if (Number.isNaN(u) || u <= 0 || Number.isNaN(f) || f < 0) {
      toast.error("Günlük üretim miktarı sıfırdan büyük olmalı.");
      return;
    }
    if (actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      const recorded = await gunlukUretimGir({
        ...queueContext(dailyEntry),
        makineKuyrukId: dailyEntry.id,
        vardiyaKayitId: dailyVardiya?.vardiyaId,
        uretilenMiktar: u,
        fireMiktar: f,
        birimTipi: dailyEntry.montaj ? "takim" : "adet",
        notlar: dailyNotlar.trim() || undefined,
      }).unwrap();
      toast.success("Günlük üretim kaydedildi.");
      if (recorded.montajBekleyenMiktar) toast.warning(`${formatQuantity(recorded.montajBekleyenMiktar)} takım montaj için malzeme bekliyor.`);
      setDailyEntry(null);
    } catch (error: unknown) {
      const message =
        typeof error === "object" && error && "data" in error
          ? (error as { data?: { error?: { message?: string } } }).data?.error?.message
          : undefined;
      if (message === "aktif_uretim_bulunamadi") {
        toast.error("Bu makinede günlük üretim yazılacak aktif bir iş bulunamadı.");
      } else if (message === "makine_bugun_calismiyor") {
        toast.error("Bu makine için bugün çalışma planı tanımlanmamış.");
      } else {
        toast.error(t("admin.erp.common.operationFailed"));
      }
    } finally { actionLock.current = false; setActionBusy(false); }
  }

  function openPause(item: MakineKuyruguDetayDto) {
    setPauseNedenId("");
    setPauseNeden("");
    setPauseUretimMiktari(String(item.uretilenMiktar));
    setPauseVardiya(null);
    setPausing(item);
  }

  async function confirmPause() {
    if (!pausing || !pauseNedenId) {
      toast.error(t("admin.erp.operator.pauseReasonRequired"));
      return;
    }
    const uretim = parseFloat(pauseUretimMiktari || "0");
    if (actionLock.current) return;
    actionLock.current = true; setActionBusy(true);
    try {
      await duraklat({
        makineKuyrukId: pausing.id,
        ...queueContext(pausing),
        durusNedeniId: pauseNedenId,
        neden: pauseNeden.trim() || durusNedenleri.find((d) => d.id === pauseNedenId)?.ad || "",
        anlikUretimMiktari: uretim > 0 ? uretim : undefined,
        vardiyaKayitId: pauseVardiya?.vardiyaId,
      }).unwrap();
      toast.success(t("admin.erp.operator.paused"));
      setPausing(null);
    } catch (error) {
      toast.error(actionError(error)); await refetch();
    } finally { actionLock.current = false; setActionBusy(false); }
  }

  return (
    <>
      <VardiyaPanel />
      <fieldset disabled={actionBusy} className="min-w-0 space-y-6">

      {!isLoading && grouped.size === 0 && (
        <div className="py-24 text-center">
          <p className="text-2xl font-light text-muted-foreground">Şu an atanmış iş bulunmuyor.</p>
        </div>
      )}

      {/* Industrial Grid Layout */}
      {!isLoading && grouped.size > 0 && (
        <div className="grid gap-10 overflow-x-hidden">
          {Array.from(grouped.entries()).map(([makineId, jobs]) => {
            const first = jobs[0];
            const machine = vardiyaByMakine.get(makineId);
            const activeJob = jobs.find((j) => j.durum === "calisiyor") ?? jobs.filter(j => j.durum === "duraklatildi").sort((a, b) => a.sira - b.sira)[0];
            const firstBekleyenId = jobs.filter((j) => j.durum === "bekliyor").sort((a, b) => a.sira - b.sira)[0]?.id ?? null;
            const firstBekleyenJob = jobs.find((j) => j.id === firstBekleyenId);
            const aktifKalip = aktifKalipByMakine.get(makineId);
            const planliKapali = jobs.find((j) => j.makinePlanliKapali);
            const planliKapaliText = planliKapali
              ? `${planliKapali.makineKapaliAciklama ?? "Planlı kapalı"}${planliKapali.makineKapaliBitisTarih ? ` - ${planliKapali.makineKapaliBitisTarih} tarihine kadar` : ""}`
              : null;
            const remainingJobs = jobs.filter(j => j.id !== activeJob?.id).sort((a, b) => a.sira - b.sira);

            return (
              <div key={makineId} className="min-w-0 space-y-4">
                {/* Machine Header Sticker */}
                <div className="flex min-w-0 items-center gap-3">
                  <div className="px-5 py-2 bg-slate-900 text-white rounded-t-xl text-lg font-black tracking-tight border-b-0 border border-slate-900 shadow-md">
                    {first?.makineKod ?? machine?.makineKod}
                  </div>
                  <div className="min-w-0 truncate text-lg font-bold text-foreground sm:text-xl">
                    {first?.makineAd ?? machine?.makineAd}
                  </div>
                  <div className="h-px flex-1 bg-slate-200" />
                </div>

                <div className="min-w-0 overflow-x-hidden rounded-2xl border border-slate-200 bg-background p-3 shadow-sm space-y-4 sm:p-6 sm:space-y-6">
                  {/* ACTIVE JOB - MEGA AREA */}
                  {activeJob ? (
                    <div className={`relative overflow-hidden rounded-3xl border-[length:var(--panel-appearance-border-747614001)] p-4 shadow-2xl transition-all sm:p-8 ${activeJob.durum === 'duraklatildi' ? 'border-[var(--state-warning)] bg-card text-card-foreground' : 'border-primary bg-card text-card-foreground'}`}>
                      <div className="relative z-10 grid min-w-0 gap-5 lg:grid-cols-[1fr_auto] lg:gap-8">
                        <div className="min-w-0 space-y-6">
                          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                            <Badge className={`text-sm px-3 py-1 uppercase font-bold tracking-widest ${activeJob.durum === 'duraklatildi' ? 'bg-[var(--state-warning)] text-[color:var(--state-on-warning)]' : 'bg-primary animate-pulse'}`}>
                              {activeJob.durum === 'duraklatildi' ? 'DURAKLATILDI' : 'ÜRETİMDE'}
                            </Badge>
                            <span className="text-sm font-mono whitespace-nowrap text-muted-foreground"># {activeJob.emirNo}</span>
                          </div>

                          <div className="min-w-0 space-y-2">
                             <div className="break-words text-2xl font-black leading-tight text-foreground sm:text-3xl md:text-5xl">{getJobTitle(activeJob)}</div>
                             <div className="break-words text-base font-medium text-muted-foreground sm:text-lg md:text-xl">{getJobSubtitle(activeJob)}</div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-6">
                            <div className="bg-muted p-4 rounded-2xl">
                              <span className="text-xs font-bold text-muted-foreground uppercase">Planlanan</span>
                              <div className="text-2xl font-black text-foreground tabular-nums sm:text-3xl">{formatQuantity(activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.hedefTakim:progressTarget(activeJob))} {activeJob.birim??"adet"}</div>
                              {activeJob.montaj && activeJob.planlananTakimMiktar != null && <div className="mt-1 text-xs text-muted-foreground">Operasyon planı: {formatQuantity(activeJob.planlananMiktar)}</div>}
                            </div>
                            <div className="bg-primary/[var(--panel-appearance-color-opacity-d1ce334b6)] p-4 rounded-2xl border border-primary/[var(--panel-appearance-color-opacity-3ccce1f4d)]">
                              <span className="text-xs font-bold text-primary uppercase">Üretilen</span>
                              <div className="text-2xl font-black text-primary tabular-nums sm:text-3xl">{formatQuantity(activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.uretilenTakim:activeJob.uretilenMiktar)} {activeJob.birim??"adet"}</div>
                            </div>
                             <div className="bg-card p-4 rounded-2xl border border-[var(--panel-danger-ink)]">
                              <span className="text-xs font-bold text-[color:var(--panel-danger-ink)] uppercase">Fire</span>
                              <div className="text-2xl font-black text-[color:var(--panel-danger-ink)] tabular-nums sm:text-3xl">{activeJob.fireMiktar}</div>
                            </div>
                          </div>
                   
                          {/* Progress Mega Bar */}
                          <div className="space-y-2 pt-2">
                            <div className="flex justify-between items-end">
                              <span className="text-sm font-bold text-muted-foreground">TAMAMLANMA</span>
                              <span className="text-2xl font-black text-primary">{pct(activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.hedefTakim:progressTarget(activeJob), activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.uretilenTakim:activeJob.uretilenMiktar)}%</span>
                            </div>
                            <Progress value={pct(activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.hedefTakim:progressTarget(activeJob), activeJob.miktarHesabi?.hesaplanabilir?activeJob.miktarHesabi.uretilenTakim:activeJob.uretilenMiktar)} className="h-4 bg-slate-200" />
                          </div>
                        </div>

                        {/* MEGA BUTTONS AREA */}
                        <div className="flex min-w-0 flex-col gap-3 sm:gap-4 lg:min-w-60">
                          <Button
                            variant="outline"
                            className="h-14 text-base font-bold rounded-2xl border-[length:var(--panel-appearance-border-747614001)]"
                            onClick={() => setReceteDetayTarget({ emirId: activeJob.uretimEmriId, urunId: activeJob.asilUrunId, urunAd: getJobTitle(activeJob), urunKod: activeJob.asilUrunKod ?? activeJob.urunKod })}
                          >
                            Reçete Detayı
                          </Button>
                          <Button variant="outline" disabled={actionBusy} className="min-h-12 whitespace-normal" onClick={() => { setUndoNeden(""); setUndoing(activeJob); }}>
                            Yanlış başlangıcı geri al
                          </Button>
                          {activeJob.durum === "calisiyor" && (
                            <>
                              <Button 
                                className="h-28 text-2xl font-black flex-col gap-2 rounded-3xl shadow-lg hover:scale-[1.02] transition-transform" 
                                onClick={() => openFinish(activeJob)}
                              >
                                <Square className="size-8" />
                                BİTİR
                              </Button>
                              <Button
                                variant="outline"
                                className="h-20 text-lg font-bold flex-col gap-1 rounded-3xl border-[length:var(--panel-appearance-border-747614001)] hover:bg-accent hover:text-accent-foreground transition-shadow text-[color:var(--panel-info-ink)] border-[var(--state-info-border)]"
                                onClick={() => openDailyEntry(activeJob)}
                              >
                                <Clock className="size-5" />
                                GÜNLÜK ÜRETİM
                              </Button>
                              <Button 
                                variant="outline" 
                                className="h-20 text-xl font-bold flex-col gap-1 rounded-3xl border-[length:var(--panel-appearance-border-747614001)] hover:bg-accent hover:text-accent-foreground transition-all text-[color:var(--panel-warning-ink)] border-[var(--state-warning-border)]"
                                onClick={() => openPause(activeJob)}
                              >
                                <Pause className="size-6" />
                                DURAKLAT
                              </Button>
                            </>
                          )}
                          {activeJob.durum === "duraklatildi" && (
                            <>
                              <Button 
                                aria-label={`DEVAM ET · ${activeJob.emirNo}`}
                                className="h-32 text-2xl font-black flex-col gap-2 whitespace-normal rounded-3xl bg-amber-500 hover:bg-amber-600 shadow-xl" 
                                onClick={() => openResume(activeJob)}
                              >
                                <RotateCcw className="size-8" />
                                <span className="text-xl leading-tight">DEVAM ET<br /><span className="text-sm">{activeJob.emirNo}</span></span>
                              </Button>
                              <Button
                                variant="outline"
                                className="h-20 text-lg font-bold flex-col gap-1 rounded-3xl border-[length:var(--panel-appearance-border-747614001)] hover:bg-accent hover:text-accent-foreground transition-shadow text-[color:var(--panel-info-ink)] border-[var(--state-info-border)]"
                                onClick={() => openDailyEntry(activeJob)}
                              >
                                <Clock className="size-5" />
                                GÜNLÜK ÜRETİM
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* EMPTY ACTIVE AREA -> SUGGEST NEXT */
                    <div className="relative flex min-h-[var(--panel-appearance-min-h-9b10085a5)] flex-col items-center justify-center gap-6 overflow-hidden rounded-3xl border-[length:var(--panel-appearance-border-747614001)] border-dashed border-slate-300 bg-muted p-6 text-center sm:min-h-[var(--panel-appearance-min-h-b113daae2)] sm:gap-8 sm:p-12">
                      <div className="rounded-full border border-slate-200 bg-card text-card-foreground p-5 shadow-xl sm:p-8">
                        <RefreshCcw className={`size-14 sm:size-20 ${aktifKalip ? "text-amber-500 animate-spin" : "text-slate-300"}`} />
                      </div>
                      <div className="space-y-3 max-w-md">
                        <h3 className="text-2xl font-black text-foreground sm:text-3xl">Şu an çalışan iş yok</h3>
                        <p className="text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
                          {aktifKalip 
                            ? "Kalıp değişimi süreci devam ediyor. Operasyon bitince sıradaki işi başlatabilirsiniz." 
                            : planliKapaliText
                              ? planliKapaliText
                            : "Makine şu an boşta. Kuyruktaki sıradaki işi başlatarak üretime geçebilirsiniz."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-4 w-full max-w-2xl">
                        {aktifKalip ? (
                          <Button
                            className="h-20 px-10 rounded-2xl bg-amber-500 text-xl font-black hover:bg-amber-600 shadow-lg hover:scale-[1.02] transition-transform"
                            onClick={() => handleKalipDegisimBitir(aktifKalip.id)}
                          >
                            <Square className="mr-3 size-6" />
                            KALIP DEĞİŞİMİ BİTİR
                          </Button>
                        ) : (
                          <>
                            {firstBekleyenJob && (
                              <Button
                                className="min-h-20 px-6 rounded-3xl bg-primary text-base font-black hover:bg-primary/[var(--panel-appearance-color-opacity-883caeb7c)] shadow-xl hover:scale-[1.02] transition-transform flex-col gap-1 sm:h-24 sm:px-12 sm:text-2xl"
                                disabled={!!planliKapaliText}
                                onClick={() => handleBaslat(firstBekleyenJob)}
                              >
                                <span className="text-xs font-bold opacity-[var(--panel-appearance-opacity-973b372a5)] uppercase tracking-widest">SIRADAKİ İŞİ BAŞLAT</span>
                                {getJobTitle(firstBekleyenJob)}
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              className="h-20 px-10 rounded-2xl border-[length:var(--panel-appearance-border-747614001)] border-amber-200 text-lg font-black text-[color:var(--panel-warning-ink)] hover:bg-accent hover:text-accent-foreground shadow-md transition-all"
                              onClick={() => handleKalipDegisimBaslat(makineId, firstBekleyenJob?.id)}
                            >
                              <RefreshCcw className="mr-3 size-6" />
                              KALIP DEĞİŞTİR
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* QUEUE AREA - COLLAPSED / HORIZONTAL SCROLL */}
                  {remainingJobs.length > 0 && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-2">
                        <h4 className="text-sm font-bold text-muted-foreground uppercase tracking-widest">Sıradaki İşler ({remainingJobs.length})</h4>
                        <Button variant="ghost" size="sm" className="text-xs font-bold" onClick={() => refetch()}>YENİLE</Button>
                      </div>
                      <div className="grid gap-2 pb-4 sm:gap-4 sm:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
                        {remainingJobs.map((job) => {
                          const canResume = job.durum === "duraklatildi" && activeJob?.durum !== "calisiyor" && !aktifKalip;
                          const canStart = job.durum === "bekliyor" && !activeJob && !aktifKalip && !job.makinePlanliKapali && job.id === firstBekleyenId;
                          return (
                            <Fragment key={job.id}>
                            <div className={`flex min-w-0 items-center gap-2 rounded-xl border bg-card text-card-foreground p-2 sm:hidden ${canStart ? 'border-primary ring-[length:var(--panel-appearance-ring-93e20626b)] ring-primary' : 'opacity-[var(--panel-appearance-opacity-1e9d7c27c)]'}`}>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-black text-foreground">{getJobTitle(job)}</div>
                                <div className="mt-0.5 flex items-center gap-1 text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">
                                  <span className="truncate">{getJobSubtitle(job)}</span>
                                  <Badge variant="outline" className="h-5 shrink-0 px-1 text-[length:var(--panel-appearance-text-38cb6b4a2)]">{formatQuantity(job.miktarHesabi?.hesaplanabilir?job.miktarHesabi.hedefTakim:job.planlananMiktar)} {job.birim??"adet"}</Badge>
                                  {job.makinePlanliKapali ? (
                                    <Badge variant="destructive" className="h-5 shrink-0 px-1 text-[length:var(--panel-appearance-text-38cb6b4a2)]">Kapalı</Badge>
                                  ) : null}
                                </div>
                              </div>
                              <Button
                                size="sm"
                                className="h-8 shrink-0 rounded-lg px-3 text-xs font-bold"
                                disabled={actionBusy || (!canStart && !canResume && activeJob?.durum !== "duraklatildi")}
                                onClick={() => canResume ? openResume(job) : canStart ? handleBaslat(job) : setSwitching(job)}
                              >
                                {canResume ? 'Devam Et' : canStart ? 'Başlat' : activeJob?.durum === 'duraklatildi' ? 'Bu işe geç' : 'Sırada'}
                              </Button>
                            </div>
                            <Card className={`hidden w-full border-[length:var(--panel-appearance-border-747614001)] transition-all sm:block ${canStart ? 'border-primary/[var(--panel-appearance-color-opacity-aa57740de)] ring-[length:var(--panel-appearance-ring-747614001)] ring-primary ring-offset-4' : 'opacity-[var(--panel-appearance-opacity-1e9d7c27c)]'}`}>
                              <CardHeader className="p-3 pb-2 sm:p-4 sm:pb-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 whitespace-nowrap text-sm font-mono font-bold text-slate-400"># {job.emirNo}</div>
                                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                                    {job.makinePlanliKapali ? (
                                      <Badge variant="destructive" className="text-[length:var(--panel-appearance-text-38cb6b4a2)]">Kapalı</Badge>
                                    ) : null}
                                    <Badge variant="outline" className="text-[length:var(--panel-appearance-text-38cb6b4a2)]">{formatQuantity(job.miktarHesabi?.hesaplanabilir?job.miktarHesabi.hedefTakim:job.planlananMiktar)} {job.birim??"adet"}</Badge>
                                  </div>
                                </div>
                                <CardTitle className="mt-1 truncate text-sm font-black text-foreground sm:text-base">{getJobTitle(job)}</CardTitle>
                              </CardHeader>
                              <CardContent className="p-3 pt-0 sm:p-4 sm:pt-0">
                                <p className="mb-3 truncate text-xs text-muted-foreground sm:mb-4">{getJobSubtitle(job)}</p>
                                <Button 
                                  className="h-9 w-full rounded-xl font-bold sm:h-10" 
                                  disabled={actionBusy || (!canStart && !canResume && activeJob?.durum !== "duraklatildi")}
                                  onClick={() => canResume ? openResume(job) : canStart ? handleBaslat(job) : setSwitching(job)}
                                >
                                  {canResume ? 'DEVAM ET' : canStart ? 'BAŞLAT' : activeJob?.durum === 'duraklatildi' ? 'BU İŞE GEÇ' : 'SIRADA'}
                                </Button>
                                <Button
                                  variant="outline"
                                  className="mt-2 h-9 w-full rounded-xl font-semibold"
                                  onClick={() => setReceteDetayTarget({ emirId: job.uretimEmriId, urunId: job.asilUrunId, urunAd: getJobTitle(job), urunKod: job.asilUrunKod ?? job.urunKod })}
                                >
                                  Reçete Detayı
                                </Button>
                              </CardContent>
                            </Card>
                            </Fragment>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      </fieldset>
      <Button variant="outline" onClick={() => setShowCompleted(!showCompleted)}>Tamamlanan işleri {showCompleted ? 'gizle' : 'göster / geri al'}</Button>
      {showCompleted && <div className="space-y-2">{items.filter(j => j.durum === 'tamamlandi').map(job => (
        <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
          <span>{job.makineAd} · {job.emirNo} · {getJobTitle(job)}</span>
          <Button variant="outline" disabled={actionBusy} onClick={() => { setUndoNeden(''); setUndoing(job); }}>Tamamlamayı geri al</Button>
        </div>
      ))}</div>}
      <Sheet open={!!undoing} onOpenChange={open => { if (!open && !actionBusy) setUndoing(null); }}>
        <SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>İşlemi geri al · {undoing?.emirNo}</SheetTitle></SheetHeader>
          <div className="space-y-4 py-6"><p>{undoing && getJobTitle(undoing)} · {undoing?.makineAd}</p>
          <p className="text-sm">Üretimsiz iş bekleyen sıraya döner; hatalı başlangıç/bitiş saatleri temizlenir, geçmiş denetim kaydında korunur. Kayıtlı üretim varsa tamamlanan iş duraklatılmış olarak açılır ve miktarlar korunur. Sıfır üretimle hatalı kapanışın oluşturduğu montaj hareketleri, güvenli kontrollerden sonra ters kayıtla düzeltilir.</p>
          <Label>Geri alma nedeni</Label><Textarea value={undoNeden} onChange={e => setUndoNeden(e.target.value)} />
          <Button disabled={actionBusy || undoNeden.trim().length < 5} onClick={confirmUndo}>Geri almayı onayla</Button></div>
        </SheetContent>
      </Sheet>
      <Sheet open={!!switching} onOpenChange={open => { if (!open && !actionBusy) setSwitching(null); }}>
        <SheetContent><SheetHeader><SheetTitle>Farklı işe geçişi onayla</SheetTitle></SheetHeader>
          <div className="space-y-4 py-6"><p>Duraklatılmış iş duraklatılmış kalacak. Başlatılacak iş: {switching?.emirNo} · {switching && getJobTitle(switching)} · {switching?.makineAd}</p>
          <Button disabled={actionBusy} onClick={() => switching && handleBaslat(switching, true)}>Bu işi başlatmayı onayla</Button></div>
        </SheetContent>
      </Sheet>
      <Sheet open={!!finishing} onOpenChange={(v) => !v && setFinishing(null)}>
        <SheetContent side="right" className="h-dvh w-full max-w-full overflow-y-auto p-0 sm:h-auto sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle>Emri tamamla · {finishing?.emirNo}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 px-4 py-4">
            <p className="text-sm text-muted-foreground">
              <strong className="font-mono">{finishing?.emirNo}</strong> — {finishing ? getJobTitle(finishing) : ""}
            </p>
            {finishing && <PreviousTotalsCard job={finishing} hint={finishing.planlananTakimMiktar != null
              ? "Bu vardiyada ek üretilen takım sayısını girin; önceki kayıtlar yukarıda gösterilir."
              : t("admin.erp.operator.finishTotalHint")} />}
            <VardiyaSecici
              value={finishVardiya}
              onChange={setFinishVardiya}
              options={getVardiyaOptions(finishing)}
              acikVardiyaId={finishing ? vardiyaByMakine.get(finishing.makineId)?.acikVardiyaId : null}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>
                  {finishing?.montaj ? t("admin.erp.operator.setCount") : t("admin.erp.operator.producedCount")}
                </Label>
                <Input
                  className="h-12 rounded-xl text-lg font-semibold"
                  type="number"
                  step="0.0001"
                  value={uretilenMiktar}
                  onChange={(e) => setUretilenMiktar(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <Label>{t("admin.erp.operator.scrapCount")}</Label>
                <Input className="h-12 rounded-xl text-lg font-semibold" type="number" step="0.0001" value={fireMiktar} onChange={(e) => setFireMiktar(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.notes")}</Label>
              <Textarea className="min-h-24 rounded-xl text-base" rows={3} value={notlar} onChange={(e) => setNotlar(e.target.value)} />
            </div>
          </div>
          <SheetFooter className="grid grid-cols-1 gap-2 border-t px-4 py-4 sm:grid-cols-2">
            <Button variant="outline" className="h-12 rounded-xl text-base font-semibold" onClick={() => setFinishing(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button className="h-12 rounded-xl text-base font-bold" disabled={actionBusy} onClick={confirmFinish}>{t("admin.common.save")}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={!!dailyEntry} onOpenChange={(v) => !v && setDailyEntry(null)}>
        <SheetContent side="right" className="h-dvh w-full max-w-full overflow-y-auto p-0 sm:h-auto sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle>Günlük Üretim Girişi</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 px-4 py-4">
            <p className="text-sm text-muted-foreground">
              <strong className="font-mono">{dailyEntry?.emirNo}</strong> — {dailyEntry ? getJobTitle(dailyEntry) : ""}
            </p>
            {dailyEntry && <PreviousTotalsCard job={dailyEntry} />}
            <VardiyaSecici
              value={dailyVardiya}
              onChange={setDailyVardiya}
              options={getVardiyaOptions(dailyEntry)}
              acikVardiyaId={dailyEntry ? vardiyaByMakine.get(dailyEntry.makineId)?.acikVardiyaId : null}
            />
            <div className="rounded-lg border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3 text-sm text-muted-foreground">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Bu alana toplam iş miktarını değil, yalnız bu vardiyada üretilen ek miktarı girin.</span>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>
                  {dailyEntry?.montaj ? "Vardiyada Üretilen Takım" : "Vardiyada Üretilen Adet"}
                </Label>
                <Input
                  className="h-12 rounded-xl text-lg font-semibold"
                  type="number"
                  step="0.0001"
                  min={0}
                  value={dailyUretilenMiktar}
                  onChange={(e) => setDailyUretilenMiktar(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <Label>Vardiya Fire Miktarı</Label>
                <Input
                  className="h-12 rounded-xl text-lg font-semibold"
                  type="number"
                  step="0.0001"
                  min={0}
                  value={dailyFireMiktar}
                  onChange={(e) => setDailyFireMiktar(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.notes")}</Label>
              <Textarea className="min-h-24 rounded-xl text-base" rows={3} value={dailyNotlar} onChange={(e) => setDailyNotlar(e.target.value)} />
            </div>
          </div>
          <SheetFooter className="grid grid-cols-1 gap-2 border-t px-4 py-4 sm:grid-cols-2">
            <Button variant="outline" className="h-12 rounded-xl text-base font-semibold" onClick={() => setDailyEntry(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button className="h-12 rounded-xl text-base font-bold" disabled={actionBusy} onClick={confirmDailyEntry}>Günlük Üretimi Kaydet</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Pause Sheet */}
      <Sheet open={!!pausing} onOpenChange={(v) => !v && setPausing(null)}>
        <SheetContent side="right" className="h-dvh w-full max-w-full overflow-y-auto p-0 sm:h-auto sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle>Duraklat · {pausing?.emirNo}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 px-4 py-4">
            <p className="text-sm text-muted-foreground">
              <strong className="font-mono">{pausing?.emirNo}</strong> — {pausing ? getJobTitle(pausing) : ""}
            </p>
            {pausing && <PreviousTotalsCard job={pausing} />}
            <VardiyaSecici
              value={pauseVardiya}
              onChange={setPauseVardiya}
              options={getVardiyaOptions(pausing)}
              acikVardiyaId={pausing ? vardiyaByMakine.get(pausing.makineId)?.acikVardiyaId : null}
            />
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.pauseReason")} *</Label>
              <Select value={pauseNedenId || "none"} onValueChange={(v) => {
                const id = v === "none" ? "" : v;
                setPauseNedenId(id);
                const found = durusNedenleri.find((d) => d.id === id);
                if (found) setPauseNeden(found.ad);
              }}>
                <SelectTrigger className="h-12 rounded-xl text-base">
                  <SelectValue placeholder={t("admin.erp.operator.selectPauseReason")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("admin.erp.operator.selectPauseReason")}</SelectItem>
                  {durusNedenleri.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.kod} — {d.ad}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.pauseNote")}</Label>
              <Input className="h-12 rounded-xl text-base" value={pauseNeden} onChange={(e) => setPauseNeden(e.target.value)} placeholder={t("admin.erp.operator.pauseNotePlaceholder")} />
            </div>
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.currentProduction")}</Label>
              <Input className="h-12 rounded-xl text-lg font-semibold" type="number" step="0.0001" value={pauseUretimMiktari} onChange={(e) => setPauseUretimMiktari(e.target.value)} />
            </div>
          </div>
          <SheetFooter className="grid grid-cols-1 gap-2 border-t px-4 py-4 sm:grid-cols-2">
            <Button variant="outline" className="h-12 rounded-xl text-base font-semibold" onClick={() => setPausing(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button className="h-12 rounded-xl text-base font-bold" onClick={confirmPause} disabled={actionBusy || !pauseNedenId}>{t("admin.erp.operator.pauseConfirm")}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Resume (DevamEt) Sheet */}
      <Sheet open={!!resuming} onOpenChange={(v) => !v && setResuming(null)}>
        <SheetContent side="right" className="h-dvh w-full max-w-full p-0 sm:h-auto sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle>Devam et · {resuming?.emirNo}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 px-4 py-4">
            <p className="text-sm text-muted-foreground">
              <strong className="font-mono">{resuming?.emirNo}</strong> — {resuming ? getJobTitle(resuming) : ""}
            </p>
            <VardiyaSecici
              value={resumeVardiya}
              onChange={setResumeVardiya}
              options={getVardiyaOptions(resuming)}
              acikVardiyaId={resuming ? vardiyaByMakine.get(resuming.makineId)?.acikVardiyaId : null}
            />
            <div className="space-y-1">
              <Label>{t("admin.erp.operator.notes")}</Label>
              <Textarea rows={2} value={resumeNotlar} onChange={(e) => setResumeNotlar(e.target.value)} />
            </div>
          </div>
          <SheetFooter className="border-t px-4 py-4 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setResuming(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button disabled={actionBusy} onClick={confirmResume}>
              <RotateCcw className="mr-1 size-4" />
              {t("admin.erp.operator.resumeConfirm")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ReceteDetayModal emirId={receteDetayTarget?.emirId ?? null} urunId={receteDetayTarget?.urunId ?? null} urunAd={receteDetayTarget?.urunAd} urunKod={receteDetayTarget?.urunKod} onOpenChange={(open) => !open && setReceteDetayTarget(null)} />
    </>
  );
}

function VardiyaPanel() {
  const { data: vardiyaData, isLoading } = useGetAcikVardiyalarAdminQuery();

  const makineler = vardiyaData ?? [];
  const formatVardiyaTime = (value: string | Date | null): string | null => {
    if (!value) return null;
    if (value instanceof Date) {
      return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
    }
    const timePart = value.includes("T") ? value.split("T")[1] : value.split(" ")[1];
    return timePart?.slice(0, 5) ?? null;
  };

  return (
    <>
      <div className="bg-card text-card-foreground rounded-3xl border border-slate-200 shadow-xl overflow-hidden mb-10">
        <div className="bg-muted border-b px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-3 rounded-full bg-emerald-500" />
             <h3 className="text-lg font-black tracking-tight text-foreground uppercase italic">Vardiya Durumu</h3>
          </div>
          <p className="text-xs font-bold text-muted-foreground tracking-widest">Vardiyalar sistem tarafından yönetilir, üretim takibi iş kartlarından yapılır</p>
        </div>
        
        <div className="p-4 md:p-8">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24 w-full rounded-2xl" />
              ))}
            </div>
          ) : makineler.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground italic">Aktif makine bulunamadı.</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {makineler.map((makine) => {
                const isAcik = makine.acikVardiyaId !== null;
                const baslangicStr = formatVardiyaTime(makine.baslangic);
                const vardiyaTipiLabel = makine.vardiyaAdi || (makine.vardiyaTipi === "gece" ? "Gece" : "Gündüz");

                return (
                  <div key={makine.makineId} className={`p-6 rounded-3xl border-[length:var(--panel-appearance-border-747614001)] transition-all flex flex-col justify-between min-h-[var(--panel-appearance-min-h-74016a5f8)] ${isAcik ? 'border-emerald-200 bg-emerald-50/[var(--panel-appearance-color-opacity-aa57740de)]' : 'border-slate-100 bg-card text-card-foreground'}`}>
                    <div>
                      <div className="flex justify-between items-start mb-2">
                        <span className="px-3 py-1 bg-slate-900 text-white rounded-lg text-xs font-black font-mono shadow-sm">{makine.makineKod}</span>
                        {isAcik && <Badge className="bg-emerald-600 font-bold">{vardiyaTipiLabel} · {baslangicStr}</Badge>}
                      </div>
                      <div className="text-lg font-black tracking-tight text-foreground truncate mb-4">{makine.makineAd}</div>
                      <p className="text-sm text-muted-foreground">
                        {isAcik
                          ? "Vardiya aktif. Üretim kaydını aşağıdaki iş kartlarından yönetin."
                          : "Uygun vardiya saatinde ve çalışma takvimi açıksa sistem otomatik açar."}
                      </p>
                    </div>

                    <div className={`flex-1 h-14 rounded-2xl border px-4 text-sm font-medium flex items-center justify-center text-center ${
                      isAcik
                        ? "border-emerald-200 bg-card text-[color:var(--panel-success-ink)]"
                        : "border-dashed border-slate-300 bg-muted text-muted-foreground"
                    }`}>
                      {isAcik ? "Otomatik vardiya aktif" : "Otomatik vardiya bekleniyor"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ============================================================
