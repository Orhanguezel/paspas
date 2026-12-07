SET @crm_takip_eksik := (
  SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'musteriler'
    AND COLUMN_NAME = 'crm_takip_durumu'
);

SET @crm_takip_sql := IF(@crm_takip_eksik,
  'ALTER TABLE musteriler
    ADD COLUMN crm_takip_durumu ENUM(''aktif'', ''beklemede'', ''pasif'') NULL,
    ADD COLUMN crm_bekleme_nedeni VARCHAR(500) NULL,
    ADD COLUMN crm_yeniden_takip_tarihi DATE NULL',
  'DO 0'
);
PREPARE crm_takip_stmt FROM @crm_takip_sql;
EXECUTE crm_takip_stmt;
DEALLOCATE PREPARE crm_takip_stmt;
