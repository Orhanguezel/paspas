CREATE TABLE IF NOT EXISTS `crm_board_preferences` (
  `user_id` CHAR(36) NOT NULL,
  `value` JSON NOT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_crm_board_preference_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
