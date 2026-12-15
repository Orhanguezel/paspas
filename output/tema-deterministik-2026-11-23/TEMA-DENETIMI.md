# Paspas merkezi tema denetimi

23 Kasım 2026 · Canlı kaynak `682be29afa5d` · Yayın `20261123T204813Z-682be29afa5d`

## Kapsam ve sonuç

Yönetim paneli ile Promats kamu sitesinin bütün kaynak sayfa girişleri ve yerel bileşen bağımlılıkları tarandı. Tarama JSX ve TS sözdizimini, CSS bildirimlerini, Tailwind sınıflarını, SVG özniteliklerini ve üretilen HTML'deki görsel öznitelikleri inceliyor. İlgili kabuk, portal bileşenleri, yükleme ve hata ekranları her rotanın bağımlılıklarına eklendi.

| Gözlem | Yönetim paneli | Promats web |
|---|---:|---:|
| Kaynak sayfa girişi | 75 | 35 |
| Benzersiz rota şablonu | 74 | 35 |
| Parametreli giriş | 13 | 34 |
| Taranan dosya | 643 | 476 |
| Uygulama kaynağında doğrudan yerel görsel değer adayı | 2.228 | 1.848 |
| Uygulama kaynağında yerel ölçek seçimi | 6.593 | 1.628 |
| Uygulama kaynağında ölçü ve yerleşim incelemesi | 9.083 | 2.962 |

Panelde **8.821** yerel görsel değer veya yerel ölçek kullanımı listelendi. Sayım dosya, satır ve sütundaki kullanımı gösterir. Aynı rengin birçok sayfada tekrar edilmesi ayrı kullanımlar üretir. Her rota, kendi sayfasında veya kullandığı bir bileşende bu sınıflardan bulgu taşıyor. Panelin **309** merkezi başlangıç değeri de mevcut temayı yeniden kurmak için ayrı etiketlendi.

| Panelde merkezileştirilecek rol aileleri | Yerel kullanım |
|---|---:|
| Tipografi | 3.710 |
| Kenar ve köşe | 2.546 |
| Renk ve yüzey | 1.534 |
| Görsel ayrıntı | 404 |
| Hareket | 337 |
| Gölge ve efekt | 252 |
| SVG ve grafik | 33 |
| Yerel boyut ve yoğunluk | 5 |

CSV ayrıca 9.083 ölçü ve yerleşim kaydını tutuyor. Bu satırlarda tablo satır yüksekliği, kontrol yüksekliği, sayfa dolgusu, kart boşluğu ve modal genişliği gibi tema rolleri ile sütun düzeni, grafik veri koordinatları ve responsive davranışlar ayrı değerlendirilmelidir. Public varlık kütüphanesindeki stiller ayrı katman etiketiyle işaretlendi. Tarama 27 kütüphane SCSS dosyasında sözcüksel çözümleme kullandı. Aynı kütüphanenin derlenmiş CSS'i bildirime kadar ayrıştırıldı.

Promats web site haritasındaki **71 adresin 71'i HTTP 200** döndürdü. İlk HTML'den 2.057 satır içi stil veya SVG renk kullanımı çıkarıldı. Sayılar ortak HTML parçalarının sayfalardaki tekrarlarını içerir. İstemci tarafında daha sonra açılan durumlar ve taslak CMS içerikleri canlı HTML ölçümünden ayrıdır. Bu aşama kaynak ve yayın envanteridir. [Canlı web HTML stilleri](web-canli-html-stilleri.csv)

Promats Desk oturumunda 1440 px Chromium ile **61 benzersiz sabit panel adresi ve 5 parametreli örnek** açıldı. Dört zaman aşımı tek tek tekrarlandı. Son okumada 66 adres HTTP 200 döndürdü. Kök rota giriş sayfasına yönlendi. Ölçülen belge genişliğinde taşma ve JavaScript sayfa istisnası görülmedi. Bu okuma ilk görünüm ve tema ölçümüne yöneliktir. Her form ve parametreli iş durumunun kabulü ayrıca yapılır. [Panel ölçümleri](canli-panel-orneklem.json)

## Paspas'ta mevcut sahiplik

- **Panelin ilk görünümü.** `PREFERENCE_DEFAULTS` açık mod, `default` preset, Inter, yapışkan üst bar ve inset menü seçiyor. İlk HTML, tema boot betiği ve tarayıcı tercihleri bu değerlerin farklı yazıcıları. Yönetim ayarları yükleyicisi, `ui_admin_config` geldikten sonra font, preset ve yerleşimi tekrar DOM'a uyguluyor. Bu yüzden panel v3 devreye alındığında eski DOM yazıcıları tema sahipliğini ona bırakmalı. [Tercihler](/tmp/paspas-crm-6366-pilot/admin_panel/src/lib/preferences/preferences-config.ts:71), [Admin ayarları](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/_components/admin-settings-provider.tsx:217)
- **Panelin paleti var.** `globals.css` semantik renkleri, chart ve sidebar renklerini, başlangıç köşesini ve font köprüsünü tanımlıyor. Açık modda canlı varsayılan primer renk `#e8a598`. `brutalist`, `soft-pop` ve `tangerine` CSS presetleri bu değişkenlerin bir bölümünü değiştiriyor. Yazı hiyerarşisi, kontrol boyutu, animasyon ve sayfa çerçevesi aynı kapsamda kullanıcı ayarı olmuyor. [Mevcut CSS](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/globals.css:89)
- **Mevcut tema sayfası farklı bir sözleşmeye bağlı.** `/admin/theme` arayüzü tema blokları, ilan ve haber varyantları taşıyor. Çağırdığı `GET /api/admin/theme` canlıda 404. Promats kamu web ayarı `GET /api/admin/web/promats/theme` üzerinden okunuyor ve renk, tipografi, yarıçap, bölüm zemini ve portal verilerini ayrı tutuyor. OSGB panel editörü için yönetilen ayrı bir `/admin/tema` girişi gerekir. [Mevcut panel sorgusu](/tmp/paspas-crm-6366-pilot/admin_panel/src/integrations/endpoints/admin/theme_admin.endpoints.ts:6), [Kamu web tema ayarı](/tmp/paspas-crm-6366-pilot/backend/src/modules/web_promats/router.ts:533)

### Örnek yerel değerler

| Yer | Görülen sabit | Merkezi karşılık |
|---|---|---|
| Operatör | `bg-amber-50` | Uyarı yüzeyi |
| Satış Siparişleri | `text-red-700` | Termin riski metni |
| CRM firma kartı | `font-[Arial,sans-serif]` | Ekran ve profil yazı ailesi |
| Üretim Emirleri | `border-slate-200` | Tablo ve panel kenarı |
| Ortak Button | `h-9` | Kontrol boyutu ve yoğunluğu |
| Yazılım Görevleri | `translateY(-7px) rotate(2deg)` | İlgili hareket rolü ve azaltılmış hareket |
| Panel başlangıç CSS'i | `--radius: 0.625rem` | Paspas Mevcut başlangıç köşesi |

[Operatör](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/operator/_components/operator-client.tsx:501), [Termin uyarısı](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/satis-siparisleri/_components/termin-riski.tsx:50), [CRM](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/crm/company-workspace.tsx:44), [Üretim](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/uretim-emirleri/_components/uretim-emirleri-client.tsx:547), [Button](/tmp/paspas-crm-6366-pilot/admin_panel/src/components/ui/button.tsx:24), [Hareket](/tmp/paspas-crm-6366-pilot/admin_panel/src/app/(main)/admin/(admin)/yazilim-gorevleri/_components/mati-motion-mark.module.css:8)

## OSGB'den taşınacak sistem

OSGB çalışma kaynağındaki v3 başlangıç kataloğu çalıştırılarak **13 tema tanımı ve 286 ek görsel rol** doğrulandı. Prizma Masaüstü, Folio, Altın, Kurumsal Açık/Koyu, Okyanus, Lavanta, Brutalist, Soft Pop ve Tangerine tanımları referansta mevcut. Katalog sürümü, hesap tercihi ve firma varsayılanı ayrı çözülüyor. İncelenen çalışma dosyalarının Git durumu ve SHA-256 değerleri kaydedildi. OSGB tema sayfasının HTML yanıtı 200. OSGB çalışma hesabıyla ayar değişikliği yapılmadı. [OSGB Tema Yönetimi](https://osgb.tech/admin/tema), [Referans kaynak kaydı](osgb-referans.json)

| Katman | Alınacak parça | Paspas uyarlaması |
|---|---|---|
| Sözleşme | `PanelCatalog v3`, `PanelDefinition`, doğrulama ve saf tema çözümleyici | Paspas başlangıç değerlerini `paspas-mevcut` kimliğine dondur. OSGB presetlerini benzersiz kimliklerle ekle. |
| Kayıt | Aktif katalog, değişmez revision geçmişi, aynı isteğin tek etkisi ve eski revision için 409 | Paspas admin yetkileri ve gerçek aktörle çalıştır. V2 okuma uyumunu ve doğrulanmış geri almayı koru. |
| Çalışma zamanı | `PanelThemeProvider`, root kapsamı ve CSS değişkeni üreticisi | Dialog, Sheet, Popover, bildirim ve menü dahil kök kapsam. SSR ve hydration aynı tema ve fontu seçmeli. |
| Görsel roller | Renk, tipografi, kenar, yoğunluk, gölge, grafik, hareket ve ikon ailesi | Paspas üretim, depo ve satış durumları için semantik roller ekle. Tablo satırı ile satır içi kontrol ölçüsünü birlikte uygula. |
| Editör | Tema seçme, desteklenen alanları düzenleme, önizleme, kopyalama, geçmiş ve geri alma | `/admin/tema` içinde. Mevcut tema varsayılan, OSGB temaları seçilebilir. Paspas menü, logo ve erişim kuralları kullanılır. |
| Kalite kapısı | TS AST ve PostCSS taraması, token kayıt denetimi, tarayıcı rota doğrulaması | Yerel görsel literal için önleme testi. Mevcut tema ölçüm ve ekran karşılaştırması. Ardından alternatif temalarla gerçek akış. |

[OSGB katalog sözleşmesi](/home/orhan/Documents/Projeler/osgb-yazilim/packages/shared-types/admin-theme.ts:30), [OSGB sağlayıcısı](/home/orhan/Documents/Projeler/osgb-yazilim/admin_panel/src/lib/admin-theme/provider.tsx:66), [Revision kaydı](/home/orhan/Documents/Projeler/osgb-yazilim/backend/src/modules/adminTheme/repository.ts:26), [OSGB uygulama ve kabul notları](/home/orhan/Documents/Projeler/osgb-yazilim/docs/operasyon/PANEL-TEMA-TAM-KAPSAM-UYGULAMA-2026-11-19.md)

## Uygulama sırası

1. **Paspas Mevcut'u dondur.** Açık ve koyu modun gerçek çözülmüş renk, font, başlık, tablo, form, kart, portal, çerçeve, ikon ve hareket örneklerini kaydet. Mevcut tema ilk yayın varsayılanı olsun. Yerel eski görünüm farklarını tema rolü olarak koru.
2. **OSGB v3'ü Paspas'a bağla.** Katalog, revision geçmişi, hesap tercihi, tek DOM sağlayıcısı ve editör. Eski tema ayarını okuyan yerleri uyumluluk köprüsüne yönlendir. OSGB temalarının paletleri ve şablonları ayrı kimliklerle yüklenebilsin.
3. **Ortak bileşenleri taşı.** Önce başlık ve sayfa çerçevesi, menü, Button/Input/Badge/Card/Table, modal ve portal rolleri. Bu parça birçok rotayı tek değişiklikle kapsar.
4. **Sayfa istisnalarını bitir.** İlk dalgada en yoğun panel kaynakları Operatör, mevcut tema ekranı, Firma Bulma, Üretim Emirleri, Web Sayfası ve Sevkiyat. Ardından grafikler, Gantt, CRM, Satış Siparişleri ve Yazılım Görevleri. Her alanı envanterdeki satıra ve yeni rolüne bağla.
5. **Kamu web görünümünü kendi tema kapsamına bağla.** Aynı doğrulama yaklaşımını web için de kullan. Web tema kataloğu kendi sayfa, başlık, içerik, ürün, menü ve alt bilgi rollerini çözsün. HTML içerik yazarı ve belge çıktıları ayrı uygulanabilir kapsamlar olarak işaretlensin.
6. **Kabulü ölç.** Aynı katalog revision, tema, mod ve hesap tercihi aynı CSS değerlerini üretmeli. İlk boyama ve yenileme, iki hesap, masaüstü ve mobil, açık/koyu, portal, tablo, chart ve reduced-motion doğrulanmalı. Bir temada ölçüyü değiştirmek sayfa, modal ve tabloya aynı anda yansımalı. Tema dışı görsel sabit kapısı sıfıra indiğinde yeni sabit girişini CI engellemeli.

## Dosyalar

- [Sabit stil envanteri](sabit-stil-envanteri.csv) dosya, satır, sütun, mekanizma, görsel aile, değer ve eriştiği rotalar
- [Rota kapsamı](rota-kapsami.csv) doğrudan ve ortak bileşen bulguları
- [Rota bağımlılıkları](rota-bagimliliklari.csv) her sayfadan izlenen yerel kaynaklar
- [Kaynak tarama özeti](ozet.json) sayımlar ve Sass ayrıştırma sınıfları
- [Başlıklara ve temaya ait canlı panel ölçümleri](canli-panel-orneklem.json)
- [Kamu web adresleri ve HTTP doğrulaması](web-canli-rotalar.json)
- [Taramayı yeniden üretme betiği](tarama.cjs)
