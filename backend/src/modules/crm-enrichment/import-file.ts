import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import {
  countryCode,
  domainOf,
  emailValue,
  hash,
  normalizeName,
  textValue,
  websiteUrl,
} from "./identity";
import { companies, snapshot, createJob } from "./repository";
import type { ImportRow, JobResult } from "./types";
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
  contact: ["ilgili kişi", "yetkili", "contact", "contact name", "person"],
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
export function readImport(
  buffer: Buffer,
  fileName: string,
  options: { mapping?: Record<string, string>; sheet?: string } = {},
) {
  if (!buffer.length || buffer.length > MAX_FILE)
    throw Error("Dosya en fazla 5 MB olabilir.");
  if (!/\.(xlsx|xls|csv)$/i.test(fileName))
    throw Error("XLSX, XLS veya CSV dosyası seçin.");
  if (buffer.length >= 4) checkZipSize(buffer);
  const wb = XLSX.read(buffer, {
    type: "buffer",
    cellFormula: true,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
    sheetRows: MAX_ROWS + 2,
    sheets: options.sheet ?? 0,
  });
  const name = options.sheet ?? wb.SheetNames[0];
  const sheet = wb.Sheets[name];
  if (!sheet) throw Error("Çalışma sayfası bulunamadı.");
  const range = XLSX.utils.decode_range(
    sheet["!fullref"] ?? sheet["!ref"] ?? "A1",
  );
  if (range.e.r > MAX_ROWS)
    throw Error("Bir aktarım en fazla 1000 veri satırı içerebilir.");
  const populatedColumns = new Set<number>();
  const data = new Map<number, Map<number, string>>();
  const formulaRows = new Set<number>();
  for (const [address, cell] of Object.entries(sheet)) {
    if (!/^[A-Z]+[1-9][0-9]*$/.test(address)) continue;
    const { r: row, c: column } = XLSX.utils.decode_cell(address);
    const value = textValue(XLSX.utils.format_cell(cell));
    if (!value && !cell.f) continue;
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
  const headers = columns.map(column => data.get(range.s.r)?.get(column) ?? "");
  if (!headers.some(Boolean) || headers.some((h, i) => h && headers.indexOf(h) !== i))
    throw Error("Başlık satırı boş veya aynı adlı sütunlar var.");
  const mapping = Object.fromEntries(
    Object.entries(IMPORT_COLUMNS).map(([key]) => [
      key,
      options.mapping?.[key] ??
        headers.find((h) =>
          headerAliases[key as keyof typeof IMPORT_COLUMNS].some(
            (alias) => normalizeName(alias) === normalizeName(h),
          ),
        ) ??
        "",
    ]),
  );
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
    if (i === range.s.r) continue;
    const values = Object.fromEntries(
      mappedColumns.map(([key, column]) => [key, column === undefined ? "" : cells.get(column) ?? ""]),
    );
    const errors: string[] = [],
      warnings: string[] = [];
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
      values.contact.length > 255 ||
      values.title.length > 160 ||
      values.note.length > 5000 ||
      values.source.length > 1000
    )
      errors.push("Alan uzunluğu sınırı aşıldı.");
    if (values.country && !countryCode(values.country))
      errors.push("Ülke tanınmadı; iki harfli ülke kodunu kullanın.");
    if (!values.country)
      warnings.push("Ülke eksik; kimlik doğrulaması bekleyecek.");
    rows.push({
      row: i + 1,
      sheet: name,
      values,
      errors,
      warnings,
      targetId: null,
      targetRevision: null,
      action: errors.length ? "invalid" : "create",
    });
  }
  if (!rows.length) throw Error("Aktarılacak veri satırı yok.");
  return { rows, headers, mapping, sheets: wb.SheetNames };
}
export async function previewImport(
  actor: string,
  buffer: Buffer,
  fileName: string,
  options: { mapping?: Record<string, string>; sheet?: string } = {},
) {
  const parsed = readImport(buffer, fileName, options);
  const existing = await companies("", false, undefined, true);
  const seen = new Map<string, number>();
  const snapshots = new Map<string, string>();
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
    const matches = existing.filter(
      (c) =>
        (v.code && c.kod === v.code) ||
        normalizeName(c.ad) === name ||
        (domain && c.domain === domain && c.country_code === country),
    );
    const certain = matches.filter(
      (c) =>
        (v.code &&
          c.kod === v.code &&
          normalizeName(c.ad) === name &&
          (!country || !c.country_code || c.country_code === country)) ||
        (country && c.country_code === country && normalizeName(c.ad) === name),
    );
    if (matches.length && !(certain.length === 1)) {
      row.action = "conflict";
      row.warnings.push(
        "Benzer/mevcut firma var; kimlik eşlemesi inceleme gerektiriyor.",
      );
      continue;
    }
    if (certain.length === 1) {
      row.targetId = certain[0].id;
      row.action = "existing";
      if (!snapshots.has(row.targetId!))
        snapshots.set(row.targetId!, (await snapshot(row.targetId!)).revision);
      row.targetRevision = snapshots.get(row.targetId!)!;
    } else if (v.code) {
      row.action = "invalid";
      row.errors.push(
        "Mevcut firma kodu bulunamadı. Yeni firmada kodu boş bırakın.",
      );
    }
  }
  const summary = {
    rows: parsed.rows.length,
    create: parsed.rows.filter((r) => r.action === "create").length,
    existing: parsed.rows.filter((r) => r.action === "existing").length,
    conflict: parsed.rows.filter((r) => r.action === "conflict").length,
    invalid: parsed.rows.filter((r) => r.action === "invalid").length,
  };
  const result: JobResult = {
    rows: parsed.rows,
    headers: parsed.headers,
    mapping: parsed.mapping,
    summary,
  };
  return createJob(
    actor,
    "import",
    fileName.slice(0, 255),
    {
      fileName,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      sheets: parsed.sheets,
    },
    result,
  );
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
