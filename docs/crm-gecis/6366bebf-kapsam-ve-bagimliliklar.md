# CRM geçiş geliştirmesi — 6366BEBF

19.11.2026 canlı şema ve çalışan ff5f776 sürümünün kodu üzerinden ön inceleme. Bu belge geliştirme tamamlandı veya veri geçişi yapıldı anlamına gelmez.

İlk teslim: `alan-api-ekran-on-eslestirme.csv`, 30 iş alanı için mevcut hedef/API/ekran, eksik, dönüşüm kuralı ve belirsizlik. Kaynak CRM exportu ve özgün Romanya Excel'i bu oturumda bulunmadığı için ilk sütun özgün kaynak kolonlarını değil görevde tanımlanan iş alanlarını gösterir. Kesin kaynak kolon eşleştirmesi bu dosyalarla tamamlanacak. 422 alanlık önceki ERP envanteri kaynak CRM'in birebir sözleşmesi değildir.

## Doğrulanan mevcut yapı

- Mevcut müşteri kimliği musteriler.id; ek kimlik, kişi, profil, ürün ilgisi ve araştırma tabloları var. Bunların API ve form kapsamı aynı değil.
- Şehir, VAT/CUI, sicil/kuruluş yılı; yapılandırılmış değerlendirme; çoklu araştırma ürünü/ilan/fiyat/kanal/tedarik ilişkileri hedefte eksik.
- Amazon/Trendyol/Hepsiburada URL kolonları mevcut; müşteri createSchema ve formunda yok. Genel çoklu kanal kaydıyla aynı şey değiller.
- crm_activities tek ana görev kaynağıdır. Mevcut liste ref/type/done/owner filtreli. Bizde/Müşteride, firma+fırsat+ürün bağlantısı, sonuç geçmişi ve istenen beş görünüm tamamlanmamış.
- crm_communications manuel kayıt ve zaman çizelgesi var; gönderim entegrasyonu veya teslim kanıtı olarak sunulmaz.
- MCP crm_okuma/crm_arastirma/crm_aktarim kapsamında mevcut firma okuma ve job önizleme/uygulama korunur. Bütün yeni CRM varlıklarının tam okuma/yazma kapsamı henüz yok. Yetkiler açılmadı.

## İş sırası ve kabul

1. Kaynak CRM adresi/export, özgün Romanya Excel'i ve temsilî 3Lines/IMPEX/RoGroup kayıtları alınır. Kolon türleri, dış referans, tekrar ve belirsizlik raporu üretilir. Canlı müşteriyle yalnız ad/kod eşitliğine dayanarak birleştirilmez. Yaklaşık 1–2 iş günü; dosya kalitesine bağlı.
2. Eklemeli şema/DTO/validasyon ve kaynak ilişkileri: firma/kişi/ürün ilgisi, araştırma ürünleri, tarihli ilan fiyatları, kanallar, tedarik bağlantıları. Mevcut tablo ve UUID'ler kullanılır. Yaklaşık 3–5 iş günü.
3. Firma kartının Genel bakış / Ürün fırsatları / Yetkililer / Geçmiş / Araştırma düzeni ve crm_activities tabanlı Görev ve Takip. Mevcut teklif/sipariş kuralları korunur; 16px, 44px kontroller ve mobil akış. Tasarımın kullanıcıya gerçek ekran gösterimi gerekir. Yaklaşık 3–5 iş günü.
4. Her yeni varlık için dar kapsamlı okuma ve önizleme/onaylı yazma; aktör/kaynak/audit/revision/idempotency. Otomatik iletişim ve yetki açma yok. Yaklaşık 2–3 iş günü.
5. İzole veritabanında 3Lines/IMPEX/RoGroup örnekleri: çoklu ürün/fırsat/görev/sonuç, kaynak ve fiyat geçmişi, geçmiş ticari ilişki, mükerrer olay ve mobil test. Yaklaşık 2–3 iş günü.
6. Kullanıcı ekranları ve testleri kabul ettikten sonra tek seferlik aktarımın somut dry-run çıktısı: yedek/geri dönüş, önce-sonra adetleri, eşleştirme, hata/çift kayıt ve bağlı kayıt denetimi. Canlı aktarım ve silme için ayrı somut onay gerekir. Sürekli çift yönlü senkronizasyon kurulmaz.

Tahminler ön kapsam tahminidir, süre taahhüdü değildir. Kaynak teslimi, veri belirsizlikleri ve kullanıcı kabul bekleme süreleri dahil değildir. 19.11.2026 bu görev kapsamında CRM migration/aktarımı/silmesi ve yetki değişikliği yapılmadı. Görev açık tutulur; kaynak dosyası bağımlılığı panel yorumunda bildirilir.
