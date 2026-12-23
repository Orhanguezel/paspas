-- Ofise iletilen ERP olayları. Aynı olay ikinci kez gönderilmez.
CREATE TABLE IF NOT EXISTS office_event_deliveries (
  event_key varchar(100) NOT NULL PRIMARY KEY,
  delivered_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
