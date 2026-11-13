SET @exists_revision := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='makine_kuyrugu' AND COLUMN_NAME='islem_surumu');
SET @ddl_revision := IF(@exists_revision=0, 'ALTER TABLE makine_kuyrugu ADD COLUMN islem_surumu INT NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt_revision FROM @ddl_revision;
EXECUTE stmt_revision;
DEALLOCATE PREPARE stmt_revision;
