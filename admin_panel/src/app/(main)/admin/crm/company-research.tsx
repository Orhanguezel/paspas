'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  enrichmentError, useCrmEnrichmentJobQuery, useCrmEnrichmentJobsQuery, useCrmEnrichmentResearchMutation,
} from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import { JobReview } from '../musteriler/_components/enrichment-panels';
import '@/components/erp/workspace.css';

export default function CompanyResearch({ id, onApplied }: { id: string; onApplied: () => void }) {
  const [focus, setFocus] = useState('');
  const [error, setError] = useState('');
  const [jobId, setJobId] = useState('');
  const [start, starting] = useCrmEnrichmentResearchMutation();
  const jobs = useCrmEnrichmentJobsQuery();
  const recent = jobs.data?.items.filter((job) => job.kind === 'research' && job.input.ids?.length === 1 && job.input.ids[0] === id) ?? [];
  const activeJobId = jobId || recent[0]?.id || '';
  const row = useCrmEnrichmentJobQuery(activeJobId, { skip: !activeJobId, pollingInterval: 3000, skipPollingIfUnfocused: true });
  const active = row.currentData;
  const running = active?.status === 'queued' || active?.status === 'running';

  async function begin() {
    setError('');
    try {
      const job = await start({ ids: [id], web: true, groups: ['profile', 'product', 'contact', 'people'], fullScan: true, focus: focus.trim() || undefined }).unwrap();
      setJobId(job.id);
    } catch (reason) { setError(enrichmentError(reason)); }
  }

  return <section className="erp-workspace space-y-3 rounded-xl border bg-card p-4">
    <h2 className="text-lg font-semibold">Firmayı araştır</h2>
    <label className="block space-y-1 text-sm">
      Özellikle neyi öğrenmek istiyorsunuz? (isteğe bağlı)
      <Input value={focus} maxLength={180} onChange={(event) => setFocus(event.target.value)} />
    </label>
    <Button size="sm" type="button" disabled={starting.isLoading || running} onClick={() => void begin()}>
      {starting.isLoading || running ? 'Araştırma sürüyor…' : 'Araştırmayı başlat'}
    </Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {row.isError && <p role="alert" className="text-sm text-destructive">Araştırma sonucu yüklenemedi.</p>}
    {active && <JobReview key={active.id + active.revision} job={active} onApplied={onApplied} />}
    {recent.length > 1 && <details className="border-t pt-2">
      <summary className="cursor-pointer text-sm">Önceki araştırmalar</summary>
      <ul className="space-y-1 py-2">{recent.map((job) =>
        <li key={job.id}><button type="button" className="text-left text-sm underline" onClick={() => setJobId(job.id)}>
          {new Date(job.created_at).toLocaleString('tr-TR')}
        </button></li>
      )}</ul>
    </details>}
  </section>;
}
