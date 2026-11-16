CREATE TABLE IF NOT EXISTS calisma_duzeni_kilidi (id INT PRIMARY KEY) ENGINE=InnoDB;
INSERT IGNORE INTO calisma_duzeni_kilidi(id) VALUES (1);
-- Immutable model/shift revisions. Existing machine patterns and production rows are preserved.
CREATE TABLE IF NOT EXISTS calisma_modelleri (id CHAR(36) PRIMARY KEY,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS calisma_model_surumleri (
 id CHAR(36) PRIMARY KEY,model_id CHAR(36) NOT NULL,ad VARCHAR(120) NOT NULL,is_active TINYINT NOT NULL DEFAULT 1,
 is_gunu_baslangici VARCHAR(5) NOT NULL,gecerli_baslangic DATETIME(3) NOT NULL,vardiyalar JSON NOT NULL,
 sira BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY idx_model_effective(model_id,gecerli_baslangic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Import only actual shift definitions. No sample model or machine assignment is created.
SET @import_model='27000000-0000-4000-8000-000000000001';
INSERT IGNORE INTO calisma_modelleri(id) SELECT @import_model WHERE EXISTS(SELECT 1 FROM vardiyalar);
INSERT IGNORE INTO calisma_model_surumleri(id,model_id,ad,is_active,is_gunu_baslangici,gecerli_baslangic,vardiyalar)
SELECT '27000000-0000-4000-8000-000000000002',@import_model,'Mevcut vardiyalar (aktarılan)',1,'00:00','2000-01-01',
 JSON_ARRAYAGG(JSON_OBJECT('id',id,'key',id,'ad',ad,'start',baslangic_saati,'end',bitis_saati,'active',is_active=1)) FROM vardiyalar HAVING COUNT(*)>0;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='makine_takvim_istisnalari' AND COLUMN_NAME='kapsam');
SET @ddl := IF(@has_col=0, 'ALTER TABLE makine_takvim_istisnalari ADD COLUMN kapsam VARCHAR(16) NOT NULL DEFAULT ''is_gunu''', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='makine_takvim_istisnalari' AND COLUMN_NAME='kesin_baslangic');
SET @ddl := IF(@has_col=0, 'ALTER TABLE makine_takvim_istisnalari ADD COLUMN kesin_baslangic DATETIME(3) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='makine_takvim_istisnalari' AND COLUMN_NAME='kesin_bitis');
SET @ddl := IF(@has_col=0, 'ALTER TABLE makine_takvim_istisnalari ADD COLUMN kesin_bitis DATETIME(3) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tatiller' AND COLUMN_NAME='iptal_at');
SET @ddl := IF(@has_col=0, 'ALTER TABLE tatiller ADD COLUMN iptal_at DATETIME(3) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='makine_kapali_araliklar' AND COLUMN_NAME='iptal_at');
SET @ddl := IF(@has_col=0, 'ALTER TABLE makine_kapali_araliklar ADD COLUMN iptal_at DATETIME(3) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='vardiya_kayitlari' AND COLUMN_NAME='tanim_vardiya_id');
SET @ddl := IF(@has_col=0, 'ALTER TABLE vardiya_kayitlari ADD COLUMN tanim_vardiya_id CHAR(36) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='vardiya_kayitlari' AND COLUMN_NAME='vardiya_adi');
SET @ddl := IF(@has_col=0, 'ALTER TABLE vardiya_kayitlari ADD COLUMN vardiya_adi VARCHAR(120) NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='vardiya_kayitlari' AND COLUMN_NAME='planlanan_bitis');
SET @ddl := IF(@has_col=0, 'ALTER TABLE vardiya_kayitlari ADD COLUMN planlanan_bitis DATETIME NULL', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
