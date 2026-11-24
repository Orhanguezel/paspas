'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, Download, Eye, EyeOff, RefreshCw, Save, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ADMIN_ICON_IDS } from '@panel-theme/admin-icon-ids';
import { buildAdminSidebarItems } from '@/navigation/sidebar/sidebar-items';
import { AppearanceFields } from '@/lib/panel-theme/appearance-fields';
import { panelThemeApi } from '@/lib/panel-theme/api';
import { availablePanelThemes, initialPreviewMode, themeModeLabels } from '@/lib/panel-theme/picker';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { cn } from '@/lib/utils';
import { panelAppearanceDefaults } from '@panel-theme/appearance';
import {
  INITIAL_PANEL_REVISION, PANEL_COLOR_KEYS, PANEL_FONT_IDS, PASPAS_CURRENT_THEME,
  panelColorValid, parsePanelCatalog, parsePanelDefinition, stablePanelJson, updatePanelColor,
  type PanelCatalog, type PanelDefinition, type PanelTokens,
} from '@panel-theme/admin-theme';
import { PANEL_DESIGN_FIELDS, panelDesignValue, type DesignField, type DesignGroup, type DesignValue } from '@panel-theme/admin-theme-design';
import { panelContrastWarnings } from '@panel-theme/admin-theme-contrast';
import { PANEL_SHELL_DEFAULTS, PANEL_SHELL_OPTIONS } from '@panel-theme/panel-shell';
import { IconGallery } from './icon-gallery';
import { ThemePreview } from './theme-preview';

const sections = [
  ['general', 'Genel'], ['colors', 'Renkler'], ['typography', 'Tipografi'], ['geometry', 'Ölçüler'],
  ['menu', 'Menü ve header'], ['icons', 'İkonlar'], ['desktop', 'Masaüstü'], ['preview', 'Önizleme'],
  ['surfaces', 'Görsel roller'], ['motion', 'Hareket'], ['charts', 'Grafikler'], ['history', 'Geçmiş'],
] as const;
const templates = { standard: 'Yan menü', top: 'Üst menü', desktop: 'Prizma masaüstü' };
const fonts = { inherit: 'Tema varsayılanı', inter: 'Inter', roboto: 'Roboto', poppins: 'Poppins', geist: 'Geist', geistMono: 'Geist Mono', jakarta: 'Plus Jakarta Sans', nunito: 'Nunito', gabriela: 'Gabriela', outfit: 'Outfit', manrope: 'Manrope', dmSans: 'DM Sans', greatVibes: 'Great Vibes' };
const iconLabels = { lucide: 'Lucide', tabler: 'Tabler', prism: 'Prizma', folio: 'Folio' };
const shellIconEntries = [
  ['masaustu', 'Masaüstü'],
  ['group-favorites', 'Favorilerim'],
  ['desktop-search', 'Masaüstü araması'],
  ['personal-menu', 'Menüyü düzenle'],
  ['header-notifications', 'Header bildirimleri'],
  ['theme-mode', 'Header renk modu'],
  ['theme-picker', 'Header tema seçici'],
] as const;
const menuEntries = [...new Map([
  ...buildAdminSidebarItems().flatMap((group) => [
    [group.menuKey, group.label ?? 'Bölüm'] as const,
    ...group.items.flatMap((item) => [
      [item.key, item.title] as const,
      ...(item.subItems ?? []).map((sub) => [sub.key, sub.title] as const),
    ]),
  ]),
  ...shellIconEntries,
]).entries()];
const iconOptions = { '': 'Menü varsayılanı', ...Object.fromEntries(ADMIN_ICON_IDS.map((name) => [name, name])) };
const revisionDate = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const shadowNames = ['2xs', 'xs', 'sm', 'default', 'md', 'lg', 'xl', '2xl'];

function Options<T extends string>({ label, value, options, change, disabled }: {
  label: string; value: T; options: Partial<Record<T, string>>; change: (value: T) => void; disabled?: boolean;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      <span>{label}</span>
      <select className="h-9 min-w-0 rounded-md border border-input bg-background px-3 focus-visible:outline-ring disabled:opacity-[var(--panel-appearance-opacity-d2cbad71f)]"
        value={value} disabled={disabled} onChange={(event) => change(event.target.value as T)}>
        {Object.entries(options as Record<string, string>).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
  );
}

function Toggle({ label, value, change }: { label: string; value: boolean; change: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <Input type="checkbox" className="size-4 shrink-0" checked={value} onChange={(event) => change(event.target.checked)} />{label}
    </label>
  );
}

function NumberField({ label, value, min, max, step = 1, change }: {
  label: string; value: number; min?: number; max?: number; step?: number | 'any'; change: (value: number) => void;
}) {
  return (
    <label className="grid gap-1.5 text-sm">{label}
      <Input type="number" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ''} onChange={(event) => change(event.target.valueAsNumber)} />
    </label>
  );
}

function Fields({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

function DesignInput({ field, value, change }: { field: DesignField; value: DesignValue; change: (value: DesignValue) => void }) {
  if (field.kind === 'boolean') return <Toggle label={field.label} value={value === true} change={change} />;
  if (field.kind === 'select') return <Options label={field.label} value={String(value)} options={Object.fromEntries((field.options ?? []).map((item) => [item, item]))} change={change} />;
  if (field.kind === 'number') return <NumberField label={field.label} min={field.min} max={field.max} step={field.step ?? 'any'} value={Number(value)} change={change} />;
  return <label className="grid gap-1.5 text-sm">{field.label}<Input value={String(value)} onChange={(event) => change(event.target.value)} /></label>;
}

function newTheme(theme: PanelDefinition, themes: PanelCatalog['themes']): PanelDefinition {
  const suffix = ' · Kopya';
  const base = theme.name.slice(0, 47).trim();
  let name = base + suffix;
  for (let index = 2; Object.values(themes).some((entry) => entry.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')); index++) {
    name = base + suffix + ' ' + index;
  }
  return { ...structuredClone(theme), id: 'tema-' + crypto.randomUUID(), name, archived: false };
}

export function ThemeEditor() {
  const state = usePanelTheme();
  const { account, accountTheme, catalog, error, saving, selectTheme, setPreview } = state;
  const versions = panelThemeApi.usePanelThemeHistoryQuery(account, { skip: !account });
  const [save, savingCatalog] = panelThemeApi.useSavePanelCatalogMutation();
  const [restore, restoring] = panelThemeApi.useRestorePanelCatalogMutation();
  const [draft, setDraft] = useState<PanelCatalog | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [section, setSection] = useState<string>('general');
  const [modeOverride, setMode] = useState<'light' | 'dark' | null>(null);
  const [message, setMessage] = useState('');
  const [restoreId, setRestoreId] = useState('');
  const [iconMenu, setIconMenu] = useState<string>(menuEntries[0][0]);
  const importRef = useRef<HTMLInputElement>(null);
  const working = draft ?? catalog;
  const selected = working.themes[selection ?? accountTheme.theme.id] ?? working.themes[working.defaultThemeId];
  const shell = selected.shell ?? PANEL_SHELL_DEFAULTS;
  const mode = modeOverride === 'dark' && !selected.modes.dark ? 'light' : modeOverride ?? initialPreviewMode(selected);
  const tokens = selected.modes[mode] ?? selected.modes.light;
  const busy = savingCatalog.isLoading || restoring.isLoading;
  const protectedTheme = selected.id === PASPAS_CURRENT_THEME;
  const stale = !!draft && draft.revision !== catalog.revision;
  const activeThemes = availablePanelThemes(working);
  const themeOptions = Object.fromEntries(Object.values(working.themes).map((theme) => [theme.id, theme.name + (theme.archived ? ' · Arşiv' : '')]));
  const defaultOptions = Object.fromEntries(activeThemes.map((theme) => [theme.id, theme.name]));
  const savedTheme = catalog.themes[selected.id];
  const validTheme = parsePanelDefinition(selected);
  const contrastWarnings = section === 'colors' && validTheme ? panelContrastWarnings(validTheme).filter(warning => warning.mode === mode) : [];

  useEffect(() => () => setPreview(null), [setPreview]);

  function update(theme: PanelDefinition) {
    setDraft({ ...working, themes: { ...working.themes, [theme.id]: theme } });
    if (state.preview && !theme.archived && parsePanelDefinition(theme)) setPreview({ theme, mode });
  }

  function choose(id: string) {
    setSelection(id);
    setMode(null);
    setPreview(null);
    setMessage('');
  }

  function addTheme(theme: PanelDefinition, importing = false) {
    if (Object.keys(working.themes).length >= 30) {
      setMessage('Tema kataloğunun kayıt sınırına ulaşıldı.');
      return;
    }
    const next = newTheme(theme, working.themes);
    if (importing && !Object.values(working.themes).some((existing) => existing.name.toLocaleLowerCase('tr') === theme.name.toLocaleLowerCase('tr'))) next.name = theme.name;
    update(next);
    choose(next.id);
    setSection('general');
  }

  function exportTheme() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 3, theme: selected }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `panel-tema-${selected.id}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function importTheme(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 180_000) throw new Error();
      const payload = JSON.parse(await file.text()) as { version?: unknown; theme?: unknown };
      const parsed = payload.version === 3 ? parsePanelDefinition(payload.theme) : null;
      if (!parsed) throw new Error();
      addTheme(parsed, true);
    } catch {
      setMessage('Tema dosyası geçerli bir v3 tema tanımı içermiyor.');
    }
  }

  async function refresh() {
    try {
      await Promise.all([state.refresh().unwrap(), versions.refetch().unwrap()]);
      setMessage('Katalog yenilendi.');
    } catch {
      setMessage('Katalog yenilenemedi.');
    }
  }

  async function apply() {
    const validated = parsePanelCatalog(working);
    if (stale || !draft || !validated) {
      setMessage(stale ? 'Katalog sürümü değişti. Taslağı geri alıp yeni sürümü düzenleyin.' : 'Tema alanlarını ve arşiv durumunu kontrol edin.');
      return;
    }
    try {
      const result = await save({ catalog: validated, operationId: crypto.randomUUID() }).unwrap();
      await Promise.all([state.refresh().unwrap(), versions.refetch().unwrap()]);
      setSelection(result.catalog.themes[selected.id] ? selected.id : null);
      setDraft(null);
      setPreview(null);
      setMessage('Tema kataloğu kaydedildi.');
    } catch {
      setMessage('Tema kaydedilemedi. Katalog sürümü ve alan değerlerini kontrol edin.');
    }
  }

  async function restoreRevision() {
    if (!restoreId) return;
    try {
      await restore({ revision: restoreId, expectedRevision: catalog.revision, operationId: crypto.randomUUID() }).unwrap();
      await Promise.all([state.refresh().unwrap(), versions.refetch().unwrap()]);
      setDraft(null);
      choose(accountTheme.theme.id);
      setRestoreId('');
      setMessage('Seçilen sürüm yeni bir kayıt olarak geri alındı.');
    } catch {
      setMessage('Sürüm geri yüklenemedi. Kataloğu yenileyip tekrar deneyin.');
    }
  }

  function updateTokens(next: PanelTokens) {
    update({ ...selected, modes: { ...selected.modes, [mode]: next } });
  }

  function designFields(group: DesignGroup) {
    return (
      <Fields>
        {PANEL_DESIGN_FIELDS.filter((field) => field.group === group && !field.alias && !field.deprecated).map((field) => (
          <DesignInput key={field.key} field={field} value={panelDesignValue(selected.design, field.key, mode)} change={(value) => {
            const set = mode === 'dark' ? 'dark' : 'values';
            update({ ...selected, design: { ...selected.design, [set]: { ...selected.design[set], [field.key]: value } } });
          }} />
        ))}
      </Fields>
    );
  }

  function editable(children: ReactNode) {
    return <fieldset disabled={protectedTheme || busy || stale} className="min-w-0 space-y-5 disabled:opacity-[var(--panel-appearance-opacity-973b372a5)]">{children}</fieldset>;
  }

  function modeChange(value: 'light' | 'dark') {
    setMode(value);
    if (state.preview && validTheme) setPreview({ theme: validTheme, mode: value });
  }

  return (
    <section className="mx-auto grid min-w-0 max-w-screen-2xl gap-4" aria-labelledby="theme-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="theme-title" className="text-2xl font-semibold tracking-tight">Tema Yönetimi</h1>
          <p className="mt-1 text-sm text-muted-foreground">Panel şablonu, renkler ve görsel roller</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" asChild variant="ghost"><Link href="/admin/web-sayfasi">Promats web ayarları</Link></Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void refresh()}><RefreshCw aria-hidden />Yenile</Button>
          <Button size="sm" disabled={busy || error || stale || !draft} onClick={() => void apply()}><Save aria-hidden />Temaları kaydet</Button>
        </div>
      </div>
      <div className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
        <h2 className="font-semibold">Tema kataloğu</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Options label="Düzenlenecek tema" value={selected.id} options={themeOptions} change={choose} />
          <Options label="Panel varsayılanı" value={working.defaultThemeId} options={defaultOptions} disabled={busy || error || stale} change={(id) => setDraft({ ...working, defaultThemeId: id })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || error || stale} onClick={() => addTheme(selected)}><Copy aria-hidden />Kopyala / yeni tema</Button>
          <Button size="sm" variant="outline" disabled={!validTheme} onClick={exportTheme}><Download aria-hidden />Dışa aktar</Button>
          <Button size="sm" variant="outline" disabled={busy || error || stale} onClick={() => importRef.current?.click()}><Upload aria-hidden />İçe aktar</Button>
          <input ref={importRef} type="file" className="hidden" accept="application/json,.json" aria-label="Tema JSON dosyası" onChange={(event) => {
            void importTheme(event.target.files?.[0]);
            event.target.value = '';
          }} />
          <Button size="sm" variant="outline" aria-pressed={!!state.preview} disabled={(!validTheme || selected.archived) && !state.preview}
            onClick={() => state.preview ? setPreview(null) : validTheme && setPreview({ theme: validTheme, mode })}>
            {state.preview ? <EyeOff aria-hidden /> : <Eye aria-hidden />}{state.preview ? 'Önizlemeyi kapat' : 'Tüm ekranda önizle'}
          </Button>
          <Button size="sm" variant="outline" disabled={!savedTheme || savedTheme.archived || saving || error || stablePanelJson(savedTheme) !== stablePanelJson(selected)} onClick={() => void selectTheme(selected.id)}>Kayıtlı temayı hesabımda kullan</Button>
          {draft && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setDraft(null); choose(catalog.themes[selected.id] ? selected.id : catalog.defaultThemeId); }}>Taslağı geri al</Button>}
        </div>
        {(error || stale || message) && <p className="text-sm text-muted-foreground" role="status">{error ? 'Tema kataloğu yüklenemedi.' : stale ? 'Canlı katalog değişti. Bu taslak önceki sürüme ait.' : message}</p>}
      </div>

      <Tabs value={section} onValueChange={setSection} className="min-w-0">
        <TabsList aria-label="Tema ayar bölümleri" className="h-auto w-full flex-wrap justify-start gap-1 self-start">
          {sections.map(([key, label]) => <TabsTrigger key={key} value={key} className="h-auto flex-none">{label}</TabsTrigger>)}
        </TabsList>
        <div className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{sections.find(([key]) => key === section)?.[1]}</h2>
            <Options label="Renk modu" value={mode} options={selected.modes.dark ? { light: 'Açık', dark: 'Koyu' } : { light: 'Açık' }} change={modeChange} />
          </div>
          {protectedTheme && section !== 'history' && section !== 'preview' && <p className="mb-4 text-sm text-muted-foreground">Başlangıç görünümünü düzenlemek için bir kopya oluşturun.</p>}

          <TabsContent value="general">{editable(
            <>
              <Fields>
                <label className="grid gap-1.5 text-sm">Tema adı<Input value={selected.name} maxLength={60} onChange={(event) => update({ ...selected, name: event.target.value })} /></label>
                <Options label="İlk seçimde renk modu" value={selected.defaultMode} options={selected.modes.dark ? themeModeLabels : { light: 'Açık' }} change={(defaultMode) => update({ ...selected, defaultMode })} />
                <Toggle label="Açık ve koyu modu birlikte kullan" value={!!selected.modes.dark} change={(enabled) => {
                  update({ ...selected, defaultMode: enabled ? selected.defaultMode : 'light', modes: { light: selected.modes.light, ...(enabled ? { dark: structuredClone(working.themes[PASPAS_CURRENT_THEME].modes.dark ?? selected.modes.light) } : {}) } });
                  if (!enabled) setMode(null);
                }} />
              </Fields>
              <p className="break-all text-xs text-muted-foreground">Kimlik {selected.id} · Kaynak {selected.sourcePresetId}</p>
              <Button size="sm" variant="outline" disabled={selected.id === working.defaultThemeId} onClick={() => { update({ ...selected, archived: !selected.archived }); setPreview(null); }}>
                {selected.archived ? 'Arşivden çıkar' : 'Arşivle'}
              </Button>
            </>,
          )}</TabsContent>

          <TabsContent value="colors" className="space-y-4">
            {contrastWarnings.length > 0 && (
              <details className="space-y-2 rounded-md border p-3 text-sm">
                <summary className="cursor-pointer font-medium">{contrastWarnings.length} renk eşleşmesinde kontrast ayarı uygulanıyor</summary>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  {contrastWarnings.map(({ foreground, background, ratio }) => (
                    <li key={foreground}>{foreground} / {background}{ratio === null ? '' : ' · ' + ratio.toFixed(2).replace('.', ',') + ':1'}</li>
                  ))}
                </ul>
              </details>
            )}
            {editable(
            <Fields>{PANEL_COLOR_KEYS.map((key) => (
              <label className="grid min-w-0 gap-1.5 text-sm" key={key}>{key}
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-6 shrink-0 rounded-md border" style={{ backgroundColor: panelColorValid(tokens.colors[key]) ? tokens.colors[key] : undefined }} />
                  <Input value={tokens.colors[key]} onChange={(event) => updateTokens(updatePanelColor(tokens, key, event.target.value))} />
                </span>
              </label>
            ))}</Fields>,
          )}</TabsContent>

          <TabsContent value="typography">{editable(
            <>
              <Fields>
                <Options label="Yazı ailesi" value={selected.typography.font} options={Object.fromEntries(PANEL_FONT_IDS.map((id) => [id, fonts[id]])) as typeof fonts} change={(font) => update({ ...selected, typography: { ...selected.typography, font } })} />
                {(['bodySize', 'headingSize', 'lineHeight'] as const).map((key, index) => (
                  <NumberField key={key} label={['Gövde yazı boyutu', 'Ana başlık boyutu', 'Satır yüksekliği'][index]} value={selected.typography[key]} min={[12, 0, 1.2][index]} max={[20, 40, 2][index]} step={key === 'lineHeight' ? 0.05 : 1}
                    change={(value) => update({ ...selected, typography: { ...selected.typography, [key]: value } })} />
                ))}
              </Fields>
              {designFields('typography')}
            </>,
          )}</TabsContent>

          <TabsContent value="geometry">{editable(
            <>
              <Fields>
                {([
                  ['sidebarWidth', 'Yan menü genişliği', 200, 360], ['topbarHeight', 'Header yüksekliği', 48, 96],
                  ['rowHeight', 'Tablo satır yüksekliği', 0, 64], ['controlHeight', 'Kontrol yüksekliği', 0, 56],
                  ['panelRadius', 'Panel köşesi', 0, 32], ['contentWidth', 'İçerik azami genişliği', 0, 2400],
                  ['padding', 'İçerik kenar boşluğu', 8, 32],
                ] as const).map(([key, label, min, max]) => (
                  <NumberField key={key} label={label} min={min} max={max} value={selected.layout[key]} change={(value) => update({ ...selected, layout: { ...selected.layout, [key]: value } })} />
                ))}
                <NumberField label="Tema köşe yarıçapı" min={0} max={32} value={tokens.radius} change={(radius) => updateTokens({ ...tokens, radius })} />
              </Fields>
              {designFields('geometry')}
            </>,
          )}</TabsContent>

          <TabsContent value="menu">{editable(
            <Fields>
              <Options label="Yerleşim şablonu" value={selected.template} options={templates} change={(template) => update({ ...selected, template })} />
              <Options label="Yan menü konumu" value={shell.sidebarSide} options={PANEL_SHELL_OPTIONS.sidebarSide} change={(sidebarSide) => update({ ...selected, shell: { ...shell, sidebarSide } })} />
              <Options label="Yan menü biçimi" value={shell.sidebarVariant} options={PANEL_SHELL_OPTIONS.sidebarVariant} change={(sidebarVariant) => update({ ...selected, shell: { ...shell, sidebarVariant } })} />
              <Options label="Yan menüyü daraltma" value={shell.sidebarCollapse} options={PANEL_SHELL_OPTIONS.sidebarCollapse} change={(sidebarCollapse) => update({ ...selected, shell: { ...shell, sidebarCollapse } })} />
              <Options label="Header başlık hizası" value={shell.headerAlignment} options={PANEL_SHELL_OPTIONS.headerAlignment} change={(headerAlignment) => update({ ...selected, shell: { ...shell, headerAlignment } })} />
              <Toggle label="Yan menü başlangıçta açık" value={shell.sidebarInitiallyOpen} change={(sidebarInitiallyOpen) => update({ ...selected, shell: { ...shell, sidebarInitiallyOpen } })} />
              <Toggle label="Yan menü markasını göster" value={shell.showSidebarBrand} change={(showSidebarBrand) => update({ ...selected, shell: { ...shell, showSidebarBrand } })} />
              <Toggle label="Header başlığını göster" value={shell.showHeaderBrand} change={(showHeaderBrand) => update({ ...selected, shell: { ...shell, showHeaderBrand } })} />
              <Toggle label="Header bildirimlerini göster" value={shell.showNotifications} change={(showNotifications) => update({ ...selected, shell: { ...shell, showNotifications } })} />
              <Toggle label="Header’ı sabitle" value={selected.layout.stickyHeader} change={(stickyHeader) => update({ ...selected, layout: { ...selected.layout, stickyHeader } })} />
              <Toggle label="Mobil menü kısayolları" value={selected.layout.mobileShortcuts} change={(mobileShortcuts) => update({ ...selected, layout: { ...selected.layout, mobileShortcuts } })} />
            </Fields>,
          )}</TabsContent>

          <TabsContent value="icons" className="space-y-5">
            {editable(
              <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Options label="İkon ailesi" value={selected.icons.family} options={iconLabels} change={(family) => update({ ...selected, icons: { ...selected.icons, family } })} />
                <Options label="Sunum biçimi" value={selected.icons.presentation} options={{ line: 'Çizgi', soft: 'Yumuşak', framed: 'Çerçeveli' }} change={(presentation) => update({ ...selected, icons: { ...selected.icons, presentation } })} />
                <div className="grid content-start gap-2">
                  <NumberField label="SVG çizgi kalınlığı" min={1} max={3} step={0.5} value={selected.icons.stroke} change={(stroke) => update({ ...selected, icons: { ...selected.icons, stroke } })} />
                  <p className="text-sm text-muted-foreground">Çizgi kalınlığı seçili ikon ailesinin tamamına uygulanır.</p>
                </div>
                <NumberField label="Menü ikon boyutu" min={16} max={32} value={selected.icons.menuSize} change={(menuSize) => update({ ...selected, icons: { ...selected.icons, menuSize } })} />
              </div>,
            )}
            <IconGallery icons={selected.icons} colors={tokens.colors} />
            <details className="space-y-4">
              <summary className="cursor-pointer font-medium">Bölüm simgelerini özelleştir</summary>
              {editable(
                <>
                  <Fields>
                    <Options label="İkonu değiştirilecek menü" value={iconMenu} options={Object.fromEntries(menuEntries)} change={setIconMenu} />
                    <Options label="Menüye özel ikon" value={selected.icons.menu[iconMenu] ?? ''} options={iconOptions} change={(name) => {
                      const menu = { ...selected.icons.menu };
                      if (name) menu[iconMenu] = name;
                      else delete menu[iconMenu];
                      update({ ...selected, icons: { ...selected.icons, menu } });
                    }} />
                  </Fields>
                  {designFields('icons')}
                </>,
              )}
            </details>
          </TabsContent>

          <TabsContent value="desktop">{editable(
            <Fields>
              <Options label="Masaüstü arka planı" value={selected.desktop.wallpaper} options={{ prism: 'Prizma', none: 'Düz' }} change={(wallpaper) => update({ ...selected, desktop: { ...selected.desktop, wallpaper } })} />
              <Options label="Masaüstü gezinmesi" value={shell.desktopNavigation} options={PANEL_SHELL_OPTIONS.desktopNavigation} change={(desktopNavigation) => update({ ...selected, shell: { ...shell, desktopNavigation } })} />
              <NumberField label="Masaüstü cam opaklığı (%)" min={10} max={100} value={selected.desktop.glassOpacity} change={(glassOpacity) => update({ ...selected, desktop: { ...selected.desktop, glassOpacity } })} />
            </Fields>,
          )}</TabsContent>

          <TabsContent value="preview">
            <div className="grid gap-4 lg:grid-cols-2">
              <ThemePreview theme={selected} mode={mode} large />
              <div className="grid content-start grid-cols-2 gap-2 sm:grid-cols-3">
                {activeThemes.map((theme) => (
                  <button key={theme.id} type="button" aria-pressed={theme.id === selected.id} onClick={() => choose(theme.id)}
                    className={cn('min-w-0 space-y-1 rounded-lg border p-2 text-left text-xs font-medium hover:border-ring', theme.id === selected.id && 'border-ring')}>
                    <ThemePreview theme={theme} mode={initialPreviewMode(theme)} />
                    <span className="block break-words">{theme.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="surfaces">{editable(
            <>
              <Fields>{shadowNames.map((key) => (
                <label key={key} className="grid gap-1.5 text-sm">Gölge · {key}
                  <Input value={tokens.shadows[key] ?? ''} onChange={(event) => {
                    const value = event.target.value;
                    const shadows = { ...tokens.shadows };
                    if (value) shadows[key] = value;
                    else delete shadows[key];
                    updateTokens({ ...tokens, shadows });
                  }} />
                </label>
              ))}</Fields>
              <AppearanceFields defaults={panelAppearanceDefaults} values={selected.appearance?.[mode] ?? {}} onChange={(values) => update({
                ...selected, appearance: { light: {}, dark: {}, ...selected.appearance, [mode]: values },
              })} />
              {designFields('surfaces')}
              {designFields('extensions')}
            </>,
          )}</TabsContent>
          <TabsContent value="motion">{editable(designFields('motion'))}</TabsContent>
          <TabsContent value="charts">
            <div className="mb-4 max-w-sm"><ThemePreview theme={selected} mode={mode} large /></div>
            {editable(
              <>
                <Fields>{(['chart-1','chart-2','chart-3','chart-4','chart-5'] as const).map((key, index) => (
                  <label key={key} className="grid gap-1.5 text-sm">Grafik serisi {index + 1}
                    <Input value={tokens.colors[key]} onChange={(event) => updateTokens(updatePanelColor(tokens, key, event.target.value))} />
                  </label>
                ))}</Fields>
                {designFields('charts')}
              </>,
            )}
          </TabsContent>

          <TabsContent value="history">
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <Options label="Geri yüklenecek sürüm" value={restoreId} options={{
                  '': 'Sürüm seçin',
                  ...Object.fromEntries((versions.data?.revisions ?? []).map((item) => [item.revision, item.revision === INITIAL_PANEL_REVISION ? 'Başlangıç kataloğu' : `${item.revision.slice(0, 8)} · ${item.operation === 'restore' ? 'Geri alma' : 'Kayıt'}`])),
                }} change={setRestoreId} />
                <Button variant="outline" disabled={!restoreId || restoreId === catalog.revision || busy || error || !!draft} onClick={() => void restoreRevision()}>Sürümü geri yükle</Button>
              </div>
              {versions.isError && <p role="alert" className="text-sm text-destructive">Sürüm geçmişi alınamadı.</p>}
              <ul className="divide-y rounded-md border">
                {(versions.data?.revisions ?? []).map((item) => (
                  <li key={item.revision} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span>{item.revision === INITIAL_PANEL_REVISION ? 'Başlangıç kataloğu' : item.operation === 'restore' ? 'Geri yükleme' : 'Katalog kaydı'}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {item.created_at && <time dateTime={item.created_at}>{revisionDate.format(new Date(item.created_at))}</time>}
                      <code title={item.revision}>{item.revision.slice(0, 8)}</code>
                      {item.revision === catalog.revision && <span className="font-medium text-foreground">Etkin sürüm</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </TabsContent>
        </div>
      </Tabs>
    </section>
  );
}
