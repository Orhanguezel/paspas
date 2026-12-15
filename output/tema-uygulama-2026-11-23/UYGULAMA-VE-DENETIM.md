# Paspas merkezi tema uygulaması

Başlangıç kaynak sürümü `682be29afa5d`. Son uygulama kaynak sürümü `eb89cbc`. Kaynak stili taraması panelde 76 ve Promats web’de 35 sayfa girişini kapsadı.

## Uygulama

- **Paspas Mevcut** kataloğun başlangıç teması. Açık mod ana renk değeri `#E8A598`, koyu mod ana renk değeri `#D88D7E`. Tema, ilk katalog sürümüyle geri yüklenebiliyor.
- OSGB’nin 13 tema tanımı sürümlü kataloğa aktarıldı. Panel varsayılanı, hesap tercihi ve kaydedilmemiş önizleme ayrı çözülüyor. Katalog kaydı beklenen sürümü kontrol ediyor. Bir işlem kimliğinin tekrarı aynı sonucu döndürüyor.
- Menü, kart, kontrol, tablo, pencere, renk, tipografi, kenar ve animasyon için ortak uygulama eklendi. Prizma bölüm menüsü ve Folio, Tabler ve Lucide menü simgeleri Paspas yetkileriyle çalışıyor.
- Panelde 457, Promats web’de 897 görünüm değeri CSS değişkeni olarak kaydedildi. Adlandırılmış renk skalalarının dizinleri dahildir. Sayfa CSS’i, klasik Promats CSS’i, JSX, özel Tailwind ölçüleri ve renk opaklıkları merkezi değerleri kullanıyor.
- Promats web’de yeni görünüm değerleri mevcut web tema kaydından okunuyor. ERP hesabında seçilen tema bu kaydı değiştirmiyor.

## Kaynak denetiminde açık kalanlar

| Otomatik inceleme türü | Panel adayı | Promats web adayı |
|---|---:|---:|
| Özel yardımcı sınıf, ölçü veya opaklık | 106 | 34 |
| CSS bildirimi | 1 | 20 |
| JS, SVG veya bileşen özelliği | 93 | 50 |
| Üretilen HTML veya CMS | 5 | 0 |
| Adlandırılmış yardımcı sınıf veya yerleşim seçimi | 6.330 | 1.410 |
| Statik görsel veya kütüphane kaynağı | 11 | 12.025 |

Aday sayısı doğrulanmış stil ihlali sayısı değildir. Listede grafik geometrisi, kontrol varyantları, belge/SVG çizimi ve yerleşim tercihleri de bulunur. Örneğin grafik yazı ve çizgi ölçülerinin bir bölümü çizim kütüphanesinin özellikleri olarak kalıyor. Bazı görseller SVG içinde, bazı çıkış stilleri içerik veya belge oluşturucusunda tanımlı. Üçüncü taraf CSS kaynakları ile zaten saklanmış CMS stilleri için ayrıca içerik ve bağımlılık denetimi gerekir.

Kaynak geçiş betiğinin kontrolü, aktardığı CSS, Tailwind ve JSX örüntülerinin yeni kullanımlarını bulur. Tam kapsam katı CI kapısı ve bütün kalan adayların tek tek kabulü açık. Bu aşamada uygulama genelinde sıfır görsel sabit sonucu verilmedi.

[Kalan inceleme adayları](kalan-inceleme-adaylari.csv) · [Rota kapsamı](rota-kapsami.csv) · [Çalışma planı](UYGULAMA-PLANI.md)

## Canlı doğrulama

Yayın `20261123T214719Z-eb89cbcdff27`. Önceki yayın sunucuda geri dönüş için saklandı. Promats Desk hesabıyla katalog v3, 14 tema ve varsayılan `paspas-mevcut` yeniden okundu. Masaüstü 1440 px ve mobil 412 px testinde açık ve koyu mevcut görünüm ile Prizma önizlemesi geçti. Masaüstünde Prizma menüsünden açılan Kişisel Menüm penceresinin ana renk değeri sayfayla eşleşti.

Önceki denetimdeki 66 panel adresinin tamamı HTTP 200 döndü. Tarayıcıda sayfa istisnası ve belge seviyesinde yatay taşma görülmedi. `/admin/theme` bağlantısı `/admin/tema` adresine yönlendi. Önceki ölçümle karşılaştırılan 66 adreste gövde yazı ailesi ve yazı boyutu eşleşti. Ortak başlık karşılaştırmasında tek fark, eski tema ekranından yeni editöre yönlendirilen adresti.

Promats ana alan adı ve `/promats` alt yolu ayrı oturumlarda açıldı. Site haritasındaki 71 adresin tamamı HTTP 200 döndü. İlk HTML taramasında 2.055 yerinde stil ve 2 CSS değişkeni başvurusu ölçüldü. Önceki taramadaki ilk HTML sonuçlarıyla aynı sayılar çıktı. Bu ölçüm boyut ve yerleşim özniteliklerini de içerir.

Katalog yazma, eşzamanlı sürüm uyuşmazlığı, işlem tekrarı, geri yükleme ve Promats web görünüm ayarı izole veritabanında sınandı. 14 temanın kullanılabilir 24 tema ve mod birleşimi JSON gidiş dönüşünden sonra aynı derlenmiş CSS değerlerini üretti.

[Panel rota sonuçları](canli-panel-rotalar.json) · [Promats web rota sonuçları](web-canli-rotalar.json) · [Canlı HTML stil envanteri](web-canli-html-stilleri.csv) · [Prizma masaüstü](prizma-masaustu.png) · [Paspas Mevcut mobil](mevcut-mobil.png)
