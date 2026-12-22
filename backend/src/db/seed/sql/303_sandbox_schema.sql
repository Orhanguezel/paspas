CREATE TABLE IF NOT EXISTS sandbox_senaryolari (
  tenant_key VARCHAR(100) NOT NULL DEFAULT 'paspas',
  id CHAR(36) NOT NULL,
  baslik VARCHAR(200) NOT NULL,
  kapsam VARCHAR(100) NOT NULL DEFAULT '',
  adimlar TEXT NOT NULL,
  beklenen TEXT NOT NULL,
  not_id CHAR(36) NULL,
  durum ENUM('bekliyor','uygulaniyor','gecti','kaldi','engelli') NOT NULL DEFAULT 'bekliyor',
  surum INT UNSIGNED NOT NULL DEFAULT 1,
  olusturan_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_key, id),
  KEY idx_sandbox_durum (tenant_key, durum, updated_at, id),
  KEY idx_sandbox_guncel (tenant_key, updated_at, id),
  KEY idx_sandbox_not (tenant_key, not_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sandbox_sonuclari (
  tenant_key VARCHAR(100) NOT NULL DEFAULT 'paspas',
  senaryo_id CHAR(36) NOT NULL,
  surum INT UNSIGNED NOT NULL,
  durum ENUM('uygulaniyor','gecti','kaldi','engelli') NOT NULL,
  sonuc TEXT NOT NULL,
  kanit TEXT NOT NULL,
  uygulayan_id CHAR(36) NOT NULL,
  uygulama_tarihi DATE NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_key, senaryo_id, surum),
  CONSTRAINT fk_sandbox_sonuc_senaryo FOREIGN KEY (tenant_key, senaryo_id)
    REFERENCES sandbox_senaryolari(tenant_key, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
