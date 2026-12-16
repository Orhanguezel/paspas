SET @crm_firma_ozeti_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_company_profiles'
    AND COLUMN_NAME = 'company_summary'
);
SET @crm_firma_ozeti_sql := IF(@crm_firma_ozeti_exists = 0,
  'ALTER TABLE crm_company_profiles ADD COLUMN company_summary TEXT NULL',
  'DO 0'
);
PREPARE crm_firma_ozeti_stmt FROM @crm_firma_ozeti_sql;
EXECUTE crm_firma_ozeti_stmt;
DEALLOCATE PREPARE crm_firma_ozeti_stmt;
