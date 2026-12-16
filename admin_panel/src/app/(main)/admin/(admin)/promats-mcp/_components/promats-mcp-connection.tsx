'use client';

import { useState } from 'react';
import { Activity, Bot, MessageSquarePlus, SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { PromatsMcpJeton, PromatsMcpListe, PromatsMcpTest } from '@/integrations/endpoints/admin/promats_mcp.endpoints';
import { PromatsMcpReport } from './promats-mcp-report';
import type { McpModule } from './promats-mcp-modules';
import { useLazyTestPromatsMcpJetonQuery } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

export const formatDate = (value: string | null) => value ? new Date(value).toLocaleString('tr-TR') : 'Henüz kaydedilmedi';

const statusText: Record<PromatsMcpTest['durum'], { title: string; action?: string }> = {
  etkin: { title: 'Sunucu bağlantısı etkin' },
  iptal: { title: 'Bağlantı iptal edilmiş', action: 'Asistanın ayarlarından Promats’ı yeniden bağlayın. CLI kullanıyorsanız yeni jeton oluşturun.' },
  suresi_doldu: { title: 'Bağlantının süresi dolmuş', action: 'Asistanın ayarlarından Promats’ı yeniden bağlayın. CLI kullanıyorsanız yeni jeton oluşturun.' },
  erp_erisimi_kapali: { title: 'Paspas hesabının MCP erişimi kapalı', action: 'Paspas yöneticisinden bağlantı sahibinin hesap durumunu ve yönetici rolünü kontrol etmesini isteyin.' },
  oauth_kapali: { title: 'OAuth ayarları kullanılamıyor', action: 'Test sonucunu yazılımcı notuna ekleyin.' },
  oauth_yeniden_baglan: { title: 'OAuth bağlantısı yeniden onay gerektiriyor', action: 'ChatGPT veya Claude bağlantı ayarlarından Promats’ı yeniden yetkilendirin ve testi tekrarlayın.' },
};

type ScopeOptions = PromatsMcpListe['kapsamSecenekleri'];
export type McpNote = { subject: string; diagnostics: string; pagePath?: string; pageTitle?: string };

export function PromatsMcpConnection({ item, scopeOptions, showOwner, latestUsed, onEdit, onRevoke, onReport }: {
  item: PromatsMcpJeton;
  scopeOptions: ScopeOptions;
  showOwner: boolean;
  latestUsed: boolean;
  onEdit: (item: PromatsMcpJeton) => void;
  onRevoke: (item: PromatsMcpJeton) => void;
  onReport: (note: McpNote) => void;
}) {
  const [test, state] = useLazyTestPromatsMcpJetonQuery();
  const [attemptedAt, setAttemptedAt] = useState<string | null>(null);
  const sonuc = state.isSuccess ? state.data : undefined;
  const source = item.onek === 'chatgpt' ? 'ChatGPT (web / mobil)'
    : item.onek === 'claude.ai' ? 'Claude (web / mobil)' : 'Claude Code / Codex CLI';
  const inactive = !!item.iptalAt || new Date(item.sonKullanma).getTime() <= Date.now();
  const rowStatus = item.iptalAt ? 'İptal' : inactive ? 'Süresi doldu' : 'Etkin';
  const unavailable = sonuc && sonuc.durum !== 'etkin';
  const status = sonuc ? statusText[sonuc.durum].title : rowStatus;
  const scopeNames = scopeOptions.filter(({ kod }) => sonuc?.kapsamlar.includes(kod)).map(({ ad }) => ad);
  const missingScopeNames = scopeOptions.filter(({ kod }) => sonuc && !sonuc.kapsamlar.includes(kod)).map(({ ad }) => ad);
  const catalogMatches = !!sonuc?.katalog && sonuc.sonKatalog?.surum === sonuc.katalog.surum;
  const oauthState = sonuc?.oauth
    ? sonuc.oauth.erisimGecerli ? 'Erişim anahtarı geçerli'
      : sonuc.oauth.yenilenebilir ? 'Erişim anahtarı yenilenebilir' : 'Geçerli OAuth anahtarı yok'
    : null;

  function report(details?: { module?: McpModule; text: string }) {
    onReport({
      subject: details ? `MCP bağlantı testi · ${details.module?.title ?? 'Tüm modüller'}` : 'Promats MCP bağlantı sorunu',
      pagePath: details?.module?.url,
      pageTitle: details?.module?.title,
      diagnostics: [
        `Bağlantı kimliği: ${item.id}`,
        `İstemci: ${source}`,
        `Panel testi: ${sonuc ? status : 'Test isteği tamamlanamadı'} · ${formatDate(sonuc?.zaman ?? attemptedAt)}`,
        sonuc && `Paspas hesabı: ${sonuc.hesapAktif ? 'Etkin' : 'Kapalı'} · ${sonuc.yonetici ? 'Yönetici' : 'Yönetici rolü yok'}`,
        sonuc && `İzinler: ${scopeNames.join(', ') || 'Kapsam yok'}`,
        oauthState && `OAuth: ${oauthState}`,
        sonuc?.katalog && `Sunucu kataloğu: ${sonuc.katalog.aracSayisi} araç · ${sonuc.katalog.surum.slice(0, 12)}`,
        sonuc && `İstemciye dönen son katalog: ${sonuc.sonKatalog ? `${formatDate(sonuc.sonKatalog.zaman)} · ${sonuc.sonKatalog.surum.slice(0, 12)}` : 'Henüz kaydedilmedi'}`,
        sonuc && `Son sohbet testi: ${formatDate(sonuc.sonSohbetTesti)}`,
        details && `\nModül yetkileri\n${details.text}`,
      ].filter(Boolean).join('\n'),
    });
  }

  return <article className="min-w-0 space-y-3 rounded-xl border p-4" aria-label={item.ad}>
    <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:flex-wrap">
      <div className="min-w-0 space-y-1 sm:flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Bot aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <h3 className="break-words text-sm font-semibold">{item.ad}</h3>
          <Badge variant={inactive || unavailable ? 'outline' : 'secondary'}>{unavailable && !inactive ? 'İşlem gerekli' : rowStatus}</Badge>
          {latestUsed && !inactive && <Badge variant="outline" className="text-muted-foreground">En son kullanılan</Badge>}
        </div>
        <p className="break-words text-xs text-muted-foreground">{source}{showOwner && ` · ${item.kullanici.ad} · ${item.kullanici.email}`}</p>
        <div className="flex flex-wrap gap-1">{item.kapsamlar.map((scope) => <Badge key={scope} variant="outline">
          {scopeOptions.find((option) => option.kod === scope)?.ad ?? scope}
        </Badge>)}</div>
        <p className="text-xs text-muted-foreground">
          Son kullanım {formatDate(item.sonKullanimAt)} · {item.kullanimSayisi} istek · Oluşturma {formatDate(item.createdAt)} · Bitiş {formatDate(item.sonKullanma)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={state.isFetching} onClick={() => {
          setAttemptedAt(new Date().toISOString());
          void test(item.id);
        }}><Activity aria-hidden className="size-4" />{state.isFetching ? 'Test ediliyor…' : 'Bağlantıyı test et'}</Button>
        {!inactive && <Button size="sm" variant="ghost" onClick={() => onEdit(item)}>
          <SlidersHorizontal aria-hidden className="size-4" />Kapsamları düzenle
        </Button>}
        {!item.iptalAt && <Button size="sm" variant="ghost" onClick={() => onRevoke(item)}>Kaldır</Button>}
      </div>
    </div>

    {state.isError && !state.isFetching && <div className="space-y-2 border-t pt-3">
      <p role="alert" className="text-sm text-destructive">Bağlantı testi tamamlanamadı. Oturumunuzu kontrol edip yeniden deneyin.</p>
      <Button size="sm" variant="outline" onClick={() => report()}><MessageSquarePlus aria-hidden className="size-4" />Yazılımcı notuna ekle</Button>
    </div>}

    {sonuc && !state.isFetching && <section aria-label="Bağlantı testi sonucu" className="space-y-3 border-t pt-3 text-sm">
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 className={sonuc.durum === 'etkin' ? 'font-semibold' : 'font-semibold text-destructive'}>{status}</h4>
        <time className="text-xs text-muted-foreground" dateTime={sonuc.zaman}>{formatDate(sonuc.zaman)}</time>
      </div>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div><dt className="font-medium">Paspas hesabı</dt>
          <dd className="text-muted-foreground">{sonuc.hesapAktif ? 'Etkin' : 'Kapalı'} · {sonuc.yonetici ? 'Yönetici' : 'Yönetici rolü yok'}</dd></div>
        <div><dt className="font-medium">Bağlantı kapsamları</dt>
          <dd className="text-muted-foreground">{scopeNames.length}/{scopeOptions.length} kapsam açık</dd></div>
        {oauthState && <div><dt className="font-medium">OAuth durumu</dt><dd className="text-muted-foreground">{oauthState}</dd></div>}
        <div><dt className="font-medium">Sunucudaki araç kataloğu</dt>
          <dd className="text-muted-foreground">{sonuc.katalog ? `${sonuc.katalog.aracSayisi} araç · ${sonuc.katalog.surum.slice(0, 12)}` : 'Kullanılamıyor'}</dd></div>
        <div><dt className="font-medium">İstemciye dönen son katalog</dt>
          <dd className="text-muted-foreground">{sonuc.sonKatalog
            ? `${formatDate(sonuc.sonKatalog.zaman)} · ${sonuc.sonKatalog.aracSayisi} araç · ${sonuc.sonKatalog.surum.slice(0, 12)}`
            : 'Henüz kaydedilmedi'}</dd></div>
        <div><dt className="font-medium">Sohbetten son test</dt><dd className="text-muted-foreground">{formatDate(sonuc.sonSohbetTesti)}</dd></div>
      </dl>
      {sonuc.durum === 'etkin' && !!missingScopeNames.length && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
        <p className="font-medium">Eksik kapsamlar</p><p className="mt-0.5 text-muted-foreground">{missingScopeNames.join(' · ')}</p>
      </div>}
      <div className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
        {statusText[sonuc.durum].action && <p>{statusText[sonuc.durum].action}</p>}
        {sonuc.durum === 'etkin' && <>
          {!catalogMatches && <p>Asistanın bağlantı ayarlarından araç listesini yenileyin. Ardından bu testi tekrarlayın.</p>}
          <p>Asistanınızda Promats bağlantısını seçip “Promats bağlantısını test et” yazın. Sohbet testi saatini görmek için burada yeniden test edin.</p>
          {!!missingScopeNames.length && <p>Bir kapsamı açmak için bağlantının kapsamlarını düzenleyin.</p>}
        </>}
      </div>
      <PromatsMcpReport test={sonuc} scopeOptions={scopeOptions} onReport={report} />
    </section>}
  </article>;
}
