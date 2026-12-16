SET @crm_profile_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
    AND TABLE_NAME='crm_company_profiles' AND COLUMN_NAME='commercial_details'
);
SET @crm_profile_ddl := IF(@crm_profile_exists=0,
  'ALTER TABLE crm_company_profiles ADD COLUMN commercial_details JSON NULL',
  'SELECT 1');
PREPARE crm_profile_stmt FROM @crm_profile_ddl;
EXECUTE crm_profile_stmt;
DEALLOCATE PREPARE crm_profile_stmt;
