'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy, Eye, EyeOff, History, Moon, Settings2, Sun } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { availablePanelThemes, initialPreviewMode, themeModeLabels as modes } from '@/lib/panel-theme/picker';
import { ThemePreview } from './theme-preview';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { AppearanceFields } from '@/lib/panel-theme/appearance-fields';
import { panelAppearanceDefaults } from '@panel-theme/appearance';
import { panelThemeApi } from '@/lib/panel-theme/api';
import {
  INITIAL_PANEL_REVISION, PANEL_COLOR_KEYS, PANEL_FONT_IDS, PASPAS_CURRENT_THEME,
  parsePanelDefinition, updatePanelColor, type PanelDefinition, type PanelMode,
} from '@panel-theme/admin-theme';
import { PANEL_DESIGN_FIELDS, panelDesignValue, type DesignField, type DesignValue } from '@panel-theme/admin-theme-design';

const groupNames = {
  typography: 'Tipografi',
  icons: 'İkon ve simgeler',
  geometry: 'Yoğunluk, çerçeve ve ölçüler',
  surfaces: 'Yüzey ve gölge',
  motion: 'Animasyon ve geçiş',
  charts: 'Grafikler',
  extensions: 'Ek roller',
};
const templates = { standard: 'Yan menü', top: 'Üst menü', desktop: 'Prizma masaüstü' };
const fonts = { inherit: 'Panel varsayılanı', inter: 'Inter', roboto: 'Roboto', poppins: 'Poppins', geist: 'Geist', geistMono: 'Geist Mono', jakarta: 'Plus Jakarta Sans', nunito: 'Nunito', gabriela: 'Gabriela', outfit: 'Outfit', manrope: 'Manrope', dmSans: 'DM Sans', greatVibes: 'Great Vibes' };

function Options<T extends string>({ label, value, options, change, disabled }: {
  label: string; value: T; options: Partial<Record<T, string>>; change: (value: T) => void; disabled?: boolean;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <select className="rounded-md border bg-background px-3 py-2" value={value} disabled={disabled} onChange={(event) => change(event.target.value as T)}>
        {Object.entries(options as Record<string, string>).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
  );
}

function Details({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group rounded-md border p-3">
      <summary className="cursor-pointer font-medium">{label}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </details>
  );
}

function DesignInput({ field, value, change }: { field: DesignField; value: DesignValue; change: (value: DesignValue) => void }) {
  if (field.kind === 'select') {
    return <Options label={field.label} value={String(value)} options={Object.fromEntries((field.options ?? []).map((item) => [item, item]))} change={change} />;
  }
  return (
    <label className="grid gap-1 text-sm">
      <span>{field.label}</span>
      {field.kind === 'boolean' ? (
        <Input type="checkbox" className="size-4" checked={value === true} onChange={(event) => change(event.target.checked)} />
      ) : field.kind === 'number' ? (
        <Input type="number" min={field.min} max={field.max} step={field.step ?? 'any'} value={Number(value)} onChange={(event) => change(event.target.valueAsNumber)} />
      ) : (
        <Input value={String(value)} onChange={(event) => change(event.target.value)} />
      )}
    </label>
  );
}

export function ThemeEditor() {
  const state = usePanelTheme();
  const { account, accountTheme, catalog, error, saving, selectTheme, setPreview } = state;
  const { data: versions, refetch: refreshHistory } = panelThemeApi.usePanelThemeHistoryQuery(account, { skip: !account });
  const [save, savingCatalog] = panelThemeApi.useSavePanelCatalogMutation();
  const [restore, restoring] = panelThemeApi.useRestorePanelCatalogMutation();
  const [editing, setEditing] = useState<{ revision: string; theme: PanelDefinition } | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [chosenMode, setPreviewMode] = useState<'light' | 'dark' | null>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLDetailsElement>(null);
  const [message, setMessage] = useState('');
  const [restoreId, setRestoreId] = useState('');
  const available = availablePanelThemes(catalog);
  const selected = editing?.theme ?? available.find((theme) => theme.id === selection) ?? accountTheme.theme;
  const previewMode = chosenMode ?? initialPreviewMode(selected);
  const tokens = selected.modes[previewMode] ?? selected.modes.light;
  const isSaved = !!catalog.themes[selected.id];
  const isPersonal = accountTheme.theme.id === selected.id;
  const isBuiltIn = selected.id === PASPAS_CURRENT_THEME;
  const busy = savingCatalog.isLoading || restoring.isLoading;
  const revisionChanged = editing !== null && editing.revision !== catalog.revision;

  useEffect(() => () => setPreview(null), [setPreview]);

  function openSettings() {
    const settings = settingsRef.current;
    if (!settings) return;
    settings.open = true;
    settings.scrollIntoView({ block: 'start' });
    settings.querySelector('summary')?.focus({ preventScroll: true });
  }

  function edit(theme: PanelDefinition) {
    setEditing({ revision: editing?.revision ?? catalog.revision, theme });
    if (state.preview && parsePanelDefinition(theme)) setPreview({ theme, mode: previewMode });
  }

  function changeTheme(id: string) {
    setEditing(null);
    setSelection(id);
    setPreview(null);
    setPreviewMode(null);
    setMessage('');
    const inspector = inspectorRef.current;
    if (inspector && inspector.getBoundingClientRect().top >= window.innerHeight) {
      inspector.scrollIntoView({ block: 'start' });
      inspector.focus({ preventScroll: true });
    }
  }

  async function apply(asDefault: boolean) {
    const validated = parsePanelDefinition(selected);
    if (!validated || revisionChanged) {
      setMessage(revisionChanged ? 'Katalog değişti. Temayı tekrar seçip düzenleyin.' : 'Bir veya daha fazla tema değeri geçersiz.');
      return;
    }
    if (!asDefault && isBuiltIn) return;
    try {
      const next = { ...catalog, defaultThemeId: asDefault ? selected.id : catalog.defaultThemeId, themes: { ...catalog.themes, [selected.id]: validated } };
      const result = await save({ catalog: next, operationId: crypto.randomUUID() }).unwrap();
      await Promise.all([state.refresh().unwrap(), refreshHistory().unwrap()]);
      setSelection(result.catalog.themes[selected.id].id);
      setEditing(null);
      setPreview(null);
      setMessage('Tema kataloğu kaydedildi.');
    } catch {
      setMessage('Tema kaydedilemedi. Katalog sürümünü ve alan değerlerini kontrol edin.');
    }
  }

  async function restoreRevision() {
    if (!restoreId) return;
    try {
      await restore({ revision: restoreId, expectedRevision: catalog.revision, operationId: crypto.randomUUID() }).unwrap();
      await Promise.all([state.refresh().unwrap(), refreshHistory().unwrap()]);
      setEditing(null);
      setSelection(null);
      setPreviewMode(null);
      setPreview(null);
      setRestoreId('');
      setMessage('Seçilen sürüm yeni bir kayıt olarak geri alındı.');
    } catch {
      setMessage('Sürüm geri alınamadı. Kataloğu yenileyip yeniden deneyin.');
    }
  }

  return (
    <section className="mx-auto grid w-full max-w-screen-2xl min-w-0 gap-6" aria-labelledby="theme-title">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-4">
        <div className="min-w-0 space-y-1">
          <h1 id="theme-title" className="text-3xl font-semibold tracking-tight">Tema Yönetimi</h1>
          <p className="text-sm text-muted-foreground">Panel görünümünü seçin, önizleyin veya düzenleyin.</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/web-sayfasi">Promats web ayarları <ArrowUpRight aria-hidden /></Link>
        </Button>
      </div>
      {error && <p role="alert" className="text-destructive">Tema kataloğu yüklenemedi.</p>}

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-3">
        <section aria-labelledby="theme-catalog-title" className="min-w-0 space-y-3 lg:col-span-2">
          <h2 id="theme-catalog-title" className="text-lg font-semibold tracking-tight">Tema kataloğu</h2>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {available.map((theme) => {
              const active = theme.id === accountTheme.theme.id;
              const highlighted = theme.id === selected.id;
              return (
                <button key={theme.id} type="button" aria-pressed={highlighted} onClick={() => changeTheme(theme.id)}
                  className={cn(
                    'flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-2 text-left text-card-foreground transition-colors hover:border-ring focus-visible:ring-[length:var(--panel-appearance-ring-747614001)] focus-visible:ring-ring focus-visible:outline-none sm:p-3',
                    highlighted && 'border-ring ring-[length:var(--panel-appearance-ring-93e20626b)] ring-ring',
                  )}>
                  <ThemePreview theme={theme} mode={initialPreviewMode(theme)} />
                  <span className="flex min-w-0 items-start justify-between gap-2 px-1 text-sm font-semibold">
                    <span className="min-w-0 break-words">{theme.name}</span>
                    {active && <Check className="size-4 shrink-0 text-foreground" aria-label="Hesapta etkin" />}
                  </span>
                  {theme.id === catalog.defaultThemeId && <span className="px-1 text-xs text-muted-foreground">Panel varsayılanı</span>}
                </button>
              );
            })}
          </div>
        </section>

        <section ref={inspectorRef} tabIndex={-1} aria-labelledby="theme-inspector-title"
          className="min-w-0 scroll-mt-6 space-y-4 rounded-xl border bg-card p-4 text-card-foreground outline-none sm:p-5 lg:sticky lg:top-4">
          <div className="space-y-1">
            <h2 id="theme-inspector-title" className="break-words text-xl font-semibold tracking-tight">{selected.name}</h2>
            {isPersonal && isSaved && <p className="text-sm text-muted-foreground">Hesabınızda etkin</p>}
          </div>
          <ThemePreview theme={selected} mode={previewMode} large />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Önizleme modu</span>
            <div role="group" aria-label="Önizleme modu" className="flex gap-1 rounded-lg border bg-background p-1">
              {(['light', 'dark'] as const).filter((mode) => selected.modes[mode]).map((mode) => {
                const Icon = mode === 'light' ? Sun : Moon;
                return (
                  <Button key={mode} type="button" size="sm" variant={mode === previewMode ? 'secondary' : 'ghost'} aria-pressed={mode === previewMode} onClick={() => {
                    setPreviewMode(mode);
                    if (state.preview && parsePanelDefinition(selected)) setPreview({ theme: selected, mode });
                  }}><Icon aria-hidden />{modes[mode]}</Button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-2">
            {isSaved && !isPersonal && <Button disabled={saving || error} onClick={() => void selectTheme(selected.id)}>Hesabımda kullan</Button>}
            <Button variant="outline" onClick={() => {
              if (state.preview) setPreview(null);
              else if (parsePanelDefinition(selected)) setPreview({ theme: selected, mode: previewMode });
              else setMessage('Önizleme için tema alanlarını düzeltin.');
            }}>{state.preview ? <EyeOff aria-hidden /> : <Eye aria-hidden />}{state.preview ? 'Önizlemeyi kapat' : 'Panelde önizle'}</Button>
          </div>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            <Button size="sm" variant="ghost" disabled={error} onClick={() => {
              const id = 'tema-' + crypto.randomUUID();
              edit({ ...structuredClone(selected), id, name: selected.name.slice(0, 40) + ' · Kopya ' + id.slice(5, 11) });
              requestAnimationFrame(openSettings);
            }}><Copy aria-hidden />Kopyala</Button>
            {!isBuiltIn && (
              <Button size="sm" variant="ghost" onClick={openSettings}><Settings2 aria-hidden />Ayarları düzenle</Button>
            )}
            {selected.id !== catalog.defaultThemeId && isSaved && (
              <Button size="sm" variant="ghost" disabled={busy || error || revisionChanged} onClick={() => void apply(true)}>Panel varsayılanı yap</Button>
            )}
            {editing && !isBuiltIn && (
              <Button size="sm" disabled={busy || error || revisionChanged} onClick={() => void apply(false)}>Temayı kaydet</Button>
            )}
          </div>
          {isBuiltIn && <p className="text-xs text-muted-foreground">Bu temayı düzenlemek için bir kopya oluşturun.</p>}
          {message && <p className="text-sm" role="status">{message}</p>}
        </section>
      </div>

      {!isBuiltIn && (
        <details ref={settingsRef} className="group scroll-mt-6 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold">
            Tema ayarları <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-4 space-y-3">
              <Details label="Tema ve yazı ailesi">
                <label className="grid gap-1 text-sm">Tema adı<Input maxLength={60} value={selected.name} onChange={(event) => edit({ ...selected, name: event.target.value })} /></label>
                <Options label="Yazı ailesi" value={selected.typography.font} options={Object.fromEntries(PANEL_FONT_IDS.map((id) => [id, fonts[id]])) as typeof fonts} change={(font) => edit({ ...selected, typography: { ...selected.typography, font } })} />
                <Options label="Yerleşim" value={selected.template} options={templates} change={(template) => edit({ ...selected, template })} />
                <Options<PanelMode> label="Başlangıç modu" value={selected.defaultMode} options={selected.modes.dark ? modes : { light: 'Açık' }} change={(defaultMode) => edit({ ...selected, defaultMode })} />
                <Options label="Masaüstü arka planı" value={selected.desktop.wallpaper} options={{ prism: 'Prizma', none: 'Düz' }} change={(wallpaper) => edit({ ...selected, desktop: { ...selected.desktop, wallpaper } })} />
                <Options label="Menü ikon ailesi" value={selected.icons.family} options={{ lucide: 'Lucide', tabler: 'Tabler', prism: 'Prizma', folio: 'Folio' }} change={(family) => edit({ ...selected, icons: { ...selected.icons, family } })} />
                <label className="flex items-center gap-2 text-sm">
                  <Input type="checkbox" className="size-4" checked={selected.layout.stickyHeader} onChange={(event) => edit({ ...selected, layout: { ...selected.layout, stickyHeader: event.target.checked } })} />
                  Üst çubuğu sabitle
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Input type="checkbox" className="size-4" checked={selected.layout.mobileShortcuts} onChange={(event) => edit({ ...selected, layout: { ...selected.layout, mobileShortcuts: event.target.checked } })} />
                  Mobil menüde kısayollar
                </label>
                <Options label="Menü ikon görünümü" value={selected.icons.presentation} options={{ line: 'Çizgi', soft: 'Yumuşak', framed: 'Çerçeveli' }} change={(presentation) => edit({ ...selected, icons: { ...selected.icons, presentation } })} />
              </Details>
              <Details label="Panel ölçüleri">
                {([
                  ['Yazı boyutu', selected.typography.bodySize, 12, 20, (bodySize: number) => edit({ ...selected, typography: { ...selected.typography, bodySize } })],
                  ['Başlık boyutu', selected.typography.headingSize, 0, 40, (headingSize: number) => edit({ ...selected, typography: { ...selected.typography, headingSize } })],
                  ['Yan menü genişliği', selected.layout.sidebarWidth, 200, 360, (sidebarWidth: number) => edit({ ...selected, layout: { ...selected.layout, sidebarWidth } })],
                  ['Üst çubuk yüksekliği', selected.layout.topbarHeight, 48, 96, (topbarHeight: number) => edit({ ...selected, layout: { ...selected.layout, topbarHeight } })],
                  ['Tablo satır yüksekliği', selected.layout.rowHeight, 0, 64, (rowHeight: number) => edit({ ...selected, layout: { ...selected.layout, rowHeight } })],
                  ['Kontrol yüksekliği', selected.layout.controlHeight, 0, 56, (controlHeight: number) => edit({ ...selected, layout: { ...selected.layout, controlHeight } })],
                  ['Sayfa boşluğu', selected.layout.padding, 8, 32, (padding: number) => edit({ ...selected, layout: { ...selected.layout, padding } })],
                  ['Köşe yarıçapı', tokens.radius, 0, 32, (radius: number) => edit({ ...selected, modes: { ...selected.modes, [previewMode]: { ...tokens, radius } } })],
                ] as const).map(([label, value, min, max, change]) => (
                  <label key={label} className="grid gap-1 text-sm">{label}<Input type="number" value={value} min={min} max={max} onChange={(event) => change(event.target.valueAsNumber)} /></label>
                ))}
              </Details>
              <Details label="Renk rolleri">
                {PANEL_COLOR_KEYS.map((key) => (
                  <label key={key} className="grid gap-1 text-sm">{key}<Input value={tokens.colors[key]} onChange={(event) => edit({ ...selected, modes: { ...selected.modes, [previewMode]: updatePanelColor(tokens, key, event.target.value) } })} /></label>
                ))}
              </Details>
              <AppearanceFields defaults={panelAppearanceDefaults} values={selected.appearance?.[previewMode] ?? {}} onChange={(values) => edit({
                ...selected, appearance: { light: {}, dark: {}, ...selected.appearance, [previewMode]: values },
              })} />
              {Object.entries(groupNames).map(([group, name]) => (
                <Details key={group} label={name}>
                  {PANEL_DESIGN_FIELDS.filter((field) => field.group === group && !field.alias && !field.deprecated).map((field) => (
                    <DesignInput key={field.key} field={field} value={panelDesignValue(selected.design, field.key, previewMode)} change={(value) => {
                      const fieldset = previewMode === 'dark' ? 'dark' : 'values';
                      edit({ ...selected, design: { ...selected.design, [fieldset]: { ...selected.design[fieldset], [field.key]: value } } });
                    }} />
                  ))}
                </Details>
              ))}
            {editing && (
              <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
                {message && <p className="text-sm text-muted-foreground">{message}</p>}
                <Button disabled={busy || error || revisionChanged} onClick={() => void apply(false)}>Temayı kaydet</Button>
              </div>
            )}
          </div>
        </details>
      )}

      <details className="group rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold">
          <span className="flex items-center gap-2"><History className="size-4" aria-hidden />Sürüm geçmişi</span>
          <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Options label="Geri yüklenecek sürüm" value={restoreId} options={{
            '': 'Sürüm seçin',
            ...Object.fromEntries((versions?.revisions ?? []).map((item) => [item.revision, item.revision === INITIAL_PANEL_REVISION ? 'Başlangıç kataloğu' : `${item.revision.slice(0, 8)} · ${item.operation === 'restore' ? 'Geri alma' : 'Kayıt'}`])),
          }} change={setRestoreId} />
          <Button variant="outline" disabled={!restoreId || restoreId === catalog.revision || busy || error} onClick={() => void restoreRevision()}>Sürümü geri yükle</Button>
        </div>
      </details>
    </section>
  );
}
