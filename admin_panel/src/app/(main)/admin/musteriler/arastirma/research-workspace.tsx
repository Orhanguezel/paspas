"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { toast } from "sonner";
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
  useCrmEnrichmentCandidatesQuery,
  useCrmEnrichmentJobsQuery,
  useCrmEnrichmentJobQuery,
  useCrmEnrichmentResearchMutation,
  useCrmEnrichmentIdentityMutation,
  useCrmEnrichmentImportMutation,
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
  customs: "GTİP kontrolü",
  contact_pool: "İletişim havuzu",
  web: "İnternet araştırması",
  next: "Sonraki firma",
  review: "İnceleme bekliyor",
  applied: "Uygulandı",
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
export default function ResearchWorkspace() {
  const params = useSearchParams(),
    router = useRouter();
  const query = useCrmEnrichmentCandidatesQuery();
  const jobs = useCrmEnrichmentJobsQuery(undefined, {
    pollingInterval: 5000,
    skipPollingIfUnfocused: true,
  });
  const [selected, setSelected] = useState<string[]>(() =>
      params.get("firma") ? [params.get("firma")!] : [],
    ),
    [search, setSearch] = useState(""),
    [web, setWeb] = useState(true),
    [identity, setIdentity] = useState<Candidate | null>(null),
    [showImport, setShowImport] = useState(false);
  const [start, starting] = useCrmEnrichmentResearchMutation();
  const jobId = params.get("is") ?? "";
  const job = useCrmEnrichmentJobQuery(jobId, {
    skip: !jobId,
    pollingInterval: 4000,
    skipPollingIfUnfocused: true,
  });
  const openJob = (j: Job, keepImport = false) => {
    router.push("/admin/musteriler/arastirma?is=" + j.id);
    setShowImport(keepImport);
    setIdentity(null);
  };
  const filtered = (query.data?.items ?? []).filter((c) =>
    (c.ad + " " + c.kod + " " + (c.country_label ?? ""))
      .toLocaleLowerCase("tr")
      .includes(search.toLocaleLowerCase("tr")),
  );
  const begin = async () => {
    try {
      openJob(await start({ ids: selected, web }).unwrap());
      toast.success("Araştırma sıraya alındı.");
    } catch (e) {
      toast.error(enrichmentError(e));
    }
  };
  return (
    <div className="erp-workspace erp-stack">
      <header className="erp-row erp-between">
        <div>
          <h1>Firma bilgilerini tamamla</h1>
          <p className="erp-muted">
            Önce GTİP, sonra iletişim havuzu; kalan eksikler için internet.
            Değişiklikler önizlemeden uygulanmaz.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/admin/musteriler">Firmalara dön</Link>
        </Button>
      </header>
      <div className="erp-row">
        <Button
          onClick={() => {
            setShowImport((v) => !v);
            setIdentity(null);
          }}
        >
          Excel/CSV'den aday ekle
        </Button>
        <Button variant="outline" asChild>
          <Link href="/admin/promats-mcp">
            ChatGPT bağlantıları ve yetkiler
          </Link>
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            query.refetch();
            jobs.refetch();
            if (jobId) job.refetch();
          }}
        >
          Güncel veriyi yükle
        </Button>
      </div>
      {showImport && <ImportPanel onPreview={(j) => openJob(j, true)} />}
      {identity && (
        <IdentityPanel
          key={identity.id}
          company={identity}
          onCancel={() => setIdentity(null)}
          onPreview={openJob}
        />
      )}
      {jobId && (
        <section className="erp-panel erp-stack" aria-live="polite">
          <div className="erp-row erp-between">
            <h2>İş ve önizleme</h2>
            <Button
              variant="outline"
              onClick={() => router.push("/admin/musteriler/arastirma")}
            >
              Önizlemeyi kapat
            </Button>
          </div>
          {job.isError ? (
            <p role="alert">İş yüklenemedi veya bu kullanıcıya ait değil.</p>
          ) : job.data ? (
            <JobReview
              key={job.data.id + job.data.revision}
              job={job.data}
              onApplied={() => setShowImport(false)}
            />
          ) : (
            <p>İş yükleniyor…</p>
          )}
        </section>
      )}
      <section className="erp-panel erp-stack">
        <h2>Adaylar ve araştırılan firmalar</h2>
        <FieldGroup>
          <Field className="erp-field">
            <label htmlFor="research-search">Firma veya ülke ara</label>
            <input
              id="research-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Firma adı, kodu veya ülke"
            />
          </Field>
        </FieldGroup>
        <div className="erp-row">
          <label className="erp-check">
            <input
              type="checkbox"
              checked={
                filtered.length > 0 &&
                filtered.every((c) => selected.includes(c.id))
              }
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...new Set([...selected, ...filtered.map((c) => c.id)])]
                    : selected.filter(
                        (id) => !filtered.some((c) => c.id === id),
                      ),
                )
              }
            />
            Görünen firmaları seç
          </label>
          <span>{selected.length} firma seçildi</span>
        </div>
        <label className="erp-check">
          <input
            type="checkbox"
            checked={web}
            onChange={(e) => setWeb(e.target.checked)}
          />
          Kaynak havuzlarında bulunmayan alanlar için internet araştırması da
          yap
        </label>
        <div className="erp-row">
          <Button
            disabled={!selected.length || starting.isLoading}
            onClick={begin}
          >
            Seçilenlerin bilgilerini doldur
          </Button>
          <Button
            variant="outline"
            onClick={() => setSelected([])}
            disabled={!selected.length}
          >
            Seçimi kaldır
          </Button>
        </div>
        {query.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              Firmalar yüklenemedi. Bu alan CRM yönetim yetkisi gerektirir.
            </AlertDescription>
          </Alert>
        ) : query.isLoading ? (
          <p>Firmalar yükleniyor…</p>
        ) : (
          <div className="erp-list">
            {filtered.map((c) => (
              <article key={c.id} className="erp-item">
                <div className="erp-row erp-between">
                  <label className="erp-check">
                    <input
                      type="checkbox"
                      checked={selected.includes(c.id)}
                      onChange={(e) =>
                        setSelected((v) =>
                          e.target.checked
                            ? [...v, c.id]
                            : v.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <span>
                      <strong>{c.ad}</strong>
                      <br />
                      <span className="erp-muted">
                        {c.kod} · {c.country_label ?? "Ülke eksik"}
                        {c.country_code ? " · " + c.country_code : ""}
                      </span>
                    </span>
                  </label>
                  <div className="erp-row">
                    <Badge variant="outline">
                      {c.musteri_durumu === "aday" ? "Aday" : "Müşteri"}
                    </Badge>
                    <Button variant="outline" onClick={() => setIdentity(c)}>
                      Kimliği düzenle
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href={"/admin/musteriler/" + c.id}>
                        Firma kartı
                      </Link>
                    </Button>
                  </div>
                </div>
                <p className="erp-muted">
                  {c.missing.length
                    ? "Eksik: " + c.missing.map((f) => fieldNames[f]).join(", ")
                    : "Temel iletişim alanları dolu"}{" "}
                  · {c.research_count} araştırma notu
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="erp-panel erp-stack">
        <h2>Son işlerim</h2>
        <p className="erp-muted">
          İşler bağlantı sahibine aittir. ChatGPT'den başlatılan işlemler de
          burada görünür.
        </p>
        {jobs.isError ? (
          <p role="alert">İş listesi yüklenemedi.</p>
        ) : !jobs.data?.items.length ? (
          <p>Henüz araştırma veya aktarım işi yok.</p>
        ) : (
          jobs.data.items.map((j) => (
            <div className="erp-row erp-between" key={j.id}>
              <span>
                {j.label} · {stepNames[j.status] ?? j.status}
              </span>
              <Button variant="outline" onClick={() => openJob(j)}>
                İşi aç
              </Button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
function IdentityPanel({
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
function ImportPanel({ onPreview }: { onPreview: (j: Job) => void }) {
  const [file, setFile] = useState<File | null>(null),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [headers, setHeaders] = useState<string[]>([]),
    [sheets, setSheets] = useState<string[]>([]),
    [sheet, setSheet] = useState(""),
    [error, setError] = useState("");
  const [upload, state] = useCrmEnrichmentImportMutation();
  const send = async () => {
    if (!file) return;
    setError("");
    if (file.size > 5 * 1024 * 1024) {
      setError("Dosya en fazla 5 MB olabilir.");
      return;
    }
    const body = new FormData();
    body.append("file", file);
    if (headers.length) body.append("mapping", JSON.stringify(mapping));
    if (sheet) body.append("sheet", sheet);
    try {
      const j = await upload(body).unwrap();
      setMapping(j.result?.mapping ?? {});
      setHeaders(j.result?.headers ?? []);
      setSheets(j.input.sheets ?? []);
      if (j.result?.rows?.some((r) => r.action === "invalid"))
        toast.message("Hatalı satırları veya sütun eşlemesini kontrol edin.");
      onPreview(j);
    } catch (e) {
      setError(enrichmentError(e));
    }
  };
  return (
    <section className="erp-panel erp-stack">
      <h2>Excel/CSV'den aday ekle</h2>
      <p className="erp-muted">
        XLSX, XLS veya CSV · en fazla 5 MB / 1000 satır. Yeni firmalar aday
        açılır; mevcut firma ve kişiler korunur.
      </p>
      <FieldGroup className="erp-stack">
        <Field className="erp-field">
          <label htmlFor="import-file">Dosya</label>
          <input
            id="import-file"
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setHeaders([]);
              setMapping({});
              setSheet("");
              setSheets([]);
            }}
          />
        </Field>
        {sheets.length > 1 && (
          <Field className="erp-field">
            <label htmlFor="import-sheet">Çalışma sayfası</label>
            <select
              id="import-sheet"
              value={sheet}
              onChange={(e) => setSheet(e.target.value)}
            >
              <option value="">İlk sayfa</option>
              {sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        )}
        {headers.length > 0 && (
          <FieldSet className="erp-stack">
            <FieldLegend>Sütun eşlemesi</FieldLegend>
            <div className="erp-grid">
              {Object.entries(columns).map(([key, label]) => (
                <Field key={key} className="erp-field">
                  <label htmlFor={"map-" + key}>{label}</label>
                  <select
                    id={"map-" + key}
                    value={mapping[key] ?? ""}
                    onChange={(e) =>
                      setMapping((v) => ({ ...v, [key]: e.target.value }))
                    }
                  >
                    <option value="">Aktarma</option>
                    {headers.filter(Boolean).map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          </FieldSet>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="erp-row">
          <Button disabled={!file || state.isLoading} onClick={send}>
            Dosyayı önizle
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/admin/crm/veri-tamamlama/excel-sablon" download>
              Excel şablonunu indir
            </a>
          </Button>
        </div>
      </FieldGroup>
    </section>
  );
}
function JobReview({ job, onApplied }: { job: Job; onApplied: () => void }) {
  const [selected, setSelected] = useState<string[]>(
      () =>
        job.result?.items?.flatMap((i) =>
          i.proposals.filter((p) => p.selectedByDefault).map((p) => p.id),
        ) ?? [],
    ),
    [rows, setRows] = useState<number[]>(
      () =>
        job.result?.rows
          ?.filter((r) => !["invalid", "conflict"].includes(r.action))
          .map((r) => r.row) ?? [],
    ),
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
  const selectedRows = (job.result?.rows ?? [])
    .filter(
      (r) =>
        rows.includes(r.row) &&
        (!r.duplicateOf || rows.includes(r.duplicateOf)),
    )
    .map((r) => r.row);
  const submit = async () => {
    if (!job.revision) return;
    setError("");
    try {
      const r = await apply({
        id: job.id,
        revision: job.revision,
        proposalIds: selected,
        rows: selectedRows,
        overwrite,
        confirm: true,
      }).unwrap();
      toast.success(`${r.fields} alan uygulandı; ${r.created} yeni aday.`);
      onApplied();
    } catch (e) {
      setError(enrichmentError(e));
    }
  };
  return (
    <div className="erp-stack">
      <div className="erp-row erp-between">
        <h3>{job.label}</h3>
        <Badge variant="outline">{stepNames[job.status] ?? job.status}</Badge>
      </div>
      <p>
        {stepNames[job.step] ?? job.step}
        {job.result?.summary
          ? ` · ${Object.entries(job.result.summary)
              .map(
                ([k, v]) =>
                  `${({ firms: "Firma", total: "Toplam", proposals: "Öneri", matched: "Eşleşme", review: "İnceleme", errors: "Hatalı", notFound: "Önerisiz", webChecked: "İnternet adımı tamamlanan", rows: "Satır", create: "Yeni", existing: "Mevcut", conflict: "Çelişkili", invalid: "Hatalı" } as Record<string, string>)[k] ?? k}: ${v}`,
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
          İş arka planda sürüyor. Bu sayfayı kapatabilirsiniz; Son işlerim
          bölümünden devam edebilirsiniz.
        </p>
      )}
      {job.result?.items?.map((i) => (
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
                  {fieldNames[p.field] ?? p.field}: {p.value}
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
      {job.result?.rows && (
        <div className="erp-list">
          {job.result.rows.map((r) => (
            <article className="erp-item" key={r.row}>
              <label className="erp-check">
                <input
                  type="checkbox"
                  disabled={
                    !ready || ["invalid", "conflict"].includes(r.action)
                  }
                  checked={rows.includes(r.row)}
                  onChange={(e) => {
                    setConfirm(false);
                    setRows((v) =>
                      e.target.checked
                        ? [...v, r.row]
                        : v.filter((n) => n !== r.row),
                    );
                  }}
                />
                <strong>
                  Satır {r.row} · {r.values.name || "Firma adı eksik"}
                </strong>
              </label>
              <p>
                {
                  (
                    {
                      create: "Yeni aday",
                      existing: "Mevcut/aynı dosyadaki firma",
                      conflict: "Kimlik çelişkisi",
                      invalid: "Hatalı",
                    } as Record<string, string>
                  )[r.action]
                }{" "}
                · {r.values.country || "Ülke yok"}
                {r.duplicateOf ? " · İlk satır " + r.duplicateOf : ""}
              </p>
              {(r.errors.length > 0 || r.warnings.length > 0) && (
                <p className="erp-muted">
                  {[...r.errors, ...r.warnings].join(" ")}
                </p>
              )}
              <details>
                <summary>Satır bilgileri</summary>
                {Object.entries(r.values)
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <p key={k}>
                      {columns[k]}: {v}
                    </p>
                  ))}
              </details>
            </article>
          ))}
        </div>
      )}
      {applied && job.result?.applied && (
        <Alert>
          <AlertDescription>
            {job.result.applied.fields} alan kaydedildi;{" "}
            {job.result.applied.created} yeni aday,{" "}
            {job.result.applied.existing} mevcut satır.{" "}
            {job.result.applied.skipped} dolu alan korundu. Kaynak geçmişi firma
            kartında saklandı.
          </AlertDescription>
        </Alert>
      )}
      {ready && (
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
            Seçtiğim alanları / {selectedRows.length} dosya satırını ve
            kaynaklarını inceledim; uygulanmasını onaylıyorum.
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
            Onaylanan değişiklikleri uygula
          </Button>
        </FieldGroup>
      )}
    </div>
  );
}
