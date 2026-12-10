import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { db, pool } from '@/db/client';
import type { RowDataPacket } from 'mysql2';

import { crmProductRange, crmVerifiedMarketplaces } from './crm-list-summary';
import { musteriler, type MusteriRow } from './schema';
import type { CreateBody, ListQuery, PatchBody } from './validation';

type ListResult = {
  items: MusteriRow[];
  total: number;
};

function buildWhere(query: ListQuery): SQL | undefined {
  const conditions: SQL[] = [];

  if (query.q) {
    const pattern = `%${query.q.replace(/[!%_]/g, '!$&')}%`;
    const namePattern = pattern.replace(/[Iİı]/g, 'i');
    const foldedName = sql`LOWER(REPLACE(REPLACE(${musteriler.ad}, 'İ', 'i'), 'ı', 'i') COLLATE utf8mb4_unicode_ci)`;
    const compactCode = /^[\d\s]+$/.test(query.q) ? query.q.replace(/\s/g, '') : '';
    const codeMatch = compactCode
      ? sql`OR REPLACE(${musteriler.kod}, ' ', '') LIKE ${`%${compactCode}%`}`
      : sql``;
    conditions.push(
      sql`(${musteriler.ad} LIKE ${pattern} ESCAPE '!' OR ${foldedName} LIKE ${namePattern} ESCAPE '!' OR ${musteriler.kod} LIKE ${pattern} ESCAPE '!' ${codeMatch} OR ${musteriler.ilgili_kisi} LIKE ${pattern} ESCAPE '!' OR ${musteriler.email} LIKE ${pattern} ESCAPE '!' OR ${musteriler.telefon} LIKE ${pattern} ESCAPE '!' OR ${musteriler.website_url} LIKE ${pattern} ESCAPE '!' OR ${musteriler.bayi_segment} LIKE ${pattern} ESCAPE '!' OR EXISTS (SELECT 1 FROM crm_source_links sl WHERE sl.customer_id=${musteriler.id} AND sl.source_ref LIKE ${pattern} ESCAPE '!') OR EXISTS (SELECT 1 FROM crm_source_items si WHERE si.customer_id=${musteriler.id} AND si.kind='company' AND si.label LIKE ${pattern} ESCAPE '!'))`,
    );
  }
  if (query.tur) {
    conditions.push(eq(musteriler.tur, query.tur));
  }
  if (query.musteriDurumu) {
    conditions.push(eq(musteriler.musteri_durumu, query.musteriDurumu));
  }
  if (query.gorunum === 'aktif_ve_adaylar') {
    conditions.push(or(
      eq(musteriler.musteri_durumu, 'aday'),
      and(
        eq(musteriler.is_active, 1),
        or(
          eq(musteriler.crm_takip_durumu, 'aktif'),
          and(isNull(musteriler.crm_takip_durumu), eq(musteriler.musteri_durumu, 'aktif')),
        ),
      ),
    )!);
  } else if (query.gorunum === 'musteriler') {
    conditions.push(ne(musteriler.musteri_durumu, 'aday'));
  } else if (query.gorunum === 'adaylar' || query.gorunum === 'arastirmalar') {
    conditions.push(sql`(${musteriler.musteri_durumu} = 'aday' OR EXISTS (SELECT 1 FROM crm_company_research r WHERE r.customer_id = ${musteriler.id}) OR EXISTS (SELECT 1 FROM crm_source_links sl WHERE sl.customer_id = ${musteriler.id}))`);
  }
  if (typeof query.isActive === 'boolean') {
    conditions.push(eq(musteriler.is_active, query.isActive ? 1 : 0));
  }

  if (conditions.length === 0) {
    return undefined;
  }
  if (conditions.length === 1) {
    return conditions[0];
  }
  return and(...conditions);
}

async function generateMusteriKod(tur: 'musteri' | 'tedarikci', reader: Pick<typeof db, 'select'> = db): Promise<string> {
  const prefix = tur === 'tedarikci' ? 'TED' : 'MUS';
  const [row] = await reader
    .select({ last: sql<string | null>`MAX(CAST(SUBSTRING(${musteriler.kod}, 5) AS DECIMAL(28,0)))` })
    .from(musteriler)
    .where(sql`${musteriler.kod} REGEXP ${`^${prefix}-[0-9]+$`}`);
  const next = BigInt(row?.last ?? 0) + 1n;
  return `${prefix}-${String(next).padStart(3, '0')}`;
}

export async function repoGetNextKod(tur: 'musteri' | 'tedarikci'): Promise<string> {
  return generateMusteriKod(tur);
}

function mapCrmTakip(takip: PatchBody['crmTakip']) {
  if (!takip) return {};
  return {
    crm_takip_durumu: takip.durum,
    crm_bekleme_nedeni: takip.beklemeNedeni ?? null,
    crm_yeniden_takip_tarihi: takip.yenidenTakipTarihi ?? null,
  };
}

function mapCreateInput(data: CreateBody, kod: string): typeof musteriler.$inferInsert {
  return {
    id: randomUUID(),
    tur: data.tur,
    musteri_durumu: data.musteriDurumu,
    ...mapCrmTakip(data.crmTakip),
    kod,
    ad: data.ad,
    ilgili_kisi: data.ilgiliKisi,
    telefon: data.telefon,
    email: data.email,
    adres: data.adres,
    cari_kodu: data.cariKodu,
    sevkiyat_notu: data.sevkiyatNotu,
    website_url: data.websiteUrl,
    google_maps_url: data.googleMapsUrl,
    instagram_url: data.instagramUrl,
    facebook_url: data.facebookUrl,
    bayi_segment: data.bayiSegment,
    kredi_limit: typeof data.krediLimit === 'number' ? data.krediLimit.toFixed(2) : undefined,
    mevcut_bakiye: typeof data.mevcutBakiye === 'number' ? data.mevcutBakiye.toFixed(2) : undefined,
    vade_gunu: data.vadeGunu,
    portal_enabled: typeof data.portalEnabled === 'boolean' ? (data.portalEnabled ? 1 : 0) : undefined,
    portal_status: data.portalStatus,
    public_veri_izni: typeof data.publicVeriIzni === 'boolean' ? (data.publicVeriIzni ? 1 : 0) : undefined,
    iskonto: typeof data.iskonto === 'number' ? data.iskonto.toFixed(2) : undefined,
    is_active: typeof data.isActive === 'boolean' ? (data.isActive ? 1 : 0) : undefined,
  };
}

function mapPatchInput(data: PatchBody): Partial<typeof musteriler.$inferInsert> {
  const payload: Partial<typeof musteriler.$inferInsert> = mapCrmTakip(data.crmTakip);
  if (data.tur !== undefined) payload.tur = data.tur;
  if (data.musteriDurumu !== undefined) payload.musteri_durumu = data.musteriDurumu;
  if (data.kod !== undefined) payload.kod = data.kod;
  if (data.ad !== undefined) payload.ad = data.ad;
  if (data.ilgiliKisi !== undefined) payload.ilgili_kisi = data.ilgiliKisi;
  if (data.telefon !== undefined) payload.telefon = data.telefon;
  if (data.email !== undefined) payload.email = data.email;
  if (data.adres !== undefined) payload.adres = data.adres;
  if (data.cariKodu !== undefined) payload.cari_kodu = data.cariKodu;
  if (data.sevkiyatNotu !== undefined) payload.sevkiyat_notu = data.sevkiyatNotu;
  if (data.websiteUrl !== undefined) payload.website_url = data.websiteUrl;
  if (data.googleMapsUrl !== undefined) payload.google_maps_url = data.googleMapsUrl;
  if (data.instagramUrl !== undefined) payload.instagram_url = data.instagramUrl;
  if (data.facebookUrl !== undefined) payload.facebook_url = data.facebookUrl;
  if (data.bayiSegment !== undefined) payload.bayi_segment = data.bayiSegment;
  if (data.krediLimit !== undefined) payload.kredi_limit = data.krediLimit.toFixed(2);
  if (data.mevcutBakiye !== undefined) payload.mevcut_bakiye = data.mevcutBakiye.toFixed(2);
  if (data.vadeGunu !== undefined) payload.vade_gunu = data.vadeGunu;
  if (data.portalEnabled !== undefined) payload.portal_enabled = data.portalEnabled ? 1 : 0;
  if (data.portalStatus !== undefined) payload.portal_status = data.portalStatus;
  if (data.publicVeriIzni !== undefined) payload.public_veri_izni = data.publicVeriIzni ? 1 : 0;
  if (data.iskonto !== undefined) payload.iskonto = data.iskonto.toFixed(2);
  if (data.isActive !== undefined) payload.is_active = data.isActive ? 1 : 0;
  return payload;
}

export async function repoList(query: ListQuery): Promise<ListResult> {
  const where = buildWhere(query);
  const orderColumn = query.sort === 'ad' ? musteriler.ad : musteriler.created_at;
  const orderDirection = query.order === 'asc' ? asc(orderColumn) : desc(orderColumn);

  const [items, countResult] = await Promise.all([
    db
      .select()
      .from(musteriler)
      .where(where)
      .orderBy(orderDirection)
      .limit(query.limit)
      .offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(musteriler).where(where),
  ]);

  return { items, total: Number(countResult[0]?.count ?? 0) };
}

export async function repoCrmOzet(ids: string[]) {
  type Row = RowDataPacket & {
    id: string;
    country: string | null;
    profile: string | null;
    commercialDetails: unknown;
    source: unknown;
    productRange: unknown;
    marketplaces: unknown;
    promatsInterest: 'unknown' | 'possible' | 'confirmed' | 'not_interested' | null;
    contactTitle: string | null;
    nextFollowup: Date | string | null;
  };
  if (!ids.length) return new Map();
  const [rows] = await pool.query<Row[]>(`
    SELECT m.id, COALESCE(i.country_label, i.country_code) country, p.buyer_type profile,
      p.commercial_details commercialDetails,
      (SELECT JSON_OBJECT(
          'Kaynak', JSON_EXTRACT(s.payload_json, '$.data.company."Kaynak"'),
          'scale', JSON_EXTRACT(s.payload_json, '$.data.company.scale'),
          'communication', JSON_EXTRACT(s.payload_json, '$.data.company.communication'),
          'importStatus', JSON_EXTRACT(s.payload_json, '$.data.company.importStatus'),
          'turkeySupply', JSON_EXTRACT(s.payload_json, '$.data.company.turkeySupply')
        ) FROM crm_source_items s
       WHERE s.customer_id=m.id AND s.kind='company' AND s.source_system='crm'
       ORDER BY s.created_at, s.id LIMIT 1) source,
      (SELECT JSON_OBJECT(
          'coverage', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Paspas kategori kapsamı"'), JSON_EXTRACT(s.payload_json, '$.data.company."Paspas kategori kapsamı"')),
          'sale', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Paspas satışı"'), JSON_EXTRACT(s.payload_json, '$.data.company."Paspas satışı"')),
          'groups', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."İlgili ürün grupları"'), JSON_EXTRACT(s.payload_json, '$.data.company."İlgili ürün grupları"')),
          'activity', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Ana faaliyet / ürün gamı"'), JSON_EXTRACT(s.payload_json, '$.data.company."Ana faaliyet / ürün gamı"'))
        ) FROM crm_source_items s
       WHERE s.customer_id=m.id AND s.kind='company'
       ORDER BY JSON_EXTRACT(s.payload_json, '$.values."Paspas kategori kapsamı"') IS NULL
          AND JSON_EXTRACT(s.payload_json, '$.data.company."Paspas kategori kapsamı"') IS NULL,
         s.created_at DESC, s.id LIMIT 1) productRange,
      (SELECT JSON_ARRAYAGG(JSON_OBJECT(
          'type', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Kanal türü"'), JSON_EXTRACT(s.payload_json, '$."Kanal türü"')),
          'status', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Doğrulama durumu"'), JSON_EXTRACT(s.payload_json, '$."Doğrulama durumu"')),
          'name', COALESCE(JSON_EXTRACT(s.payload_json, '$.values.Platform'), JSON_EXTRACT(s.payload_json, '$.Platform')),
          'url', COALESCE(JSON_EXTRACT(s.payload_json, '$.values."Mağaza/profil linki"'), JSON_EXTRACT(s.payload_json, '$."Mağaza/profil linki"'))
        )) FROM crm_source_items s
       WHERE s.customer_id=m.id AND s.kind='sales_channel') marketplaces,
      pi.interest_status promatsInterest,
      (SELECT c.title FROM crm_company_contacts c
       WHERE c.customer_id=m.id AND c.title IS NOT NULL
       AND (c.id=JSON_UNQUOTE(JSON_EXTRACT(p.commercial_details,'$.primaryContactId'))
          OR (p.commercial_details IS NULL OR JSON_EXTRACT(p.commercial_details,'$.primaryContactId') IS NULL)
          AND c.name=m.ilgili_kisi)
       ORDER BY c.created_at,c.id LIMIT 1) contactTitle,
      (SELECT MIN(a.due_at) FROM crm_activities a
       WHERE a.ref_type='musteri' AND a.ref_id=m.id AND a.type='task' AND a.done=0
         AND a.due_at IS NOT NULL) nextFollowup
    FROM musteriler m
    LEFT JOIN crm_company_identity i ON i.customer_id=m.id
    LEFT JOIN crm_company_profiles p ON p.customer_id=m.id
    LEFT JOIN crm_company_product_interest pi ON pi.customer_id=m.id AND pi.product_group='PROMATS'
    WHERE m.id IN (?)
  `, [ids]);
  const stringValue = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
  const importValue = (value: unknown) => {
    const normalized = stringValue(value)?.toLocaleLowerCase('tr');
    return normalized === 'evet' ? 'yes' : normalized === 'hayır' ? 'no' : null;
  };
  return new Map(rows.map(({ id, country, profile, commercialDetails, source, productRange, marketplaces, promatsInterest, contactTitle, nextFollowup }) => {
    let details: Record<string, unknown> = {};
    try { details = (typeof commercialDetails === 'string' ? JSON.parse(commercialDetails) : commercialDetails) as typeof details ?? {}; } catch {}
    let fields: Record<string, unknown> = {};
    try {
      const decoded = typeof source === 'string' ? JSON.parse(source) : source;
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) fields = decoded as Record<string, unknown>;
    } catch {}
    const communication = stringValue(fields.communication)?.toLocaleLowerCase('tr');
    const contactStatus = communication?.startsWith('karşılıklı görüşme') ? 'mutual'
      : communication?.startsWith('tek yönlü temas') ? 'one_way'
      : communication === 'temas yok' ? 'none' : null;
    return [id, {
      ...crmProductRange(Object.hasOwn(details, 'productRange') ? details.productRange : productRange),
      marketplaces: crmVerifiedMarketplaces(marketplaces),
      salesChannels: Array.isArray(details.salesChannels) ? details.salesChannels.filter((value): value is string => typeof value === 'string') : [],
      priority: typeof details.priority === 'number' ? details.priority : null,
      promatsInterest,
      country,
      profile: profile?.replace(/^P\d+\s*·\s*/i, '') ?? null,
      scale: stringValue(Object.hasOwn(details, 'scale') ? details.scale : fields.scale),
      source: stringValue(Object.hasOwn(details, 'source') ? details.source : fields.Kaynak),
      contactTitle,
      nextFollowup,
      contactStatus,
      worldImport: Object.hasOwn(details,'worldImport') ? (details.worldImport === 'yes' || details.worldImport === 'no' ? details.worldImport : null) : importValue(fields.importStatus),
      turkeyImport: Object.hasOwn(details,'turkeyImport') ? (details.turkeyImport === 'yes' || details.turkeyImport === 'no' ? details.turkeyImport : null) : importValue(fields.turkeySupply),
    }] as const;
  }));
}

export async function repoGetById(id: string): Promise<MusteriRow | null> {
  const rows = await db.select().from(musteriler).where(eq(musteriler.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function repoCreate(data: CreateBody): Promise<MusteriRow> {
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE`);
    const kod = data.kod?.trim() || await generateMusteriKod(data.tur, tx);
    const payload = mapCreateInput(data, kod);
    await tx.insert(musteriler).values(payload);
    if (data.tur === 'musteri' && data.crmUlke) {
      const label = new Intl.DisplayNames(['tr'], { type: 'region' }).of(data.crmUlke);
      await tx.execute(sql`INSERT INTO crm_company_identity(customer_id,country_code,country_label) VALUES (${payload.id},${data.crmUlke},${label ?? data.crmUlke})`);
    }
    if (data.tur === 'musteri' && data.crmKaynak) {
      await tx.execute(sql`INSERT INTO crm_company_profiles(customer_id,commercial_details) VALUES (${payload.id},${JSON.stringify({ source: data.crmKaynak })})`);
    }
    const [row] = await tx.select().from(musteriler).where(eq(musteriler.id, payload.id)).limit(1);
    if (!row) throw new Error('insert_failed');
    return row;
  });
}

export async function repoUpdate(id: string, patch: PatchBody): Promise<MusteriRow | null> {
  const payload = mapPatchInput(patch);
  await db.update(musteriler).set(payload).where(eq(musteriler.id, id));
  return repoGetById(id);
}

export async function repoDelete(id: string): Promise<void> {
  // FK dependency check — gerçek FK referansları: satis_siparisleri, sevk_emirleri, sevkiyat_kalemleri, satin_alma_siparisleri
  const deps = await db
    .select({ table_name: sql<string>`'satis_siparisleri'`, cnt: sql<number>`count(*)` })
    .from(sql`satis_siparisleri`)
    .where(sql`musteri_id = ${id}`)
    .unionAll(
      db.select({ table_name: sql<string>`'sevk_emirleri'`, cnt: sql<number>`count(*)` })
        .from(sql`sevk_emirleri`)
        .where(sql`musteri_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'sevkiyat_kalemleri'`, cnt: sql<number>`count(*)` })
        .from(sql`sevkiyat_kalemleri`)
        .where(sql`musteri_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'satin_alma_siparisleri'`, cnt: sql<number>`count(*)` })
        .from(sql`satin_alma_siparisleri`)
        .where(sql`tedarikci_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'crm_company_profiles'`, cnt: sql<number>`count(*)` })
        .from(sql`crm_company_profiles`)
        .where(sql`customer_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'crm_company_contacts'`, cnt: sql<number>`count(*)` })
        .from(sql`crm_company_contacts`)
        .where(sql`customer_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'crm_company_research'`, cnt: sql<number>`count(*)` })
        .from(sql`crm_company_research`)
        .where(sql`customer_id = ${id}`),
    )
    .unionAll(
      db.select({ table_name: sql<string>`'crm_company_product_interest'`, cnt: sql<number>`count(*)` })
        .from(sql`crm_company_product_interest`)
        .where(sql`customer_id = ${id}`),
    );

  const blocking = deps.filter((d) => Number(d.cnt) > 0);
  if (blocking.length > 0) {
    const labels: Record<string, string> = {
      satis_siparisleri: 'satış siparişi',
      sevk_emirleri: 'sevk emri',
      sevkiyat_kalemleri: 'sevkiyat kalemi',
      satin_alma_siparisleri: 'satın alma siparişi',
      crm_company_profiles: 'ihracat firma profili',
      crm_company_contacts: 'ihracat yetkilisi',
      crm_company_research: 'ihracat araştırması',
      crm_company_product_interest: 'ürün ilgisi',
    };
    const reasons = blocking.map((d) => `${Number(d.cnt)} ${labels[d.table_name] ?? d.table_name}`);
    throw Object.assign(new Error('musteri_bagimliligi_var'), { blocking: blocking.map((d) => d.table_name), reasons });
  }

  await db.delete(musteriler).where(eq(musteriler.id, id));
}
