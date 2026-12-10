'use client';

import { useState } from 'react';
import { UiCronPanel } from './FirmaArastirmaCronPanel';
import { useFirmaBulma, useFirmaArastirmaCronQuery } from './firma-bulma-api';

export default function FirmaArastirmaCron() {
  const firmaBulma = useFirmaBulma();
  const { data, isLoading, isError, refetch } = useFirmaArastirmaCronQuery(undefined, { pollingInterval: 10000 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function act(action: 'run' | 'pause') {
    if (!data || busy) return;
    setBusy(true);
    try {
      if (action === 'pause') {
        await firmaBulma.cronPause(!data.paused);
        setMessage(data.paused ? 'Zamanlama devam ediyor.' : 'Yeni firma araştırmaları duraklatıldı.');
      } else {
        const result = await firmaBulma.cronRun();
        setMessage(result.started ? 'Firma araştırması başlatıldı.' :
          result.reason === 'running' ? 'Bir araştırma zaten çalışıyor.' : 'Araştırma şu anda başlatılamadı.');
      }
      void refetch();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  return <UiCronPanel status={data} loading={isLoading} failed={isError}
    pending={busy} message={message} onRefresh={() => void refetch()} onAction={act} />;
}
