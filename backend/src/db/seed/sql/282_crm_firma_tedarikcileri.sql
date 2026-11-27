CREATE TABLE IF NOT EXISTS crm_company_suppliers (
  id CHAR(36) PRIMARY KEY,
  customer_id CHAR(36) NOT NULL,
  supplier_name VARCHAR(160) NOT NULL,
  country VARCHAR(80) NOT NULL,
  product VARCHAR(180) NOT NULL,
  import_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  source_label VARCHAR(255) NULL,
  observed_at DATE NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_crm_company_supplier_product (customer_id, supplier_name, country, product),
  CONSTRAINT fk_crm_company_supplier_company FOREIGN KEY (customer_id) REFERENCES musteriler(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
