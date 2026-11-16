-- Additive CRM research/import workspace. No demo rows or contact overwrites.
CREATE TABLE IF NOT EXISTS crm_company_identity (
 customer_id CHAR(36) PRIMARY KEY,
 legal_name VARCHAR(255) NULL,country_code VARCHAR(2) NULL,country_label VARCHAR(120) NULL,
 domain VARCHAR(255) NULL,aliases JSON NULL,
 verification_status VARCHAR(24) NOT NULL DEFAULT 'unverified',
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 KEY idx_crm_identity_domain(domain),KEY idx_crm_identity_country(country_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_research_jobs (
 id CHAR(36) PRIMARY KEY,actor_id CHAR(36) NOT NULL,
 kind VARCHAR(24) NOT NULL, label VARCHAR(255) NOT NULL,
 status VARCHAR(32) NOT NULL DEFAULT 'queued', step VARCHAR(32) NOT NULL DEFAULT 'queued',
 input_json JSON NOT NULL,result_json JSON NULL,error_message VARCHAR(500) NULL,
 revision CHAR(64) NULL,attempts INT NOT NULL DEFAULT 0,
 lease_until DATETIME(3) NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 applied_at DATETIME(3) NULL,
 KEY idx_crm_jobs_actor(actor_id,created_at),KEY idx_crm_jobs_worker(status,lease_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_company_field_evidence (
 id CHAR(36) PRIMARY KEY,customer_id CHAR(36) NOT NULL,job_id CHAR(36) NOT NULL,
 field_name VARCHAR(40) NOT NULL,before_value TEXT NULL,after_value TEXT NOT NULL,
 source_json JSON NOT NULL,actor_id CHAR(36) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY idx_crm_field_customer(customer_id,created_at),KEY idx_crm_field_job(job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Locks both UI and MCP imports so concurrent previews cannot create duplicate firms.
CREATE TABLE IF NOT EXISTS crm_import_lock (id INT PRIMARY KEY) ENGINE=InnoDB;
INSERT IGNORE INTO crm_import_lock VALUES (1);
