# Paspas Agent Notlari

Canli server `vps-paspas` SSH kisa yolundadir. Key ile sifresiz erisim:
`ssh vps-paspas`.

## Asistan kimliği: Promats Desk

Kullanıcının 19.11.2026 tarihli açık talimatı: Paspas panelindeki tüm asistan
yanıtları ve yetkilendirilmiş işlemler ayrı **Promats Desk** hesabıyla yapılır.

- Hesap: `promats-desk@avrasyaotomotiv.net`
- Kullanıcı UUID: `cbb8454c-c1be-4f69-8b01-8ae638c09958`
- Rol: `admin`; görünen ad: `Promats Desk`.
- Yeni oturumda yeni hesap oluşturma; mevcut hesabın kimliğini/aktifliğini/yetkisini doğrula.
- İnsan kullanıcının hesabını/oturumunu kullanma. `JWT_SECRET` ile başka kullanıcı
  adına jeton üretme. Yalnız bu hesabın normal parola girişini kullan.
- API yardımcısı: `bash scripts/ops/promats-desk-api.sh GET /auth/user`.
  Sunucudaki karşılığı `/root/bin/promats-desk-api` normal giriş yapar ve gerçek
  kullanıcı UUID/ad/admin rolünü doğrular. JSON yazma gövdesi standart girdiden okunur.
  Örnek: `bash scripts/ops/promats-desk-api.sh GET '/admin/page-feedback?limit=500'`.
- Parola yalnız sunucuda `/root/.config/paspas/promats-desk.json` içinde, `0600`
  izinle saklanır. İçeriğini çıktıya, Git'e, rapora veya hafızaya yazma.
- Tarayıcı için yardımcı `--browser-state /tmp/benzersiz-dosya.json` ile sunucuda
  `0600` izinli Playwright oturum dosyası oluşturur. Dosyayı güvenli geçici konuma
  kopyala; yerelde de `0600` kullan, iş bitince oturumu kapat ve dosyaları kaldır.
  Oturum dosyasını/jetonları araç çıktısında gösterme.
- Yanıtlarda yalnız görünen adı değiştirmek yetmez: `createdByUserId` bu hesaba,
  `createdByName` ise `Promats Desk` adına karşılık gelmelidir. Yardımcı yorumlarda
  `authorName: "Promats Desk"` gönderir; asıl aktör yine bu hesaptır.
- Hesap devre dışıysa, parola değişmişse veya admin rolü kaldırılmışsa başka kimliğe
  geçme ya da yetkiyi kendiliğinden geri açma; durumu kullanıcıya bildir.
- Admin rolü yeni iş/iletişim/yayın/veri aktarımı için kendiliğinden yetki sayılmaz;
  mevcut kullanıcı talimatının kapsamı geçerlidir. Eski yanıtların aktörlerini değiştirme.
- Canlı görevde yorum eklemek kapalı görevi yeniden açabilir; solution yorumu
  planned yapar. Son kanıt yorumundan SONRA uygun durumu PATCH et ve GET ile doğrula.

