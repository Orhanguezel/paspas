"use client";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CRM_RESEARCH_GROUPS, type ResearchGroup, enrichmentError, useCrmEnrichmentJobQuery, useCrmEnrichmentJobsQuery, useCrmEnrichmentResearchMutation, type Job } from "@/integrations/endpoints/admin/erp/crm_enrichment.endpoints";
import { ImportPanel, JobReview } from "./enrichment-panels";
import "@/components/erp/workspace.css";

export default function EnrichmentPanel({ ids, mode, onClose, onApplied }: { ids: string[]; mode: "search" | "import"; onClose: () => void; onApplied: () => void }) {
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const [web, setWeb] = useState(false);
  const [groups, setGroups] = useState<ResearchGroup[]>(["contact"]);
  const supportsWeb = groups.includes("contact") || groups.includes("people");
  const [jobId, setJobId] = useState(params.get("is") ?? "");
  const [start, starting] = useCrmEnrichmentResearchMutation();
  const job = useCrmEnrichmentJobQuery(jobId, { skip: !jobId, pollingInterval: 4000, skipPollingIfUnfocused: true });
  const jobs = useCrmEnrichmentJobsQuery(undefined, { pollingInterval: 5000, skipPollingIfUnfocused: true });
  const openJob = (j: Job) => {
    setJobId(j.id);
    const next = new URLSearchParams(params.toString());
    next.set("is", j.id); next.set("bilgi", "1");
    router.replace(path + "?" + next.toString(), { scroll: false });
  };
  const close = () => {
    const next = new URLSearchParams(params.toString());
    for (const key of ["is", "bilgi", "tamamla"]) next.delete(key);
    router.replace(path + (next.size ? "?" + next : ""), { scroll: false });
    onClose();
  };
  const begin = async () => {
    try { openJob(await start({ ids, web: supportsWeb && web, groups }).unwrap()); toast.success("Seçilen firmaların eksik bilgileri aranıyor."); }
    catch (error) { toast.error(enrichmentError(error)); }
  };
  return <section className="erp-workspace erp-panel erp-stack min-w-0" aria-label="Firma bilgilerini doldur">
    <div className="erp-row erp-between"><h2>{mode === "import" ? "Excel'den firma ekle" : "Eksik bilgileri doldur"}</h2><Button variant="ghost" size="sm" onClick={close}>Kapat</Button></div>
    {mode === "import" ? <ImportPanel onPreview={openJob} /> : <>
      <p className="text-sm text-muted-foreground">{ids.length} firma seçili. Önce firma veritabanı, sonra e-posta havuzu kontrol edilir. Bulunan bilgileri burada inceleyip kaydedebilirsiniz.</p>
      <fieldset className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Bilgi grupları</legend>
        {Object.entries(CRM_RESEARCH_GROUPS).map(([value, label]) => {
          const group = value as ResearchGroup;
          return <label key={group} className="erp-check"><input type="checkbox" checked={groups.includes(group)}
            onChange={event => setGroups(previous => event.target.checked ? [...previous, group] : previous.filter(item => item !== group))} />{label}</label>;
        })}
      </fieldset>
      <label className="erp-check"><input type="checkbox" checked={supportsWeb && web} disabled={!supportsWeb}
        onChange={event => setWeb(event.target.checked)} />İletişim ve yetkili eksikleri için internette de ara</label>
      <Button className="w-fit" disabled={!ids.length || !groups.length || ids.length > 200 || starting.isLoading} onClick={begin}>{starting.isLoading ? "Başlatılıyor…" : "Araştırmayı başlat"}</Button>
      {ids.length > 200 && <p role="alert">Bir aramada en fazla 200 firma seçebilirsiniz.</p>}
    </>}
    {jobId && <div className="erp-stack border-t pt-4" aria-live="polite">{job.isError ? <p role="alert">Arama sonucu yüklenemedi veya bu kullanıcıya ait değil.</p> : job.data ? <JobReview key={job.data.id + job.data.revision} job={job.data} onApplied={onApplied} /> : <p>Sonuçlar yükleniyor…</p>}</div>}
    <details className="border-t pt-3"><summary className="cursor-pointer text-sm">Önceki aramalar ve aktarımlar</summary><div className="erp-stack mt-3">{jobs.isError && <p role="alert">Önceki aramalar yüklenemedi.</p>}{jobs.data?.items.map(j => <button type="button" className="text-left text-sm underline" key={j.id} onClick={() => openJob(j)}>{j.label} · {new Date(j.created_at).toLocaleString("tr-TR")}</button>)}</div></details>
  </section>;
}
