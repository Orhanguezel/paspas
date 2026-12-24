import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { panelIdValid } from '@/common/panel-theme/admin-theme';
import { PANEL_DESIGN_FIELDS } from '@/common/panel-theme/admin-theme-design';
import { panelAppearanceDefaults } from '@/common/panel-theme/appearance';
import { PANEL_SHELL_DEFAULTS, PANEL_SHELL_OPTIONS } from '@/common/panel-theme/panel-shell';
import { panelThemeRepository } from '@/modules/panel_theme/repository';
import { validatePanelCatalogWrite } from '@/modules/panel_theme/service';
import type { JetonBaglami } from './jeton';

const repository = panelThemeRepository();
const themeId = z.string().refine(panelIdValid);
const revision = z.string().guid();
const themePatch = z.object({
  revision, temaId: themeId, kaynakTemaId: themeId.optional(),
  degisiklik: z.record(z.string(), z.unknown()).prefault({}),
  panelVarsayilani: z.boolean().default(false),
}).strict();

function mergeTheme(before: Record<string, unknown>, patch: Record<string, unknown>, depth = 0): Record<string, unknown> {
  if (depth > 12) throw new Error('tema_yama_derinligi_gecersiz');
  return {
    ...before,
    ...Object.fromEntries(Object.entries(patch).map(([key, value]) => {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('tema_yama_anahtari_gecersiz');
      const previous = Object.hasOwn(before, key) ? before[key] : undefined;
      return [key, value && typeof value === 'object' && !Array.isArray(value)
        ? mergeTheme(previous && typeof previous === 'object' && !Array.isArray(previous) ? previous as Record<string, unknown> : {}, value as Record<string, unknown>, depth + 1)
        : value];
    })),
  };
}

async function proposedCatalog(input: z.infer<typeof themePatch>) {
  const current = await repository.get();
  if (current.revision !== input.revision) throw new Error('panel_theme_revision_conflict');
  const existing = current.themes[input.temaId];
  const source = input.kaynakTemaId ? current.themes[input.kaynakTemaId] : existing;
  if (!source || (existing && input.kaynakTemaId)) throw new Error('tema_veya_kaynak_gecersiz');
  const theme = mergeTheme(source as unknown as Record<string, unknown>, input.degisiklik);
  const next = validatePanelCatalogWrite({
    ...current, defaultThemeId: input.panelVarsayilani ? input.temaId : current.defaultThemeId,
    themes: { ...current.themes, [input.temaId]: { ...theme, id: input.temaId } },
  });
  return next;
}

export type ThemeAction = 'tema_kaydet' | 'tema_geri_al';
const restoreInput = z.object({ revision, hedefRevision: revision }).strict();

export function registerThemeTools(
  server: McpServer,
  ctx: JetonBaglami,
  safe: (fn: () => Promise<unknown>) => () => Promise<CallToolResult>,
  requestApproval: (action: ThemeAction, body: Record<string, unknown>, summary: string) => Promise<unknown>,
) {
  if (!ctx.kapsamlar.includes('tema_oku')) return;
  const read = { readOnlyHint: true, idempotentHint: true };
  server.registerTool('tema_listele', {
    title: 'Panel temalarını listele', description: 'Aktif katalog sürümünü, panel varsayılanını ve tema kimliklerini okur.',
    inputSchema: {}, annotations: read,
  }, async () => safe(async () => {
    const catalog = await repository.get();
    return { revision: catalog.revision, varsayilan: catalog.defaultThemeId,
      temalar: Object.values(catalog.themes).map(({ id, name, archived, template, defaultMode }) => ({ id, name, archived, template, defaultMode })) };
  })());
  server.registerTool('tema_oku', {
    title: 'Tema tanımını oku', description: 'Bir temanın ayarlarını etkin veya belirtilen sürümden JSON olarak okur.',
    inputSchema: { temaId: themeId, revision: revision.optional() }, annotations: read,
  }, async ({ temaId, revision }) => safe(async () => {
    const catalog = revision ? await repository.version(revision) : await repository.get();
    const theme = catalog.themes[temaId];
    if (!theme) throw new Error('tema_bulunamadi');
    return { revision: catalog.revision, theme };
  })());
  server.registerTool('tema_rolleri', {
    title: 'Tema alanı ve rol sözleşmesini oku', description: 'Menü ve header seçeneklerini, görsel rol anahtarlarını ve değer sınırlarını okur.',
    inputSchema: { filtre: z.string().max(90).optional(), offset: z.number().int().min(0).default(0) }, annotations: read,
  }, async ({ filtre, offset }) => safe(async () => {
    const query = filtre?.toLowerCase() ?? '';
    const roles = [...PANEL_DESIGN_FIELDS.filter((field) => !field.deprecated && !field.alias), ...Object.entries(panelAppearanceDefaults).map(([key, value]) => ({ key, group: 'appearance', label: key, default: value }))].filter((role) => [role.key, role.group, role.label].some((value) => value.toLowerCase().includes(query)));
    return { shell: PANEL_SHELL_OPTIONS, shellDefaults: PANEL_SHELL_DEFAULTS, total: roles.length, sonrakiOffset: offset + 30 < roles.length ? offset + 30 : null, roller: roles.slice(offset, offset + 30) };
  })());
  server.registerTool('tema_gecmisi', {
    title: 'Tema geçmişini oku', description: 'Panel kataloğunun son kayıt ve geri yükleme sürümlerini okur.',
    inputSchema: {}, annotations: read,
  }, async () => safe(async () => ({ revisions: await repository.history() }))());
  if (!ctx.kapsamlar.includes('tema_yaz')) return;
  server.registerTool('tema_degistir_onizle', {
    title: 'Tema değişikliğini önizle', description: 'Belirtilen katalog sürümünde temayı düzenler veya kaynak temadan kopya oluşturmak için önizleme çıkarır. degisiklik içinde shell, layout, icons, desktop, typography, modes, design ve appearance alanları kullanılabilir. Sonuç uygulanmadan önce kullanıcı onayı gerekir.',
    inputSchema: themePatch.shape, annotations: { readOnlyHint: true },
  }, async (body) => safe(async () => {
    const input = themePatch.parse(body);
    if (JSON.stringify(input).length > 24_000) throw new Error('tema_yamasi_cok_buyuk');
    const next = await proposedCatalog(input);
    const summary = `Panel teması · ${next.themes[input.temaId].name}`;
    return requestApproval('tema_kaydet', input, summary);
  })());
  server.registerTool('tema_geri_yukle_onizle', {
    title: 'Tema sürümü geri yüklemesini önizle', description: 'Geçmiş katalog sürümünü yeni sürüm olarak geri yüklemek için onay ister.',
    inputSchema: restoreInput.shape, annotations: { readOnlyHint: true },
  }, async (body) => safe(async () => {
    const current = await repository.get();
    if (current.revision !== body.revision) throw new Error('panel_theme_revision_conflict');
    const target = await repository.version(body.hedefRevision);
    return requestApproval('tema_geri_al', body, `Panel temaları · ${target.revision} · Varsayılan ${target.themes[target.defaultThemeId].name}`);
  })());
}

export async function applyThemeAction(action: ThemeAction, body: Record<string, unknown>, userId: string, operationId: string) {
  const catalog = action === 'tema_kaydet'
    ? await proposedCatalog(themePatch.parse(body))
    : await (async () => {
      const input = restoreInput.parse(body);
      return { ...await repository.version(input.hedefRevision), revision: input.revision };
    })();
  const saved = await repository.save(catalog, userId, operationId, action === 'tema_kaydet' ? 'save' : 'restore');
  return { durum: 'yapildi', islem: action, revision: saved.revision, varsayilan: saved.defaultThemeId };
}
