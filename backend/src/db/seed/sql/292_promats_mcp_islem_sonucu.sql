ALTER TABLE promats_mcp_onay
  ADD COLUMN sonuc ENUM('yapildi', 'basarisiz') NULL,
  ADD COLUMN sonuc_at DATETIME(3) NULL;
