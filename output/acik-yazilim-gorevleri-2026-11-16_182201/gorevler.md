# Açık yazılım görevleri

İndirme zamanı: 2026-11-16T18:22:01.680231+01:00

Kaynak: https://panel.avrasyaotomotiv.net/admin/yazilim-gorevleri

Kapsam: Çözüldü ve kapatıldı dışındaki tüm görevler. Canlı veritabanından salt okunur, tutarlı anlık görüntü alındı. Panelde durum değişikliği yapılmadı. Eklerin bağlantıları kaydedildi; ek dosyaların kendileri indirilmedi.

Toplam: 8 görev — İncelemede: 2, Açık: 6

## Görev listesi

1. [624A5A31](#624a5a31) — ACİL: Duraklatılan iş atlanıyor, sıradaki iş başlatılıyor ve yanlış tamamlanan iş geri alınamıyor (İncelemede)
2. [D35D4A32](#d35d4a32) — Sevkiyat ekranı: tek satır/toplu sevk, koli+takım girişi, geçmiş filtreleri ve mobil sadeleştirme (İncelemede)
3. [4D1C01AC](#4d1c01ac) — Üretim emirleri: operasyon satırlarında operasyonel yarı mamul adı gösterilsin (Açık)
4. [33BE2B0E](#33be2b0e) — GÜLERYÜZ OTO AVR_STS202600093: tamamlanmış siparişin açık üretim ve sevkiyat listelerinden çıkarılması (Açık)
5. [1B154CC2](#1b154cc2) — Bitiş tarihi tutarsızlığı: üretim emirleri, makine iş yükleri ve Gantt (Açık)
6. [3B32F1F8](#3b32f1f8) — Ultimate dört renk: vardiya üretimleri ile mamul stok girişleri uyuşmuyor (Açık)
7. [941FC7B1](#941fc7b1) — Sevkiyat: açık sipariş detayını sadeleştirme ve geçmişi tarih/müşteri/sipariş bazında gruplama (Açık)
8. [597D98E5](#597d98e5) — Onaylanan arayüz tasarımını uygula: çalışma modelleri, makine düzeni ve birleşik takvim; ERP tasarım standardı (Açık)

<a id="624a5a31"></a>
## 1. ACİL: Duraklatılan iş atlanıyor, sıradaki iş başlatılıyor ve yanlış tamamlanan iş geri alınamıyor

- ID: `624a5a31-e4c2-491b-b11f-5be12a7e6f6e`
- Durum: İncelemede (`in_review`)
- Öncelik: critical
- Sayfa: /admin/operator
- Sayfa başlığı: —
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-13 11:21:29.000000
- Son güncelleme: 2026-11-13 12:54:04.000000

### Açıklama ve yorum geçmişi

**2026-11-13 11:21:29.000000 — Hidayet Taşdöven — report**

13.11.2026 — Kullanıcı için çok önemli, yüksek öncelikli üretim akışı hatası.

Olay Enjeksiyon 1 / 900 T (ÖN) altındaki işlerde görülüyor. Kullanıcı ilk anlatımda Enjeksiyon 2 demiş olsa da ekran ve ERP kayıtlarında ilgili Kırmızı/Silver işleri Enjeksiyon 1'e ait.

Akış:
1. UE-2026-0204 / Orbital Kırmızı Aramamul Sol çalışıyordu. Kullanıcı işi duraklatıp yaklaşık bir saat sonra yeniden başlattığında Kırmızı yerine UE-2026-0206 / Orbital Silver Aramamul Sol çalışıyor göründü.
2. Kontrolde Kırmızı duraklatildi ve gerçek bitişsiz; Silver calisiyor ve gerçek başlangıcı 13.11.2026 14:04:45 Türkiye saatiydi. Silver hedefi 420, kayıtlı üretimi 0 idi. Yeniden başlatmanın Silver'ı hangi kullanıcı/istek/işlemle seçtiği işlem geçmişinden doğrulanmalı.
3. Kullanıcı Silver aktifken Kırmızı'ya işlem yapamadığını bildirdi. Ardından Silver'ı “Bitir” ile kapattı; bitirirken üretim miktarı girmediğini belirtti. Bu işlem gerçek kullanıcı eylemidir.
4. Son görüntüde makine boş; Kırmızı ilk kartta “DEVAM ET”, Mavi UE-2026-0200 ikinci kartta “BAŞLAT”, Karbon UE-2026-0202 sırada. Üstteki büyük “Sıradaki işi başlat” butonu ise ilk karttaki Kırmızı'yı atlayıp Mavi'yi gösteriyor.
5. Kullanıcıya Kırmızı kartındaki DEVAM ET ile devam edip aktif emir numarasını doğrulaması söylendi; bunu yaptığı henüz doğrulanmadı.

İstenen düzeltme:
- Duraklatılan işe devam etme işlemi açıkça aynı makine ve aynı üretim emri/operasyon kimliğine bağlanmalı. Kırmızı'ya devam talebi başka işi başlatmamalı.
- Duraklatılan ilk iş mevcutsa büyük ana işlem “Kırmızı / UE-2026-0204 işine devam et” şeklinde bu işi önceliklendirmeli. Üst öneri, kart sırası ve gerçek başlatılacak iş tutarlı olmalı. Farklı işe geçiş kullanıcı tarafından açıkça seçilip doğrulanmalı.
- İstemci ve sunucu emir kimliğini, beklenen mevcut durumu ve makinenin aktif işini doğrulasın. Eski ekran/önbellek, çift dokunma ve eşzamanlı istek başka işi yanlışlıkla başlatmasın. Aynı makinede eşzamanlı iki aktif iş oluşmasın.
- Yanlış başlangıçtan kullanıcı kontrollü dönüş sağlansın; aktif işi kapatmak için fiilen tamamlanmamış ürünü “Bitir” ile tamamlamaya zorlayan akış giderilsin.
- “Bitir” işleminin sıfır veya hedef altı üretimde davranışı incelensin. Üretim ekleme, oturumu bitirme, kısmi bitirme ve emri tamamlamanın anlamları açık olsun. Eksik miktar varken tüm sipariş/emir tamamlandı sayılmasın; kullanıcıya etkisi açıklansın ve uygun doğrulama yapılsın.

Mevcut kayıtların düzeltilmesi:
Silver 0206'nın yanlış başlangıç ve sıfır üretimle bitiş kayıtlarını, varsa üretim/fire/stok hareketleri ve işlem geçmişiyle kontrol edin. Gerçekte üretilmeyen Silver işi yeniden uygun bekleyen duruma alınmalı, yanlış zaman kayıtları izlenebilir biçimde düzeltilmeli. Kırmızı'nın mevcut durumu önce yeniden okunmalı; kullanıcı devam ettirdiyse bu yeni hareket korunmalı. Fiilî üretim ve stokları uydurma miktarla düzeltmeyin. Yapılan düzeltmeleri kullanıcıya bildirin.

Kabul testleri:
- Kırmızı çalışıyor → duraklat → bir saat sonra devam et: aynı emir aktif olur, Silver bekler.
- İlk kart duraklatılmışken ana başlat/devam butonu kartla aynı işi hedefler.
- Yanlış başlayan işi kontrollü geri alma ve ardından Kırmızı'ya devam etme denenir.
- Sıfır/eksik üretimle bitirme işlemi veri ve durumları tutarlı yönetir.
- Eski açık ekran, yenileme, çift tıklama ve eşzamanlı başlangıçlarda iş kimliği korunur.
- Operatör, İş Yükleri ve Gantt aynı aktif işi/sırayı gösterir.

Ekran okunabilirliği düzeltmeleri sırasında bu gerçek üretim akışı hatası öncelikli ele alınmalı. Kök nedeni ve mevcut Silver/Kırmızı kayıtları için yapılan işlemleri görevde raporlayın.

**2026-11-13 12:54:04.000000 — Promats Desk — solution**

624A5A31 düzeltildi ve canlıya alındı.

Kök neden: Operatör ekranı yalnız calisiyor kaydını aktif kabul ediyor; ana buton yalnız bekliyor listesinden iş seçiyordu. Duraklatılan Kırmızı böylece ana öneride atlanıyordu. Sunucuda da duraklatılmış iş, başka iş başlatmayı engellemiyordu. Denetim kaydı Silver 0206 için 13.11.2026 14:04:45 Türkiye saatinde /operator/baslat isteğini; 14:17:13'te sıfır üretimle /operator/bitir işlemini doğruluyor. Bu olay bir devam-et isteğinin başka kimliğe dönüşmesi değil, ekranın başka işi önermesi ve ayrı başlatma isteğinin kabul edilmesi. Kırmızı 0204 için 14:19:27'deki gerçek devam-et hareketi korundu.

Uygulama:
- Ana alan çalışan işi, yoksa sıra numarasına göre ilk duraklatılmış işi seçiyor. DEVAM ET üzerinde emir numarası açık. Bekleyen başka işe geçiş ayrıca seçilip onaylanıyor.
- Başlat/devam/duraklat/bitir/günlük üretim/geri alma istekleri kuyruk, makine, emir, operasyon kimliği ve beklenen kayıt sürümünü taşıyor. Eski ekran reddediliyor. Makine satırı kilidi eşzamanlı başlangıçları sıralıyor; çift dokunma istemcide de kilitleniyor.
- Bitirme miktarı otomatik doldurulmuyor. Toplam net üretim hedefe erişmediyse tamamlamaya izin verilmiyor; Günlük Üretim ile kayıt ve Duraklat ile ara verme yönlendirmesi gösteriliyor. Kendi montaj/stok etkileri tamamlama ile aynı veritabanı işlemi içinde.
- Yanlış başlangıç için Geri al; tamamlanan işler için Tamamlanan işleri göster / geri al eklendi. Neden zorunlu. Gerçek üretim varsa miktarlar korunarak tamamlanan iş duraklatılmış açılır. Üretimsiz iş bekleyen sıraya döner. Stok düzeltmeleri yalnız doğrulanan sıfır üretimli hatalı kapanışın kendi hareketlerine uygulanır; belirsiz hareket veya yetersiz mamul stoku varsa tüm işlem reddedilir.
- Ters kayıtlar siparişin üretilen miktarına da yansır; geri alınmış montaj üretilmiş gibi sayılmaz.

Canlı veri düzeltmesi yeni operatör ekranından yapıldı:
- Silver UE-2026-0206 tamamlandi -> bekliyor. Kuyruk ve operasyonun yanlış gerçek başlangıç/bitişi temizlendi; emir planlandı durumuna döndü. Sıfır üretim günlüğü silinmedi, iptal açıklaması eklendi. Önceki zamanlar ve geri alma nedeni denetim kaydında saklandı.
- Sıfır üretimle kapanışın oluşturduğu 174 takımlık otomatik montajın 11 hareketi, 11 ayrı ters kayıtla düzeltildi. Orijinal hareketler silinmedi. Her ilgili üründe bu emrin orijinal ve ters hareket toplamı sıfır. Takibi kapalı bileşenlerin stoklarına yazılmadı. Fiilî üretim miktarı uydurulmadı.
- Kırmızı UE-2026-0204 calisiyor kaldı. Üretim, fire, gerçek başlangıç/bitiş ve mevcut kuyruk alanları önceki snapshot ile aynı. Kırmızı'nın devam hareketine dokunulmadı.

Doğrulama:
40 test geçti: 16 gerçek izole MySQL kabul testi ve 24 kuyruk/miktar hesabı testi. Backend ve panel derlemeleri, panel TypeScript kontrolü geçti. Canlı arayüzden Silver geri alma başarılı; denetim kaydı 11 ters hareketi doğruluyor. Operatör, İş Yükleri ve Gantt Kırmızı'yı çalışan, Silver'ı sıra 3 bekleyen gösteriyor. 1365 ve 390 px tarayıcı kontrolü; taşma ve uygulama/konsol hatası yok. Duraklatılmış ana buton, aynı emre devam, onaylı farklı işe geçiş ve sıfırla bitirmeyi engelleme ayrıca tarayıcıda yalıtılmış API yanıtlarıyla sınandı; gerçek Kırmızı üretimi test için duraklatılmadı.

Sürüm: ec61fd3 / 20261113T125031Z-ec61fd303d9c. Önceki sürüm ve veri yedeği korundu. Talep sahibinin operatör ekranındaki günlük kullanımla son kontrolü için incelemeye açıldı.


<a id="d35d4a32"></a>
## 2. Sevkiyat ekranı: tek satır/toplu sevk, koli+takım girişi, geçmiş filtreleri ve mobil sadeleştirme

- ID: `d35d4a32-4002-458e-9575-b68fcae1cee3`
- Durum: İncelemede (`in_review`)
- Öncelik: normal
- Sayfa: /admin/sevkiyat
- Sayfa başlığı: —
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-13 12:19:54.000000
- Son güncelleme: 2026-11-13 13:49:07.000000

### Açıklama ve yorum geçmişi

**2026-11-13 12:19:54.000000 — Hidayet Taşdöven — report**

Kullanıcıyla kesinleştirilen Sevkiyat ekranı düzenlemeleri:

1. TEK LİSTE VE FİLTRELER
Ana liste sipariş bazında olsun. Üstte üç filtre seçeneği:
- “Sevk bekleyenler” varsayılan. Tamamen sevk edilmemiş siparişler.
- “Tümü”. Sevk bekleyen ve geçmişte sevk edilmiş siparişler.
- “Geçmiş sevkiyatlar”. En az bir gerçekleşmiş fiziksel sevkiyatı bulunan siparişler ve altlarında yalnız gerçekleşmiş sevkiyat hareketleri. Kısmen sevk edilmiş siparişin geçmiş hareketleri de bu kapsamda görünmeli; geçmiş yalnız tamamen kapanmış siparişlerle sınırlanmamalı. Bu filtrede kalan miktar ayrıca bilgi olarak gösterilebilir.
Müşteri, ürün, sipariş ve mümkünse sevk numarası araması filtrelerle birlikte çalışsın. Tarih filtresi geçmişte fiziksel sevk tarihine göre uygulanmalı.
“Fiziksel sevkiyat geçmişi” ve “Eski sevk planları/geçmiş” şeklindeki iki ayrı sürekli liste tek düzen altında sadeleştirilsin. Geçmiş planlar ile gerçekleşen fiziksel sevkiyat ilişkileri incelensin, aynı sevk iki kez sayılmasın. Eski kayıtlar müşterisi, ürünleri, miktarı ve tarihiyle ulaşılabilir olsun; “Önceki kayıt” tek başına anlamlı bir açıklama değildir. İptal edilmiş planlar gerçekleşmiş sevkiyat sayılmasın; gerektiğinde ayrı durum filtresiyle erişilebilsin.

2. SİPARİŞ BAŞLIĞI VE SATIRLAR
Başlıkta müşteri, sipariş no, kalem sayısı ve doğru birimle siparişten kalan miktar gösterilsin. “Sevk bekleyen” stok miktarıyla karıştırılmasın. Farklı birimler tek toplam yapılmasın. Sayılar okunur binlik ayıracıyla gösterilsin.
Mevcut “Fiziksel sevk et” butonu “Toplu Sevk Et” olarak adlandırılsın. Yanında ayrı aşağı ok sipariş satırlarını açıp kapatsın. Görsel yaklaşım üretim emirlerindeki açılır satır düzenine benzer, ancak sevkiyata özgü sade bilgilerle olsun.
Açılan her ürün satırında ürün adı/kodu, sipariş miktarı, sevk edilen toplam, kalan, kullanılabilir stok ve “Sevk Et” butonu gösterilsin. Bu buton yalnız o sipariş satırının giriş ekranını açsın.
“Toplu Sevk Et” mevcut fiziksel sevk giriş ekranını siparişin sevk bekleyen tüm satırlarıyla açsın. Yalnız miktar girilen pozitif satırlar işleme alınsın. Buton doğrudan sevk kaydetmesin.
Sipariş ve tek satır farklı zamanlarda kısım kısım sevk edilebilsin. Her sevkiyat ayrı tarih/sevk no/miktar kaydıyla ilgili sipariş altında gösterilsin. Örnek 600 hedef, önce 200 sonra 150 sevk → toplam 350, kalan 250. Tamamı sevk edilen sipariş “Tamamı sevk edildi” olarak geçmişte erişilebilir olsun.

3. KOLİ + TAKIM GİRİŞİ
Tek satır ve toplu ekranda aynı hesap kullanılmalı. Alan adları tam olarak “Koli” ve “Takım” olsun; “İlave” ifadesi kullanılmasın.
İki alan birbirinden bağımsız miktar girişidir. Toplam takım = koli sayısı × ürünün koli içi takım miktarı + takım alanındaki miktar.
1 koli=6 takım için 10 koli + 3 takım → TOPLAM 63 takım. Koli boş, takım 63 → toplam 63 takım. Boş alan hesapta sıfır sayılsın. Kullanıcı tüm sevkiyatı yalnız takım olarak girebilir. Takım miktarı otomatik koliye çevrilmesin, alanlar birbirini otomatik doldurmasın/değiştirmesin. 0 koli + 15 takım da geçerli bir giriştir.
Girişler başlangıçta boş olsun; stok veya kalan miktar otomatik sevk miktarı olarak doldurulmasın. Aşağı/yukarı artırma-azaltma okları kaldırılıp doğrudan sayısal giriş sağlansın. Negatif/geçersiz girişler engellensin. Altında okunabilir “1 koli = 6 takım” ve büyük “Toplam sevk: 63 takım” gösterilsin. Sunucu da toplamı yetkili dönüşüm kaynağıyla doğrulasın.
Dönüşüm eksikliği otomatik yazılım hatası sayılmasın. Doğrulanan örnek: Maximum Siyah 1112 101 kartında koli çarpanı 5; Carub Krom Mavi 1115 213 kartında birimDonusumleri boş. Koli alanı her üründe görünsün; dönüşüm tanımsızsa açıklamayla pasif ve “Koli içi miktar tanımlanmamış” yazsın, takım girişine izin verilsin. Eksik oran tahmin edilmesin. Ürün tanımı sonradan değişse de eski sevkiyatın kaydedilmiş toplamı ve kullanılan oranı tarihsel olarak korunmalı.

4. MOBİL VE OKUNABİLİRLİK
Telefonda dar küçük modal yerine tam ekran fiziksel sevk formu kullanılsın. Ürün adları, siparişten kalan ve kullanılabilir stok okunabilir büyük puntolarla ayrı gösterilsin. Koli/Takım girişleri büyük ve dokunmaya uygun olsun, dar ekranda alt alta yerleşsin. Teknik ayrıntı ve gereksiz tekrarlar ana ekranı doldurmasın. Altta büyük “Sevkiyatı tamamla” butonu görünür kalsın; klavye alanları ve butonu örtmesin. Masaüstünde de sade/hizalı yerleşim kullanılsın.

5. MEVCUT AKIŞLA UYUM VE KAYIT TUTARLILIĞI
Daha önce istenen “Sevkiyat planlama aktif” ayarıyla uyumlu olsun. Kapalı modda doğrudan sipariş sevkiyatı, açık modda onaylı plan akışı ve bunların yetkileri korunsun.
Onayda güncel sipariş kalanı ve kullanılabilir stok sunucuda yeniden kontrol edilsin. Stok düşümü, sevkiyat hareketi ve sipariş sevk toplamı birlikte güncellensin. Eşzamanlı tek satır/toplu işlem ve tekrar gönderim fazla/mükerrer sevke neden olmasın. Aynı sevkiyat filtreler veya geçmiş birleştirmesi nedeniyle çift sayılmasın.
Mevcut “stok” alanının toplam/kullanılabilir stok anlamı kontrol edilsin. Özellikle rezerve stok bulunan ürünlerde doğru sevk edilebilir miktar ve rezervasyonun hangi siparişe ait olduğu hesaba katılsın.

Kabul örnekleri:
- Sevk bekleyenler/Tümü/Geçmiş sevkiyatlar filtreleri kısmi ve tam sevkiyatta doğru kapsamı gösterir.
- Aynı satır iki ayrı tarihte sevk edilir, geçmiş ve kalan doğru hesaplanır.
- 10 koli+3 takım, yalnız 63 takım ve yalnız koli girişleri doğru toplam üretir; dönüşümsüz üründe takım girişi çalışır.
- Toplu ekranda boş satırlar sevk edilmez.
- Mobilde ürün, miktarlar ve butonlar yakınlaştırmadan okunur.
- Mevcut eski plan/sevk kayıtları kaybolmaz ve çift sayılmaz.

**2026-11-13 13:49:07.000000 — Promats Desk — solution**

D35D4A32 uygulandı ve canlıya alındı.

1) Tek sipariş listesi
Varsayılan Sevk bekleyenler, Tümü ve Geçmiş sevkiyatlar filtreleri eklendi. Ana başlık müşteri, sipariş no, gerçek kalem sayısı ve siparişten kalan miktarı gösteriyor. Farklı birimler ayrı toplanıyor; sayılar binlik ayıracıyla okunuyor. Müşteri/ürün/sipariş/sevk no araması sipariş bazında çalışıyor. Geçmiş tarih filtresi fiziksel sevk tarihine, ekrandaki Türkiye günüyle aynı sınırlara göre uygulanıyor. Kısmen sevk edilmiş siparişler de geçmişte mevcut. Tamamlanan siparişlerde Tamamı sevk edildi gösteriliyor.

2) Tek satır ve toplu sevk
Toplu Sevk Et miktar girişini açıyor; kayıt oluşturmuyor. Ayrı aşağı ok sipariş satırlarını açıyor. Satırda ürün adı/kodu, sipariş, sevk edilen, kalan ve kullanılabilir stok var. Sevk Et yalnız seçilen satırı açıyor. Toplu form sevk bekleyen satırları açıyor ve yalnız pozitif miktar girilen satırları gönderiyor. Her sevkiyat kendi numarası/tarihiyle sipariş altında gösteriliyor. Siparişten kalan, stok veya açık plan miktarıyla karıştırılmıyor.

3) Koli ve Takım
Alanlar başlangıçta boş ve birbirinden bağımsız. Toplam = koli × yetkili ürün dönüşümü + takım. 10 koli + 3 takım (oran 6) ve yalnız 63 takım aynı toplamı veriyor. Yalnız koli ve 0 koli + 15 takım da geçerli. Otomatik koliye çevirme veya stok/kalan miktarını doldurma yok. Artırma/azaltma okları kaldırıldı; büyük doğrudan sayısal giriş var. Negatif/geçersiz değerler engelleniyor. Koli oranı yoksa alan açıklamayla pasif, Takım açık. Eksik oran tahmin edilmiyor. Sunucu toplamı ve güncel oranı yeniden doğruluyor; kullanılan koli/takım/oran sevkiyat satırında tarihsel olarak saklanıyor. Eski kayıtların bilinmeyen giriş ayrıntıları doldurulmadı.

4) Mobil
Telefon formu tam ekran; ürün adı, kalan ve kullanılabilir stok büyük ve ayrı. Koli/Takım alt alta. Alt tamamla alanı görünür alan yüksekliğiyle uyumlu; güvenli kenar boşluğu korunuyor. 390×844 ve görünür alan 500 px'e daraltılarak kontrol edildi. Masaüstü 1365 px kontrolü de geçti.

5) Planlama, yetki ve veri tutarlılığı
Canlıdaki planlama kapalı ayarı korundu. Açık modda yalnız onaylı planlar fiziksel sevke alınır; aynı siparişin birden fazla onaylı planı tek toplu sevkiyatta atomik işlenebilir. Mevcut planlama/onay araçları isteğe bağlı bölümde korunuyor. Plan görevleri kapanıyor ve mevcut tamamlanan sevkiyat otomasyonları korunuyor. Yetkiler korunuyor.
Sunucu güncel sipariş kalanını, plan onayını ve kullanılabilir stoğu kilit altında tekrar kontrol ediyor. Başka siparişlerin plan rezervasyonları ve üretim rezervasyonları korunuyor; yalnız seçilen onaylı planların kendi rezervasyonu sevke dahil ediliyor. Aynı ürün birden fazla satırda varsa toplam kontrol ediliyor. Stok düşümü, fiziksel kayıt, plan ve sipariş durumu aynı transaction içinde. İstek anahtarı tekrarı mükerrer sevk oluşturmuyor; aynı anahtarla farklı içerik reddediliyor.

6) Eski geçmişin doğrulanması
Fiziksel sevk toplamının tek kaynağı sevkiyat satırları. Planlar ayrı metadata olarak gösteriliyor; aynı sevke tekrar miktar eklenmiyor. İptal planları yalnız Tümü/Plan durumu filtresinden erişilebilir, gerçekleşmiş sevkiyat sayılmıyor. Sürekli iki geçmiş listesi kaldırıldı.
Canlı denetimde eski sipariş ve kalem kaydı bulunmayan 13 fiziksel satır tespit edildi. Kayıtlı müşteri, ürün, miktar ve tarihleriyle müşteri arşiv gruplarına dahil edildi. Sipariş ilişkileri tahmin edilmedi ve kaynak kayıtlar değiştirilmedi.

Kabul kanıtı
- 25 gerçek izole MySQL testi geçti (120 assertion): 600 -> 200 + 150 -> toplam 350/kalan 250; ayrı tarihler, kısmi/tam geçmiş, Türkiye günü sınırı, arama, eski/bağsız kayıtlar, koli alternatifleri ve tarihsel oran, eksik/değişmiş oran, rezervasyon sahipliği, onaylı toplu sevk, eşzamanlı tek/toplu ve tekrar gönderim.
- İzole tarayıcı akışında 4 doğrudan kısmi sevk ve iki onaylı plandan tek fiziksel toplu sevk tamamlandı. Boş satırlar gönderilmedi. Yeni kayıtlar test veritabanında oluşturuldu.
- Canlıda 126 fiziksel sevkiyat/126 satırın tamamı ve 147 eski plan birebir ID karşılaştırmasıyla erişilebilir. Kısmi sevki olan 11 sipariş geçmişte. Mükerrer fiziksel satır yok. Sevk no araması ve fiziksel tarih filtresi geçti.
- Canlı masaüstü/mobil: tek satır ve toplu form boş açılıyor; gerçek oran 6 ile 10+3=63; geçmiş ve iptal plan filtresi çalışıyor; yatay taşma, uygulama veya konsol hatası yok. Canlı form testinde fiziksel sevk gönderilmedi.
- Yayın öncesi/sonrası 15 korunan tabloda eski alanlar ve kayıtlar aynı: stok, dönüşüm, sipariş, plan, fiziksel sevkiyat, hareket, rezervasyon ve üretim verileri korundu. Şema eklemeleri ayrı uygulandı; yedek ve önceki sürüm tutuldu.
- Backend/panel derlemeleri ve panel TypeScript kontrolü geçti. API, panel ve genel HTTP kontrolleri 200.

Sürüm: 5a57c98 / 20261113T134350Z-5a57c983fa22. Talep sahibinin günlük kullanım ve gerçek telefonla son kontrolü için incelemeye açıldı.


<a id="4d1c01ac"></a>
## 3. Üretim emirleri: operasyon satırlarında operasyonel yarı mamul adı gösterilsin

- ID: `4d1c01ac-b85f-4b0d-9957-b9ae8ec0bbc8`
- Durum: Açık (`open`)
- Öncelik: normal
- Sayfa: /admin/uretim-emirleri
- Sayfa başlığı: Üretim Emirleri
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 08:11:27.000000
- Son güncelleme: 2026-11-16 08:11:27.000000

### Açıklama ve yorum geçmişi

**2026-11-16 08:11:27.000000 — Hidayet Taşdöven — report**

Sorun: Üretim Emirleri ekranında UP-2026-0052 / UE-2026-0207 altında açılan operasyon satırları aynı ana ürün adıyla (PROTON SİYAH - LEADER) gösteriliyor. Alt açıklama da '1117 101 · UE-2026-0207 · Parça · PROTON SİYAH - LEADER' şeklinde. Genel 'Parça' ifadesi hangi operasyonel yarı mamulün üretildiğini açıklamıyor. Operatör ekranındaki '1117 101 · Proton Siyah Aramamul Sol' ifadesi kullanıcı tarafından doğru olarak doğrulandı.

İstenen düzenleme:
1. Üst üretim emri/ana ürün satırında PROTON SİYAH - LEADER adı korunsun.
2. Açılan her operasyon satırının ana başlığında o operasyonun kendi operasyonel yarı mamul adı gösterilsin. Örneğin devam eden ilgili operasyon: Proton Siyah Aramamul Sol. Tamamlanmış diğer operasyon kendi gerçek yarı mamul adını göstermeli; bütün satırlara aynı Sol adı yazılmamalı.
3. Alt bilgide ilgili ürün/yarı mamul kodu ve üretim emri numarası bulunsun. Bu örnekte 1117 101 · UE-2026-0207. Genel 'Parça' metni ve tekrarlanan ana ürün adı kaldırılarak okunurluk artırılsın.
4. Montaj etiketi operasyon türünü belirten ayrı bir etiket olarak korunabilir; yarı mamul adının yerine kullanılmasın.
5. Operatör ekranı ve üretim emirlerindeki operasyon adı aynı operasyonel yarı mamul kaydından çözümlensin. Yalnız örneğe özel sabit metin yazılmasın; tüm ürün ve operasyonlarda geçerli olsun.

Kapsam: Adlandırma ve gösterim düzeltmesidir. Miktar, birim, reçete, stok, operasyon sırası ve iş durumları değiştirilmemeli.

Kabul kontrolü: UE-2026-0207'nin tamamlanan ve devam eden operasyonları ayrı ayrı kontrol edilsin; her satır doğru yarı mamul adını göstermeli ve aynı operasyon operatör ekranıyla eşleşmeli. Üst satır ana ürün adı korunmalı. Diğer bir sağ/sol operasyon örneğinde de doğrulansın. Mobilde metin okunabilir olmalı.


<a id="33be2b0e"></a>
## 4. GÜLERYÜZ OTO AVR_STS202600093: tamamlanmış siparişin açık üretim ve sevkiyat listelerinden çıkarılması

- ID: `33be2b0e-d4ed-488c-887c-c84b2edad811`
- Durum: Açık (`open`)
- Öncelik: high
- Sayfa: /admin/satis-siparisleri
- Sayfa başlığı: Satış Siparişleri
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 08:15:12.000000
- Son güncelleme: 2026-11-16 08:15:12.000000

### Açıklama ve yorum geçmişi

**2026-11-16 08:15:12.000000 — Hidayet Taşdöven — report**

Kullanıcı teyidi: GÜLERYÜZ OTO, AVR_STS202600093 siparişinin fiziksel üretimi ve sevkiyatı bitmiştir. Veri girişi ve olası yazılım tutarsızlıkları nedeniyle sipariş açık görünmektedir. Kullanıcı bu siparişin açık sipariş/üretim takibi ve sevk bekleyenler ekranından kaldırılmasını istemektedir.

Kontrol edilen kayıt: sipariş id 8aa3d2b3-4cd6-472f-9f05-f46ba8473dcc, isActive=true, kilitli=true, durum=kismen_sevk, uretimDurumu=uretimde, sevkDurumu=kismen_sevk. 1118 101 PARS SİYAH - GMAX: sipariş 600, üretim 600, sevk kaydı 290. 1118 104 PARS SİYAH - GMAX - 2 Lİ ÖN -: sipariş 500, üretim 0, sevk kaydı 0. API kalanMiktar=0 alanı sevk bakiyesi gibi yorumlanmamalı; bu kayıtta aktarım miktarıyla ilişkilidir. Kullanıcı eksik kayıtların gerçek tarih/miktar ayrıntılarını vermedi.

İstenen işlem: Bu siparişi gerekçesi ve işlem geçmişi korunarak idari olarak kapatın/arşivleyin. Mevcut güvenli kapatma mekanizması varsa kullanın. Açık sipariş, açık siparişe bağlı üretim takip listesi ve sevk bekleyen sipariş listesinde artık yer almasın; geçmiş/arşiv kayıtlarında erişilebilir kalsın. Bağlı üretim emirlerinin fiilen aktif olup olmadığı kontrol edilmeden topluca durum değiştirilmesin. Ortak kullanılan başka sipariş/üretim kayıtları etkilenmesin.

Veri bütünlüğü: Siparişi silmeyin. Eksik sevkiyat veya üretimi tamamlanmış göstermek için sahte miktar, stok hareketi ya da geçmiş tarihli üretim/sevkiyat oluşturmayın. Kayıt düzeltmesi gerekiyorsa gerçek miktar ve tarihler ayrı doğrulanarak yapılmalı. İdari kapatma, raporlarda eksik kaydı gerçek fiziksel sevk gibi saymamalı. Mevcut stok, mali kayıtlar ve sevkiyat geçmişi korunmalı.

Kontrol: AVR_STS202600093 açık sipariş ve sevk bekleyenler listelerinden çıkmalı; yenileme sonrası da geri gelmemeli. Geçmiş kayıtları ve kapanış gerekçesi erişilebilir olmalı. Başka siparişler etkilenmemeli. Uygulanan yöntem ve varsa sonraki veri düzeltme ihtiyacı kullanıcıya bildirilsin.


<a id="1b154cc2"></a>
## 5. Bitiş tarihi tutarsızlığı: üretim emirleri, makine iş yükleri ve Gantt

- ID: `1b154cc2-268b-4733-8990-c61036726d9e`
- Durum: Açık (`open`)
- Öncelik: high
- Sayfa: /admin/uretim-emirleri
- Sayfa başlığı: Üretim Emirleri / Makine İş Yükleri / Gantt
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 08:30:11.000000
- Son güncelleme: 2026-11-16 08:30:11.000000

### Açıklama ve yorum geçmişi

**2026-11-16 08:30:11.000000 — Hidayet Taşdöven — report**

Kullanıcının bildirdiği durum: 4 PARÇA OTO PASPAS için Üretim Emirleri ekranında bitiş 19.11.2026, Makine İş Yükleri ekranında 24/11 08:58, Gantt'ta güncel tahmini bitiş 24/11 09:01 görünüyor. Kullanıcı hangi tarihe güveneceğini anlayamıyor.

İnceleme: Önce aynı üretim emri, operasyon ve makine karşılaştırıldığını doğrulayın; yalnız ürün adına göre eşleştirmeyin. Önceki örnek UE-2026-0190 / Enjeksiyon 2 / 1198 102 ile ilişkili olabilir, ancak güncel kayıt kimliğini doğrulayın. 19 Kasım tarihinin ilk planlanan bitiş mi, eski hesap mı olduğu araştırılsın; neden kesinleşmeden varsayım yapılmasın. Üç dakikalık farkın veri yenileme anından mı ayrı hesaplamadan mı kaynaklandığı kontrol edilsin.

Beklenen davranış:
1. Üç ekranın Güncel tahmini bitiş bilgisi aynı ortak hesaplama kaynağından gelsin. Aynı veri ve hesaplama anında sonuçlar eşleşsin; ekranlara özel ayrı hesap yapılmasın.
2. Güncel tahmin; kalan miktar, doğru takım/baskı dönüşümü, çevrim süresi, makineye ait geçerli çalışma takvimi ve istisnaları, duraklama durumu ve kuyruk bağımlılıkları üzerinden hesaplansın. Önceden doğrulanan 2 baskı = 1 takım, 32 saniye/baskı kuralı yalnız ilgili operasyonda geçerliyse uygulansın; tüm ürünlere genellenmesin.
3. İlk planlanan bitiş saklanabilir; gösterilecekse 'İlk planlanan bitiş' etiketiyle güncel tahminden açıkça ayrılsın. Eski tarih yalnız 'Bitiş' olarak sunulmasın. Gerçek bitiş de tahmini bitişten ayrı tutulmalı.
4. Ekranların yenileme davranışı uyumlu olsun. Farklı hesaplama anları sonucu değiştiriyorsa gerektiğinde sade bir son güncelleme bilgisi gösterilsin; okunurluğu düşüren teknik açıklamalar eklenmesin.
5. Tahmin hesaplanamıyorsa eski tarihi güncelmiş gibi sunmak yerine kısa ve anlaşılır 'Bitiş belirsiz' açıklaması kullanılsın.

Kabul kontrolü: Aynı üretim emri ve operasyon üç ekranda aynı anda yenilendiğinde güncel tahmini bitiş aynı olmalı. Üretim miktarı güncellemesi, duraklat/devam ve takvim değişimi sonrası üç ekranın aynı veriyi kullandığı kontrol edilmeli. İlk plan ve gerçek bitiş bilgileri korunmalı. Üretim miktarları, stok ve geçmiş kayıtlar sırf tarihleri eşitlemek amacıyla değiştirilmemeli. Değişiklikten etkilenen başka bir makinede de tutarlılık doğrulanmalı.


<a id="3b32f1f8"></a>
## 6. Ultimate dört renk: vardiya üretimleri ile mamul stok girişleri uyuşmuyor

- ID: `3b32f1f8-8aa0-4146-a911-2a9eb0b2a5cd`
- Durum: Açık (`open`)
- Öncelik: high
- Sayfa: /admin/stoklar
- Sayfa başlığı: Stok Hareketleri / Vardiya Analizi
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 08:47:15.000000
- Son güncelleme: 2026-11-16 08:47:15.000000

### Açıklama ve yorum geçmişi

**2026-11-16 08:47:15.000000 — Hidayet Taşdöven — report**

Kullanıcı vardiya analizindeki üretim verilerinin doğru olduğunu teyit ediyor. 13–15 Kasım 2026 Ultimate Star Krom Carub dört renk üretimi ile 05–16 Kasım tarih filtreli stok hareketleri ekran görüntüleri karşılaştırıldığında mamul girişlerinde eksiklik şüphesi var. Aşağıdaki bulgular ekran görüntülerine dayanır; tüm hareketler ve kayıt bağlantıları veritabanından doğrulanmalıdır.

Vardiya net üretimi ve görünen hareketler:
- Kırmızı, mamul 1115 212: 13/11 net 240. Hareketlerde 1115 212 mamule +240 'Montaj tamamlandı: asıl ürün girişi', sağ/sol operasyonel yarı mamul tüketimleri ve ambalaj tüketimleri görünüyor. Görüntülerde eşleşiyor; bağlantıları kontrol edin.
- Mavi, mamul 1115 213: 13/11 net 240. Hareketlerde Orbital Mavi Aramamul Sol 1116 213-L +240 günlük üretim girişi görünüyor; buna karşılık mamul girişi paylaşılan görüntülerde görünmüyor.
- Silver, mamul 1115 214: 14/11 net 485. Hareketlerde Orbital Silver Aramamul Sol 1116 214-L +485 günlük üretim girişi var; karşılık gelen mamul girişi görünmüyor.
- Karbon, mamul 1115 211: 14/11 net 350, fire 35; 15/11 ayrı net 407 ve net 35 kayıtları. Net toplam 792. Hareketlerde Orbital Karbon Aramamul Sol 1116 211-L için +350, +407 ve +35 girişler var; karşılık gelen mamul girişleri görünmüyor. 14/11 fire 35 ile 15/11 net üretim 35 farklı kayıtlardır; karıştırmayın.

Dört rengin net üretim toplamı 1.757 takım. Görüntülerde mamul girişi eşleşen 240; kalan 1.517 için mamul hareketi doğrulanmalı. Bu sayı kesin mevcut stok açığı değildir: diğer giriş/çıkışlar, ters kayıtlar ve tarih aralığı kontrol edilmeden stok bakiyesine eklenmemeli.

Silver geçmiş düzeltmesi: 13/11 eski +174 mamul girişi ve ilgili tüketimler, daha sonraki -174 mamul ters kaydı ve malzeme iadeleriyle geri alınmış görünüyor (624A5A31 açıklamalı). Bu eski işlem 14/11 net 485 üretimin yerine sayılmamalı; geri alınan hatalı başlangıç yeniden canlandırılmamalı. Ters kayıt bağlantıları doğrulansın.

İnceleme: Vardiyada Montaj işaretli bu operasyonların günlük üretimlerinin neden yalnız operasyonel yarı mamule yazıldığı araştırılsın. Günlük üretim, bitir/tamamla ve yanlış başlangıcı geri al akışlarının mamul dönüşümü ve tüketim oluşturma kuralları kontrol edilsin. Tamamlanma durumları, reçeteler ve gerçek operasyon kimlikleri doğrulansın; neden kesinleşmeden yalnız eksik stok ekleyerek geçiştirilmesin. Ekranlar arası saat farkı tek başına ayrı işlem kanıtı sayılmasın; saat dilimi eşleştirilsin.

Beklenen düzeltme: Doğru vardiya/net üretim kayıtları korunsun. Her geçerli üretim kaydı için kurala uygun mamul girişi, sağ/sol yarı mamul tüketimleri ve kartela/etiket/koli tüketimleri birlikte uzlaştırılsın. Ürün reçetesine göre miktar ve birimler doğrulansın; tüm ürünlere sabit oran uygulanmasın. Mevcut hareketler mükerrer oluşturulmasın, silinmiş/geri alınmış işlemler canlandırılmasın. Eksik hareket onarımı izlenebilir, geri alınabilir ve tekrar çalıştırıldığında ek hareket üretmeyecek şekilde yapılsın. Yalnız ekran verilerinden otomatik stok düzeltmesi yapılmasın.

Kabul kontrolü: Dört renk için üretim kaydı–mamul girişi–yarı mamul/ambalaj tüketimi–ters kayıt eşleştirmesi çıkarılsın ve farklar açıklansın. Onarım öncesi/sonrası bakiyeler doğrulansın. Günlük üretim, üretim düzeltme, bitir, duraklat/devam ve yanlış başlangıcı geri al akışları ilgili stok davranışı açısından test edilsin; aynı işlem tekrarı çift giriş/tüketim yaratmasın. Sevkiyatta kullanılabilir stok doğrulansın; diğer ürünler ve doğru geçmiş kayıtlar korunmalı. Kullanıcıya hangi kayıtların neden düzeltildiği ve kalan fark varsa açıklaması bildirilsin.


<a id="941fc7b1"></a>
## 7. Sevkiyat: açık sipariş detayını sadeleştirme ve geçmişi tarih/müşteri/sipariş bazında gruplama

- ID: `941fc7b1-f479-4578-a082-733a4181d72f`
- Durum: Açık (`open`)
- Öncelik: normal
- Sayfa: /admin/sevkiyat
- Sayfa başlığı: Sevkiyat
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 09:03:22.000000
- Son güncelleme: 2026-11-16 09:03:22.000000

### Açıklama ve yorum geçmişi

**2026-11-16 09:03:22.000000 — Hidayet Taşdöven — report**

Amaç: Sevkiyat ekranında yapılacak sevkler ile gerçekleşen sevkiyatların okunabilir, sade ve mobil uyumlu sunulması. Kullanıcı için büyük/okunabilir yazılar ve ana sipariş–ürün satırı ayrımı önemlidir. Aşağıdaki iki talep birlikte uygulanmalı; mevcut toplu/tek satır/kısmi sevk işleyişi ve geçmiş kayıtlar korunmalı.

1. Sevk bekleyenler: Açık sipariş açıldığında yalnız ana sipariş özeti ve sipariş kalemleri gösterilsin.
- Ana kart: müşteri adı, sipariş numarası, kalem sayısı, siparişten kalan toplam (birimiyle), Toplu Sevk Et ve aç/kapat kontrolü.
- Alt ürün kartları: ürün adı/kodu, sipariş miktarı, sevk edilen, kalan, güncel kullanılabilir stok ve satıra özel Sevk Et.
- Bu açılımda Gerçekleşen sevkiyatlar ve Plan kayıtları bölümleri gösterilmesin. Yalnız görünümden kaldırılmalı; veri silinmemeli. Geçmiş sevkler Geçmiş sevkiyatlar görünümünden, planlar kendi ilgili alanından erişilebilir kalmalı.
- Ana sipariş başlığına hafif renk tonu, alt ürün satırlarına küçük girinti/çerçeve farkı uygulanarak hiyerarşi ilk bakışta anlaşılmalı. Mobilde girinti dar tutulmalı; metinler veya giriş alanları sıkıştırılmamalı.

2. Geçmiş sevkiyatlar: Ana liste sipariş kartları yerine gerçekleşmiş sevkiyat kalemlerinin satır listesi olsun.
- Varsayılan gruplama Tarih (fiziksel sevk günü), varsayılan sıralama en yeni tarih-saat üstte. Tarih başlıklarının altındaki sevk satırları doğrudan açık gelsin; her kaydı görmek için sipariş kartı açmak gerekmesin.
- Tek Gruplama seçicisi: Tarih / Müşteri / Sipariş / Gruplamasız. Aynı kayıt havuzu üzerinden görünüm değişsin; ayrı veya mükerrer kayıt oluşturulmasın. Gruplarda satırlar en yeni sevk üstte sıralansın.
- Ana satır bilgileri: fiziksel sevk tarih-saat, müşteri, sipariş numarası, ürün adı/kodu ve sevk miktarı/birimi. Tarih grubu başlığında gün gösteriliyorsa satırda saati göstermek yeterli. Bir sevk belgesinde birden fazla ürün varsa her sevk kalemi ayrı satır olmalı. Aynı sipariş satırının farklı günlerdeki kısmi sevkleri ayrı satır olarak korunmalı.
- Satır detayında sevk numarası, koli/takım ayrıntısı, işlem bilgileri sunulsun. Ana liste gereksiz açıklamalarla kalabalıklaştırılmasın. Koli–takım dönüşümü geçmiş işlemdeki kayıtlı oran/miktar esas alınarak sunulsun; güncel ürün oranıyla geçmiş değiştirilmesin. Eski 'adet' kayıtları doğrulanmadan 'takım' diye yeniden etiketlenmesin.
- Siparişten güncel kalan ve güncel kullanılabilir stok isteğe bağlı satır detayında veya sipariş grubunda gösterilebilir; 'Güncel' etiketiyle ayrılmalı. Geçmiş sevk anındaki stok/bakiye gibi sunulmamalı. Sipariş toplamı ile ürün satırı bakiyesi karıştırılmamalı.
- Arama: müşteri, ürün, sipariş no veya sevk no. Fiziksel sevk başlangıç/bitiş tarih filtresi gruplamanın tamamıyla birlikte çalışmalı. Gruplama aynı filtrelenmiş kayıtları kullanmalı.
- Plan kayıtları geçmiş fiziksel sevkiyat listesine eklenmesin. İptal/ters kayıtlar varsa durumları açık gösterilsin; iptal edilmiş sevk miktarları gerçekleşen sevk toplamına katılmasın. Eski/yeni kaynakların aynı fiziksel sevkiyatını çift saymayın. Sipariş idari olarak kapanmış veya arşivlenmiş olsa da gerçek sevkiyat geçmişi erişilebilir kalmalı.

Örnek (GÜLERYÜZ OTO, AVR_STS202600093): 16.11.2026 10:19 PARS SİYAH - GMAX 116 takım ve 11.11.2026 10:22 aynı ürüne ait eski kayıtta görünen 174 adet, kendi tarihlerinin altında ayrı sevkiyat satırları olarak gösterilmeli. Bu örnekteki eski birim doğrulanmadan dönüştürülmesin. İlgili siparişin kapatılması için ayrı görev vardır; bu talep o veri onarımının yerine geçmez.

3. Görünüm ve kabul kontrolü:
- Mevcut Sevk bekleyenler / Tümü / Geçmiş sevkiyatlar seçenekleri korunsun. Sevk bekleyenler sipariş odaklı, Geçmiş sevkiyatlar sevk satırı odaklı olsun. Tümü görünümünde her iki kapsamın anlaşılır biçimde sunulması ve kayıtların mükerrer görünmemesi sağlansın.
- Mobilde okunabilir puntolar, yeterli dokunma alanları, gerektiğinde alt alta kısa satırlar kullanılsın; geniş tabloyu küçülterek sığdırmayın.
- Bekleyen sipariş açılımında geçmiş/plan bölümleri görünmemeli; ana/alt kart ayrımı belirgin olmalı. Toplu ve tek satır sevk, farklı tarihlerde tekrar kısmi sevk çalışmalı.
- Tarih/müşteri/sipariş/gruplamasız geçişlerinde aynı filtreyle aynı sevkiyat kalemleri eksiksiz ve birer kez görünmeli. Tarih sınırları yerel fiziksel sevk tarihine göre doğru işlemeli.
- Düzenleme üretim, stok, sevkiyat miktarı, sipariş durumu ve geçmiş kayıtları değiştirmemeli.


<a id="597d98e5"></a>
## 8. Onaylanan arayüz tasarımını uygula: çalışma modelleri, makine düzeni ve birleşik takvim; ERP tasarım standardı

- ID: `597d98e5-4212-4345-8eb5-7a09d5340c07`
- Durum: Açık (`open`)
- Öncelik: high
- Sayfa: /admin/makineler
- Sayfa başlığı: Çalışma Düzeni / Vardiyalar / Takvim
- Talep sahibi: Hidayet Taşdöven
- Oluşturulma: 2026-11-16 11:45:16.000000
- Son güncelleme: 2026-11-16 11:45:16.000000

### Açıklama ve yorum geçmişi

**2026-11-16 11:45:16.000000 — Hidayet Taşdöven — report**

KULLANICI KARARI: Sohbette gösterilen tıklanabilir 'promats · Üretim ERP · Çalışma düzeni' taslağı kullanıcı tarafından görsel ve kullanım açısından beğenildi. Kullanıcı renk, font, yerleşim ve etkileşim özellikleriyle uygulanmasını, bundan sonraki tasarımlarda aynı sadelik, anlaşılırlık ve pratikliğin esas alınmasını istiyor. Bu talep yalnız metin/başlık değişikliği değil, onaylanan arayüzün gerçek ERP işlevlerine bağlanmasıdır. Prototip örnek veri ve yerel etkileşim içerir; prototipteki makine atamaları, tarihler, kayıt yöntemleri veya örnek takvim gerçek ERP verisi olarak alınmamalı.

ARAYÜZ VE GEZİNME: Tek çalışma düzeni alanında dört anlaşılır bölüm: (1) Modeller ve vardiyalar, (2) Normal haftalık düzen, (3) Belirli günleri değiştir, (4) Uygulanacak takvim. Makineler listesinden ilgili makinenin çalışma düzenine doğrudan gidilebilmeli; makine bağlamı korunmalı. Tekrarlanan menü/formlar azaltılsın. 'Çalışma Tipi' yerine 'Normal haftalık düzen', 'Düzenle' yerine 'Çalışma düzenini düzenle' kullanılsın.

1. MODELLER VE VARDİYALAR: Önce çalışma modeli, altında vardiya adları ve saatleri tanımlanır. Örnekler: 2×12 (07:30–19:30,19:30–07:30), 3×8 (08:00–16:00,16:00–00:00,ertesi gün00:00–08:00), Kesintisiz24saat. Yeni model oluşturma, vardiya ekleme/düzenleme, aktif/pasif, iş günü başlangıcı. Model listesinde adı, saat özeti, durum ve düzenle yeterli. Gün seçimi bu ekranda yapılmaz. Modeller sabit üç seçenekle sınırlanmasın. Çakışan vardiyalar engellensin; boşluklar açıkça gösterilsin. Gerçek 24 saat başlangıçtan ertesi gün aynı saate kadardır; 23:59 ile bir dakika kaybolmasın. Kesintisiz çalışma ile vardiya analizinin bölümlenmesi ayrı anlamlardır; mevcut raporlar korunmalı.

2. MAKİNE NORMAL HAFTALIK DÜZENİ: Her makineye model seçilir; yalnız o modelin vardiyaları pazartesi–pazar tablosunda gösterilir. Her gün/varidya ayrı seçilebilir, cumartesi/pazar burada normal düzenin parçasıdır. İki makine aynı modelde farklı vardiya/günlerde çalışabilir. Aktif vardiya otomatik tüm makinelere atanmaz. Seçili mevcut düzen yüklenmeli; aktarılmış 24 saat düzenin kutuları sessizce boş gelmemeli. Pazartesiyi hafta içine / tüm günlere uygula kısayolları. Başlangıç tarih-saat ve isteğe bağlı geçici bitiş; bitince önceki geçerli düzene dönüş. Başlangıç alanı ile 'kaydettiğiniz anda geçerli' metni çelişmesin. Kaydetmeden önce okunabilir gün/varidya özeti, tamamen kapalı düzen için açık onay. Eski 00:00–24:00 takvimden 07:30 iş günü modeline geçişte hafta sınırları kaymasın; eşdeğer olmayan düzen korunarak açıkça açıklansın.

3. BELİRLİ GÜNLERİ DEĞİŞTİR: Tatil Günleri, Takvim İstisnaları ve Makine Kapama işlevlerini kullanıcı açısından tek formda toplayın: hangi makineler (tümü/seçilenler), tarih-saat veya gün aralığı, tamamen kapalı / seçilen vardiyalar / özel saatler, neden, kaydetmeden önce sonuç özeti. Çoklu makine farklı modeller kullanıyorsa vardiya eşleştirmesi belirsiz olmamalı. Normalde 5 gün çalışma + istisna hafta sonu çalışma da, normalde 7 gün çalışma + istisna pazar tatili de desteklenmeli. Tam takvim günü kapanışı 00:00–ertesi00:00 aralığını gerçekten kapatmalı, önceki geceden taşan çalışma da bu aralıkta kesilmeli. İş günü vardiya değişikliğiyle bu kapanış farkı açık olmalı. Bakım/tesis kapanışının önceliği ve operatörde başlatma kilidi korunmalı; ek çalışma kapanışı sessizce aşmasın. Kayıt listesinde makine, tarih, gerçek saatler/durum, neden, düzenle/kaldır. Kaldırınca kalan kuralların sonucu yeniden hesaplanır; otomatik 'makine açık' varsayılmaz. Geçmiş kayıtlar taşınarak doğrulandıktan sonra eski ayrı menüler kaldırılabilir; veri silinmesin.

4. UYGULANACAK TAKVİM: Makine ve tarih seçimiyle normal düzen, istisna ve kapanışların birleşmiş gerçek açık/kapalı aralıklarını gösterin. Okunabilir örnek: '16 Kasım Pazartesi ·24 saat açık', '22 Kasım Pazar ·Kapalı'. Gerekirse birden çok saat aralığı; kısa neden/kaynak bilgisi. İş günü başlangıcı/gece yarısı/hafta sınırı açık olmalı. Tek ortak takvim hesabı; Gantt, makine iş yükleri, üretim emirleri ve operatör aynı kuralları kullanmalı.

ONAYLANAN GÖRSEL ÖZELLİKLER: Ferah açık arka plan, opak beyaz paneller, ince nötr kenarlık, yumuşak köşeler; az sayıda mercan/terra vurgu. Açık tema: sayfa #F7F8FA, panel #FFFFFF, ana yazı #172033, ikincil yazı #526074, kenarlık #DCE1E8, hafif vurgu zemini #FFF0EB, ana vurgu #A84635, açık durum #146B51. Koyu tema eşleri: #191D25,#242A35,#EDF0F5,#B9C1CE,#454D5C,#48362F,#FFC1B2,#93DDC1. Koyu temada ana düğme yazısı #271914; açıkta beyaz. Arial/sans-serif, temel16px, satır yüksekliği1.5; başlık24px, bölüm18px, ikincil14px. Panel20px, sayfa24px boşluk; mobil14–16px. Panel köşesi12px, düğme8–9px, dış çerçeve16px. Düğme en az44px, metin kutusu46px, onay kutuları23px. Renk tek başına durum anlatmasın; metin etiketi de olsun. Küçük açıklama yığınları, gereksiz metrik/kart ve yatay taşma olmasın. Mobilde iki sütunlu alanlar tek sütuna; gün–vardiya tablosu okunabilir gün bloklarına dönüşsün. Klavye erişimi, görünür odak ve form etiketleri korunsun.

GENEL ERP TASARIM İLKESİ: Kullanıcı bu sadelik ve pratikliği sonraki yeni/değiştirilen ekranların tasarım standardı olarak istiyor. Önce gerekli bilgi ve ana işlem; ayrıntı ihtiyaç halinde açılır. Kısa anlaşılır Türkçe, büyük okunabilir metin, tutarlı renk/font/boşluk/düğme, belirgin hiyerarşi ve mobil kullanılabilirlik. Ortak tasarım değişkenleri/bileşenleri çıkarılsın. Bu talep ERP'nin bütün mevcut ekranlarını kontrolsüz tek seferde değiştirme kapsamı değildir; çalışma düzeni alanında uygulayın, sonraki ekranlarda aynı standardı kullanın.

UYGULAMA VE DOĞRULAMA: Prototip gerçek kayıt/validasyon/kapasite motorunun yerine geçmez. Bağlı model değişiklikleri tarihli sürümlenmeli; etkilenen makineler gösterilmeli. Geçmiş üretim, vardiya, stok ve rapor verileri değişmemeli. Mevcut takvimler/istisnalar kayıpsız taşınmalı. Çalışan sürüm ve veri geri dönüşü hazırlanmalı, değişiklikler izlenebilir olmalı. Enjeksiyon2 ile sınırlı kalmadan tüm makineler desteklenmeli. 2×12,3×8,24saat; hafta içi/7gün; makinede2/3 vardiya; özel saat; tam gün/gece taşması kapanışı; ileri başlangıç/geçici bitiş/geri dönüş; model sürümü; çakışma; mobil ve masaüstü testleri. Çalışma zamanı değişikliğinde açık işlerin tahmini bitişleri ortak kaynaktan güncellensin. Mevcut üretim başlat/duraklat/devam/bitir akışları bozulmasın. Canlı veride taslaktaki örnek düzenleri otomatik uygulamayın. Kullanıcıya gerçek arayüzü onaylanan tasarımla görsel karşılaştırmalı ve test sonuçlarıyla sunun.

