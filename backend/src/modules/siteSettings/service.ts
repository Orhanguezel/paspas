// =============================================================
// FILE: src/modules/siteSettings/service.ts
// =============================================================

import { db } from "@/db/client";
import { siteSettings } from "./schema";
import { eq, inArray } from "drizzle-orm";
import { env } from "@/core/env";
import { getSmtpConfigSource, readEnvironmentSmtpSettings, SMTP_PASSWORD_KEY, SMTP_SETTING_KEYS } from "./smtp-settings";

// ---------------------------------------------------------------------------
// SMTP SETTINGS
// ---------------------------------------------------------------------------

export type SmtpSettings = {
  host: string | null;
  port: number | null;
  username: string | null;
  password: string | null;
  fromEmail: string | null;
  fromName: string | null;
  secure: boolean; // smtp_ssl
  requireTLS: boolean;
};

const toBool = (v: string | null | undefined): boolean => {
  if (!v) return false;
  const s = v.toLowerCase();
  return ["1", "true", "yes", "on"].includes(s);
};

export async function getSmtpSettings(): Promise<SmtpSettings> {
  const source = getSmtpConfigSource();
  if (source === "invalid") throw new Error("smtp_config_source_invalid");
  if (source === "environment") {
    const config = readEnvironmentSmtpSettings();
    if (!config) throw new Error("smtp_environment_not_configured");
    return config;
  }

  const rows = await db
    .select()
    .from(siteSettings)
    .where(inArray(siteSettings.key, SMTP_SETTING_KEYS));

  const map = new Map<string, string>();
  for (const r of rows) {
    let v = r.value as string;
    try {
      const parsed = JSON.parse(v);
      if (typeof parsed === "string" || typeof parsed === "number") {
        v = String(parsed);
      }
    } catch {
      // value zaten plain string
    }
    map.set(r.key, v);
  }

  const host = map.get("smtp_host") ?? null;
  const portStr = map.get("smtp_port") ?? "";
  const port = portStr ? Number(portStr) : null;
  const username = map.get("smtp_username") ?? null;
  const password = map.get(SMTP_PASSWORD_KEY) ?? null;
  const fromEmail = map.get("smtp_from_email") ?? null;
  const fromName = map.get("smtp_from_name") ?? null;
  const secure = toBool(map.get("smtp_ssl"));

  return { host, port, username, password, fromEmail, fromName, secure, requireTLS: false };
}

// ---------------------------------------------------------------------------
// STORAGE SETTINGS (Cloudinary / Local) - site_settings tablosundan
// ---------------------------------------------------------------------------

const STORAGE_KEYS = [
  "storage_driver",
  "storage_local_root",
  "storage_local_base_url",
  "cloudinary_cloud_name",
  "cloudinary_api_key",
  "cloudinary_api_secret",
  "cloudinary_folder",
  "cloudinary_unsigned_preset",
  "storage_cdn_public_base",
  "storage_public_api_base",
] as const;

export type StorageDriver = "local" | "cloudinary";
export const PREFERRED_FALLBACK_LOCALE = "tr";

export type StorageSettings = {
  driver: StorageDriver;
  localRoot: string | null;
  localBaseUrl: string | null;
  cloudName: string | null;
  apiKey: string | null;
  apiSecret: string | null;
  folder: string | null;
  unsignedUploadPreset: string | null;
  cdnPublicBase?: string | null;
  publicApiBase?: string | null;
};

/**
 * Driver seçimi:
 *   1) site_settings.storage_driver  ✅ (öncelik)
 *   2) ENV (STORAGE_DRIVER)          🔁 (fallback)
 *   3) default: "cloudinary"
 */
const toDriver = (raw: string | null | undefined): StorageDriver => {
  const v = (raw || "").trim().toLowerCase();
  if (v === "local" || v === "cloudinary") return v;

  const envRaw = (env.STORAGE_DRIVER || "").trim().toLowerCase();
  if (envRaw === "local" || envRaw === "cloudinary") {
    return envRaw as StorageDriver;
  }

  return "cloudinary";
};

export async function getStorageSettings(): Promise<StorageSettings> {
  const rows = await db
    .select()
    .from(siteSettings)
    .where(inArray(siteSettings.key, STORAGE_KEYS));

  const map = new Map<string, string>();
  for (const r of rows) {
    let v = r.value as string;
    try {
      const parsed = JSON.parse(v);
      if (typeof parsed === "string" || typeof parsed === "number") {
        v = String(parsed);
      }
    } catch {
      // plain string ise aynen bırak
    }
    map.set(r.key, v);
  }

  const driver = toDriver(map.get("storage_driver"));

  // 👇 Artık HER ALANDA önce site_settings, sonra env fallback
  const localRoot =
    map.get("storage_local_root") ??
    env.LOCAL_STORAGE_ROOT ??
    null;

  const localBaseUrl =
    map.get("storage_local_base_url") ??
    env.LOCAL_STORAGE_BASE_URL ??
    null;

  const cdnPublicBase =
    map.get("storage_cdn_public_base") ??
    env.STORAGE_CDN_PUBLIC_BASE ??
    null;

  const publicApiBase =
    map.get("storage_public_api_base") ??
    env.STORAGE_PUBLIC_API_BASE ??
    null;

  const cloudName =
    map.get("cloudinary_cloud_name") ??
    env.CLOUDINARY_CLOUD_NAME ??
    env.CLOUDINARY?.cloudName ??
    null;

  const apiKey =
    map.get("cloudinary_api_key") ??
    env.CLOUDINARY_API_KEY ??
    env.CLOUDINARY?.apiKey ??
    null;

  const apiSecret =
    map.get("cloudinary_api_secret") ??
    env.CLOUDINARY_API_SECRET ??
    env.CLOUDINARY?.apiSecret ??
    null;

  const folder =
    map.get("cloudinary_folder") ??
    env.CLOUDINARY_FOLDER ??
    env.CLOUDINARY?.folder ??
    null;

  const unsignedUploadPreset =
    map.get("cloudinary_unsigned_preset") ??
    env.CLOUDINARY_UNSIGNED_PRESET ??
    (env.CLOUDINARY as any)?.unsignedUploadPreset ??
    (env.CLOUDINARY as any)?.uploadPreset ??
    null;

  return {
    driver,
    localRoot,
    localBaseUrl,
    cloudName,
    apiKey,
    apiSecret,
    folder,
    unsignedUploadPreset,
  };
}

function parseSettingString(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  try {
    const parsed = JSON.parse(s);
    if (typeof parsed === "string") return parsed.trim() || null;
    return s;
  } catch {
    return s;
  }
}

export async function getDefaultLocale(
  fallback: string | null = PREFERRED_FALLBACK_LOCALE,
): Promise<string> {
  const fb = (fallback || PREFERRED_FALLBACK_LOCALE).trim().toLowerCase();
  try {
    const rows = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, "default_locale"))
      .limit(1);

    const v = parseSettingString(rows[0]?.value)?.toLowerCase();
    return v || fb;
  } catch {
    return fb;
  }
}

export type ErpCompanyProfile = {
  companyName: string | null;
  legalName: string | null;
  slogan: string | null;
  taxOffice: string | null;
  taxNumber: string | null;
  mersisNumber: string | null;
  tradeRegistryNumber: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  district: string | null;
  city: string | null;
  postalCode: string | null;
  productionAddress: string | null;
  shipmentContactName: string | null;
  shipmentContactPhone: string | null;
  financeContactName: string | null;
  financeContactEmail: string | null;
  iban: string | null;
  bankName: string | null;
  about: string | null;
};

function normalizeCompanyProfileValue(raw: unknown): ErpCompanyProfile {
  const parsed =
    typeof raw === "string"
      ? (() => {
          try {
            return JSON.parse(raw) as Record<string, unknown>;
          } catch {
            return {};
          }
        })()
      : raw && typeof raw === "object"
        ? (raw as Record<string, unknown>)
        : {};

  return {
    companyName: parseSettingString(parsed.company_name),
    legalName: parseSettingString(parsed.legal_name),
    slogan: parseSettingString(parsed.slogan),
    taxOffice: parseSettingString(parsed.tax_office),
    taxNumber: parseSettingString(parsed.tax_number),
    mersisNumber: parseSettingString(parsed.mersis_number),
    tradeRegistryNumber: parseSettingString(parsed.trade_registry_number),
    phone: parseSettingString(parsed.phone),
    email: parseSettingString(parsed.email),
    website: parseSettingString(parsed.website),
    address: parseSettingString(parsed.address),
    district: parseSettingString(parsed.district),
    city: parseSettingString(parsed.city),
    postalCode: parseSettingString(parsed.postal_code),
    productionAddress: parseSettingString(parsed.production_address),
    shipmentContactName: parseSettingString(parsed.shipment_contact_name),
    shipmentContactPhone: parseSettingString(parsed.shipment_contact_phone),
    financeContactName: parseSettingString(parsed.finance_contact_name),
    financeContactEmail: parseSettingString(parsed.finance_contact_email),
    iban: parseSettingString(parsed.iban),
    bankName: parseSettingString(parsed.bank_name),
    about: parseSettingString(parsed.about),
  };
}

export async function getErpCompanyProfile(): Promise<ErpCompanyProfile> {
  const [companyRows, contactRows] = await Promise.all([
    db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, "company_profile"))
      .limit(1),
    db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, "contact_info"))
      .limit(1),
  ]);

  const company = normalizeCompanyProfileValue(companyRows[0]?.value);

  const contactRaw =
    typeof contactRows[0]?.value === "string"
      ? (() => {
          try {
            return JSON.parse(contactRows[0].value) as Record<string, unknown>;
          } catch {
            return {};
          }
        })()
      : {};

  return {
    ...company,
    phone: company.phone ?? parseSettingString(contactRaw.phone),
    email: company.email ?? parseSettingString(contactRaw.email),
    address: company.address ?? parseSettingString(contactRaw.address),
  };
}

/** Admin branding logosu — site_settings `ui_admin_config`.branding.logo_url */
export async function getErpBrandingLogoUrl(): Promise<string | null> {
  const rows = await db
    .select({ value: siteSettings.value })
    .from(siteSettings)
    .where(eq(siteSettings.key, "ui_admin_config"))
    .limit(1);
  const raw = rows[0]?.value;
  const parsed =
    typeof raw === "string"
      ? (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; } })()
      : raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const branding = parsed.branding && typeof parsed.branding === "object" ? (parsed.branding as Record<string, unknown>) : {};
  return parseSettingString(branding.logo_url) ?? parseSettingString(branding.login_logo_url);
}
