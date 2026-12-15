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

