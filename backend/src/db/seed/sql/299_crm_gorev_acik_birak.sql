SET @crm_keep_open_sql := IF(EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_task_outcomes' AND COLUMN_NAME = 'kept_open'
), 'DO 0', 'ALTER TABLE crm_task_outcomes ADD COLUMN kept_open BOOLEAN NOT NULL DEFAULT FALSE');
PREPARE crm_keep_open_stmt FROM @crm_keep_open_sql;
EXECUTE crm_keep_open_stmt;
DEALLOCATE PREPARE crm_keep_open_stmt;
