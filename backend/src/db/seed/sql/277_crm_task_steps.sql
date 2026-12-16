CREATE TABLE IF NOT EXISTS crm_task_steps (
  id char(36) NOT NULL PRIMARY KEY,
  activity_id char(36) NOT NULL,
  title varchar(255) NOT NULL,
  completed_at datetime(6) NULL,
  created_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_crm_task_steps_activity (activity_id, created_at, id),
  CONSTRAINT fk_crm_task_steps_activity FOREIGN KEY (activity_id) REFERENCES crm_activities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
