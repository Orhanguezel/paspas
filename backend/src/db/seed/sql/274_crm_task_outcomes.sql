SET @crm_wait_column_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_activities' AND COLUMN_NAME = 'waiting_on_customer'
);
SET @crm_wait_ddl := IF(@crm_wait_column_exists = 0,
  'ALTER TABLE crm_activities ADD COLUMN waiting_on_customer TINYINT UNSIGNED NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE crm_wait_statement FROM @crm_wait_ddl;
EXECUTE crm_wait_statement;
DEALLOCATE PREPARE crm_wait_statement;

CREATE TABLE IF NOT EXISTS crm_task_outcomes (
  id CHAR(36) PRIMARY KEY,
  activity_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) NULL,
  outcome VARCHAR(12) NOT NULL,
  result VARCHAR(500) NOT NULL,
  previous_result VARCHAR(500) NULL,
  previous_due_at DATETIME NULL,
  next_due_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_crm_task_outcomes_activity (activity_id, created_at),
  CONSTRAINT fk_crm_task_outcomes_activity FOREIGN KEY (activity_id) REFERENCES crm_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_crm_task_outcomes_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_crm_task_outcomes_status CHECK (outcome IN ('completed', 'rescheduled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
