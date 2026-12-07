CREATE TABLE IF NOT EXISTS crm_smtp_connections (
  user_id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_cipher TEXT NOT NULL,
  imap_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @crm_mail_provider_sql := IF(EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_gmail_drafts' AND COLUMN_NAME = 'provider'
), 'DO 0', 'ALTER TABLE crm_gmail_drafts ADD COLUMN provider ENUM(''gmail'', ''smtp'') NOT NULL DEFAULT ''gmail''');
PREPARE crm_mail_provider_stmt FROM @crm_mail_provider_sql;
EXECUTE crm_mail_provider_stmt;
DEALLOCATE PREPARE crm_mail_provider_stmt;
