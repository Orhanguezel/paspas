# Serper arama bağlantısı

Sistem > Site Ayarları > API ve Entegrasyonlar altında Serper API Key parola alanı eklendi. TeklifRota (`fuar-teklif/backend/src/modules/enrichment/search-api.ts`) ile aynı `POST https://google.serper.dev/search`, `X-API-KEY`, `organic[].link` sözleşmesi kullanılır. TeklifRota'dan anahtar veya hesap aktarılmaz.

Mevcut admin site ayarları API'si `serper_api_key` değerini saklar; migration gerekmez. Anahtar yokken `SERPER_API_KEY` ortam değişkeni okunabilir; veritabanında açıkça boş kaydedilen değer bu ortam yedeğini devre dışı bırakır. Yeni anahtar herkese açık liste/filtre/tekil site ayarları uçlarında gösterilmez.

CRM araştırması GTİP ve ortak iletişim kaynaklarını bitirdikten sonra kayıtlı Serper bağlantısını OpenAI/Brave öncesinde kullanır. Bilinen resmî alan adları doğrudan kontrol edilir. Arama sonucu metni iletişim kanıtı sayılmaz: şirket alanı/unvan/ülke kontrolleri ve gerçek resmî sayfa okuması devam eder. HTTPS kaynak, DNS pinleme ve mevcut indirme sınırları korunur. Kaynak hataları açıkça gösterilir; arama başarısızlığı uydurma bilgiyle doldurulmaz.

Doğrulama: 47 test / 190 assertion, backend TypeScript ve panel üretim derlemeleri geçti. Gerçek MySQL/admin HTTP kaydetme-okuma, herkese açık anahtar engeli, Serper'in önceliği, sayfa kanıtı, hatalı yanıt/HTTP hata kontrolleri dahil. Ek olarak tekil anahtar sorgularında veritabanının harf/boşluk eşitlik kurallarını kapsayan 3 test / 28 assertion geçti.

Canlıda gerçek Serper anahtarı henüz girilmediğinden hesabın bakiye/kota ve gerçek ücretli sorgu kabulü doğrulanmadı; bağlantı sözleşmesi test sağlayıcısıyla doğrulandı.

Canlı arayüz: Sistem > Site Ayarları > API > Web Araştırması · Serper. Masaüstü, 390px mobil ve koyu tema kontrol edildi; sayfa hatası ve yatay taşma yok. Anahtar girişi parola alanıdır. Mevcut canlı anahtarlar değiştirilmedi.

Son canlı sürüm: `20261116T232201Z-1f1b256c3a70`. API/panel/iki web servisi HTTP 200; dış ayarlar rotası 200; herkese açık Serper anahtarı ucu 404. Son sürümde tarayıcı akışı tekrar doğrulandı. Canlı Serper kaydı henüz oluşturulmadı.
