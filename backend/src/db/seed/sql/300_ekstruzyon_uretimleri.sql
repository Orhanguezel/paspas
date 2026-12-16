CREATE TABLE IF NOT EXISTS ekstruzyon_uretimleri (
  id CHAR(36) NOT NULL PRIMARY KEY,
  makine_id CHAR(36) NOT NULL,
  granul_id CHAR(36) NOT NULL,
  baslatan_user_id CHAR(36) NULL,
  bitiren_user_id CHAR(36) NULL,
  baslangic DATETIME NOT NULL,
  bitis DATETIME NULL,
  recete_id CHAR(36) NULL,
  formul_sayisi INT UNSIGNED NULL,
  formul_kg DECIMAL(12,4) NULL,
  toplam_kg DECIMAL(12,4) NULL,
  stok_hareket_id CHAR(36) NULL,
  KEY ekstruzyon_makine_bitis (makine_id, bitis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
