ALTER TABLE crm_activities
  ADD COLUMN due_date_only TINYINT UNSIGNED NULL,
  ADD COLUMN task_resolution VARCHAR(12) NULL,
  ADD COLUMN original_subject VARCHAR(255) NULL;

ALTER TABLE crm_task_outcomes
  DROP CHECK chk_crm_task_outcomes_status,
  ADD COLUMN occurred_at DATETIME NULL,
  ADD COLUMN previous_due_date_only TINYINT UNSIGNED NULL,
  ADD COLUMN next_due_date_only TINYINT UNSIGNED NULL,
  ADD COLUMN request_hash CHAR(64) NULL,
  ADD CONSTRAINT chk_crm_task_outcomes_status CHECK (outcome IN ('completed','rescheduled','no_response','cancelled'));

ALTER TABLE crm_activity_contacts
  MODIFY COLUMN channel VARCHAR(16) NULL,
  ADD COLUMN interaction_kind VARCHAR(12) NULL;
