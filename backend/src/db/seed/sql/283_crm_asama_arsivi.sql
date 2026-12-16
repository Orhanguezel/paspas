ALTER TABLE crm_stages
  ADD COLUMN archived_at DATETIME(6) NULL,
  ADD COLUMN used_at DATETIME(6) NULL;

CREATE TABLE IF NOT EXISTS crm_stage_lifecycle (
  id CHAR(36) PRIMARY KEY,
  stage_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) NULL,
  action VARCHAR(20) NOT NULL,
  source_snapshot JSON NOT NULL,
  target_snapshot JSON NULL,
  moved_deal_ids JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_crm_stage_lifecycle_history (stage_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
