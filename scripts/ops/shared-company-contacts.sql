-- Apply on the shared contact database, with company_enrichment present.
CREATE TABLE IF NOT EXISTS shared_company_contacts (
  fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  revision INT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shared_company_contact_changes (
  fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  revision INT UNSIGNED NOT NULL,
  actor_id VARCHAR(100) NOT NULL,
  source_url VARCHAR(1000) NOT NULL,
  changes JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (fingerprint, revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE USER IF NOT EXISTS 'shared_contact_writer'@'localhost' ACCOUNT LOCK;
GRANT SELECT (fingerprint, revision), INSERT (fingerprint, revision), UPDATE (revision)
  ON shared_company_contacts TO 'shared_contact_writer'@'localhost';
GRANT INSERT (fingerprint, revision, actor_id, source_url, changes)
  ON shared_company_contact_changes TO 'shared_contact_writer'@'localhost';
GRANT SELECT (fingerprint),
  INSERT (fingerprint, company_name, country, domain, website, emails, phones, address, status, source_urls, enriched_at),
  UPDATE (country, domain, website, emails, phones, address, source_urls, enriched_at)
  ON company_enrichment TO 'shared_contact_writer'@'localhost';

DELIMITER $$
CREATE DEFINER='shared_contact_writer'@'localhost' PROCEDURE IF NOT EXISTS paspas_save_shared_contact_v2(
  IN p_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  IN p_name VARCHAR(500) CHARACTER SET utf8mb4, IN p_country VARCHAR(100) CHARACTER SET utf8mb4,
  IN p_revision INT UNSIGNED, IN p_actor VARCHAR(100), IN p_source VARCHAR(1000),
  IN p_domain VARCHAR(255), IN p_website VARCHAR(1000), IN p_address VARCHAR(1000),
  IN p_emails JSON, IN p_phones JSON, IN p_source_urls JSON, IN p_changes JSON
)
SQL SECURITY DEFINER
MODIFIES SQL DATA
BEGIN
  DECLARE current_revision INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  INSERT INTO shared_company_contacts (fingerprint, revision)
    VALUES (p_fingerprint, 0) ON DUPLICATE KEY UPDATE revision = revision;
  SELECT revision INTO current_revision
    FROM shared_company_contacts WHERE fingerprint = p_fingerprint FOR UPDATE;
  IF current_revision <> p_revision THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'shared_contact_changed';
  END IF;

  IF current_revision = 0 THEN
    INSERT INTO company_enrichment
      (fingerprint, company_name, country, domain, website, emails, phones, address, status, source_urls, enriched_at)
      VALUES (p_fingerprint, p_name, p_country, p_domain, p_website, p_emails, p_phones, p_address, 'ready', p_source_urls, UTC_TIMESTAMP(3));
  ELSE
    UPDATE company_enrichment
      SET country = p_country, domain = p_domain, website = p_website, emails = p_emails, phones = p_phones,
          address = p_address, source_urls = p_source_urls, enriched_at = UTC_TIMESTAMP(3)
      WHERE fingerprint = CONVERT(p_fingerprint USING utf8mb4) COLLATE utf8mb4_unicode_ci;
  END IF;
  UPDATE shared_company_contacts SET revision = current_revision + 1 WHERE fingerprint = p_fingerprint;
  INSERT INTO shared_company_contact_changes (fingerprint, revision, actor_id, source_url, changes)
    VALUES (p_fingerprint, current_revision + 1, p_actor, p_source, p_changes);
  COMMIT;
END$$
DELIMITER ;

GRANT EXECUTE ON PROCEDURE paspas_save_shared_contact_v2 TO 'shared_contact_writer'@'localhost';
GRANT EXECUTE ON PROCEDURE paspas_save_shared_contact_v2 TO 'paspas_firma_ro'@'127.0.0.1';
GRANT SELECT (fingerprint) ON company_enrichment TO 'paspas_firma_ro'@'127.0.0.1';
GRANT SELECT (fingerprint, revision) ON shared_company_contacts TO 'paspas_firma_ro'@'127.0.0.1';
