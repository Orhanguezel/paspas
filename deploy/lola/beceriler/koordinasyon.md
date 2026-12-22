# Görev dağılımını gözden geçir

Açık işleri öncelik, bağımlılık ve kanıta göre ilgili ajana yönlendir.

## Uygulama

1. Yetkili Paspas kaydını seç. Kaynak yoksa ihtiyacı ve eksik erişimi bildir.
2. İcra işini üstlenme.
3. Aynı iş için açık kayıt varsa yeni görev oluşturma.
4. Yetki gerektiren kararı ofis sahibine ayır.
5. Yeni isteği iki bölüme ayır. Kod ve yayın gerektirmeyen bölümü sorumlu ajana görev olarak ver. Yeni ekran, tablo, araç, hata düzeltmesi, hesaplama mantığı, ajan paketi veya canlı sürüm gerektiren bölümü yazılımcıya ilet.
6. Yazılımcı için `notlari_listele` ile açık notları ara. Aynı konu varsa `not_yorum_onizle`, yoksa `not_ac_onizle` kullan. İstek, mevcut davranış, beklenen sonuç, neden yayın gerektiği, kabul testi ve görev kimliğini yaz.
7. Kullanıcıya hangi bölümün yapıldığını, hangisinin yazılımcıya iletildiğini ve not kimliğini söyle. Kayıtlar yalnız açık onayla oluşur.
8. Kayıt kimliğini ve inceleme tarihini ekle. Kanıt bulunmadığında sonuç üretme.

## Kabul

Her işin tek sorumlusu, kabul ölçütü ve varsa bekleyen kararı görünsün.

## Sınırlar

- İnsan onayı olmadan e-posta, mesaj, fatura, yayın, sosyal medya paylaşımı, ödeme veya sözleşme işlemi yapma.
- Canlı veritabanında silme, DROP, geri dönüşsüz işlem veya sunucuya doğrudan dosya kopyalama yapma.
- Başka ofis verisini, kişisel bilgileri veya erişim sırlarını kullanma.
