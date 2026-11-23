-- Panel-only storage. Public theme_config/site_settings are intentionally separate.
CREATE TABLE IF NOT EXISTS admin_theme_state (
  scope_key VARCHAR(64) NOT NULL PRIMARY KEY,
  revision CHAR(36) NOT NULL,
  catalog_json MEDIUMTEXT NOT NULL,
  updated_by CHAR(36) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_theme_revision (
  scope_key VARCHAR(64) NOT NULL,
  revision CHAR(36) NOT NULL,
  parent_revision VARCHAR(64) NOT NULL,
  operation_id CHAR(36) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  catalog_json MEDIUMTEXT NOT NULL,
  actor_id CHAR(36) NOT NULL,
  operation VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (scope_key, revision),
  UNIQUE KEY admin_theme_operation (scope_key, operation_id),
  KEY admin_theme_history (scope_key, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_theme_preference (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  preference_json TEXT NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
