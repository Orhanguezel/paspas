CREATE TABLE IF NOT EXISTS crm_import_files (
  job_id CHAR(36) NOT NULL PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  bytes MEDIUMBLOB NOT NULL,
  CONSTRAINT fk_crm_import_files_job FOREIGN KEY (job_id) REFERENCES crm_research_jobs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
