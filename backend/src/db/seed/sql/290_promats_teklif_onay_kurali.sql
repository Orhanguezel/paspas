CREATE TABLE IF NOT EXISTS promats_quote_policy (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  policy JSON NOT NULL,
  revision CHAR(36) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO promats_quote_policy (id, policy, revision)
VALUES (1, '{"minimumMargin":0,"approvalThreshold":0,"thresholdCurrency":null,"thresholdBase":"net_products","dateBasis":"quote_date","fixedDate":null,"unitCosts":[]}', UUID());
