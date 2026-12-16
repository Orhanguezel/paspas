import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { pool } from "@/db/client";
import { z } from "zod";
import {
  countryCode,
  domainOf,
  emailValue,
  hash,
  normalizeName,
  textValue,
  websiteUrl,
} from "./identity";
import { companies, snapshot, createJob, getJob, type Row } from "./repository";
import type { ImportCandidate, ImportContact, ImportRow, JobResult } from "./types";
export const MAX_FILE = 5 * 1024 * 1024,
  MAX_ROWS = 1000;
const MAX_DATA_COLUMNS = 250;
export const IMPORT_COLUMNS = {
  name: "Firma adı",
  country: "Ülke",
  contact: "İlgili kişi",
  title: "Görevi",
  email: "E-posta",
  phone: "Telefon",
  website: "Web sitesi",
  address: "Adres",
  source: "Kaynak",
  note: "Not",
  code: "Mevcut firma kodu",
};
const combinedContactHeaders = ["ilgili kişi / görev", "ilgili kişi / görevi"];
const companyContactLabels = new Set([
  "santral", "telefon", "şirket telefonu", "firma telefonu", "ofis telefonu", "genel telefon", "genel iletişim",
].map(normalizeName));

const headerAliases: Record<keyof typeof IMPORT_COLUMNS, string[]> = {
  name: [
    "firma",
    "firma adı",
    "mağaza adı",
    "şirket adı",
    "company",
    "company name",
    "name",
    "ünvan",
    "unvan",
  ],
  country: ["ülke", "country", "country code", "ülke kodu"],
  contact: ["ilgili kişi", "yetkili", "contact", "contact name", "person", ...combinedContactHeaders],
  title: ["görevi", "görev", "title", "position"],
  email: ["e-posta", "eposta", "e posta", "email", "e-mail"],
  phone: ["telefon", "phone", "telephone", "tel"],
  website: ["web sitesi", "web", "website", "url"],
  address: ["adres", "address"],
  source: ["kaynak", "source", "source url"],
  note: ["not", "notes", "note", "açıklama"],
  code: ["mevcut firma kodu", "firma kodu", "firma id", "kod", "code"],
};
export function checkZipSize(b: Buffer) {
  if (b.readUInt16LE(0) !== 0x4b50) return;
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error("Excel ZIP dizini okunamadı.");
  const count = b.readUInt16LE(end + 10),
    offset = b.readUInt32LE(end + 16);
  if (count === 65535 || count > 1000 || offset >= b.length)
    throw Error("Excel dosyası çok karmaşık.");
  let pos = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > b.length || b.readUInt32LE(pos) !== 0x02014b50)
      throw Error("Geçersiz Excel ZIP dizini.");
    total += b.readUInt32LE(pos + 24);
    if (total > 30 * 1024 * 1024)
      throw Error("Açılmış Excel boyutu sınırı aşıldı.");
    pos +=
      46 +
      b.readUInt16LE(pos + 28) +
      b.readUInt16LE(pos + 30) +
      b.readUInt16LE(pos + 32);
  }
}
export const importMappingOptions = z.object({
  mapping: z.record(z.string().max(255)).optional(),
  sheet: z.string().max(255).optional(),
  headerRow: z.number().int().min(1).max(50).optional(),
  sourceLabel: z.string().trim().max(255).optional(),
});
type ImportOptions = z.infer<typeof importMappingOptions>;

export function isCombinedContact(value: string, header?: string) {
  if (!value) return false;
  if (/[;|\r\n]|<[^>]+>/.test(value)) return true;
  const headerName = normalizeName((header ?? "").replace(/\s+\[[A-Z]+\]$/, ""));
  return combinedContactHeaders.some(alias => normalizeName(alias) === headerName);
}

function contactPerson(line: string): ImportContact | null {
  const [first, ...fields] = line.split("|").map((part) => part.trim());
  const namedEmail = /^(.+?)\s*<([^<>]+)>$/.exec(first);
  const name = (namedEmail?.[1] ?? first).trim();
  if ((!namedEmail && !fields.some(Boolean)) || name.length > 255 ||
      !/^[\p{L}][\p{L}\p{M} .’'-]*$/u.test(name) ||
      /\s(?:ve|ile|and)\s/iu.test(name) || companyContactLabels.has(normalizeName(name))) return null;
  const person: ImportContact = { name };
  if (namedEmail) fields.unshift(namedEmail[2]);
  for (const field of fields.filter(Boolean)) {
    const email = emailValue(field);
    const note = /^not\s*:\s*(.+)$/i.exec(field)?.[1];
    const phone = field.replace(/^(?:telefon|cep)\s*:\s*/iu, "");
    const isPhone = /^\+?[\d ()-]+$/.test(phone) && /^\d{7,15}$/.test(phone.replace(/\D/g, ""));
    const title = field.replace(/^(?:görev(?:i)?|unvan(?:ı)?)\s*:\s*/iu, "").trim();
    if (email && email.length <= 255 && !person.email) person.email = email;
    else if (isPhone && phone.length <= 32 && !person.phone) person.phone = phone;
    else if (note && note.length <= 5000 && !person.note) person.note = note;
    else if (!email && !isPhone && !note && title && !/[:@<>\d]/.test(title) && title.length <= 160 && !person.title) person.title = title;
    else return null;
  }
  return person;
}

function reviewContacts(value: string, header: string): ImportRow["contactReview"] {
  if (!isCombinedContact(value, header)) return undefined;
  const lines = [...new Set(value.split(/[;\r\n]+/).map((line) => line.trim()).filter(Boolean))];
  const unresolved: string[] = [];
  const grouped = new Map<string, { person: ImportContact; line: string }[]>();
  for (const line of lines) {
    const person = contactPerson(line);
    if (!person) {
      unresolved.push(line);
      continue;
    }
    const name = normalizeName(person.name);
    const group = grouped.get(name) ?? [];
    group.push({ person, line });
    grouped.set(name, group);
  }
  const people: ImportContact[] = [];
  for (const group of grouped.values()) {
    if (new Set(group.map(({ person }) => hash([person.title, person.email, person.phone, person.note]))).size === 1)
      people.push(group[0].person);
    else unresolved.push(...group.map(({ line }) => line));
  }
  return { people, unresolved };
}

export function readImport(
  buffer: Buffer,
  fileName: string,
  options: ImportOptions = {},
) {
  if (!buffer.length || buffer.length > MAX_FILE)
    throw Error("Dosya en fazla 5 MB olabilir.");
  if (!/\.(xlsx|xls|csv)$/i.test(fileName))
    throw Error("XLSX, XLS veya CSV dosyası seçin.");
  if (buffer.length >= 4) checkZipSize(buffer);
  const maxSheetRows = MAX_ROWS + (options.headerRow ?? 1) + 1;
  let utf8Csv: string | null = null;
  if (/\.csv$/i.test(fileName)) {
    try { utf8Csv = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
    catch { /* Leave legacy encodings to the workbook reader. */ }
  }
  const wb = XLSX.read(utf8Csv ?? buffer, {
    type: utf8Csv === null ? "buffer" : "string",
    cellFormula: true,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
    sheetRows: maxSheetRows,
    sheets: options.sheet ?? 0,
  });
  const name = options.sheet ?? wb.SheetNames[0];
  const sheet = wb.Sheets[name];
  if (!sheet) throw Error("Çalışma sayfası bulunamadı.");
  const range = XLSX.utils.decode_range(
    sheet["!fullref"] ?? sheet["!ref"] ?? "A1",
  );
  const headerIndex = options.headerRow === undefined ? range.s.r : options.headerRow - 1;
  if (range.e.r - headerIndex > MAX_ROWS)
    throw Error("Bir aktarım en fazla 1000 veri satırı içerebilir.");
  const populatedColumns = new Set<number>();
  const data = new Map<number, Map<number, string>>();
  const formulaRows = new Set<number>();
  for (const [address, cell] of Object.entries(sheet)) {
    if (!/^[A-Z]+[1-9][0-9]*$/.test(address)) continue;
    const { r: row, c: column } = XLSX.utils.decode_cell(address);
    const value = textValue(XLSX.utils.format_cell(cell));
    if (row < headerIndex || (!value && !cell.f)) continue;
    populatedColumns.add(column);
    if (cell.f) formulaRows.add(row);
    const cells = data.get(row) ?? new Map<number, string>();
    cells.set(column, value);
    data.set(row, cells);
  }
  if (populatedColumns.size > MAX_DATA_COLUMNS) {
    throw Error(`${name} sayfasında ${populatedColumns.size} dolu sütun var. Önizleme sınırı ${MAX_DATA_COLUMNS} dolu sütun. İşlenecek sütunları ayrı bir sayfaya kopyalayın.`);
  }
  const columns = [...populatedColumns].sort((a, b) => a - b);
  const originalHeaders = columns.map((column) => data.get(headerIndex)?.get(column) ?? "");
  if (!originalHeaders.some(Boolean)) throw Error("Bu başlık satırı boş. Dosyadaki başlık satırını seçin.");
  const headers = originalHeaders.map((header, i) => header && originalHeaders.indexOf(header) === originalHeaders.lastIndexOf(header)
    ? header : `${header || "Başlıksız"} [${XLSX.utils.encode_col(columns[i])}]`);
  const samples = Object.fromEntries(columns.map((column, i) => [headers[i], [...data].sort(([a],[b]) => a-b)
    .flatMap(([row, cells]) => row > headerIndex && cells.get(column) ? [cells.get(column)!.slice(0, 180)] : []).slice(0,3)]));
  const mapping = Object.fromEntries(Object.keys(IMPORT_COLUMNS).map((field) => {
    const header = originalHeaders.findIndex((value) => headerAliases[field as keyof typeof IMPORT_COLUMNS]
      .some((alias) => normalizeName(alias) === normalizeName(value)));
    return [field, options.mapping?.[field] ?? (header >= 0 ? headers[header] : "")];
  }));
  function suggestFromSamples(field: string, check: (value: string) => boolean) {
    if (mapping[field] || options.mapping?.[field] != null) return;
    const used = new Set(Object.values(mapping).filter(Boolean));
    const possible = headers.filter((header) => !used.has(header) && samples[header].length >= 2 && samples[header].every(check));
    if (possible.length === 1) mapping[field] = possible[0];
  }
  suggestFromSamples("email", (value) => Boolean(emailValue(value)));
  suggestFromSamples("website", (value) => /^https?:\/\//i.test(value) && Boolean(websiteUrl(value)));
  suggestFromSamples("country", (value) => /^[A-Za-z]{2}$/.test(value) && Boolean(countryCode(value)));
  if (
    Object.values(mapping)
      .filter(Boolean)
      .some((h) => !headers.includes(h))
  )
    throw Error("Eşlenen sütun dosyada yok.");
  const rows: ImportRow[] = [];
  const mappedColumns = Object.entries(mapping).map(([key, header]) =>
    [key, header ? columns[headers.indexOf(header)] : undefined] as const);
  for (const [i, cells] of [...data].sort(([a], [b]) => a - b)) {
    if (i <= headerIndex) continue;
    const values = Object.fromEntries(
      mappedColumns.map(([key, column]) => [key, column === undefined ? "" : cells.get(column) ?? ""]),
    );
    const errors: string[] = [],
      warnings: string[] = [];
    const contactReview = reviewContacts(values.contact, mapping.contact);
    if (formulaRows.has(i)) errors.push("Formüllü hücreyi sabit değerle değiştirin.");
    if (!values.name || values.name.length > 255 || values.name.startsWith("="))
      errors.push("Firma adı 1–255 karakter olmalı.");
    if (values.email && !emailValue(values.email))
      errors.push("E-posta biçimi geçersiz.");
    if (values.website && !websiteUrl(values.website))
      errors.push("Web adresi geçersiz.");
    if (values.phone.length > 32)
      errors.push("Telefon en fazla 32 karakter olabilir.");
    if (
      values.address.length > 500 ||
      (!contactReview && values.contact.length > 255) ||
      values.title.length > 160 ||
      values.note.length > 5000 ||
      values.source.length > 1000
    )
      errors.push("Alan uzunluğu sınırı aşıldı.");
    if (values.country && !countryCode(values.country))
      errors.push("Ülke tanınmadı; iki harfli ülke kodunu kullanın.");
    if (!values.country)
      warnings.push("Ülke eksik; kimlik doğrulaması bekleyecek.");
    if (contactReview?.unresolved.length)
      warnings.push("Ayrıştırılamayan kişi bilgileri özgün dosyada duruyor.");
    rows.push({
      row: i + 1,
      sheet: name,
      values,
      errors,
      warnings,
      targetId: null,
      targetRevision: null,
      action: errors.length ? "invalid" : "create",
      ...(contactReview ? { contactReview } : {}),
    });
  }
  if (!rows.length) throw Error("Aktarılacak veri satırı yok.");
  return { rows, headers, mapping, sheets: wb.SheetNames, samples, headerRow: headerIndex + 1, sheet: name };
}
function matchesImport(row: ImportRow, c: Row) {
  const values = row.values;
  const name = normalizeName(values.name);
  const domain = domainOf(values.website);
  return [
    ...(values.code && c.kod === values.code ? ["Firma kodu aynı"] : []),
    ...(normalizeName(c.ad) === name || normalizeName(c.legal_name ?? "") === name ? ["Ad benzer"] : []),
    ...(domain && c.domain === domain ? ["Alan adı aynı"] : []),
  ];
}

const currentImportFields = {
  country_code: "country_code", country_label: "country_label", legal_name: "legal_name", domain: "domain",
  email: "email", telefon: "telefon", website_url: "website_url", adres: "adres", ilgili_kisi: "ilgili_kisi",
} as const;

async function buildImport(buffer: Buffer, fileName: string, options: ImportOptions) {
  const parsed = readImport(buffer, fileName, options);
  const existing = await companies("", false, undefined, true);
  const seen = new Map<string, number>();
  const revisions = new Map<string, string>();
  async function revision(key: string) {
    if (!revisions.has(key)) revisions.set(key, (await snapshot(key)).revision);
    return revisions.get(key)!;
  }
  async function candidate(row: ImportRow, company: Row): Promise<ImportCandidate> {
    return {
      id: company.id, code: company.kod, name: company.ad, country: company.country_code, domain: company.domain,
      revision: await revision(company.id), matches: matchesImport(row, company),
      current: Object.fromEntries(Object.entries(currentImportFields).map(([field, column]) => [field, company[column] ?? null])),
    };
  }
  for (const row of parsed.rows) {
    if (row.errors.length) continue;
    const v = row.values,
      name = normalizeName(v.name),
      country = countryCode(v.country),
      domain = domainOf(v.website);
    const key = hash([name, country]);
    if (seen.has(key)) {
      row.duplicateOf = seen.get(key);
      const root = parsed.rows.find((r) => r.row === row.duplicateOf)!;
      row.action = ["invalid", "conflict"].includes(root.action)
        ? root.action
        : "existing";
      if (
        domain &&
        domainOf(root.values.website) &&
        domain !== domainOf(root.values.website)
      ) {
        row.action = "conflict";
        row.warnings.push("Aynı adlı satırlarda web alanları farklı.");
      }
      if (root.errors.length) row.errors.push("İlk firma satırı hatalı.");
      row.warnings.push(
        "Aynı dosyadaki firma satırına bağlanacak; yeni firma açılmayacak.",
      );
      continue;
    }
    seen.set(key, row.row);
    const matches = existing.filter((company) => matchesImport(row, company).length > 0);
    const certain = matches.filter(
      (c) =>
        (v.code &&
          c.kod === v.code &&
          normalizeName(c.ad) === name &&
          (!country || !c.country_code || c.country_code === country)) ||
        (country && c.country_code === country && normalizeName(c.ad) === name),
    );
    const contradictory = certain.length === 1 && (Boolean(domain && certain[0].domain && domain !== certain[0].domain)
      || Boolean(v.code && certain[0].kod !== v.code)
      || matches.some((item) => item.id !== certain[0].id && (item.kod === v.code || Boolean(domain && item.domain === domain))));
    if (matches.length && (certain.length !== 1 || contradictory)) {
      row.action = "conflict";
      row.candidates = await Promise.all(matches.slice(0, 20).map((company) => candidate(row, company)));
      row.warnings.push(
        "Benzer/mevcut firma var; kimlik eşlemesi inceleme gerektiriyor.",
      );
      continue;
    }
    if (certain.length === 1) {
      row.targetId = certain[0].id;
      row.action = "existing";
      row.targetRevision = await revision(certain[0].id);
    } else if (v.code) {
      row.action = "invalid";
      row.errors.push(
        "Mevcut firma kodu bulunamadı. Yeni firmada kodu boş bırakın.",
      );
    }
  }
  const result: JobResult = {
    rows: parsed.rows, headers: parsed.headers, mapping: parsed.mapping, samples: parsed.samples,
    headerRow: parsed.headerRow, sheet: parsed.sheet, summary: summarizeImport(parsed.rows),
  };
  return { result, input: { fileName, sha256: createHash("sha256").update(buffer).digest("hex"),
    sheets: parsed.sheets, sourceLabel: options.sourceLabel || undefined, originalStored: true } };
}

function summarizeImport(rows: ImportRow[]) {
  return {
    rows: rows.length, create: rows.filter((row) => row.action === "create").length,
    existing: rows.filter((row) => row.action === "existing").length,
    conflict: rows.filter((row) => row.action === "conflict").length,
    invalid: rows.filter((row) => row.action === "invalid").length,
    skipped: rows.filter((row) => row.action === "skipped").length,
  };
}

export async function previewImport(actor: string, buffer: Buffer, fileName: string, options: ImportOptions = {}, mcpConnectionId?: string) {
  const safeName = fileName.slice(0, 255);
  const built = await buildImport(buffer, safeName, options);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const input = mcpConnectionId ? { ...built.input, mcpConnectionId } : built.input;
    const job = await createJob(actor, "import", safeName, input, built.result, conn);
    await conn.execute("INSERT INTO crm_import_files(job_id,filename,bytes) VALUES(?,?,?)", [job.id, safeName, buffer]);
    await conn.commit();
    return job;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}

export async function readImportSource(id: string, actor: string) {
  const [[file]] = await pool.execute<Row[]>(`SELECT f.filename, f.bytes FROM crm_import_files f
    JOIN crm_research_jobs j ON j.id=f.job_id WHERE j.id=? AND j.actor_id=? AND j.kind='import'`, [id, actor]);
  if (!file) throw Error("Özgün dosya bulunamadı veya bu kullanıcıya ait değil.");
  return { filename: String(file.filename), bytes: file.bytes as Buffer };
}

export async function remapImport(id: string, actor: string, revision: string, options: ImportOptions) {
  const file = await readImportSource(id, actor);
  const job = await getJob(id, actor);
  if (job.kind !== "import" || job.status !== "review" || job.revision !== revision) throw Error("Liste değişti. Güncel listeyi açın.");
  const { result, input } = await buildImport(file.bytes, file.filename, options);
  const savedInput = job.input.mcpConnectionId ? { ...input, mcpConnectionId: job.input.mcpConnectionId } : input;
  const [changed] = await pool.execute<import("mysql2").ResultSetHeader>(`UPDATE crm_research_jobs
    SET result_json=?, input_json=?, revision=? WHERE id=? AND actor_id=? AND status='review' AND revision=?`,
    [JSON.stringify(result), JSON.stringify(savedInput), hash(result), id, actor, revision]);
  if (!changed.affectedRows) throw Error("Liste değişti. Güncel listeyi açın.");
  return getJob(id, actor);
}

export const resolveImportSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("same"), customerId: z.string().uuid(), fields: z.array(z.enum([
    "country_code","country_label","legal_name","domain","email","telefon","website_url","adres","ilgili_kisi","contact",
  ])).max(10) }),
  z.object({ type: z.literal("different"), reason: z.string().trim().min(5).max(1000) }),
  z.object({ type: z.literal("skip") }),
]);

export function distinguishImport(row: ImportRow, matches: Array<{ code: string; country: string | null; domain: string | null }>) {
  const country = countryCode(row.values.country);
  const domain = domainOf(row.values.website);
  return !row.values.code && Boolean(country && domain) && matches.every((match) =>
    match.domain !== domain && (match.country ? match.country !== country : Boolean(match.domain)));
}

export async function resolveImport(id: string, actor: string, revision: string, rowNumber: number, decision: z.infer<typeof resolveImportSchema>) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const job = await getJob(id, actor, conn, true);
    if (job.status !== "review" || job.kind !== "import" || job.revision !== revision || !job.result?.rows) {
      throw Error("Liste değişti. Güncel listeyi açın.");
    }
    const result = job.result;
    const rows = result.rows!;
    const row = rows.find((item) => item.row === rowNumber);
    if (!row || (row.action !== "conflict" && !row.choice)) throw Error("Bu satırda açık kimlik kararı yok.");
    if (decision.type === "same") {
      const match = row.candidates?.find((item) => item.id === decision.customerId);
      if (!match) throw Error("Önizlemede gösterilen bir firma seçin.");
      if ((await snapshot(match.id, conn, true)).revision !== match.revision) throw Error("Firma değişti. Sütun önizlemesini yenileyin.");
      row.action = "existing";
      row.targetId = match.id;
      row.targetRevision = match.revision;
      row.choice = { type: decision.type, fields: [...new Set(decision.fields)] };
    } else if (decision.type === "different") {
      if (!distinguishImport(row, row.candidates ?? []) || row.duplicateOf) {
        throw Error("Ayrı aday için farklı bir ülke ve firma alan adı doğrulanmalı. Firma kodu önce çözülmeli.");
      }
      row.action = "create";
      row.targetId = null;
      row.targetRevision = null;
      row.choice = { type: decision.type, reason: decision.reason };
    } else {
      row.action = "skipped";
      row.targetId = null;
      row.targetRevision = null;
      row.choice = { type: decision.type };
    }
    result.summary = summarizeImport(rows);
    await conn.execute("UPDATE crm_research_jobs SET result_json=?,revision=? WHERE id=?", [JSON.stringify(result), hash(result), id]);
    await conn.commit();
    return getJob(id, actor, conn);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}

export function importTemplate() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([Object.values(IMPORT_COLUMNS)]),
    "Adaylar",
  );
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
