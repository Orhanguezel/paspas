# Ürün eşleşmesi ve müşteri yakınlık bankası

Aynı firmanın portföyünden, hedef ürünlerimizle birlikte alınıp satılan başka ürün ailelerini kanıtıyla öğren. Kaynak istek AAA987EC (22.12.2026).

## İki ayrı karar

1. **Ürün eşleşmesi** satır bazındadır. Sonuç Hedef ürün, Koşullu aday, Yakın segment, Elendi veya Eşleşme yok olur. Sınıfı ortak Anahtar Kelime ve GTİP Bankası belirler (`crm_kelime_gtip_bankasi_oku`). Pasif kelime ve tek başına Ortak B2B terimi kanıt değildir.
2. **Müşteri uygunluğu** firma bazındadır. Sonuç doğrudan alıcı/satıcı kanıtı, güçlü komşu portföy ve uygun kanal, araştırılması gereken veya ilgisiz olur.

Yakın ürün hedef ürün sayılmaz, firma ise yine de aday olabilir. İlgisiz bir satır, aynı firmanın başka hedef veya yakın ürününü elemez. Çelişen satır incelemeye alınır.

## Yakınlık araştırması

1. Hedef aileyi seç. Universal PVC oto paspası (Promats), metal kar zinciri (Mefatech), SmartPalet, motosiklet topcase (Wogen). Her aile için ayrı tablo tut.
2. O ailede gerçek ürün uygunluğu doğrulanmış ithalatçı, toptancı, distribütör ve perakende zincirlerini al. Üreticiyi, rakibi ve yalnız son kullanıcı veya perakendeci olanı ayrı işaretle.
3. Gümrük kaydı varsa önce GTİP ve firma eşleşmesini kontrol et. Portföyü firmanın web kataloğundan teyit et. Satış kanıtını ve ithalat kanıtını ayrı yaz.
4. Katalogda gördüğün diğer ürün ailelerini kaydet. Görmediğin ürünü varsayma.
5. Aynı firmayı bir kez say. Örneklemi farklı ülkelere ve firma tiplerine dağıt.
6. İlk tur, onaylı pilot firmalarıyla sınırlıdır. Pilotu veya örneklemi kendiliğinden genişletme.

Başlangıç hipotezleri kapsamı sınırlamaz. Oto paspası için koltuk kılıfı, direksiyon kılıfı ve jant kapağı. Kar zinciri ve SmartPalet için kar çorabı. Topcase için motosiklet kaskı ve çantası.

## İlişki kaydı

| Alan | İçerik |
| --- | --- |
| Hedef ürün grubu | Dört aileden biri |
| Komşu ürün ailesi | Katalogda görülen aile |
| Yakınlık | Güçlü, orta veya zayıf |
| Gerekçe | Neden aynı alıcı ve kanal |
| Kanıtlı firma sayısı | İki kategoriye de kanıt bulunan firma / incelenen firma |
| Örnek firma ve kaynak | Firma, ülke, rol, URL, kısa kanıt, inceleme tarihi |
| Durum | Öneri, onaylı veya pasif |

Oran yalnız bu örneklemi anlatır, pazar olasılığı gibi sunulmaz. Her yeni ilişki öneridir. Onaylı duruma yalnız kullanıcı geçirir.

## Bankaya yazma

1. Önce `crm_yakinlik_bankasi_oku` ile var olan ilişkileri, örneklem sayılarını ve firma sınıflarını oku.
2. Yeni komşu aileyi `crm_yakinlik_iliskisi_oner` ile öner. Var olan ilişkiyi yeniden önerme.
3. Her firma bulgusunu `crm_yakinlik_kaniti_oner` ile ayrı kaydet. Satış kanıtında kaynak adresi yaz. Katalog incelendi ve ürün yoksa `sonuc=yok` gönder. Kayıtta yalnız GTİP varsa `yalnizGtip=true` gönder.
4. İki araç da yalnız öneri açar. Kullanıcı Firma Bulma, Müşteri Yakınlık Bankası sekmesinde onaylar. Onaylandı deme.
5. Araç bağlantıda yoksa tabloyu görev raporunda teslim et.

## Firma raporu

Firma başına ürün ailesi, ürün eşleşmesi, müşteri uygunluğu, gerekçe, ürün kanıtı, kanal ve rol kanıtı, CRM mükerrer kontrolü ve önerilen sonraki araştırma adımını yaz. Hedef, koşullu, yakın ve elenen satırları ayrı göster. Bir firma birden çok aileye uygun olabilir. Gerçek ürün satışı ile çapraz satış fırsatını ayrı etiketle.

Sıra: doğrudan kanıtlı aday, güçlü yakınlık, doğrulama gerekenler.

## Kabul örnekleri

| Girdi | Beklenen |
| --- | --- |
| SmartPalet · emergency tire traction devices | Hedef |
| SmartPalet · snow traction mats | Yakın |
| SmartPalet · tire traction aid | Koşullu |
| SmartPalet · plastic shipping pallets | Elendi |
| Koltuk ve direksiyon kılıfı distribütörü, paspas kanıtı yok | Müşteriye yakın aday. Paspas satıyor denmez |
| Kar çorabı distribütörü, zincir kanıtı yok | Zincir ve SmartPalet için çapraz satış adayı. Doğrudan alıcı sayılmaz |
| Motosiklet kaskı ve aksesuar distribütörü | Topcase için yakın aday |
| Oto paspası ve banyo paspası satan firma | Oto paspası kanıtı korunur |
| Wogen · HS 420212 | Topcase kabul, valiz elenir |
| Mefatech · HS 731520 | Otomobil kar zinciri kabul, kaldırma zinciri elenir |

## Sınırlar

- Yakınlık bir araştırma hipotezidir. Satın alma niyeti veya kesin müşteri uygunluğu değildir.
- Yakın adayı kampanyaya veya gönderime ekleme. İletişim insan onayı ister.
- CRM kartını değiştirme, yeni firma açma.
