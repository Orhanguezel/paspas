SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='teklifler' AND COLUMN_NAME='iskonto_onay_imzasi');
SET @ddl := IF(@has_col=0,
  'ALTER TABLE teklifler ADD COLUMN iskonto_onay_imzasi CHAR(64) NULL',
  'SELECT 1');
PREPARE migration FROM @ddl;
EXECUTE migration;
DEALLOCATE PREPARE migration;
