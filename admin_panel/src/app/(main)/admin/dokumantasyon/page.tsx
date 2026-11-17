import AdminDocsClient from "./_components/admin-docs-client";
import { parseAdminDocumentation } from "./_lib/admin-docs-parser";
import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";

const DOC_FILENAME = "ADMIN_SAYFA_DOKUMANTASYONU.md";
// Bu rehber release icinde kalir; sunucudaki opsiyonel docs/ dizinine bagli degildir.
const CHATGPT_MCP_GUIDE = `## ChatGPT ile Promats MCP bağlantısı

Route: \`/admin/promats-mcp\`

### Başlamadan önce

- ChatGPT'nin web sürümünde özel MCP sunucusu ekleme yetkisi olan hesabınızı kullanın. Çalışma alanı kısıtları bu seçeneği gizleyebilir.
- ERP yöneticisi hesabınızla aynı tarayıcıda panele giriş yapın. Bağlantı onayı yalnızca yetkili yönetici hesabıyla verilir.
- MCP sunucu adresi: \`https://panel.avrasyaotomotiv.net/api/mcp\`. ChatGPT için kişisel API jetonu oluşturmayın; OAuth bağlantısını seçin.

### Bağlantı adımları

1. ChatGPT web sürümünde Plugins sayfasını açın: \`https://chatgpt.com/plugins\`.
2. Artı (+) düğmesinden Add custom MCP server seçin. Ad olarak Promats ERP yazın.
3. Connection / Server URL alanına \`https://panel.avrasyaotomotiv.net/api/mcp\` adresini girin. Kimlik doğrulamada OAuth seçin. Sunucunun dinamik istemci kaydını (DCR) kullanın; ChatGPT için OAuth Client ID veya bearer jetonu yapıştırmayın.
4. ChatGPT'nin risk uyarısını inceleyin ve Create as a plugin ile eklentiyi oluşturun. Eklentiyi hesabınıza veya çalışma alanınıza kurun.
5. OAuth yönlendirmesinde Promats paneline giriş yapın. Açılan bağlantı onayı ekranında istemcinin ChatGPT olduğunu kontrol edin. İhtiyacınız olan kapsamları ve süreyi seçip onaylayın. Yalnızca veri okumak için ERP ve görev okuma kapsamı yeterlidir.
6. ChatGPT'ye dönün. Yeni sohbette @ menüsünden kurduğunuz Promats ERP eklentisini seçin ve “Promats ERP bağlantısındaki kullanılabilir araçları göster” diye deneyin. Veri okuma denemesi için “Promats ERP'deki açık yazılım görevlerini listele” diyebilirsiniz.
7. Bağlantıyı yönetmek veya iptal etmek için \`/admin/promats-mcp\` sayfasındaki ChatGPT bağlantısını ve son kullanım bilgisini kontrol edin. İptal edilen veya süresi dolan bağlantı yeniden onay gerektirir.

### Yetki ve sorun giderme

- Okuma kapsamı ürün, sipariş, stok, üretim emri ve yazılım görevlerini açar. Yazılım görevi kapsamı görev açma, yorum ve durum değişikliği için önce önizleme, sonra açık onay ister; ERP verilerini yazma yetkisi vermez.
- ChatGPT'de özel MCP ekleme seçeneği görünmüyorsa hesap/çalışma alanı izinlerini kontrol edin. OAuth ekranı açılmazsa sunucu adresinin \`/api/mcp\` ile bittiğini ve OAuth seçildiğini doğrulayın.
- Bağlantı Promats Bağlantıları listesinde görünse bile ChatGPT'de eklentiyi kurup @ menüsünden seçmeden sohbetin onu kullandığı varsayılmamalıdır.
## Aday firma araştırması ve Excel aktarımı

Route: \`/admin/musteriler?gorunum=arastirmalar\`

- Müşteriler sayfasında Araştırmalar veya Adaylar sekmesini açın. Firmaları satırlardan veya topluca seçip “Eksik bilgileri doldur” düğmesine basın. Aynı sayfada önce firma veritabanı, sonra e-posta havuzu kontrol edilir; internet seçiliyse kalan eksikler resmî sayfalardan araştırılır. Sonuçlar aynı sayfada görünür, önceki aramalar panel içinden tekrar açılır. Eski araştırma adresi bu birleşik listeye yönlenir.
- Önizlemede mevcut ve önerilen değerler, kaynaklar ve hatalar görünür. Bir alan için tek öneri seçin. Seçimi inceleyip onaylamadan firma bilgileri değişmez; dolu alanı değiştirmek ayrıca onay gerektirir.
- Excel/CSV'den aday ekle: XLSX/XLS/CSV, en fazla 5 MB ve 1000 satır. Şablonu indirin veya kendi sütunlarınızı eşleyin. Hatalı/çelişkili satırlar uygulanmaz. Yeni kayıtlar adaydır, mevcut müşteri durumu korunur. Aynı dosyanın yeniden uygulanması mükerrer firma üretmez.
- Hidayet'in mevcut ChatGPT bağlantısı ERP okuma ve görev kapsamlarıyla sınırlı olabilir. CRM için bağlantıyı yeniden yetkilendirirken “CRM firma ve iletişim okuma”, ihtiyaca göre “CRM bilgi tamamlama” ve “Excel/CSV aday aktarımı” kapsamlarını seçin. Araçları yenilemek tek başına eski yetkiyi genişletmez.
- ChatGPT'ye: “Araştırmalar'daki adayları önce GTİP'ten, sonra iletişim havuzundan kontrol et. Eksikler için internetten kaynaklı önizleme hazırla.” İş durumunu crm_is_durumu_oku ile kontrol edin.
- Gerçek Excel dosyasını ChatGPT'ye yükleyin: “Bu dosyadaki firmaları aday olarak aktar; önce sütunları, hataları ve mükerrerleri göster.” crm_excel_onizle dosya girdisini okur. crm_onizlemeyi_uygula yalnız seçilen satır ve alanların açık onayından sonra çalıştırılır.
- ChatGPT dosyayı araca iletemezse dosya adından veri uydurulmamalı. Dosya yetkisini/eklenti dosya desteğini kontrol edin; aynı dosya panelden de önizlenebilir.
- Alan kaynak geçmişi firma kartındaki “Firma kimliği ve bilgi kaynakları” bölümünde tutulur. Araştırma notunun varlığı, firma kimliğinin veya ticari ilginin doğrulandığı anlamına gelmez.

- OpenAI resmi kurulum rehberi: \`https://developers.openai.com/api/docs/guides/custom-mcp-server\`.
`;

export const dynamic = "force-dynamic";

async function resolveDocsPath(): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), "..", "docs", DOC_FILENAME),
    path.join(process.cwd(), "docs", DOC_FILENAME),
    path.join(process.cwd(), "public", "docs", DOC_FILENAME),
  ];

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try next candidate.
    }
  }

  // Sunucuda docs/ dizini deploy edilmemiş olabilir; bulunamadıysa null dön.
  return null;
}

export default async function Page() {
  // Server Component: dosya okunamazsa TÜM RSC render'ı çökertmemeli.
  // (Canlıda /var/www/paspas/docs/ yok → eski hali "Server Components render"
  //  hatası veriyordu.) Bulunamazsa boş dökümantasyon ile zarifçe düş.
  try {
    const docsPath = await resolveDocsPath();
    if (!docsPath) {
      return <AdminDocsClient sections={parseAdminDocumentation(CHATGPT_MCP_GUIDE)} updatedAt={new Date().toISOString()} />;
    }
    const [markdown, fileStat] = await Promise.all([readFile(docsPath, "utf8"), stat(docsPath)]);
    const sections = parseAdminDocumentation(`${CHATGPT_MCP_GUIDE}\n${markdown}`);
    return <AdminDocsClient sections={sections} updatedAt={fileStat.mtime.toISOString()} />;
  } catch {
    return <AdminDocsClient sections={parseAdminDocumentation(CHATGPT_MCP_GUIDE)} updatedAt={new Date().toISOString()} />;
  }
}
