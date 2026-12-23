import { describe, it, expect } from "bun:test";
import * as XLSX from "xlsx";
import { countryCode, normalizeName, websiteUrl } from "../identity";
import { importMappingOptions, readImport, checkZipSize } from "../import-file";
import { downloadPublic, isPublicAddress } from "../safe-download";
import { valueOnPage } from "../web-research";
const book = (rows: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Adaylar");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
};
describe("CRM source and spreadsheet boundaries", () => {
  it("normalizes source country variants and punctuation, retaining unknown countries for review", () => {
    expect(["DE", "DEU", "GERMANY", "Almanya"].map(countryCode)).toEqual([
      "DE",
      "DE",
      "DE",
      "DE",
    ]);
    expect(countryCode("Erbil / Irak")).toBe("IQ");
    expect(["Birleşik Krallık", "Lüksemburg", "Guatemala", "Honduras"].map(countryCode)).toEqual(["GB", "LU", "GT", "HN"]);
    expect(countryCode("İtalya")).toBe("IT");
    expect(countryCode("bilinmiyor")).toBeNull();
    expect(normalizeName("Bottari S.p.A.")).toBe(normalizeName("BOTTARI SPA"));
    expect(websiteUrl("www.hromtech.com")).toBe("https://www.hromtech.com/");
    expect(websiteUrl("javascript:alert(1)")).toBeNull();
  });
  it("parses real XLSX and custom mappings without losing text phone prefixes or leading zeros", () => {
    const r = readImport(
      book([
        ["Şirket", "Yer", "İrtibat"],
        ["Test Co", "DEU", "+49 001234567"],
      ]),
      "test.xlsx",
      { mapping: { name: "Şirket", country: "Yer", phone: "İrtibat" } },
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].values.phone).toBe("+49 001234567");
    expect(r.rows[0].errors).toEqual([]);
  });
  it("reserves mapped columns before guessing country codes from samples", () => {
    const file = book([
      ["Mağaza adı", "Pazar"],
      ["IT", "DE"],
      ["TR", "FR"],
    ]);
    const preview = readImport(file, "test.xlsx");
    expect(preview.mapping.name).toBe("Mağaza adı");
    expect(preview.mapping.country).toBe("Pazar");
    expect(preview.rows.map((row) => row.values.country)).toEqual(["DE", "FR"]);

    const manual = readImport(file, "test.xlsx", { mapping: { note: "Pazar" } });
    expect(manual.mapping.country).toBe("");
    expect(manual.mapping.note).toBe("Pazar");

    const namesOnly = readImport(book([["Mağaza adı"], ["IT"], ["TR"]]), "test.xlsx");
    expect(namesOnly.mapping.country).toBe("");
  });
  it("reads wide and sparse books without counting formatted blank columns", () => {
    const wideHeader = ["Mağaza adı", ...Array.from({ length: 59 }, (_, i) => `Ek alan ${i + 1}`), "Ülke"];
    const wideRow = ["Örnek Mağaza", ...Array<string>(59).fill(""), "Romanya"];
    const wide = readImport(book([wideHeader, wideRow]), "genis.xlsx");
    expect(wide.headers).toHaveLength(61);
    expect(wide.mapping.name).toBe("Mağaza adı");
    expect(wide.rows[0].values.name).toBe("Örnek Mağaza");
    expect(wide.rows[0].values.country).toBe("Romanya");

    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["Mağaza adı"], ["Örnek Mağaza"]]);
    sheet["!ref"] = "A1:XFD2";
    sheet.XFD1 = { t: "z", z: "0.00" };
    XLSX.utils.book_append_sheet(wb, sheet, "Firmalar");
    const sparse = readImport(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), "seyrek.xlsx");
    expect(sparse.headers).toEqual(["Mağaza adı"]);
    expect(sparse.rows).toHaveLength(1);
  });
  it("previews distinct people, preserving ambiguous entries in the original contact cell", () => {
    const contact = "Örnek Kaya | Satış | +90 555 123 4567 | Not: Fuar görüşmesi\nDeneme Eren <deneme@example.invalid>;Kontrol 555";
    const [row] = readImport(book([["Firma adı", "Ülke", "İlgili kişi"], ["Örnek Firma", "TR", contact]]), "test.xlsx").rows;
    expect(row.errors).toEqual([]);
    expect(row.values.contact).toBe(contact);
    expect(row.contactReview).toEqual({
      people: [
        { name: "Örnek Kaya", title: "Satış", phone: "+90 555 123 4567", note: "Fuar görüşmesi" },
        { name: "Deneme Eren", email: "deneme@example.invalid" },
      ],
      unresolved: ["Kontrol 555"],
    });
  });
  it("maps the combined person/title header and keeps a company phone out of personal records", () => {
    const contact = "Örnek Kaya | Görev: Satın Alma | Telefon: +90 555 123 4567 | Not: Fuar görüşmesi";
    const generalPhone = "+90 212 555 0100";
    const preview = readImport(book([
      ["Firma adı", "Ülke", "İlgili kişi / görev", "Telefon"],
      ["Kurgusal Birinci", "TR", contact, generalPhone],
      ["Kurgusal Santral", "TR", generalPhone, ""],
    ]), "kurgusal.xlsx");
    expect(preview.mapping.contact).toBe("İlgili kişi / görev");
    expect(preview.rows[0].values.contact).toBe(contact);
    expect(preview.rows[0].values.phone).toBe(generalPhone);
    expect(preview.rows[0].contactReview).toEqual({
      people: [{ name: "Örnek Kaya", title: "Satın Alma", phone: "+90 555 123 4567", note: "Fuar görüşmesi" }],
      unresolved: [],
    });
    expect(preview.rows[1].values.contact).toBe(generalPhone);
    expect(preview.rows[1].contactReview).toEqual({ people: [], unresolved: [generalPhone] });
  });

  it("retains unlabeled multi-person text and generic channel labels for review", () => {
    const cases = [
      "Örnek Kaya ve Deneme Eren | Satış",
      "Santral | +90 212 555 0100",
      "Şirket telefonu | +90 212 555 0100",
    ];
    const [row] = readImport(book([
      ["Firma adı", "Ülke", "İlgili kişi"],
      ["Kurgusal Firma", "TR", "Örnek Kaya | Satış;Deneme Eren <deneme@example.invalid>;" + cases.join(";")],
    ]), "kurgusal.xlsx").rows;
    expect(row.contactReview).toEqual({
      people: [{ name: "Örnek Kaya", title: "Satış" }, { name: "Deneme Eren", email: "deneme@example.invalid" }],
      unresolved: cases,
    });
  });
  it("leaves contradictory e-mail addresses for the same person to be reviewed", () => {
    const [row] = readImport(book([
      ["Firma adı", "Ülke", "İlgili kişi"],
      ["Örnek Firma", "TR", "Örnek Kaya <ilk@example.invalid>;Örnek Kaya <ikinci@example.invalid>"],
    ]), "test.xlsx").rows;
    expect(row.contactReview?.people).toEqual([]);
    expect(row.contactReview?.unresolved).toHaveLength(2);
  });
  it("returns headers and invalid rows when name mapping is missing, allowing correction", () => {
    const r = readImport(book([["Mystery"], ["One"]]), "test.xlsx");
    expect(r.headers).toEqual(["Mystery"]);
    expect(r.rows[0].errors.length).toBeGreaterThan(0);
  });
  it("keeps manual mappings distinct when a literal title resembles a generated column label", () => {
    const file = book([["Firma", "Firma", "Firma [A]"], ["Bir", "İki", "Üç"]]);
    const preview = readImport(file, "test.xlsx", { mapping: { name: "Firma [A]" } });
    expect(preview.samples["Firma [A]"]).toEqual(["Üç"]);
    expect(preview.rows[0].values.name).toBe("Üç");
  });
  it("cdfc8ec0 keeps long XLSX labels selectable through the remap API", () => {
    const title = "A".repeat(255);
    const literal = "A".repeat(251) + " [A]";
    const file = book([[title, title, literal, title + "B"], ["Bir", "İki", "Üç", "Dört"]]);
    const { headers } = readImport(file, "test.xlsx");
    expect(headers[2]).toBe(literal);
    expect(new Set(headers).size).toBe(4);
    expect(headers.every((header) => header.length <= 255)).toBe(true);
    const options = importMappingOptions.parse({
      mapping: { name: headers[0], note: headers[1], address: headers[3] },
    });
    const [row] = readImport(file, "test.xlsx", options).rows;
    expect(row.values).toMatchObject({ name: "Bir", note: "İki", address: "Dört" });
  });
  it("reads legacy XLS and CSV with the same mapping contract", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Company", "Country"],
        ["Test", "Germany"],
      ]),
      "Sheet",
    );
    const r = readImport(
      XLSX.write(wb, { type: "buffer", bookType: "xls" }),
      "test.xls",
    );
    expect(r.rows[0].values.country).toBe("Germany");
    const csv = readImport(
      Buffer.from("Firma adı,Ülke,Telefon\nCSV Firm,TR,+90 2121234567\n"),
      "file.csv",
    );
    expect(csv.rows[0].values.phone).toBe("+90 2121234567");
  });
  it("rejects formulas, bad emails, oversized archives and excess rows", () => {
    const wb = XLSX.utils.book_new(),
      ws = XLSX.utils.aoa_to_sheet([
        ["Company", "Email"],
        ["Test", "bad"],
      ]);
    ws.A2 = { t: "s", f: 'HYPERLINK("https://example.invalid")', v: "Test" };
    XLSX.utils.book_append_sheet(wb, ws, "Sheet");
    const r = readImport(
      XLSX.write(wb, { type: "buffer", bookType: "xlsx" }),
      "bad.xlsx",
    );
    expect(r.rows[0].errors.some((e) => e.includes("Formüllü"))).toBe(true);
    expect(r.rows[0].errors.some((e) => e.includes("E-posta"))).toBe(true);
    expect(() =>
      readImport(
        book([["Company"], ...Array.from({ length: 1001 }, () => ["A"])]),
        "large.xlsx",
      ),
    ).toThrow("1000");
    expect(() => readImport(Buffer.alloc(6 * 1024 * 1024), "big.csv")).toThrow(
      "5 MB",
    );
    expect(() => checkZipSize(Buffer.from("PKxxxxxxx"))).toThrow();
  });
  it("blocks private/metadata/file URLs before requests and accepts only public pinned addresses", async () => {
    for (const ip of [
      "127.0.0.1",
      "10.2.3.4",
      "169.254.169.254",
      "172.16.2.1",
      "192.168.1.1",
      "::1",
      "::ffff:127.0.0.1",
      "fc00::1",
    ])
      expect(isPublicAddress(ip)).toBe(false);
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    await expect(downloadPublic("http://169.254.169.254")).rejects.toThrow();
    await expect(downloadPublic("https://127.0.0.1")).rejects.toThrow();
    await expect(
      downloadPublic("https://example.com/file", 100, true),
    ).rejects.toThrow("ChatGPT");
  });
  it("requires actual source values rather than fabricated email patterns", () => {
    expect(
      valueOnPage(
        "email",
        "info@example.com",
        "Email: info@example.com",
        "https://example.com",
      ),
    ).toBe(true);
    expect(
      valueOnPage(
        "email",
        "sales@example.com",
        "Email: info@example.com",
        "https://example.com",
      ),
    ).toBe(false);
    expect(
      valueOnPage(
        "telefon",
        "+49 123 456789",
        "Tel +49 (123) 456789",
        "https://example.com",
      ),
    ).toBe(true);
    expect(
      valueOnPage(
        "website_url",
        "https://wrong.example",
        "",
        "https://example.com",
      ),
    ).toBe(false);
  });
});
