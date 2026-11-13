# 933C13CA — Makine çalışma takvimleri

13 Kasım 2026 tarihli iki talep sahibi cevabının kapsamı uygulanır.

- Ortak vardiya saatleri: Vardiyalar ve mevcut vardiya tarihçesi.
- Makine haftası: yedi gün × vardiya seçimi; geçerlilik saati Türkiye saatidir.
- Sürüm geçmişi eklemelidir. Geçici sürümün bitişinde önceki geçerli sürüm seçilir; geri dönüş de yeni sürümdür.
- Öncelik: bakım/tesis tatili kapamaları > tarihli istisna > haftalık seçim.
- Gece vardiyası başladığı iş gününe bağlıdır. Önceki gece vardiyasının sonraki güne sarkan kısmı ayrıca günün gerçek kapama aralıklarıyla kesilir.
- Eksik/boş takvimde bitiş belirsizdir. En fazla 10 yıllık ufukta yeterli açık süre bulunamadığında kesin bitiş üretilmez.
- Eski 24 saat/özel saat ayarı tam olarak aktarılır; tanımsız normal mesaiye 8/24 saat atanmaz.
- Mevcut açık hafta sonu planları kendi eski saatleriyle görünür tarihli istisnalara aktarılır. Haftalık seçim bu önceden onaylı mesaileri silmez.
- Takvim kaydı yalnız açık kuyruğun plan alanlarını günceller; üretim/gerçek zaman, stok, günlük kayıt ve vardiya geçmişini değiştirmez.
- Operatör, İş Yükleri ve Gantt aynı kalan miktar ve takvim motorunu kullanır. Ekran okumalarında referans dakika ortaktır; hesap saniye hassasiyetini korur.

Doğrulama: 32 birim testi + 7 izole MySQL/HTTP testi. İki/üç vardiya, hafta içi/sonu farklı seçim, cumartesi mesaisi, pazar kapaması, gece devri, geçici düzen, boş takvim, kapanma önceliği, üretim sonrası geri dönüş, rol kontrolü ve eski revizyon reddi doğrulanır.

Sabit örnek: 6.055 takım × 2 baskı × 32 saniye = 107s 38dk 40sn net üretim. 13 Kasım 07:30 referansı ve yalnız hafta içi 07:30–19:30 ile 25 Kasım 19:08:40; bu tarih canlı bitiş diye kullanılmaz.

Canlı geçiş: yalnız Enjeksiyon 2 için onaylı Pzt–Cum Gündüz seçilir. Diğer makinelerin aktarılan kendi ayarları korunur. Mevcut hafta sonu istisnaları ayrıca korunur. Güncel bitiş canlı API'den notun çözüm cevabına yazılır.

Canlı kabul: 13 Kasım 21:04 Türkiye referansında UE-2026-0190: 18.000 takım hedef, 12.600 net üretilen, 5.400 takım / 10.800 baskı kalan, 96 saat net süre; 14–15 Kasım aktarılan 24 saat mesaileri dahil 19 Kasım 19:30 tahmini bitiş. Üç API'de üç açık işin tahminleri eşleşti. 19 korunan tablo/alan kümesi değişmedi.

Tarayıcı kabulünde sehven kaydedilen boş hafta, onaylı düzene yeni sürümle düzeltildi; tarihçesi silinmedi. Bu durumdan sonra tüm haftayı kapatmak için hem arayüzde açık kapalı-düzen seçimi hem API'de `closedConfirmed` kontrolü eklendi. API testi onaysız boş haftayı reddeder, açık seçimle kabul eder.
