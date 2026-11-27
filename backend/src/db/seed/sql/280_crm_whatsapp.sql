SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='crm_company_contacts' AND COLUMN_NAME='whatsapp_enabled');
SET @ddl := IF(@has_col=0,
  'ALTER TABLE crm_company_contacts ADD COLUMN whatsapp_enabled TINYINT UNSIGNED NULL, ADD COLUMN whatsapp_phone VARCHAR(16) NULL',
  'SELECT 1');
PREPARE migration FROM @ddl;
EXECUTE migration;
DEALLOCATE PREPARE migration;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='crm_company_profiles' AND COLUMN_NAME='whatsapp_enabled');
SET @ddl := IF(@has_col=0,
  'ALTER TABLE crm_company_profiles ADD COLUMN whatsapp_enabled TINYINT UNSIGNED NULL, ADD COLUMN whatsapp_phone VARCHAR(16) NULL',
  'SELECT 1');
PREPARE migration FROM @ddl;
EXECUTE migration;
DEALLOCATE PREPARE migration;
