CREATE TABLE IF NOT EXISTS crm_gmail_drafts (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  customer_id CHAR(36) NOT NULL,
  task_id CHAR(36) NULL,
  deal_id CHAR(36) NULL,
  active_context VARCHAR(36) NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  content JSON NOT NULL,
  state ENUM('draft','sending','unconfirmed','sent') NOT NULL DEFAULT 'draft',
  sender VARCHAR(254) NULL,
  gmail_id VARCHAR(128) NULL,
  gmail_thread_id VARCHAR(128) NULL,
  attempted_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY idx_gmail_active_draft (user_id,customer_id,active_context),
  KEY idx_gmail_draft_sync (user_id,customer_id,state,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_gmail_replies (
  user_id CHAR(36) NOT NULL,
  gmail_id VARCHAR(128) NOT NULL,
  draft_id CHAR(36) NOT NULL,
  kind ENUM('reply','automatic','delivery_failure','review') NOT NULL,
  sender VARCHAR(254) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  received_at DATETIME NOT NULL,
  PRIMARY KEY (user_id,gmail_id),
  KEY idx_gmail_reply_draft (draft_id,received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_gmail_followups (
  draft_id CHAR(36) NOT NULL,
  activity_id CHAR(36) NOT NULL,
  focus VARCHAR(180) NOT NULL,
  state ENUM('pending','unavailable','review','answered','queued','cancelled') NOT NULL DEFAULT 'pending',
  last_checked_at DATETIME NULL,
  research_job_id CHAR(36) NULL,
  PRIMARY KEY (draft_id),
  UNIQUE KEY idx_gmail_followup_activity (activity_id),
  KEY idx_gmail_followup_pending (state,last_checked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
