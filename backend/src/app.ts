// src/app.ts
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';

import fs from 'node:fs';
import path from 'node:path';

import authPlugin from "./plugins/authPlugin";
import mysqlPlugin from '@/plugins/mysql';
import { registerSwagger } from '@/plugins/swagger';

import type { FastifyInstance } from 'fastify';
import { env } from '@/core/env';
import { registerErrorHandlers } from '@/core/error';
import { buildLoggerOptions, buildRequestLoggerConfig, registerRequestLoggingHooks } from '@/core/logger';
import { registerAdminAuditHook } from '@/common/hooks/adminAudit';

// Altyapı modülleri
import { registerAuth } from '@/modules/auth/router';
import { registerUserAdmin } from '@/modules/auth/admin.routes';
import { registerStorage } from '@/modules/storage/router';
import { registerStorageAdmin } from '@/modules/storage/admin.routes';
import { registerProfiles } from '@/modules/profiles/router';
import { registerNotifications } from '@/modules/notifications/router';
import { registerMail } from '@/modules/mail/router';
import { registerUserRoles } from '@/modules/userRoles/router';
import { registerSiteSettings } from '@/modules/siteSettings/router';
import { registerSiteSettingsAdmin } from '@/modules/siteSettings/admin.routes';
import { registerAppSettingsAdmin } from '@/modules/appSettings/router';
import { registerDbAdmin } from '@/modules/db_admin/admin.routes';
import { registerAdminAudit } from '@/modules/admin_audit/router';
import { registerDashboardAdmin } from '@/modules/dashboard/admin.routes';
import { registerMusteriler } from '@/modules/musteriler/router';
import { registerUrunler } from '@/modules/urunler/router';
import { registerReceteler } from '@/modules/receteler/router';
import { registerSatisSiparisleri } from '@/modules/satis_siparisleri/router';
import { registerTeklifPublic, registerTeklifler } from '@/modules/teklifler/router';
import { registerUretimEmirleri } from '@/modules/uretim_emirleri/router';
import { registerMakineHavuzu } from '@/modules/makine_havuzu/router';
import { registerMakineKapaliAraliklar } from '@/modules/makine_kapali_araliklar/router';
import { registerIsYukleri } from '@/modules/is_yukler/router';
import { registerGantt } from '@/modules/gantt/router';
import { registerStoklar } from '@/modules/stoklar/router';
import { registerSatinAlma } from '@/modules/satin_alma/router';
import { registerHareketler } from '@/modules/hareketler/router';
import { registerOperator } from '@/modules/operator/router';
import { registerTanimlar } from '@/modules/tanimlar/router';
import { registerTedarikci } from '@/modules/tedarikci/router';
import { registerCategories } from '@/modules/categories/router';
import { registerCategoriesAdmin } from '@/modules/categories/admin.routes';
import { registerSubCategoriesAdmin } from '@/modules/subCategories/admin.routes';
import { registerGorevler } from '@/modules/gorevler/router';
import { registerGirisAyarlari, registerPublicLoginConfig } from '@/modules/giris_ayarlari/router';
import { registerSevkiyat } from '@/modules/sevkiyat/router';
import { registerMalKabul } from '@/modules/mal_kabul/router';
import { registerVardiyaAnalizi } from '@/modules/vardiya_analizi/router';
import { registerGrowthAdmin } from '@/modules/growth';
import { registerPageFeedbackAdmin } from '@/modules/page_feedback/router';
import { registerSandboxAdmin } from '@/modules/sandbox/routes';
import { registerPanelPages } from '@/modules/panel_pages';
import { registerPanelTheme } from '@/modules/panel_theme/routes';
import { registerMenuPreferencesAdmin } from '@/modules/menu_preferences/router';
import { registerPromatsMcpAdmin } from '@/modules/promats_mcp/admin.routes';
import { registerPromatsMcp } from '@/modules/promats_mcp/mcp';
import { registerPromatsOAuthMetadata, registerPromatsOAuthPublic } from '@/modules/promats_mcp/oauth';
import { registerWebPromatsAdmin, registerWebPromatsPublic } from '@/modules/web_promats/router';
import { registerCrm } from '@/modules/crm/router';
import { registerFirmaBulma } from '@/modules/firma-bulma/routes';
import { registerFirmaKurulumu } from '@/modules/firma-kurulumu/routes';
import { registerContactMessagesAdmin, registerContactMessagesPublic } from '@/modules/contact_messages/router';

// Storage config (site_settings + env)
import { getStorageSettings } from '@/modules/siteSettings/service';
import { getByUrl as getStorageAssetByUrl } from '@/modules/storage/repository';

function parseCorsOrigins(v?: string | string[]): boolean | string[] {
  if (!v) return true;
  if (Array.isArray(v)) return v;
  const s = String(v).trim();
  if (!s) return true;
  const arr = s.split(",").map(x => x.trim()).filter(Boolean);
  return arr.length ? arr : true;
}

function pickUploadsRoot(rawFromSettings?: string | null): string {
  const fallback = path.join(process.cwd(), "uploads");
  const envRoot = env.LOCAL_STORAGE_ROOT && String(env.LOCAL_STORAGE_ROOT).trim();
  const candidate = envRoot || (rawFromSettings || "").trim() || fallback;

  const ensureDir = (p: string): string => {
    try {
      if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
      return p;
    } catch {
      if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
      return fallback;
    }
  };

  return ensureDir(candidate);
}

function pickUploadsPrefix(rawFromSettings?: string | null): string {
  const envBase = env.LOCAL_STORAGE_BASE_URL && String(env.LOCAL_STORAGE_BASE_URL).trim();
  let p = envBase || (rawFromSettings || "").trim() || "/uploads";
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/+$/, "");
  return `${p}/`;
}

export async function createApp() {
  const { default: buildFastify } =
    (await import('fastify')) as unknown as {
      default: (opts?: Parameters<FastifyInstance['log']['child']>[0]) => FastifyInstance
    };

  const app = buildFastify({
    logger: buildLoggerOptions(),
    disableRequestLogging: true,
    trustProxy: true,
    ...buildRequestLoggerConfig(),
  }) as FastifyInstance;

  // --- CORS ---
  await app.register(cors, {
    origin: parseCorsOrigins(env.CORS_ORIGIN as any),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type', 'Authorization', 'Prefer', 'Accept', 'Accept-Language',
      'x-skip-auth', 'Range',
      'X-Idempotency-Key',
    ],
    exposedHeaders: ['x-total-count', 'x-task-counts', 'content-range', 'range'],
  });

  // --- Cookie ---
  const cookieSecret =
    (globalThis as any).Bun?.env?.COOKIE_SECRET ??
    process.env.COOKIE_SECRET ?? (() => { throw new Error('Missing required env: COOKIE_SECRET'); })();

  await app.register(cookie, {
    secret: cookieSecret,
    hook: 'onRequest',
    parseOptions: {
      httpOnly: true,
      path: '/',
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: env.NODE_ENV === 'production',
    },
  });

  // --- JWT ---
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    cookie: { cookieName: 'access_token', signed: false },
  });

  // Guard & MySQL
  await app.register(authPlugin);
  await app.register(mysqlPlugin);
  await registerSwagger(app);
  registerRequestLoggingHooks(app);
  registerAdminAuditHook(app);

  // === Uploads static serve ===
  let storageSettings: Awaited<ReturnType<typeof getStorageSettings>> | null = null;
  try {
    storageSettings = await getStorageSettings();
  } catch {
    storageSettings = null;
  }

  const uploadsRoot = pickUploadsRoot(storageSettings?.localRoot);
  const uploadsPrefix = pickUploadsPrefix(storageSettings?.localBaseUrl);

  await app.register(fastifyStatic, {
    root: uploadsRoot,
    prefix: uploadsPrefix,
    decorateReply: false,
  });

  // Fix Content-Type for extensionless local uploads (e.g. PDFs saved without extension).
  // @fastify/static falls back to application/octet-stream → browser downloads the file.
  // This hook looks up the real MIME from storage_assets and sets Content-Disposition: inline
  // so the browser renders the file (PDF, video, etc.) instead of downloading it.
  app.addHook('onSend', async (req, reply, payload) => {
    const ct = String(reply.getHeader('content-type') ?? '');
    if (!ct.startsWith('application/octet-stream')) return payload;

    // Only intercept requests to the local uploads path
    const rawUrl = req.url.split('?')[0];
    if (!rawUrl.startsWith(uploadsPrefix.slice(0, -1))) return payload;

    try {
      const asset = await getStorageAssetByUrl(rawUrl);
      if (asset?.mime && !asset.mime.startsWith('application/octet-stream')) {
        reply.header('content-type', asset.mime);
        reply.header('content-disposition', `inline; filename="${asset.name ?? path.basename(rawUrl)}"`);
      }
    } catch {
      // ignore lookup failure — serve as-is
    }

    return payload;
  });

  // Multipart
  await app.register(multipart, {
    throwFileSizeLimit: true,
    limits: { fileSize: 20 * 1024 * 1024 },
  });

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
    try { done(null, Object.fromEntries(new URLSearchParams(body as string))); }
    catch { done(null, {}); }
  });

  await registerPromatsOAuthMetadata(app);

  app.get('/health', async () => ({ ok: true }));
  app.get('/api/health', async () => ({ ok: true }));

  // === TÜM ROUTER'LAR /api ALTINDA ===
  await app.register(async (api) => {

    // --- Admin modüller → /api/admin/... ---
    await api.register(registerUserAdmin,         { prefix: '/admin' });
    await api.register(registerSiteSettingsAdmin, { prefix: '/admin' });
    await api.register(registerAppSettingsAdmin,  { prefix: '/admin' });
    await api.register(registerStorageAdmin,      { prefix: '/admin' });
    await api.register(registerDbAdmin,           { prefix: '/admin' });
    await api.register(registerAdminAudit,        { prefix: '/admin' });
    await api.register(registerDashboardAdmin,    { prefix: '/admin' });
    await api.register(registerMusteriler,        { prefix: '/admin' });
    await api.register(registerUrunler,           { prefix: '/admin' });
    await api.register(registerReceteler,         { prefix: '/admin' });
    await api.register(registerSatisSiparisleri, { prefix: '/admin' });
    await api.register(registerTeklifler,        { prefix: '/admin' });
    await api.register(registerUretimEmirleri,   { prefix: '/admin' });
    await api.register(registerMakineHavuzu,     { prefix: '/admin' });
    await api.register(registerMakineKapaliAraliklar, { prefix: '/admin' });
    await api.register(registerIsYukleri,        { prefix: '/admin' });
    await api.register(registerGantt,            { prefix: '/admin' });
    await api.register(registerStoklar,          { prefix: '/admin' });
    await api.register(registerSatinAlma,        { prefix: '/admin' });
    await api.register(registerHareketler,       { prefix: '/admin' });
    await api.register(registerOperator,         { prefix: '/admin' });
    await api.register(registerTanimlar,         { prefix: '/admin' });
    await api.register(registerTedarikci,        { prefix: '/admin' });
    await api.register(registerCategoriesAdmin,  { prefix: '/admin' });
    await api.register(registerSubCategoriesAdmin, { prefix: '/admin' });
    await api.register(registerGorevler,         { prefix: '/admin' });
    await api.register(registerGirisAyarlari,    { prefix: '/admin' });
    await api.register(registerSevkiyat,        { prefix: '/admin' });
    await api.register(registerMalKabul,        { prefix: '/admin' });
    await api.register(registerVardiyaAnalizi,  { prefix: '/admin' });
    await api.register(registerGrowthAdmin, { prefix: '/admin' });
    await api.register(registerPageFeedbackAdmin, { prefix: '/admin' });
    await api.register(registerSandboxAdmin, { prefix: '/admin' });
    await api.register(registerMenuPreferencesAdmin, { prefix: '/admin' });
    await api.register(registerPanelTheme, { prefix: '/admin' });
    await api.register(registerPanelPages, { prefix: '/admin' });
    await api.register(registerPromatsMcpAdmin, { prefix: '/admin' });
    await api.register(registerWebPromatsAdmin, { prefix: '/admin' });
    await api.register(registerCrm, { prefix: '/admin' });
    await api.register(registerFirmaBulma, { prefix: '/admin' });
    await api.register(registerFirmaKurulumu, { prefix: '/admin' });
    await api.register(registerContactMessagesAdmin, { prefix: '/admin' });

    // --- Public modüller → /api/... ---
    await registerPublicLoginConfig(api);
    await registerAuth(api);
    await registerStorage(api);
    await registerProfiles(api);
    await registerNotifications(api);
    await registerMail(api);
    await registerUserRoles(api);
    await registerSiteSettings(api);
    await registerCategories(api);
    await registerWebPromatsPublic(api);
    await registerTeklifPublic(api);
    await registerContactMessagesPublic(api);
    await registerPromatsMcp(api);
    await registerPromatsOAuthPublic(api);

  }, { prefix: '/api' });

  registerErrorHandlers(app);

  return app;
}
