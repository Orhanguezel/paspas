CREATE TABLE IF NOT EXISTS crm_company_cron_queue (
  customer_id CHAR(36) NOT NULL,
  next_attempt_at DATETIME(3) NOT NULL,
  PRIMARY KEY (customer_id),
  KEY idx_crm_company_cron_due (next_attempt_at, customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
