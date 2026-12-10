import { Button, SectionPanel } from './ui/Controls';

type CronJob = {
  id: string;
  name: string;
  code?: string;
  status: string;
  error?: string;
  note?: string;
  startedAt: string;
  sourcePages?: { url: string; provider: string }[];
  facts?: { field: string; value: string; url?: string; written: boolean }[];
  writtenFields: number;
};

export type CronStatus = {
  enabled: boolean;
  paused: boolean;
  running: boolean;
  schedule: string;
  timezone: string;
  batchSize: number;
  sources: string[];
  eligible: number | null;
  due: number | null;
  canManage: boolean;
  jobs: CronJob[];
};

const labels: Record<string, string> = {
  done: 'Tamamlandı', error: 'Hata', running: 'Çalışıyor', queued: 'Sırada',
  applied: 'Alanlar yazıldı', review: 'İnceleme bekliyor',
  website_url: 'Web sitesi', email: 'E-posta', telefon: 'Telefon',
};
const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}
function displayUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
function Source({ url, label }: { url?: string; label: string }) {
  const href = url ? displayUrl(url) : null;
  return href ? <a href={href} target="_blank" rel="noreferrer" className="break-all underline">{label}</a> : <span>{label}</span>;
}

export function UiCronPanel({ status, loading, failed, pending, message, onRefresh, onAction }: {
  status?: CronStatus; loading: boolean; failed: boolean; pending?: boolean; message?: string;
  onRefresh: () => void; onAction?: (action: 'run' | 'pause') => void;
}) {
  if (loading) return <p role="status">Araştırma durumu yükleniyor…</p>;
  if (failed || !status) return <SectionPanel className="space-y-3 border p-4">
    <p role="alert">Araştırma durumu okunamadı.</p><Button type="button" onClick={onRefresh}>Tekrar dene</Button>
  </SectionPanel>;

  const state = !status.enabled ? 'Otomatik çalışma kapalı' : status.running ? 'Çalışıyor' : status.paused ? 'Duraklatıldı' : 'Zamanlama etkin';
  const minutes = /^\*\/(\d+) \* \* \* \*$/.exec(status.schedule)?.[1];
  return (
    <section aria-label="Araştırma ve cron" className="space-y-4">
      <SectionPanel className="space-y-4 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Firma araştırması</h2>
            <p className="text-sm text-sunplex-muted-content">{state}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={onRefresh}>Yenile</Button>
            {status.enabled && status.canManage && onAction ? <>
              <Button type="button" disabled={pending || status.running || status.paused} onClick={() => onAction('run')}>Şimdi çalıştır</Button>
              <Button type="button" disabled={pending} onClick={() => onAction('pause')}>{status.paused ? 'Devam ettir' : 'Duraklat'}</Button>
            </> : null}
          </div>
        </div>
        {message ? <p role="status" className="text-sm">{message}</p> : null}
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-sunplex-muted-content">Zamanlama</dt><dd>{minutes ? `${minutes} dakikada bir` : status.schedule} · {status.timezone}</dd></div>
          <div><dt className="text-sunplex-muted-content">Her çalışmada</dt><dd>En çok {status.batchSize} firma</dd></div>
          <div><dt className="text-sunplex-muted-content">Eksik alanı olan</dt><dd>{status.eligible ?? '—'}</dd></div>
          <div><dt className="text-sunplex-muted-content">Sıradaki</dt><dd>{status.due ?? '—'}</dd></div>
        </dl>
        <p className="text-sm text-sunplex-muted-content">
          {status.sources.length ? status.sources.join(' · ') : 'Sağlayıcı etkinleştirilmedi.'} · Web sitesi, e-posta ve telefon
        </p>
      </SectionPanel>
      <SectionPanel className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
        <h3 className="mb-3 text-base font-semibold">Çalışma geçmişi</h3>
        {status.jobs.length === 0 ? <p className="text-sm text-sunplex-muted-content">Henüz çalıştırma kaydı yok.</p> :
          <ul className="divide-y divide-sunplex-line">
            {status.jobs.map(job => (
              <li key={job.id} className="py-2">
                <details>
                  <summary className="cursor-pointer rounded py-1 text-sm">
                    <span className="font-semibold">{job.name}</span>
                    <span className="ml-2 text-sunplex-muted-content">{[job.code, dateLabel(job.startedAt), labels[job.status] ?? job.status, `${job.writtenFields} alan yazıldı`].filter(Boolean).join(' · ')}</span>
                  </summary>
                  {job.error || job.note ? <p className="my-2 text-sm">{job.error || job.note}</p> : null}
                  {job.facts?.length ? <ul className="my-2 space-y-1 text-sm">
                    {job.facts.map(fact => <li key={fact.field + fact.value}>
                      {labels[fact.field] ?? fact.field} · <Source url={fact.url} label={fact.value} /> · {fact.written ? 'ERP’ye yazıldı' : 'Bulundu'}
                    </li>)}
                  </ul> : null}
                  {job.sourcePages?.length ? <ul className="space-y-1 text-xs text-sunplex-muted-content">
                    {job.sourcePages.map(source => <li key={source.url}>
                      {source.provider} · <Source url={source.url} label={source.url} />
                    </li>)}
                  </ul> : null}
                </details>
              </li>
            ))}
          </ul>}
      </SectionPanel>
    </section>
  );
}
