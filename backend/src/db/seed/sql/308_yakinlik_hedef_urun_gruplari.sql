SET NAMES utf8mb4;

-- Yakınlık bankasının hedef ürün grupları. Kelime bankasındaki ortak arama terimi grupları ürün değildir, burada yer almaz.
CREATE TABLE IF NOT EXISTS arastirma_hedef_urun_gruplari (
  urun_grubu VARCHAR(100) NOT NULL PRIMARY KEY,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO arastirma_hedef_urun_gruplari (urun_grubu)
VALUES ('Promats'), ('Mefatech'), ('SmartPalet'), ('Wogen');

-- 307 karakter seti belirtilmeden çalıştırıldıysa başlangıç önerilerinin metni çift kodlanmıştır.
-- Yalnız o satırlar ve yalnız hiç karar verilmemiş hâldeyken çözülür. Doğru metinde etkisi yoktur.
UPDATE arastirma_yakinlik_iliskileri
SET komsu_aile = CONVERT(CAST(CONVERT(komsu_aile USING latin1) AS BINARY) USING utf8mb4),
    gerekce = CONVERT(CAST(CONVERT(gerekce USING latin1) AS BINARY) USING utf8mb4)
WHERE id LIKE 'a3070001-0000-4000-8000-%'
  AND durum = 'oneri' AND karar_at IS NULL AND updated_by IS NULL
  AND (HEX(gerekce) LIKE '%C383%' OR HEX(gerekce) LIKE '%C384%' OR HEX(gerekce) LIKE '%C385%');
