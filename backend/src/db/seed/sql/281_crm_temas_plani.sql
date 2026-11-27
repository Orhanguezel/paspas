CREATE TABLE IF NOT EXISTS crm_activity_contacts (
  activity_id CHAR(36) PRIMARY KEY,
  contact_id CHAR(36) NULL,
  channel VARCHAR(16) NOT NULL,
  topic VARCHAR(255) NULL,
  occurred_at DATETIME NULL,
  source_task_id CHAR(36) NULL,
  UNIQUE KEY uq_crm_activity_contact_source (source_task_id),
  CONSTRAINT fk_crm_activity_contact_activity FOREIGN KEY (activity_id) REFERENCES crm_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_crm_activity_contact_person FOREIGN KEY (contact_id) REFERENCES crm_company_contacts(id) ON DELETE SET NULL,
  CONSTRAINT fk_crm_activity_contact_source FOREIGN KEY (source_task_id) REFERENCES crm_activities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
