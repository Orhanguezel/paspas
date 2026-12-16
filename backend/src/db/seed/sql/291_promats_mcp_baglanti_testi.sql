CREATE TABLE IF NOT EXISTS promats_mcp_baglanti_testi (
  jeton_id CHAR(36) NOT NULL PRIMARY KEY,
  katalog_surumu CHAR(64) NULL,
  arac_sayisi SMALLINT UNSIGNED NULL,
  katalog_at DATETIME(3) NULL,
  test_at DATETIME(3) NULL,
  CONSTRAINT fk_promats_mcp_test_jeton FOREIGN KEY (jeton_id) REFERENCES promats_mcp_jeton(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
