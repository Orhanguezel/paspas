"use client";
import { useState } from "react";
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
export function ImportPanel({ onPreview }: { onPreview: (j: Job) => void }) {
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
      if (!j.result?.mapping?.name) {
        setError("Firma adı sütununu seçin ve önizlemeyi yenileyin.");
        return;
      }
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
        XLSX, XLS veya CSV · en fazla 5 MB, 1000 veri satırı ve 250 dolu sütun. Yeni firmalar aday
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
              onChange={(e) => {
                setSheet(e.target.value);
                setHeaders([]);
                setMapping({});
                setError("");
              }}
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
                    <option value="">Bu alanı aktarma</option>
                    {headers.filter(Boolean).map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          </FieldSet>
        )}
        {(error || (headers.length > 0 && !mapping.name)) && <p role="alert">{error || "Firma adı sütununu seçin."}</p>}
        <div className="erp-row">
          <Button disabled={!file || state.isLoading || (headers.length > 0 && !mapping.name)} onClick={send}>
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
export function JobReview({ job, onApplied }: { job: Job; onApplied: () => void }) {
  const [selected, setSelected] = useState<string[]>(
      () =>
        job.result?.items?.flatMap((i) =>
          i.proposals.filter((p) => p.selectedByDefault).map((p) => p.id),
        ) ?? [],
    ),
    [rows, setRows] = useState<number[]>([]),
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
                  `${({ firms: "Firma", total: "Toplam", proposals: "Öneri", matched: "Eşleşme", review: "İnceleme", errors: "Hatalı", notFound: "Önerisiz", webChecked: "İnternet adımı denenen", rows: "Satır", create: "Yeni", existing: "Mevcut", conflict: "Çelişkili", invalid: "Hatalı" } as Record<string, string>)[k] ?? k}: ${v}`,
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
      {otherCompanies.length > 0 && <details className="erp-item"><summary>Diğer firmaların kaynak durumu ({otherCompanies.length})</summary><div className="erp-stack mt-3">{otherCompanies.map(i => <details className="erp-item" key={i.customerId}><summary>{i.code} · {i.name}{i.steps.some(s => s.status === "error") ? " · Kaynak hatası" : ""}</summary>{i.steps.map((s, n) => <p className="erp-muted" key={n}><strong>{stepNames[s.name] ?? s.name}: {stepNames[s.status] ?? s.status}</strong> · {s.detail}</p>)}</details>)}</div></details>}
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
            {job.kind === "research" ? `${job.result.applied.fields} bilgi firma kartlarına kaydedildi. Kaynak geçmişi firma kartında saklandı.` : <>{job.result.applied.fields} alan kaydedildi;{" "}
            {job.result.applied.created} yeni aday,{" "}
            {job.result.applied.existing} mevcut satır.{" "}
            {job.result.applied.skipped} dolu alan korundu. Kaynak geçmişi firma
            kartında saklandı.</>}
          </AlertDescription>
        </Alert>
      )}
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
            {job.kind !== "import" ? "Seçilen bilgileri ve kaynaklarını inceledim; firma kartlarına kaydedilsin." : <>Seçtiğim alanları / {selectedRows.length} dosya satırını ve kaynaklarını inceledim; uygulanmasını onaylıyorum.</>}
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
