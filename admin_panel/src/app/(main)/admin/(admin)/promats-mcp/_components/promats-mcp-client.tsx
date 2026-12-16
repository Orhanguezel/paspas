'use client';

import { useState } from 'react';
import { Bot, CircleHelp, Copy, Plus, RefreshCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetBody, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { MatiMotionMark } from '@/app/(main)/admin/(admin)/yazilim-gorevleri/_components/mati-motion-mark';
import { useCreatePromatsMcpJetonMutation, useListPromatsMcpHistoryQuery, useListPromatsMcpJetonlarQuery, useRevokePromatsMcpJetonMutation, type PromatsMcpCreate, type PromatsMcpJeton } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

import { PromatsMcpHistory } from './promats-mcp-history';
import { PromatsMcpConnection, type McpNote } from './promats-mcp-connection';
import { PromatsMcpNote } from './promats-mcp-note';
import { EditMcpScopes, McpScopeChecklist } from './promats-mcp-scopes';
export default function PromatsMcpClient({ embedded = false }: { embedded?: boolean }) {
  const Heading = embedded ? 'h2' : 'h1';
  const [editTarget, setEditTarget] = useState<PromatsMcpJeton | null>(null);
  const [note, setNote] = useState<McpNote | null>(null);
  const [all, setAll] = useState(true);
  const [ownerId, setOwnerId] = useState('');
  const [includeRevoked, setIncludeRevoked] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<import('@/integrations/endpoints/admin/promats_mcp.endpoints').PromatsScope[]>(['okuma']);
  const [days, setDays] = useState(90);
  const [created, setCreated] = useState<PromatsMcpCreate | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PromatsMcpJeton | null>(null);
  const list = useListPromatsMcpJetonlarQuery({ hepsi: all, iptalDahil: includeRevoked });
  const scopeOptions = list.data?.kapsamSecenekleri ?? [];
  const commonOptions = scopeOptions.filter(scope => !scope.kod.startsWith('ofis_'));
  const connections = list.currentData?.items ?? [];
  const owners = [...new Map(connections.map(({ kullanici }) => [kullanici.id, kullanici])).values()]
    .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  const selectedOwner = all && owners.some(({ id }) => id === ownerId) ? ownerId : '';
  const shown = selectedOwner ? connections.filter(({ kullanici }) => kullanici.id === selectedOwner) : connections;
  const latestUsage = new Map<string, PromatsMcpJeton>();
  for (const item of connections) {
    const last = latestUsage.get(item.kullanici.id)?.sonKullanimAt;
    if (!item.iptalAt && item.sonKullanimAt && (!last || item.sonKullanimAt > last)) latestUsage.set(item.kullanici.id, item);
  }
  const history = useListPromatsMcpHistoryQuery({ hepsi: all, kullaniciId: selectedOwner || undefined });
  function refresh() { void list.refetch(); void history.refetch(); }
  const [create, creating] = useCreatePromatsMcpJetonMutation();
  const [revoke, revoking] = useRevokePromatsMcpJetonMutation();

  function close() { setOpen(false); setCreated(null); setName(''); setScopes(['okuma']); setDays(90); }
  async function createToken() {
    try {
      const value = await create({ ad: name.trim(), kapsamlar: scopes, gun: days }).unwrap();
      setCreated(value);
      void list.refetch();
      toast.success('Jeton oluşturuldu; yalnız bu ekranda bir kez gösterilir.');
    } catch { toast.error('Jeton oluşturulamadı. Ad, kapsam ve süreyi kontrol edin.'); }
  }
  async function revokeToken() {
    if (!revokeTarget) return;
    try { await revoke(revokeTarget.id).unwrap(); setRevokeTarget(null); void list.refetch(); toast.success('Jeton iptal edildi.'); }
    catch { toast.error('Jeton iptal edilemedi.'); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success('Kopyalandı.'); }
    catch { toast.error('Kopyalanamadı; metni seçerek kopyalayın.'); }
  }
  const codexCommand = created && list.data?.mcpUrl
    ? `export PROMATS_MCP_TOKEN='${created.jeton}'\ncodex mcp add promats --url ${list.data.mcpUrl} --bearer-token-env-var PROMATS_MCP_TOKEN`
    : '';

  return <div className="min-w-0 max-w-full space-y-5 overflow-x-hidden pb-8">
    <div className="rounded-2xl border bg-card/[var(--panel-appearance-color-opacity-f35864389)] px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-start gap-4"><MatiMotionMark /><div className="min-w-0 flex-1">
        {!embedded && <p className="text-xs text-muted-foreground">Sistem &gt; Promats MCP</p>}
        <Heading className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Promats Bağlantıları</Heading>
        <p className="mt-1 text-sm text-muted-foreground">ChatGPT, Claude ve Codex bağlantılarınızın durumunu ve izinlerini kontrol edin.</p>
      </div></div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild variant="outline"><a href="#mcp-baglanti-bilgileri"><CircleHelp className="size-4" />Nasıl bağlanır?</a></Button>
        <Button onClick={() => setOpen(true)}><Plus className="size-4" />Yeni jeton</Button>
      </div>
    </div>

    <Card className="min-w-0 gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{all ? 'Firmadaki tüm bağlantılar' : 'Bağlantılarım'}</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2"><input className="accent-primary" type="checkbox" checked={all}
            onChange={(event) => setAll(event.target.checked)} />Tüm kullanıcılar</label>
          <label className="flex items-center gap-2"><input className="accent-primary" type="checkbox" checked={includeRevoked}
            onChange={(event) => setIncludeRevoked(event.target.checked)} />Kaldırılanları göster</label>
          <Button size="icon-sm" variant="outline" onClick={refresh} disabled={list.isFetching} aria-label="Bağlantıları yenile"><RefreshCcw className="size-4" /></Button>
        </div>
      </div>
      {all && owners.length > 1 && <label className="flex flex-wrap items-center gap-2 text-sm">
        <span>Kullanıcı</span>
        <select value={selectedOwner} onChange={(event) => setOwnerId(event.target.value)} className="h-8 max-w-full rounded-md border bg-background px-2">
          <option value="">Tüm kullanıcılar</option>
          {owners.map(({ id, ad }) => <option value={id} key={id}>{ad}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">{shown.length} bağlantı</span>
      </label>}
      {list.isError ? <p role="alert" className="text-sm text-destructive">Bağlantı listesi alınamadı.</p>
        : list.isFetching && !list.currentData ? <p className="text-sm text-muted-foreground">Bağlantılar yükleniyor…</p>
        : !shown.length ? <p className="text-sm text-muted-foreground">Gösterilecek bağlantı yok. ChatGPT ve Claude için aşağıdaki bağlantı bilgilerini kullanabilir, CLI için yeni jeton oluşturabilirsiniz.</p>
        : shown.map((item) => <PromatsMcpConnection key={`${item.id}:${item.kapsamlar.join(',')}`} item={item} scopeOptions={scopeOptions}
          showOwner={all} latestUsed={latestUsage.get(item.kullanici.id)?.id === item.id}
          onEdit={setEditTarget} onRevoke={setRevokeTarget} onReport={setNote} />)}
    </Card>

    <Card id="mcp-baglanti-bilgileri" className="min-w-0 gap-3 p-4">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-semibold"><Bot aria-hidden className="size-4" />Claude.ai veya ChatGPT ile bağlan</h2>
        <p className="text-sm text-muted-foreground"><strong>ChatGPT</strong> veya <strong>Claude</strong> ayarlarında özel MCP sunucusu ekleyin ve OAuth ile bağlanın. Açılan Paspas ekranında kapsamları ve süreyi onaylayın.</p>
      </div>
      {([
        { label: 'Sunucu adresi (URL)', value: list.data?.oauth?.url ?? list.data?.mcpUrl },
        ...(list.data?.oauth ? [{ label: 'OAuth Client ID', value: list.data.oauth.clientId }] : []),
      ]).map(({ label, value }) => <div key={label} className="min-w-0 space-y-1">
        <p className="text-xs font-medium">{label}</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-lg bg-muted px-3 py-2 text-xs">{value ?? 'Yükleniyor…'}</code>
          {value && <Button size="icon-sm" variant="outline" aria-label={`${label} kopyala`} onClick={() => void copy(value)}><Copy className="size-4" /></Button>}
        </div>
      </div>)}
      <p className="text-xs text-muted-foreground">ChatGPT dinamik istemci kaydını kullanabilir. Claude için gerekirse yukarıdaki istemci kimliğini girin. Claude Code ve Codex CLI komutları yeni jeton oluştururken gösterilir.</p>
    </Card>

    <PromatsMcpHistory items={history.currentData?.items} loading={history.isFetching && !history.currentData} error={history.isError} all={all} />

    <Sheet open={open} onOpenChange={(value) => { if (!value) close(); else setOpen(true); }}><SheetContent>
      <SheetHeader><SheetTitle>{created ? 'Yeni jeton hazır' : 'Yeni MCP jetonu'}</SheetTitle><SheetDescription>{created ? 'Jetonu ve bağlantı komutlarını şimdi kopyalayın.' : 'Kişisel, süreli ve iptal edilebilir bir bağlantı oluşturun.'}</SheetDescription></SheetHeader>
      {created ? <SheetBody className="space-y-5"><p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Bu jeton bir daha gösterilmeyecek.</p>
        {[['Jeton', created.jeton], ['Claude Code bağlantı komutu', created.komut], ['Codex CLI bağlantı komutu', codexCommand]].map(([label, value]) => <div key={label} className="min-w-0 space-y-2"><label className="text-sm font-medium">{label}</label><code className="block min-w-0 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs select-all">{value}</code><Button size="sm" variant="outline" onClick={() => void copy(value)}><Copy className="mr-2 size-4" /> Kopyala</Button></div>)}
        <Button onClick={close}>Tamam</Button></SheetBody>
      : <SheetBody asChild><form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void createToken(); }}>
        <div className="space-y-2"><label htmlFor="mcp-name" className="text-sm font-medium">Jeton adı</label><Input id="mcp-name" minLength={3} maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} placeholder="Örn. Orhan · Codex" /></div>
        <McpScopeChecklist options={commonOptions} scopes={scopes} onChange={setScopes} disabled={creating.isLoading} />
        <div className="space-y-2"><label htmlFor="mcp-days" className="text-sm font-medium">Geçerlilik süresi</label><select id="mcp-days" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={days} onChange={(event) => setDays(Number(event.target.value))}>{[30, 90, 180, 365].map((value) => <option key={value} value={value}>{value} gün</option>)}</select></div>
        <Button type="submit" disabled={creating.isLoading || scopeOptions.length === 0 || scopes.length === 0}>{creating.isLoading ? 'Oluşturuluyor…' : 'Jeton oluştur'}</Button>
      </form></SheetBody>}
    </SheetContent></Sheet>

    {editTarget && <EditMcpScopes item={editTarget} options={editTarget.id === list.data?.ofisBaglantisi ? scopeOptions : commonOptions}
      onClose={() => setEditTarget(null)} onSaved={() => { setEditTarget(null); void list.refetch(); }} />}
    {note && <PromatsMcpNote note={note} onClose={() => setNote(null)} />}

    <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(value) => { if (!value) setRevokeTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Jeton iptal edilsin mi?</AlertDialogTitle><AlertDialogDescription>{revokeTarget?.ad} bağlantısı anında kapanır.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Vazgeç</AlertDialogCancel><AlertDialogAction disabled={revoking.isLoading} onClick={() => void revokeToken()}>İptal et</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
