-- Additive source provenance; existing customer/commercial records are untouched.
CREATE TABLE IF NOT EXISTS crm_source_batches (
 id CHAR(36) PRIMARY KEY, asset_id CHAR(36) NOT NULL, archive_sha CHAR(64) NOT NULL,
 actor_id CHAR(36) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'preview',
 revision CHAR(64) NOT NULL, manifest_json JSON NOT NULL, preview_json JSON NOT NULL,
 result_json JSON NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), applied_at DATETIME(3) NULL,
 UNIQUE KEY uq_source_archive(archive_sha),
 CONSTRAINT fk_source_actor FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE RESTRICT,
 CONSTRAINT fk_source_asset FOREIGN KEY(asset_id) REFERENCES storage_assets(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_source_links (
 source_system VARCHAR(32) NOT NULL, source_ref VARCHAR(100) NOT NULL, customer_id CHAR(36) NOT NULL,
 batch_id CHAR(36) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(source_system,source_ref), KEY idx_source_customer(customer_id),
 CONSTRAINT fk_source_customer FOREIGN KEY(customer_id) REFERENCES musteriler(id) ON DELETE RESTRICT,
 CONSTRAINT fk_source_batch FOREIGN KEY(batch_id) REFERENCES crm_source_batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS crm_source_items (
 id CHAR(36) PRIMARY KEY, batch_id CHAR(36) NOT NULL, customer_id CHAR(36) NULL,
 source_system VARCHAR(32) NOT NULL, source_ref VARCHAR(160) NOT NULL, kind VARCHAR(40) NOT NULL,
 label VARCHAR(255) NOT NULL, payload_json JSON NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_source_item(batch_id,source_system,kind,source_ref), KEY idx_source_items_customer(customer_id,kind),
 CONSTRAINT fk_source_item_customer FOREIGN KEY(customer_id) REFERENCES musteriler(id) ON DELETE RESTRICT,
 CONSTRAINT fk_source_item_batch FOREIGN KEY(batch_id) REFERENCES crm_source_batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
