"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { tokenStore } from '@/integrations/core/token';
import { BASE_URL } from "@/integrations/apiBase";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Field,
  FieldGroup,
  FieldSet,
  FieldLegend,
} from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  useCrmEnrichmentIdentityMutation,
  useCrmEnrichmentImportMutation,
  useCrmRemapImportMutation,
  useCrmSuggestImportMutation,
  useCrmResolveImportMutation,
  type ImportResolution,
  useCrmEnrichmentApplyMutation,
  enrichmentError,
  type Candidate,
  type Job,
  type Proposal,
  type ImportRow,
} from "@/integrations/endpoints/admin/erp/crm_enrichment.endpoints";
import "@/components/erp/workspace.css";
const fieldNames: Record<string, string> = {
  email: "E-posta",
  telefon: "Telefon",
  website_url: "Web sitesi",
  adres: "Adres",
  ilgili_kisi: "İlgili kişi",
  country_code: "Ülke kodu",
  country_label: "Ülke",
  legal_name: "Resmî unvan",
  domain: "Alan adı",
};
const stepNames: Record<string, string> = {
  queued: "Sırada",
  running: "Çalışıyor",
  customs: "Firma veritabanı",
  contact_pool: "E-posta havuzu",
  web: "İnternet araştırması",
  next: "Sonraki firma",
  review: "Bulunan bilgileri inceleyin",
  applied: "Kaydedildi",
  error: "Hata",
  done: "Tamam",
  not_found: "Bulunamadı",
  skipped: "Atlandı",
  matched: "Kaynak eşleşmesi",
  unresolved: "Kimlik belirsiz",
};
const columns: Record<string, string> = {
  name: "Firma adı",
  country: "Ülke",
  contact: "İlgili kişi",
  title: "Görevi",
  email: "E-posta",
  phone: "Telefon",
  website: "Web sitesi",
  address: "Adres",
  source: "Kaynak",
  note: "Not",
  code: "Mevcut firma kodu",
};
export function IdentityPanel({
  company,
  onPreview,
  onCancel,
}: {
  company: Candidate;
  onPreview: (j: Job) => void;
  onCancel: () => void;
}) {
  const [save, state] = useCrmEnrichmentIdentityMutation();
  const [error, setError] = useState("");
  return (
    <form
      className="erp-panel erp-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const f = new FormData(e.currentTarget);
        try {
          onPreview(
            await save({
              customerId: company.id,
              legalName: String(f.get("legalName")),
              country: String(f.get("country")),
              website: String(f.get("website") ?? ""),
              sourceNote: String(f.get("sourceNote")),
            }).unwrap(),
          );
        } catch (e) {
          setError(enrichmentError(e));
        }
      }}
    >
      <h2>{company.ad} · Firma kimliği</h2>
      <FieldGroup className="erp-stack">
        <div className="erp-grid">
          <Field className="erp-field">
            <label htmlFor="identity-name">Resmî unvan</label>
            <input
              id="identity-name"
              name="legalName"
              required
              defaultValue={company.legal_name ?? company.ad}
            />
          </Field>
          <Field className="erp-field">
            <label htmlFor="identity-country">
              Ülke veya iki harfli ülke kodu
            </label>
            <input
              id="identity-country"
              name="country"
              required
              defaultValue={company.country_label ?? company.country_code ?? ""}
            />
          </Field>
          <Field className="erp-field">
            <label htmlFor="identity-domain">
              Resmî web sitesi · biliniyorsa
            </label>
            <input
              id="identity-domain"
              name="website"
              defaultValue={company.domain ?? ""}
            />
          </Field>
          <Field className="erp-field">
            <label htmlFor="identity-source">Kaynak / açıklama</label>
            <input
              id="identity-source"
              name="sourceNote"
              required
              minLength={3}
            />
          </Field>
        </div>
        <p className="erp-muted">
          Kimlik düzenlemesi de önce önizleme oluşturur. Ülke ve alan adı,
          benzer adlı firmaları ayırmak için kullanılır.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="erp-row">
          <Button disabled={state.isLoading}>
            Kimlik değişikliğini önizle
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Vazgeç
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
export function ImportPanel({ job, onPreview, onDirty }: {
  job?: Job; onPreview: (job: Job) => void; onDirty: (dirty: boolean) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>(job?.result?.mapping ?? {});
  const [headers, setHeaders] = useState(job?.result?.headers ?? []);
  const [samples, setSamples] = useState(job?.result?.samples ?? {});
  const [sheets, setSheets] = useState(job?.input.sheets ?? []);
  const [sheet, setSheet] = useState(job?.result?.sheet ?? "");
  const [headerRow, setHeaderRow] = useState(job?.result?.headerRow ?? 1);
  const [sourceLabel, setSourceLabel] = useState(job?.input.sourceLabel ?? "");
  const [error, setError] = useState("");
  const [upload, uploadState] = useCrmEnrichmentImportMutation();
  const [suggest, suggestState] = useCrmSuggestImportMutation();
  const [remap, remapState] = useCrmRemapImportMutation();
  const busy = uploadState.isLoading || remapState.isLoading;
  const stored = Boolean(!file && job?.input.originalStored && job.status === "review");
  const unmapped = headers.length > 0 && !mapping.name;
  const unusedHeaders = headers.filter((header) => !Object.values(mapping).includes(header));

  async function downloadSource() {
    if (!job) return;
    setError("");
    try {
      const token = tokenStore.get();
      const response = await fetch(`${BASE_URL}/admin/crm/veri-tamamlama/isler/${job.id}/ozgun-excel`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!response.ok) throw new Error(await response.text());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = job.input.fileName || "kaynak-dosya";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError("Özgün dosya indirilemedi. Oturumunuzu kontrol edip tekrar deneyin.");
    }
  }

  async function send() {
    setError("");
    if (headerRow < 1 || headerRow > 50) return;
    if (file && file.size > 5 * 1024 * 1024) return setError("Dosya en fazla 5 MB olabilir.");
    const options = { sheet: sheet || undefined, headerRow, sourceLabel, mapping: headers.length ? mapping : undefined };
    try {
      let preview: Job;
      if (file) {
        const body = new FormData();
        body.append("file", file);
        body.append("headerRow", String(headerRow));
        if (sheet) body.append("sheet", sheet);
        if (sourceLabel) body.append("sourceLabel", sourceLabel);
        if (headers.length) body.append("mapping", JSON.stringify(mapping));
        preview = await upload(body).unwrap();
      } else if (stored && job?.revision) {
        preview = await remap({ id: job.id, revision: job.revision, ...options }).unwrap();
      } else {
        return;
      }
      setMapping(preview.result?.mapping ?? {});
      setHeaders(preview.result?.headers ?? []);
      setSamples(preview.result?.samples ?? {});
      setSheets(preview.input.sheets ?? []);
      setSheet(preview.result?.sheet ?? "");
      onDirty(!preview.result?.mapping?.name);
      onPreview(preview);
    } catch (e) {
      setError(enrichmentError(e));
    }
  }

  async function suggestMapping() {
    if (!job?.revision) return;
    setError("");
    try {
      const output = await suggest({ id: job.id, revision: job.revision }).unwrap();
      setMapping((current) => {
        const next = { ...current };
        const used = new Set(Object.values(current).filter(Boolean));
        for (const [field, header] of Object.entries(output.mapping)) {
          if (!next[field] && !used.has(header)) {
            next[field] = header;
            used.add(header);
          }
        }
        return next;
      });
      onDirty(true);
      toast.message("Öneriler eklendi. Önizlemeyi yenilemeden önce kontrol edin.");
    } catch (error) {
      setError(enrichmentError(error));
    }
  }

  return <section className="erp-stack">
    <div className="flex flex-wrap gap-2">
      <Field className="erp-field flex-1">
        <label htmlFor="import-file">XLSX, XLS veya CSV dosyası</label>
        <input id="import-file" type="file" accept=".xlsx,.xls,.csv" onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          setHeaders([]); setSamples({}); setSheets([]); setSheet(""); setMapping({});
          onDirty(true);
        }} />
      </Field>
      <Field className="erp-field">
        <label htmlFor="import-header">Başlık satırı</label>
        <input id="import-header" type="number" min={1} max={50} value={headerRow} onChange={(event) => {
          setHeaderRow(Number(event.target.value)); setHeaders([]); setMapping({}); setSamples({}); onDirty(true);
        }} />
      </Field>
      <Field className="erp-field flex-1">
        <label htmlFor="import-source">Listenin ilk kaynağı (isteğe bağlı)</label>
        <input id="import-source" value={sourceLabel} maxLength={255} onChange={(event) => { setSourceLabel(event.target.value); onDirty(true); }} />
      </Field>
    </div>
    <p className="erp-muted">5 MB, 1000 veri satırı ve 250 dolu sütuna kadar.</p>
    {sheets.length > 1 && <Field className="erp-field">
      <label htmlFor="import-sheet">Çalışma sayfası</label>
      <select id="import-sheet" value={sheet} onChange={(event) => {
        setSheet(event.target.value); setHeaders([]); setMapping({}); setSamples({}); setError(""); onDirty(true);
      }}>
        {sheets.map((name) => <option key={name}>{name}</option>)}
      </select>
    </Field>}
    {headers.length > 0 && <details className="rounded-md border p-3" open={unmapped || undefined}>
      <summary className="cursor-pointer font-medium">Sütun eşlemesi ve örnek değerler</summary>
      <p className="erp-muted">Öneriler başlık ve örnek hücrelere göre hazırlanır.</p>
      {stored && <Button size="sm" variant="outline" type="button" disabled={suggestState.isLoading || busy}
        onClick={() => void suggestMapping()}>{suggestState.isLoading ? "Öneri hazırlanıyor…" : "Yapay zekâ ile eşleştirme öner"}</Button>}
      <FieldGroup className="erp-grid">
        {Object.entries(columns).map(([field, label]) => <Field key={field} className="erp-field">
          <label htmlFor={"map-" + field}>{label}</label>
          <select id={"map-" + field} value={mapping[field] ?? ""} onChange={(event) => {
            setMapping((current) => ({ ...current, [field]: event.target.value })); onDirty(true);
          }}>
            <option value="">Bu alanı aktarma</option>
            {headers.map((header) => <option key={header}>{header}</option>)}
          </select>
          {samples[mapping[field]]?.length ? <p className="break-words text-xs text-muted-foreground">{samples[mapping[field]].join(" · ")}</p> : null}
        </Field>)}
      </FieldGroup>
      {unusedHeaders.length > 0 && <details className="mt-3 rounded-md border p-3">
        <summary className="cursor-pointer text-sm">Aktarılmayan sütunlar ({unusedHeaders.length})</summary>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">{unusedHeaders.map((header) =>
          <div key={header} className="min-w-0 break-words text-sm"><dt className="font-medium">{header}</dt>
            <dd className="text-muted-foreground">{samples[header]?.join(" · ") || "Örnek değer yok."}</dd></div>)}</dl>
      </details>}
    </details>}
    {(error || unmapped) && <p role="alert">{error || "Firma adı sütununu seçin."}</p>}
    <div className="erp-row">
      <Button disabled={(!file && !stored) || busy || unmapped || headerRow < 1 || headerRow > 50} onClick={() => void send()}>
        {busy ? "Önizleniyor…" : "Dosyayı önizle"}
      </Button>
      <Button variant="outline" asChild><a href={`${BASE_URL}/admin/crm/veri-tamamlama/excel-sablon`} download>Şablonu indir</a></Button>
      {job?.input.originalStored && <Button type="button" variant="outline" onClick={() => void downloadSource()}>Özgün dosyayı indir</Button>}
    </div>
  </section>;
}

const rowLabels: Record<string, string> = {
  create: "Yeni aday", existing: "CRM’de mevcut / aynı dosya", conflict: "Kimlik incelemesi", invalid: "Hatalı", skipped: "Şimdilik atlandı",
};
const inputFields: Record<string, string> = {
  country_code: "country", country_label: "country", legal_name: "name", domain: "website", email: "email",
  telefon: "phone", website_url: "website", adres: "address", ilgili_kisi: "contact", contact: "contact",
};

function ImportConflict({ job, row }: { job: Job; row: ImportRow }) {
  const [resolve, state] = useCrmResolveImportMutation();
  const [candidateId, setCandidateId] = useState(row.targetId ?? "");
  const [fields, setFields] = useState<string[]>(row.choice?.fields ?? []);
  const [reason, setReason] = useState(row.choice?.reason ?? "");
  const candidate = row.candidates?.find((item) => item.id === candidateId);

  async function save(decision: ImportResolution) {
    if (!job.revision || state.isLoading) return;
    try {
      await resolve({ id: job.id, revision: job.revision, row: row.row, decision }).unwrap();
      toast.success("İnceleme kararı kaydedildi.");
    } catch (error) {
      toast.error(enrichmentError(error));
    }
  }
  return <div className="space-y-3">
    {row.candidates?.length ? <label className="block text-sm">Mevcut CRM firması
      <select className="ml-2 rounded-md border bg-background p-2" value={candidateId}
        onChange={(event) => { setCandidateId(event.target.value); setFields([]); }}>
        <option value="">Firma seçin</option>{row.candidates.map((item) =>
          <option value={item.id} key={item.id}>{[item.name, item.code, item.country, item.domain].filter(Boolean).join(" · ")}</option>)}
      </select>
    </label> : null}
    {candidate && <>
      <p className="text-sm">{candidate.matches.join(" · ")}. <Link target="_blank" rel="noreferrer" className="underline" href={`/admin/crm?firma=${candidate.id}`}>Mevcut firmayı aç</Link></p>
      <div className="space-y-1">
        {Object.entries(inputFields).filter(([field, key]) => {
          if (row.contactReview && key === "contact") return field === "contact" && row.contactReview.people.length > 0;
          return Boolean(row.values[key]);
        }).map(([field, key]) => (
          <label key={field} className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={fields.includes(field)} onChange={(event) => setFields((current) => event.target.checked
              ? [...current, field] : current.filter((value) => value !== field))} />
            <span><strong>{fieldNames[field] ?? "Ayrı kişi kaydı"}</strong> · CRM {candidate.current[field] || "—"} → Dosya {field === "contact" && row.contactReview
              ? row.contactReview.people.map((person) => person.name).join(" · ") : row.values[key]}</span>
          </label>
        ))}
      </div>
    </>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={!candidate || state.isLoading} onClick={() => {
        if (candidate) void save({ type: "same", customerId: candidate.id, fields });
      }}>Aynı firma</Button>
      <Button size="sm" variant="outline" disabled={state.isLoading} onClick={() => void save({ type: "skip" })}>Şimdilik atla</Button>
    </div>
    <label className="block text-sm">Farklı firma gerekçesi
      <input className="ml-2 rounded-md border bg-background p-2" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
    </label>
    <Button size="sm" variant="outline" disabled={state.isLoading || reason.trim().length < 5}
      onClick={() => void save({ type: "different", reason })}>Farklı firma</Button>
  </div>;
}

const mayImportPeople = (row: ImportRow) => Boolean(row.contactReview?.people.length
  && (row.choice?.type !== "same" || row.choice.fields?.includes("contact")));
const importRowLayout = "grid grid-cols-[2.25rem_minmax(0,1fr)_7rem] items-start sm:table-row";

function ImportRows({ job, selected, onSelect, contactRows, onContact, ready }: {
  job: Job; selected: number[]; onSelect: (ids: number[]) => void; contactRows: number[];
  onContact: (row: number, checked: boolean) => void; ready: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [details, setDetails] = useState<number>();
  const records = (job.result?.rows ?? []).filter((row) => !filter || row.action === filter);
  const eligible = (row: ImportRow) => ["create", "existing"].includes(row.action);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-sm">Durum
        <select className="ml-2 rounded-md border bg-background p-2" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">Tümü</option>{Object.entries(rowLabels).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>
      {ready && <Button variant="outline" size="sm" onClick={() => onSelect([...new Set([...selected, ...records.filter(eligible).map((row) => row.row)])])}>
        Uygun satırları seç
      </Button>}
      <span className="text-sm text-muted-foreground">{selected.length} satır seçili</span>
    </div>
    <div className="overflow-auto rounded-md border">
      <table role="table" className="block w-full text-left text-sm sm:table sm:min-w-[32rem]">
        <thead role="rowgroup" className="block bg-muted sm:table-header-group"><tr role="row" className={importRowLayout}>
          <th role="columnheader" className="p-2">Seç</th>
          <th role="columnheader" className="p-2">Firma</th>
          <th role="columnheader" className="hidden p-2 sm:table-cell">Ülke</th>
          <th role="columnheader" className="hidden p-2 sm:table-cell">Durum</th>
          <th role="columnheader" className="p-2">İşlem</th>
        </tr></thead>
        <tbody role="rowgroup" className="block sm:table-row-group">{records.map((row) => <ImportTableRow key={row.row} row={row} open={details === row.row}
          job={job} ready={ready} eligible={eligible(row)} selected={selected.includes(row.row)}
          contactsSelected={contactRows.includes(row.row)} onContact={(checked) => onContact(row.row, checked)}
          onOpen={() => setDetails((current) => current === row.row ? undefined : row.row)}
          onChange={(checked) => onSelect(checked ? [...selected, row.row] : selected.filter((number) => number !== row.row))} />)}</tbody>
      </table>
    </div>
    {!records.length && <p className="text-sm text-muted-foreground">Bu durumda satır yok.</p>}
  </div>;
}

function ImportTableRow({ row, job, open, onOpen, ready, eligible, selected, onChange, contactsSelected, onContact }: {
  row: ImportRow; job: Job; open: boolean; onOpen: () => void; ready: boolean; eligible: boolean; selected: boolean; onChange: (value: boolean) => void;
  contactsSelected: boolean; onContact: (checked: boolean) => void;
}) {
  const status = rowLabels[row.action] + (row.duplicateOf ? ` · İlk satır ${row.duplicateOf}` : "");
  return <>
    <tr role="row" className={importRowLayout + " border-t"}>
      <td role="cell" className="p-2"><input type="checkbox" aria-label={`Satır ${row.row} ${row.values.name}`}
        disabled={!ready || !eligible} checked={selected} onChange={(event) => onChange(event.target.checked)} /></td>
      <td role="cell" className="p-2 [overflow-wrap:anywhere]">
        <strong>{row.values.name || "Firma adı eksik"}</strong>
        <p className="text-xs text-muted-foreground">Satır {row.row}</p>
        <p className="text-xs text-muted-foreground sm:hidden">{[row.values.country, status].filter(Boolean).join(" · ")}</p>
      </td>
      <td role="cell" className="hidden p-2 sm:table-cell">{row.values.country || "—"}</td>
      <td role="cell" className="hidden p-2 sm:table-cell">{status}</td>
      <td role="cell" className="p-2"><Button variant="outline" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal text-left" aria-expanded={open} onClick={onOpen}>{row.action === "conflict"
        ? "İncele" : row.contactReview?.people.length ? `Ayrıntı · ${row.contactReview.people.length} kişi` : "Ayrıntı"}</Button></td>
    </tr>
    {open && <tr role="row" className="block border-t sm:table-row"><td role="cell" colSpan={5} className="block space-y-3 bg-muted/30 p-3 [overflow-wrap:anywhere] sm:table-cell">
      {!!(row.errors.length + row.warnings.length) && <p className="text-sm text-muted-foreground">{[...row.errors, ...row.warnings].join(" ")}</p>}
      <dl className="grid gap-1 text-sm sm:grid-cols-2">{Object.entries(row.values).filter(([, value]) => value).map(([key, value]) => <div key={key}>
        <dt className="inline font-medium">{columns[key]} </dt><dd className="inline break-words">{value}</dd>
      </div>)}</dl>
      {row.contactReview && <div className="space-y-2 text-sm">
        {row.contactReview.people.length > 0 && <>
          <strong>Ayrı kişi kayıtları</strong>
          <ul className="space-y-1">
            {row.contactReview.people.map((person) => <li className="break-words" key={person.name}>
              {[person.name, person.title, person.email, person.phone, person.note].filter(Boolean).join(" · ")}
            </li>)}
          </ul>
          {ready && eligible && mayImportPeople(row) &&
            <label className="erp-check"><input type="checkbox" checked={contactsSelected} disabled={!selected}
              onChange={(event) => onContact(event.target.checked)} /> Bu kişileri ayrı kayıt olarak ekle</label>}
        </>}
        {row.contactReview.unresolved.length > 0 && <p className="break-words">
          İnceleme bekleyen kişi bilgileri {row.contactReview.unresolved.join(" · ")}
        </p>}
      </div>}
      {ready && (row.action === "conflict" || row.choice) && <ImportConflict job={job} row={row} />}
    </td></tr>}
  </>;
}

export function JobReview({ job, onApplied }: { job: Job; onApplied: () => void }) {
  const [selected, setSelected] = useState<string[]>(
      () =>
        job.result?.items?.flatMap((i) =>
          i.proposals.filter((p) => p.selectedByDefault).map((p) => p.id),
        ) ?? [],
    ),
    [rows, setRows] = useState<number[]>([]),
    [contacts, setContacts] = useState<{ revision: Job["revision"]; rows: number[] }>({ revision: null, rows: [] }),
    [overwrite, setOverwrite] = useState(false),
    [confirm, setConfirm] = useState(false),
    [error, setError] = useState("");
  const [apply, state] = useCrmEnrichmentApplyMutation();
  const ready = job.status === "review",
    applied = job.status === "applied";
  const props =
    job.result?.items?.flatMap((i) =>
      i.proposals.map((p) => ({ ...p, customerId: i.customerId })),
    ) ?? [];
  const otherCompanies = (job.result?.items ?? []).filter(i => i.proposals.length === 0);
  const nothingToSave = ready && !props.length && !(job.result?.rows?.length);
  const selectProposal = (
    p: Proposal,
    customerId: string,
    checked: boolean,
  ) => {
    setConfirm(false);
    setSelected((v) =>
      checked
        ? [
            ...v.filter(
              (id) =>
                !props.some(
                  (other) =>
                    other.id === id &&
                    other.customerId === customerId &&
                    other.field === p.field,
                ),
            ),
            p.id,
          ]
        : v.filter((id) => id !== p.id),
    );
  };
  const selectedImports = (job.result?.rows ?? [])
    .filter(
      (r) =>
        rows.includes(r.row) &&
        (!r.duplicateOf || rows.includes(r.duplicateOf)),
    );
  const selectedRows = selectedImports.map((row) => row.row);
  const confirmedContacts = contacts.revision === job.revision ? contacts.rows : [];
  const contactRows = selectedImports.filter((row) => confirmedContacts.includes(row.row) && mayImportPeople(row));
  const contactCount = contactRows.reduce((count, row) => count + (row.contactReview?.people.length ?? 0), 0);
  const submit = async () => {
    if (!job.revision) return;
    setError("");
    try {
      const r = await apply({
        id: job.id,
        revision: job.revision,
        proposalIds: selected,
        rows: selectedRows,
        ...(job.kind === "import" ? { contactRows: contactRows.map((row) => row.row) } : {}),
        overwrite,
        confirm: true,
      }).unwrap();
      toast.success(job.kind === "import" ? `${r.fields} alan kaydedildi; ${r.created} yeni aday.` : `${r.fields} bilgi firma kartlarına kaydedildi.`);
      onApplied();
    } catch (e) {
      setError(enrichmentError(e));
    }
  };
  return (
    <div className="erp-stack">
      <div className="erp-row erp-between">
        <h3>{job.kind === "research" ? `${job.input.ids?.length ?? job.result?.items?.length ?? 0} firma için bulunan bilgiler` : job.label}</h3>
        <Badge variant="outline">{nothingToSave ? "Arama tamamlandı" : stepNames[job.status] ?? job.status}</Badge>
      </div>
      <p>
        {nothingToSave ? "Arama tamamlandı" : stepNames[job.step] ?? job.step}
        {job.result?.summary
          ? job.kind === "research" ? ` · ${job.result.summary.firms ?? 0} firma · ${job.result.summary.proposals ?? 0} bilgi bulundu${job.result.summary.errors ? ` · ${job.result.summary.errors} firmada kaynak hatası` : ""}` : ` · ${Object.entries(job.result.summary)
              .map(
                ([k, v]) =>
                  `${({ firms: "Firma", total: "Toplam", proposals: "Öneri", matched: "Eşleşme", review: "İnceleme", errors: "Hatalı", notFound: "Önerisiz", webChecked: "İnternet adımı denenen", rows: "Satır", create: "Yeni", existing: "Mevcut", conflict: "Çelişkili", invalid: "Hatalı", skipped: "Atlandı" } as Record<string, string>)[k] ?? k}: ${v}`,
              )
              .join(" · ")}`
          : ""}
      </p>
      {job.error_message && (
        <Alert variant="destructive">
          <AlertDescription>{job.error_message}</AlertDescription>
        </Alert>
      )}
      {!ready && !applied && job.status !== "error" && (
        <p className="erp-muted">
          İş arka planda sürüyor. Bu sayfayı kapatabilirsiniz; Önceki aramalar
          bölümünden devam edebilirsiniz.
        </p>
      )}
      {job.result?.items?.filter(i => i.proposals.length > 0).map((i) => (
        <details
          key={i.customerId}
          className="erp-item"
          open={i.proposals.length > 0}
        >
          <summary>
            {i.code} · {i.name} · {i.proposals.length} öneri
          </summary>
          <p className="erp-muted">
            {i.country ?? "Ülke eksik"} ·{" "}
            {stepNames[i.identityStatus] ?? "Kimlik incelemesi"}. Ad benzerliği
            tek başına firma kimliği değildir.
          </p>
          {i.steps.map((s, n) => (
            <p className="erp-muted" key={s.name + n}>
              <strong>
                {stepNames[s.name] ?? s.name}: {stepNames[s.status] ?? s.status}
              </strong>{" "}
              · {s.detail}
              {s.warning && <>{!s.detail.includes(s.warning.message) && <> · {s.warning.message}</>} <a className="underline" href={s.warning.settingsPath}>Serper ayarları</a></>}
            </p>
          ))}
          {i.candidates.length > 0 && (
            <details>
              <summary>GTİP adaylarını göster</summary>
              {i.candidates.map((c, n) => (
                <p key={n}>
                  {c.name} · {c.country ?? "Ülke yok"} ·{" "}
                  {c.role === "alici" ? "Alıcı" : "Tedarikçi"}
                </p>
              ))}
            </details>
          )}
          {Boolean(i.sourceHighlights?.length) && <details className="rounded-md border p-3">
            <summary className="cursor-pointer">Profil, ürün ve tedarik kaynakları ({i.sourceHighlights?.length})</summary>
            <ul className="mt-2 space-y-1">{i.sourceHighlights?.map(record => <li className="break-words text-sm" key={record.id}>
              <strong>{record.label}</strong> · {record.sourceRef}{record.value ? ` · ${record.value}` : ""}
            </li>)}</ul>
          </details>}
          {Boolean(i.contacts?.length) && <details className="rounded-md border p-3">
            <summary className="cursor-pointer">İncelenecek yetkili adları ({i.contacts?.length})</summary>
            <ul className="mt-2 space-y-1">{i.contacts?.map((contact, index) => <li key={contact.name + index} className="text-sm">
              {contact.name}{contact.title ? ` · ${contact.title}` : ""} · {contact.source.label}
            </li>)}</ul>
          </details>}
          {i.proposals.map((p) => (
            <div className="erp-item" key={p.id}>
              <label className="erp-check">
                <input
                  type="checkbox"
                  disabled={!ready || (p.conflict && !overwrite)}
                  checked={selected.includes(p.id)}
                  onChange={(e) =>
                    selectProposal(p, i.customerId, e.target.checked)
                  }
                />
                <strong>
                  {fieldNames[p.field] ?? p.field} · Bulunan: {p.value}
                </strong>
              </label>
              <p>
                Mevcut: {p.before ?? "Boş"}
                {p.conflict ? " · Dolu alan değişikliği" : ""}
              </p>
              <p className="erp-muted">
                Kaynak:{" "}
                {p.source.url ? (
                  <a
                    className="underline"
                    href={p.source.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {p.source.label}
                  </a>
                ) : (
                  p.source.label
                )}{" "}
                · {new Date(p.source.observedAt).toLocaleDateString("tr-TR")}
                {p.source.record ? " · " + p.source.record : ""}
              </p>
              {p.source.note && <p className="erp-muted">{p.source.note}</p>}
            </div>
          ))}
        </details>
      ))}
      {nothingToSave && <p className="text-sm text-muted-foreground">{job.result?.summary.errors ? "Bazı kaynaklar kontrol edilemedi. Aşağıdaki kaynak durumundan hata nedenini görebilirsiniz." : "Bu aramada kaydedilecek yeni bilgi bulunamadı."}{job.input.web === false && " Eksik alanlar için internet seçeneğiyle aramayı genişletebilirsiniz."}</p>}
      {otherCompanies.length > 0 && <details className="erp-item"><summary>Diğer firmaların kaynak durumu ({otherCompanies.length})</summary><div className="erp-stack mt-3">{otherCompanies.map(i => <details className="erp-item" key={i.customerId}><summary>{i.code} · {i.name}{i.steps.some(s => s.status === "error") ? " · Kaynak hatası" : ""}</summary>{i.steps.map((s, n) => <p className="erp-muted" key={n}><strong>{stepNames[s.name] ?? s.name}: {stepNames[s.status] ?? s.status}</strong> · {s.detail}{s.warning && <>{!s.detail.includes(s.warning.message) && <> · {s.warning.message}</>} <a className="underline" href={s.warning.settingsPath}>Serper ayarları</a></>}</p>)}</details>)}</div></details>}
      {job.result?.rows && <ImportRows job={job} selected={rows} onSelect={(value) => {
        setRows(value);
        setContacts({ revision: job.revision, rows: confirmedContacts.filter((row) => value.includes(row)) });
        setConfirm(false);
      }} contactRows={confirmedContacts} onContact={(row, checked) => {
        setContacts({ revision: job.revision, rows: checked ? [...confirmedContacts, row] : confirmedContacts.filter((id) => id !== row) });
        setConfirm(false);
      }} ready={ready} />}
      {applied && job.result?.applied && (
        <Alert>
          <AlertDescription>
            {job.kind === "research" ? `${job.result.applied.fields} bilgi firma kartlarına kaydedildi. Kaynak geçmişi firma kartında saklandı.` : <>{job.result.applied.fields} alan kaydedildi;{" "}
            {job.result.applied.created} yeni aday,{" "}
            {job.result.applied.existing} mevcut satır.{" "}
            {job.result.applied.skipped} dolu alan korundu. Kaynak geçmişi firma
            kartında saklandı.</>}
          </AlertDescription>
        </Alert>
      )}
      {applied && job.result?.applied?.customerIds?.length ? <ul className="flex flex-wrap gap-2 text-sm">{[...new Set(job.result.applied.customerIds)].map((id, index) => <li key={id}><Link className="underline" href={`/admin/crm?firma=${id}`}>Firma kartı {index + 1}</Link></li>)}</ul> : null}
      {ready && !nothingToSave && (
        <FieldGroup className="erp-stack">
          {props.some((p) => p.conflict) && (
            <label className="erp-check">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => {
                  setOverwrite(e.target.checked);
                  setConfirm(false);
                  if (!e.target.checked)
                    setSelected((v) =>
                      v.filter(
                        (id) => !props.some((p) => p.id === id && p.conflict),
                      ),
                    );
                }}
              />
              Seçtiğim dolu alanların değiştirilmesini de onaylıyorum.
            </label>
          )}
          <label className="erp-check">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            {job.kind !== "import" ? "Seçilen bilgileri ve kaynaklarını inceledim; firma kartlarına kaydedilsin." : <>Seçtiğim {selectedRows.length} dosya satırını{contactCount > 0 ? ` ve ${contactCount} kişi bilgisini` : ""} inceledim, aktarımı onaylıyorum.</>}
          </label>
          {error && <p role="alert">{error}</p>}
          <Button
            disabled={
              !confirm ||
              state.isLoading ||
              (!selected.length && !selectedRows.length)
            }
            onClick={submit}
          >
            Seçilen bilgileri kaydet
          </Button>
        </FieldGroup>
      )}
    </div>
  );
}
