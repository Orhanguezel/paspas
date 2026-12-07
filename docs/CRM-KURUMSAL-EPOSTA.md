# Paspas CRM’de kurumsal e-postayı bağlama

1. Kendi panel hesabınızla [Görev ve Takip](https://panel.avrasyaotomotiv.net/admin/crm/takip) sayfasını açın.
2. **Kurumsal e-postayı bağla** düğmesine basın. Kurumsal e-posta adresinizin tamamını ve Outlook veya webmail’de kullandığınız **posta parolasını** girin.
3. CRM’den gönderdiğiniz e-postaların yanıtlarını da kontrol etmek istiyorsanız ilgili kutuyu işaretleyin.
4. **Bağlan ve doğrula** düğmesine basın. Bu işlem posta hesabına erişimi sınar. Bağlandıktan sonra adresiniz Kurumsal e-posta bölümünde görünür.

| Ayar | Değer |
| --- | --- |
| Posta sunucusu | `srvm16.trwww.com` |
| SMTP gönderim | Port `465`, SSL/TLS |
| IMAP yanıt kontrolü | Port `993`, SSL/TLS |
| Kullanıcı adı | Tam `@promats.com.tr` adresiniz |

**E-posta gönderme.** Firma kartında **Görüşmeler ve Takip → E-posta hazırla** veya ilgili görevin **E-posta taslağı** ekranını açın. **Kimden** alanından kurumsal hesabı seçip alıcıyı, konuyu, metni ve ekleri gözden geçirin. **Gönder… → Gönderimi onayla** ile gönderin. Posta sunucusu kabul ettiğinde ileti firma geçmişine eklenir.

**Yanıtı kontrol etme.** İlk denemeyi erişebildiğiniz bir alıcı hesabıyla yapın. Alıcı doğrudan **Yanıtla** kullanarak cevap versin. Firma kartında **Görüşmeler ve Takip → Kurumsal e-posta yanıtlarını kontrol et** düğmesine basın. Eşleşen yanıtlar geçmişe eklenir. Kontrol, sunucudaki gelen kutusunu okur. Yalnız Outlook cihazında saklanan ve sunucudan silinmiş eski iletiler bu yolla alınamaz.

**Bağlantı hatası.** Önce adres ve parolayı kurumsal webmail’de kontrol edin. IMAP doğrulaması başarısız olursa yanıt kontrolü kutusunu temizleyip gönderim için bağlanabilirsiniz. Parolanız değiştiğinde **Kurumsal hesabı yönet** üzerinden yeniden bağlayın. Gönderim durumu belirsizse posta sağlayıcısından önceki denemeyi kontrol edin.

**Bağlantıyı kaldırma.** **Kurumsal hesabı yönet → Bağlantıyı kes → Bağlantıyı kaldır** adımlarını izleyin.
