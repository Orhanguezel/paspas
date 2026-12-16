SET @crm_stage_column_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_stages' AND COLUMN_NAME = 'is_postponed'
);
SET @crm_stage_ddl := IF(@crm_stage_column_exists = 0,
  'ALTER TABLE crm_stages ADD COLUMN is_postponed TINYINT UNSIGNED NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE crm_stage_statement FROM @crm_stage_ddl;
EXECUTE crm_stage_statement;
DEALLOCATE PREPARE crm_stage_statement;

UPDATE crm_stages SET is_postponed = 1
WHERE name = 'Ertelendi' AND is_won = 0 AND is_lost = 0;
