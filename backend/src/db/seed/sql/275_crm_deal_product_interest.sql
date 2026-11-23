SET @crm_interest_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_deals' AND COLUMN_NAME = 'company_product_interest_id'
);
SET @crm_interest_ddl := IF(@crm_interest_exists = 0,
  'ALTER TABLE crm_deals ADD COLUMN company_product_interest_id CHAR(36) NULL, ADD CONSTRAINT fk_crm_deal_company_interest FOREIGN KEY (company_product_interest_id) REFERENCES crm_company_product_interest(id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE crm_interest_statement FROM @crm_interest_ddl;
EXECUTE crm_interest_statement;
DEALLOCATE PREPARE crm_interest_statement;
