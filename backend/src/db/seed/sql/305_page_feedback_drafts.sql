-- Koordinatörün nota hazırladığı yanıt. Onaylanana kadar konuşmaya girmez.
CREATE TABLE IF NOT EXISTS page_feedback_drafts (
  thread_id char(36) NOT NULL PRIMARY KEY,
  office_task_id char(36) NOT NULL,
  state varchar(16) NOT NULL DEFAULT 'waiting',
  body text DEFAULT NULL,
  comment_id char(36) DEFAULT NULL,
  decided_by_user_id char(36) DEFAULT NULL,
  decided_at datetime DEFAULT NULL,
  checked_at datetime DEFAULT NULL,
  created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_page_feedback_drafts_state (state, checked_at),
  CONSTRAINT fk_page_feedback_drafts_thread FOREIGN KEY (thread_id) REFERENCES page_feedback_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
