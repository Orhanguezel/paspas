CREATE TABLE IF NOT EXISTS `auth_google_bindings` (
  `google_subject` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `google_email` VARCHAR(254) NOT NULL,
  `linked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`google_subject`),
  UNIQUE KEY `auth_google_user_unique` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
