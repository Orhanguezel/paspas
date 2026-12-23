SET NAMES utf8mb4;

-- Müşteri yakınlık bankası: hedef ürün grubu ile komşu ürün ailesi ilişkileri ve firma kanıtları.
-- Yeni ilişki ve kanıt öneri olarak girer, yalnız insan onayından sonra kullanılır. CRM kayıtlarına dokunmaz.
CREATE TABLE IF NOT EXISTS arastirma_yakinlik_iliskileri (
  id CHAR(36) NOT NULL,
  urun_grubu VARCHAR(100) NOT NULL,
  komsu_aile VARCHAR(160) NOT NULL,
  komsu_norm VARCHAR(160) NOT NULL,
  yakinlik ENUM('guclu','orta','zayif') NOT NULL,
  gerekce TEXT NOT NULL,
  durum ENUM('oneri','onayli','pasif') NOT NULL DEFAULT 'oneri',
  karar_veren CHAR(36) NULL,
  karar_at DATETIME(3) NULL,
  created_by CHAR(36) NULL,
  updated_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_arastirma_yakinlik (urun_grubu, komsu_norm),
  KEY idx_arastirma_yakinlik_durum (durum, urun_grubu)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arastirma_firma_kanitlari (
  id CHAR(36) NOT NULL,
  firma_adi VARCHAR(255) NOT NULL,
  firma_anahtari VARCHAR(400) NOT NULL,
  ulke VARCHAR(100) NULL,
  aile_turu ENUM('hedef','komsu') NOT NULL,
  aile_adi VARCHAR(160) NOT NULL,
  aile_norm VARCHAR(160) NOT NULL,
  kanit_turu ENUM('satis','ithalat') NOT NULL,
  sonuc ENUM('var','yok') NOT NULL DEFAULT 'var',
  yalniz_gtip TINYINT(1) NOT NULL DEFAULT 0,
  rol ENUM('distributor','ithalatci','toptanci','uretici','perakendeci','son_kullanici','belirsiz') NOT NULL DEFAULT 'belirsiz',
  kaynak_url VARCHAR(1000) NULL,
  kanit_metni VARCHAR(1000) NOT NULL,
  inceleme_tarihi DATE NOT NULL,
  durum ENUM('oneri','onayli','pasif') NOT NULL DEFAULT 'oneri',
  kanit_ozeti CHAR(64) NOT NULL,
  karar_veren CHAR(36) NULL,
  karar_at DATETIME(3) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_arastirma_firma_kaniti (kanit_ozeti),
  KEY idx_arastirma_kanit_firma (firma_anahtari),
  KEY idx_arastirma_kanit_aile (aile_turu, aile_norm, durum)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Başlangıç hipotezleri. Firma kanıtı yoktur, onay bekler.
INSERT IGNORE INTO arastirma_yakinlik_iliskileri
  (id, urun_grubu, komsu_aile, komsu_norm, yakinlik, gerekce)
VALUES
  ('a3070001-0000-4000-8000-000000000001', 'Promats', 'Koltuk kılıfı', 'koltuk kilifi', 'guclu',
   'Hipotez: araç içi aksesuar distribütörü aynı müşteriye paspas ve koltuk kılıfını birlikte satar.'),
  ('a3070001-0000-4000-8000-000000000002', 'Promats', 'Direksiyon kılıfı', 'direksiyon kilifi', 'guclu',
   'Hipotez: araç içi aksesuar distribütörü aynı müşteriye paspas ve direksiyon kılıfını birlikte satar.'),
  ('a3070001-0000-4000-8000-000000000003', 'Promats', 'Jant kapağı', 'jant kapagi', 'orta',
   'Hipotez: oto aksesuar toptancısının ürün yelpazesinde paspasla birlikte bulunabilir.'),
  ('a3070001-0000-4000-8000-000000000004', 'Mefatech', 'Kar çorabı', 'kar corabi', 'guclu',
   'Hipotez: kışlık araç ürünleri distribütörü kar çorabını ve metal kar zincirini aynı kanaldan satar.'),
  ('a3070001-0000-4000-8000-000000000005', 'SmartPalet', 'Kar çorabı', 'kar corabi', 'guclu',
   'Hipotez: kışlık araç ürünleri distribütörü kar çorabını ve lastik çekiş cihazını aynı kanaldan satar.'),
  ('a3070001-0000-4000-8000-000000000006', 'Wogen', 'Motosiklet kaskı', 'motosiklet kaski', 'guclu',
   'Hipotez: motosiklet ekipmanı distribütörü kask ve arka çantayı aynı bayilere satar.'),
  ('a3070001-0000-4000-8000-000000000007', 'Wogen', 'Motosiklet aksesuarı', 'motosiklet aksesuari', 'guclu',
   'Hipotez: motosiklet aksesuarı distribütörü arka çantayı aynı bayilere satar.'),
  ('a3070001-0000-4000-8000-000000000008', 'Wogen', 'Motosiklet çantası', 'motosiklet cantasi', 'orta',
   'Hipotez: motosiklet çantası satan firma arka çantayı da ürün yelpazesine alabilir.');
