CREATE TABLE IF NOT EXISTS sevkiyat_ayarlari (
 id tinyint NOT NULL PRIMARY KEY,
 planlama_aktif tinyint NOT NULL DEFAULT 0,
 updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
-- Existing installations stay in planned mode until the guarded settings API changes it.
INSERT IGNORE INTO sevkiyat_ayarlari (id,planlama_aktif) VALUES (1,1);
CREATE TABLE IF NOT EXISTS sevkiyat_islemleri (
 request_id char(36) NOT NULL PRIMARY KEY,
 payload_hash char(64) NOT NULL,
 sevkiyat_id char(36) NOT NULL,
 sevk_emri_id char(36) DEFAULT NULL,
 kaynak varchar(32) NOT NULL,
 actor_id char(36) DEFAULT NULL,
 created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_sevkiyat_islem_header (sevkiyat_id),
 UNIQUE KEY uq_sevkiyat_islem_plan (sevk_emri_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
