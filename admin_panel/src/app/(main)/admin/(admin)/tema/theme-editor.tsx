'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
const modes = { light: 'Açık', dark: 'Koyu', system: 'Cihaz tercihi' } as const;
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
  const { account, catalog, error, preference, resolved, saving, select, setPreview } = state;
  const { data: versions, refetch: refreshHistory } = panelThemeApi.usePanelThemeHistoryQuery(account, { skip: !account });
  const [save, savingCatalog] = panelThemeApi.useSavePanelCatalogMutation();
  const [restore, restoring] = panelThemeApi.useRestorePanelCatalogMutation();
  const [editing, setEditing] = useState<{ revision: string; theme: PanelDefinition } | null>(null);
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('light');
  const [message, setMessage] = useState('');
  const [restoreId, setRestoreId] = useState('');
  const available = Object.values(catalog.themes).filter((theme) => !theme.archived);
  const themeOptions = Object.fromEntries(available.map((theme) => [theme.id, theme.name]));
  const selected = editing?.theme ?? catalog.themes[catalog.defaultThemeId];
  const tokens = selected.modes[previewMode] ?? selected.modes.light;
  const isBuiltIn = selected.id === PASPAS_CURRENT_THEME;
  const busy = savingCatalog.isLoading || restoring.isLoading;
  const revisionChanged = editing !== null && editing.revision !== catalog.revision;

  useEffect(() => () => setPreview(null), [setPreview]);

  function edit(theme: PanelDefinition) {
    setEditing({ revision: editing?.revision ?? catalog.revision, theme });
    if (state.preview && parsePanelDefinition(theme)) setPreview({ theme, mode: previewMode });
  }

  function changeTheme(id: string) {
    setEditing({ revision: catalog.revision, theme: catalog.themes[id] });
    setPreview(null);
    setPreviewMode('light');
    setMessage('');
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
      setEditing({ revision: result.catalog.revision, theme: result.catalog.themes[selected.id] });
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
      setPreview(null);
      setRestoreId('');
      setMessage('Seçilen sürüm yeni bir kayıt olarak geri alındı.');
    } catch {
      setMessage('Sürüm geri alınamadı. Kataloğu yenileyip yeniden deneyin.');
    }
  }

  return (
    <section className="mx-auto grid min-w-0 gap-4" aria-labelledby="theme-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="theme-title" className="text-2xl font-semibold">Tema Yönetimi</h1>
        <Button asChild variant="outline"><Link href="/admin/web-sayfasi">Promats web ayarları</Link></Button>
      </div>
      {error && <p role="alert" className="text-destructive">Tema kataloğu yüklenemedi.</p>}
      <Card>
        <CardHeader><CardTitle>Hesap görünümü</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Options label="Hesap teması" value={preference.followDefault ? 'workspace' : resolved.theme.id} options={{ workspace: `Panel varsayılanı · ${catalog.themes[catalog.defaultThemeId].name}`, ...themeOptions }} disabled={saving || error} change={(id) => {
            const next = id === 'workspace' ? catalog.themes[catalog.defaultThemeId] : catalog.themes[id];
            void select({ ...preference, themeId: next.id, followDefault: id === 'workspace', mode: next.defaultMode });
          }} />
          <Options<PanelMode> label="Hesap renk modu" value={preference.mode} options={resolved.theme.modes.dark ? modes : { light: 'Açık' }} disabled={saving || error} change={(mode) => void select({ ...preference, mode })} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Tema kataloğu</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Options label="Düzenlenecek tema" value={catalog.themes[selected.id] ? selected.id : ''} options={catalog.themes[selected.id] ? themeOptions : { '': 'Yeni kopya', ...themeOptions }} change={changeTheme} />
            <Options label="Önizleme modu" value={previewMode} options={selected.modes.dark ? { light: 'Açık', dark: 'Koyu' } : { light: 'Açık' } as const} change={(mode) => { setPreviewMode(mode); if (state.preview) setPreview({ theme: selected, mode }); }} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={error} onClick={() => {
              const id = 'tema-' + crypto.randomUUID();
              edit({ ...structuredClone(selected), id, name: selected.name.slice(0, 40) + ' · Kopya ' + id.slice(5, 11) });
            }}>Kopyala</Button>
            <Button variant="outline" onClick={() => {
              if (state.preview) setPreview(null);
              else if (parsePanelDefinition(selected)) setPreview({ theme: selected, mode: previewMode });
              else setMessage('Önizleme için tema alanlarını düzeltin.');
            }}>{state.preview ? 'Önizlemeyi kapat' : 'Önizle'}</Button>
            <Button disabled={busy || error || isBuiltIn || !editing || revisionChanged} onClick={() => void apply(false)}>Temayı kaydet</Button>
            <Button variant="secondary" disabled={busy || error || selected.id === catalog.defaultThemeId || revisionChanged} onClick={() => void apply(true)}>Panel varsayılanı yap</Button>
          </div>
          {isBuiltIn && <p className="text-sm text-muted-foreground">Paspas Mevcut başlangıç görünümünü korur. Düzenlemek için kopyalayın.</p>}
          {!isBuiltIn && (
            <>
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
            </>
          )}
          <p className="text-sm text-muted-foreground" role="status">{message}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Sürüm geçmişi</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <Options label="Geri yüklenecek sürüm" value={restoreId} options={{
            '': 'Sürüm seçin',
            ...Object.fromEntries((versions?.revisions ?? []).map((item) => [item.revision, item.revision === INITIAL_PANEL_REVISION ? 'Başlangıç kataloğu' : `${item.revision.slice(0, 8)} · ${item.operation === 'restore' ? 'Geri alma' : 'Kayıt'}`])),
          }} change={setRestoreId} />
          <Button variant="outline" disabled={!restoreId || restoreId === catalog.revision || busy || error} onClick={() => void restoreRevision()}>Sürümü geri yükle</Button>
        </CardContent>
      </Card>
    </section>
  );
}
