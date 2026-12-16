# productsPark
### CRM kurumsal posta bağlantısı

`PASPAS_CRM_SMTP_KEY` tanımlandığında CRM’de kurumsal hesap bağlantısı açılır. Anahtar 32 baytın Base64 gösterimidir. Ortak çalışma ortamının sunucuya özel gizli ayar dosyasında saklanır. Kullanıcı bağlantıları bu anahtarla şifrelenir. Anahtar rotasyonu planlanırken mevcut hesapların yeniden bağlanması gerekir.

Dağıtımdan önce `298_crm_smtp_connections.sql` uygulanır. Promats posta sağlayıcısının SMTP 465 ve IMAP 993 erişimleri TLS üzerinden kullanılır. Kullanıcı sunucu adresini değiştiremez. Bağlantı doğrulaması ileti göndermez.
