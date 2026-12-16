-- Keep the submitted carton/team split and the rate used at shipment time.
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sevkiyat_kalemleri' AND COLUMN_NAME='koli_sayisi');
SET @ddl := IF(@has_col=0, 'ALTER TABLE sevkiyat_kalemleri ADD COLUMN koli_sayisi int unsigned NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sevkiyat_kalemleri' AND COLUMN_NAME='takim_miktari');
SET @ddl := IF(@has_col=0, 'ALTER TABLE sevkiyat_kalemleri ADD COLUMN takim_miktari decimal(12,4) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sevkiyat_kalemleri' AND COLUMN_NAME='koli_ici_miktar');
SET @ddl := IF(@has_col=0, 'ALTER TABLE sevkiyat_kalemleri ADD COLUMN koli_ici_miktar decimal(12,4) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS sevkiyat_plan_baglari (plan_id CHAR(36) NOT NULL PRIMARY KEY, sevkiyat_id CHAR(36) NOT NULL, KEY idx_spb_shipment (sevkiyat_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
