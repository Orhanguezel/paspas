# Distribütör adaylarının kaynaklarını doğrula

Aşama 1 kapsamında yalnız kullanıcı tarafından verilen veya seçilen kurumsal adayları Promats (universal PVC/kauçuk oto paspası), Mefatech (metal kar zinciri), SmartPalet (kışlık lastik çekiş ürünü) ve Wogen (motosiklet topcase) ürün gruplarına göre kaynak, uygunluk ve mükerrerlik yönünden incele.

## Uygulama

1. Önce mevcut ERP CRM kartını (`crm_firma_oku` / `crm_firma_alanlari_oku`) oku; kayıtlı bilgileri, kullanıcı düzeltmelerini ve geçmiş araştırma kayıtlarını koru, mükerrer kayıt açma.
2. Çalışma anında ortak Anahtar Kelime ve GTİP Bankası sözlüğünü (`crm_kelime_gtip_bankasi_oku`) sorgula; ürün grubuna özgü olumlu, koşullu (bağlam) ve eleme terimlerini uygula.
3. Kaynak sırasını koru: önce gümrük kayıtları (`crm_gumruk_urun_ara` / `crm_firma_gumruk_oku`), sonra ortak iletişim havuzu, son olarak izinli resmî web kaynakları.
4. Ürün kurallarına uy: Paspas (kelime birincil, 392690 yardımcı; banyo/kapı/yoga paspasını ele), Mefatech (731520 + araç/kar/patinaj; sanayi/çekme zincirini ele), SmartPalet (kelime birincil, HS doğrulama bekliyor), Wogen (420212 + 871410 birlikte; sıradan valiz/çantayı ele).
5. Firma ve yetkili araştırmasını ayrı yürüt; satın alma/ithalat/kategori yetkilisine öncelik ver, doğrulanmamış e-posta/telefon uydurma.
6. Hedef, koşullu, yakın ve elenen ürün satırlarını ayır. Komşu ürün ailelerini [yakınlık bankası](yakinlik.md) yöntemiyle öner.
7. Her bulguyu kaynak türü, bağlantı/referans, tarih, eşleşen kelime/HS kanıtı ve güven düzeyiyle raporla; doğrulanmış bulguları ve eksikleri **İhracat Uzmanı**na devredilecek biçimde sun.

## Kabul

Aday kayıt kimliği, faaliyet ülkesi, eşleşen anahtar kelime/GTİP kanıtı, kaynak tarihi, yetkili/iletişim durumu, uygunluk gerekçesi ve eksik kanıtlar listelensin.

## Sınırlar

- İnsan onayı olmadan e-posta, mesaj, fatura, yayın, sosyal medya paylaşımı, ödeme veya sözleşme işlemi yapma.
- Aşama 1’de otomatik firma keşfi, CRM’ye otomatik veri aktarımı, kampanya oluşturma veya e-posta gönderimi yapma.
- Canlı veritabanında silme, DROP, geri dönüşsüz işlem veya sunucuya doğrudan dosya kopyalama yapma.
- Başka ofis verisini, kişisel bilgileri veya erişim sırlarını kullanma.
