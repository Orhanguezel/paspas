# productsPark

## SMTP bağlantı ayarları

`SMTP_CONFIG_SOURCE` tanımsızken veya `database` olarak seçildiğinde SMTP bağlantısı mevcut `site_settings` kayıtlarını kullanır. Sunucudaki `SMTP_*` değerleri bu seçimi kendiliğinden değiştirmez.

Tek kurumsal hesabı sunucudan yönetmek için `SMTP_CONFIG_SOURCE=environment` değerini açıkça seçin. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` ve `SMTP_SECURE` aynı sunucu sürecine sağlanır. `MAIL_FROM` tek bir e-posta adresi olmalıdır.

`SMTP_SECURE=true` bağlantıyı TLS ile başlatır. `SMTP_SECURE=false` SMTP bağlantısında STARTTLS yükseltmesini zorunlu kılar. Ortam ayarları eksik veya geçersiz olduğunda gönderim durur. Bu seçenekte panel kaynak durumunu gösterir. Hesap bilgileri sunucu sürecinde kalır.
