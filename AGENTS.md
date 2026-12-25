# Paspas Agent Notlari

## Yazılımcı notu teslim akışı

- Yetkilendirilmiş her yazılım değişikliğinden sonra ilgili testleri çalıştır,
  değişikliği canlıya al ve etkilenen akışı canlı ekranda veya API’de doğrula.
- Bilgi bekleyen notlarda önce erişebildiğin kaynakları ve canlı kayıtları
  kontrol et, yapabildiğin testleri çalıştır. Sonucu ve kalan bağımlılığı kaydet.
  Kullanıcıya yalnızca erişebileceğin kaynaklarda yanıtı olmayan ve kararını
  gerektiren bir konu varsa soru sor.
- Aynı iş içinde Promats Desk hesabıyla ilgili yazılımcı notuna ne yapıldığını,
  canlı sonucu ve varsa sonraki adımı yaz. Büyüme > Hikâye’ye not numaralarıyla
  teslim kaydını ekle. Aynı işe devam ediyorsan ilgili Hikâye kaydını güncelle.
- Son yanıttan sonra gerçek iş durumunu güncelle. Canlı kabul ölçütleri
  karşılandıysa `closed`, bilgi veya kaynak bekleniyorsa `needs_info`, ekip
  doğrulaması sürüyorsa `in_review`, uygulama sıradaysa `planned` kullan. Varsa
  sürüm ve sonraki adım bilgisini de gerçekleşen işe göre güncelle.
- Yanıtı, Hikâye kaydını ve son durumu panelden veya API'den geri okuyup doğrula.
  Kullanıcıya burada da ne yapıldığını, canlı sonucu ve bekleyen adımları yaz.

## Yazılımcı notu hattı

- Koordinatörün yazılımcıya bıraktığı notu hat kendisi çözer ve canlıya alır. Kurallar ve komutlar
  `lola-ajan-ofisi/docs/not-hatti.md` dosyasındadır. Bu depodaki köprü `deploy/not-hatti.mjs` dosyasıdır.
- Main’e giren değişiklik `yerel-ci.json` adımlarından geçer. Veritabanı isteyen test `RUN_DB_INTEGRATION=1`
  olmadan çalışmaz.
- Yayın yeni şema dosyalarını kendisi uygular. Elle göç çalıştırma.

## Hidayet’e görünen yazılımcı notları

- Yorum, sıradaki adım ve teslim kanıtı Hidayet’in panelde göreceği sonucu,
  işi etkileyen açık sorunu ve kendisinden gerekiyorsa beklenen adımı anlatır.
- Sunucu ve kaynak arşivi adlarını, veri taşıma günlüklerini, yedekleri, tablo
  adlarını, sürüm kimliklerini ve teknik test ayrıntılarını ekip kayıtlarında
  tut. Hidayet’in bir işlemi yapması için gerekli teknik bilgiye yer ver.
- Paneldeki sonucu anlaşılır Türkçeyle yaz. Önceki yorumda gereksiz bir ayrıntı
  varsa o yorumu düzelt ve yazarı ile tarihi koru.

## Derleme çıktıları ve disk kullanımı

Avrasya VPS’de Paspas runtime altında 4 release ve 16 build dizini görüldü. `current`, çalışan süreçler ve mevcut yayın kilidi saklama denetimine dahil edilir.

Bu çalışma alanı için envanter ve ölçüm bilgileri üst dizindeki `DERLEME-VE-DISK.md` dosyasındadır.

Canli server `vps-paspas` SSH kisa yolundadir. Key ile sifresiz erisim:
`ssh vps-paspas`.

## Asistan kimliği: Promats Desk

Kullanıcının 19.11.2026 tarihli açık talimatı: Paspas panelindeki tüm asistan
yanıtları ve yetkilendirilmiş işlemler ayrı **Promats Desk** hesabıyla yapılır.

- Hesap: `promats-desk@avrasyaotomotiv.net`
- Kullanıcı UUID: `cbb8454c-c1be-4f69-8b01-8ae638c09958`
- Rol: `admin`; görünen ad: `Promats Desk`.
- Yeni oturumda yeni hesap oluşturma; mevcut hesabın kimliğini/aktifliğini/yetkisini doğrula.
- İnsan kullanıcının hesabını/oturumunu kullanma. `JWT_SECRET` ile başka kullanıcı
  adına jeton üretme. Yalnız bu hesabın normal parola girişini kullan.
- API yardımcısı: `bash scripts/ops/promats-desk-api.sh GET /auth/user`.
  Sunucudaki karşılığı `/root/bin/promats-desk-api` normal giriş yapar ve gerçek
  kullanıcı UUID/ad/admin rolünü doğrular. JSON yazma gövdesi standart girdiden okunur.
  Örnek: `bash scripts/ops/promats-desk-api.sh GET '/admin/page-feedback?limit=500'`.
- Parola yalnız sunucuda `/root/.config/paspas/promats-desk.json` içinde, `0600`
  izinle saklanır. İçeriğini çıktıya, Git'e, rapora veya hafızaya yazma.
- Tarayıcı için yardımcı `--browser-state /tmp/benzersiz-dosya.json` ile sunucuda
  `0600` izinli Playwright oturum dosyası oluşturur. Dosyayı güvenli geçici konuma
  kopyala; yerelde de `0600` kullan, iş bitince oturumu kapat ve dosyaları kaldır.
  Oturum dosyasını/jetonları araç çıktısında gösterme.
- Yanıtlarda yalnız görünen adı değiştirmek yetmez: `createdByUserId` bu hesaba,
  `createdByName` ise `Promats Desk` adına karşılık gelmelidir. Yardımcı yorumlarda
  `authorName: "Promats Desk"` gönderir; asıl aktör yine bu hesaptır.
- Hesap devre dışıysa, parola değişmişse veya admin rolü kaldırılmışsa başka kimliğe
  geçme ya da yetkiyi kendiliğinden geri açma; durumu kullanıcıya bildir.
- Admin rolü yeni iş/iletişim/yayın/veri aktarımı için kendiliğinden yetki sayılmaz;
  mevcut kullanıcı talimatının kapsamı geçerlidir. Eski yanıtların aktörlerini değiştirme.
- Canlı görevde yorum eklemek kapalı görevi yeniden açabilir; solution yorumu
  planned yapar. Son kanıt yorumundan SONRA uygun durumu PATCH et ve GET ile doğrula.


## Ajan Ofisi

Ofis sahibi seçilen Paspas yöneticisidir. Promats Desk, ofis sahibinin yerine oturum açmaz. Yönetici ve bağlantı kimliklerini yalnız sunucunun korumalı ayarlarında tut. Yöneticiye bağlı başka jetonlara ofis kapsamları verme. Dış işlem, gönderim ve ödeme için insan onayı gerekir.

- Tek paket kaynağı `deploy/lola/paspas.json` ve orada gösterilen yerel beceri dosyalarıdır. Ortak `gzl-erp/deploy/lola/ajan-paketi.mjs` denetimini ve doğrulama sorgusunu bu proje kökünde çalıştır. Araç kaynaklarını projeye kopyalama.
- Paket değişikliğini `bash deploy/lola/paket.sh kuru`, `uygula` ve `dogrula` ile kur. Betik ortak Lola deposunun kurucularını sunucuda geçici dizinden çalıştırır, `uygula` yalnız temiz ve güncel origin/main kabul eder. Yeni öğrenimler taslak girer, ofis sahibi panelde onaylar. Sohbet istemcisi beceri dosyasını okuyamaz. Zorunlu kuralı görev, uyarı veya yasak satırına yaz.
- Korumalı sürümü ortak Lola deposundaki güncel main üzerinden `bash deploy/kurulum.sh paspas kuru`, `uygula` ve `dogrula` ile kur. Platform rehberindeki `scripts/prepare-platform-office.mjs` komutuna bu paket yolunu ver. İlk geçişte yalnız boş ofis kabul edilir. Gerçek kimlikler, erişim değerleri ve lisans depoya girmez.
- Sunucu yönlendirmesi için `python3 deploy/lola/route.py origin kuru` ile merkezde, `python3 deploy/lola/route.py panel kuru` ile panelde çakışma kontrolü yap. Uygulama kipinde son parametre `uygula` olur. Önce iç hizmeti ve lisansı doğrula.
- Kabul için paket sapması sıfır, 13 ajan, 6 ekip, 7 uzman, 13 başlangıç görevi, paketteki bütün beceri ve öğrenimler gerekir. URE-01, STK-01 ve CRM-01 denemelerini ayrı ayrı doğrula. Ajan Ofisi bağlantısı yalnız seçilen hesap ve bağlantıda altı okuma ile dört onaylı yazma aracı sunar.
