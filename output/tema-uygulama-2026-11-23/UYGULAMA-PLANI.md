# Paspas merkezi tema geçişi

Başlangıç yayını `682be29afa5d`. Kaynak denetiminde 75 panel sayfa girişi, 35 Promats web girişi ve ortak bağımlılıkları incelendi.

1. Panelin çözülmüş açık ve koyu paletini Paspas Mevcut kimliğinde sakla. Başlangıç sürümünü geri yüklenebilir tut.
2. OSGB v3 kataloğunu, 13 kaynak temayı, hesap görünümünü ve sürüm geçmişini Paspas yetkilerine bağla. Önizlemeyi geçici uygula.
3. Panel kabuğu, menü, form, kart, tablo ve portal rollerini kök tema kapsamına geçir. Yeni düzen ve yoğunluk tercihlerini ortak bileşenlerde ölç.
4. Sayfa ve ortak uygulama kaynaklarındaki CSS, Tailwind ve JSX görsel değerlerini merkezî kayıtlara taşı. Geometrik hesapları, görsel varlıkları ve içerik değerlerini bağlamına göre doğrula.
5. Promats kamu sitesini ayrı tema ayarlarıyla çalıştır. Yönetim paneli tema tercihi, kamu sitesinin görünümünü değiştirmemeli.
6. Önce izole veritabanında kayıt, tekrar, sürüm çakışması ve geri yükleme işlemlerini doğrula. Kaynak taramasını yinele. Ardından masaüstü ve mobilde görünüm, menü, portal, tablo ve hareketi denetle. Önceki release'i geri dönüş için sakla.
