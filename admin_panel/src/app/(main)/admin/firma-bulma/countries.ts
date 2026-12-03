type Entry = { iso: string; tr: string; en: string[] };
const ENTRIES: Entry[] = [
  ["US", "ABD", ["USA", "UNITED STATES", "UNITED STATES OF AMERICA"]],
  ["DE", "Almanya", ["GERMANY"]],
  ["FR", "Fransa", ["FRANCE"]],
  ["ES", "İspanya", ["SPAIN"]],
  ["NL", "Hollanda", ["NETHERLANDS", "HOLLAND"]],
  ["AT", "Avusturya", ["AUSTRIA"]],
  ["BE", "Belçika", ["BELGIUM"]],
  ["IT", "İtalya", ["ITALY"]],
  ["GB", "Birleşik Krallık", ["UNITED KINGDOM", "UK", "GREAT BRITAIN"]],
  ["PL", "Polonya", ["POLAND"]],
  ["SE", "İsveç", ["SWEDEN"]],
  ["DK", "Danimarka", ["DENMARK"]],
  ["NO", "Norveç", ["NORWAY"]],
  ["FI", "Finlandiya", ["FINLAND"]],
  ["CZ", "Çekya", ["CZECH REPUBLIC", "CZECHIA"]],
  ["RO", "Romanya", ["ROMANIA"]],
  ["BG", "Bulgaristan", ["BULGARIA"]],
  ["GR", "Yunanistan", ["GREECE"]],
  ["PT", "Portekiz", ["PORTUGAL"]],
  ["CH", "İsviçre", ["SWITZERLAND"]],
  ["IE", "İrlanda", ["IRELAND"]],
  ["HU", "Macaristan", ["HUNGARY"]],
  ["SK", "Slovakya", ["SLOVAKIA"]],
  ["SI", "Slovenya", ["SLOVENIA"]],
  ["HR", "Hırvatistan", ["CROATIA"]],
  ["TR", "Türkiye", ["TURKEY", "TURKIYE", "TÜRKIYE"]],
  ["AE", "BAE", ["UNITED ARAB EMIRATES", "UAE"]],
  ["SA", "Suudi Arabistan", ["SAUDI ARABIA"]],
  ["QA", "Katar", ["QATAR"]],
  ["EG", "Mısır", ["EGYPT"]],
  ["MA", "Fas", ["MOROCCO"]],
  ["DZ", "Cezayir", ["ALGERIA"]],
  ["TN", "Tunus", ["TUNISIA"]],
  ["IL", "İsrail", ["ISRAEL"]],
  ["RU", "Rusya", ["RUSSIA", "RUSSIAN FEDERATION"]],
  ["UA", "Ukrayna", ["UKRAINE"]],
  ["KZ", "Kazakistan", ["KAZAKHSTAN"]],
  ["UZ", "Özbekistan", ["UZBEKISTAN"]],
  ["AZ", "Azerbaycan", ["AZERBAIJAN"]],
  ["GE", "Gürcistan", ["GEORGIA"]],
  ["BY", "Belarus", ["BELARUS"]],
  ["TW", "Tayvan", ["TAIWAN", "CHINA TAIWAN", "TAIWAN, PROVINCE OF CHINA"]],
  ["LK", "Sri Lanka", ["SRI LANKA"]],
  ["PA", "Panama", ["PANAMA"]],
  ["JM", "Jamaika", ["JAMAICA"]],
  ["DO", "Dominik Cumhuriyeti", ["DOMINICAN REPUBLIC"]],
  ["CN", "Çin", ["CHINA"]],
  ["JP", "Japonya", ["JAPAN"]],
  ["KR", "Güney Kore", ["SOUTH KOREA", "KOREA"]],
  ["IN", "Hindistan", ["INDIA"]],
  ["VN", "Vietnam", ["VIETNAM", "VIET NAM"]],
  ["TH", "Tayland", ["THAILAND"]],
  ["ID", "Endonezya", ["INDONESIA"]],
  ["MY", "Malezya", ["MALAYSIA"]],
  ["SG", "Singapur", ["SINGAPORE"]],
  ["AU", "Avustralya", ["AUSTRALIA"]],
  ["NZ", "Yeni Zelanda", ["NEW ZEALAND"]],
  ["CA", "Kanada", ["CANADA"]],
  ["MX", "Meksika", ["MEXICO"]],
  ["BR", "Brezilya", ["BRAZIL"]],
  ["AR", "Arjantin", ["ARGENTINA"]],
  ["CL", "Şili", ["CHILE"]],
  ["CO", "Kolombiya", ["COLOMBIA"]],
  ["ZA", "Güney Afrika", ["SOUTH AFRICA"]],
  ["NG", "Nijerya", ["NIGERIA"]],
  ["PE", "Peru", ["PERU"]],
  ["KE", "Kenya", ["KENYA"]],
  ["PK", "Pakistan", ["PAKISTAN"]],
  ["BD", "Bangladeş", ["BANGLADESH"]],
  ["GH", "Gana", ["GHANA"]],
  ["PH", "Filipinler", ["PHILIPPINES"]],
  ["CM", "Kamerun", ["CAMEROON"]],
  ["EC", "Ekvador", ["ECUADOR"]],
  ["ET", "Etiyopya", ["ETHIOPIA"]],
  ["IR", "İran", ["IRAN"]],
  ["IQ", "Irak", ["IRAQ"]],
  ["RS", "Sırbistan", ["SERBIA"]],
  ["BA", "Bosna Hersek", ["BOSNIA AND HERZEGOVINA"]],
  ["AL", "Arnavutluk", ["ALBANIA"]],
  ["MK", "Kuzey Makedonya", ["NORTH MACEDONIA"]],
  ["MD", "Moldova", ["MOLDOVA"]],
  ["ME", "Karadağ", ["MONTENEGRO"]],
  ["CY", "Kıbrıs", ["CYPRUS"]],
  ["LT", "Litvanya", ["LITHUANIA"]],
  ["LV", "Letonya", ["LATVIA"]],
  ["EE", "Estonya", ["ESTONIA"]],
  ["UY", "Uruguay", ["URUGUAY"]],
  ["PY", "Paraguay", ["PARAGUAY"]],
  ["BO", "Bolivya", ["BOLIVIA"]],
  ["VE", "Venezuela", ["VENEZUELA"]],
  ["CR", "Kosta Rika", ["COSTA RICA"]],
  ["GT", "Guatemala", ["GUATEMALA"]],
  ["HN", "Honduras", ["HONDURAS"]],
  ["SV", "El Salvador", ["EL SALVADOR"]],
  ["NI", "Nikaragua", ["NICARAGUA"]],
  ["CU", "Küba", ["CUBA"]],
  ["JO", "Ürdün", ["JORDAN"]],
  ["KW", "Kuveyt", ["KUWAIT"]],
  ["OM", "Umman", ["OMAN"]],
  ["BH", "Bahreyn", ["BAHRAIN"]],
  ["LB", "Lübnan", ["LEBANON"]],
  ["SY", "Suriye", ["SYRIA"]],
  ["TM", "Türkmenistan", ["TURKMENISTAN"]],
  ["KG", "Kırgızistan", ["KYRGYZSTAN"]],
  ["TJ", "Tacikistan", ["TAJIKISTAN"]],
  ["MN", "Moğolistan", ["MONGOLIA"]],
  ["MM", "Myanmar", ["MYANMAR"]],
  ["KH", "Kamboçya", ["CAMBODIA"]],
  ["LA", "Laos", ["LAOS"]],
  ["NP", "Nepal", ["NEPAL"]],
  ["AF", "Afganistan", ["AFGHANISTAN"]],
  ["TZ", "Tanzanya", ["TANZANIA"]],
  ["UG", "Uganda", ["UGANDA"]],
  ["RW", "Ruanda", ["RWANDA"]],
  ["AO", "Angola", ["ANGOLA"]],
  ["NA", "Namibya", ["NAMIBIA"]],
  ["BW", "Botsvana", ["BOTSWANA"]],
  ["ZW", "Zimbabve", ["ZIMBABWE"]],
  ["ZM", "Zambiya", ["ZAMBIA"]],
  ["MZ", "Mozambik", ["MOZAMBIQUE"]],
  ["CI", "Fildişi Sahili", ["COTE D'IVOIRE", "IVORY COAST"]],
  ["SN", "Senegal", ["SENEGAL"]],
  ["SD", "Sudan", ["SUDAN"]],
  ["LY", "Libya", ["LIBYA"]],
  ["IS", "İzlanda", ["ICELAND"]],
  ["LU", "Lüksemburg", ["LUXEMBOURG"]],
  ["MT", "Malta", ["MALTA"]],
].map(([iso, tr, en]) => ({
  iso: iso as string,
  tr: tr as string,
  en: en as string[],
}));
const BY_KEY = new Map<string, Entry>();
for (const entry of ENTRIES) {
  BY_KEY.set(entry.tr.toLocaleUpperCase("tr"), entry);
  BY_KEY.set(entry.iso, entry);
  for (const name of entry.en) BY_KEY.set(name.toUpperCase(), entry);
}
function lookup(value?: string | null) {
  const key = String(value ?? "").trim();
  return key
    ? (BY_KEY.get(key.toUpperCase()) ?? BY_KEY.get(key.toLocaleUpperCase("tr")))
    : undefined;
}
export function countryIso(value?: string | null) {
  return lookup(value)?.iso ?? null;
}
export function countryOptions() {
  return ENTRIES.map((entry) => ({
    iso: entry.iso,
    label: entry.tr,
    value: entry.en[0] ?? entry.iso,
  })).sort((a, b) => a.label.localeCompare(b.label, "tr"));
}
export function countryFlag(value?: string | null) {
  const iso = lookup(value)?.iso;
  if (!iso) return "";
  return String.fromCodePoint(
    ...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}
export function countryLabel(value?: string | null) {
  return lookup(value)?.tr ?? String(value ?? "").trim();
}
export function countryDisplay(value?: string | null) {
  const flag = countryFlag(value),
    label = countryLabel(value);
  return [flag, label || "Ülke belirtilmemiş"].filter(Boolean).join(" ");
}
