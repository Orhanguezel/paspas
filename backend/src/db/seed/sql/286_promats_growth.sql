CREATE TABLE IF NOT EXISTS `promats_growth_targets` (
  `id`                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_date`         DATE         NOT NULL,
  `indexed_urls`        INT UNSIGNED NOT NULL,
  `impressions_per_day` INT UNSIGNED NOT NULL,
  `clicks_per_day`      INT UNSIGNED NOT NULL,
  `label`               VARCHAR(200) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_growth_target_date` (`target_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promats_growth_measurements` (
  `id`                     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `measured_on`            DATE          NOT NULL,
  `period_start`           DATE          NOT NULL COMMENT 'GSC 7 günlük pencere (bugün − 9)',
  `period_end`             DATE          NOT NULL COMMENT 'GSC ~3 gün gecikir (bugün − 3)',
  `clicks`                 INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT '7 gün toplamı',
  `impressions`            INT UNSIGNED  NOT NULL DEFAULT 0,
  `avg_position`           DECIMAL(6,2)  DEFAULT NULL,
  `prev_clicks`            INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT 'önceki 7 gün',
  `prev_impressions`       INT UNSIGNED  NOT NULL DEFAULT 0,
  `pages_with_impressions` INT UNSIGNED  NOT NULL DEFAULT 0,
  `indexed_urls`           INT UNSIGNED  DEFAULT NULL COMMENT 'gsc_url_index tablosu',
  `priority_indexed`       INT UNSIGNED  DEFAULT NULL,
  `priority_total`         INT UNSIGNED  NOT NULL DEFAULT 0,
  `google_visitors`        INT UNSIGNED  DEFAULT NULL,
  `data`                   JSON          DEFAULT NULL COMMENT '{daily, topPages, topQueries, priority, coverage}',
  `summary`                TEXT          DEFAULT NULL COMMENT 'ölçümün yorumu (elle)',
  `source`                 ENUM('panel','betik','elle') NOT NULL DEFAULT 'panel',
  `created_at`             DATETIME(3)   DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`             DATETIME(3)   DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_growth_measured_on` (`measured_on`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promats_growth_journal` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `entry_date`  DATE         NOT NULL,
  `kind`        ENUM('yapildi','gozlem','karar','olcum') NOT NULL DEFAULT 'yapildi',
  `title`       VARCHAR(200) NOT NULL,
  `body`        TEXT         DEFAULT NULL,
  `task_id`     INT UNSIGNED DEFAULT NULL COMMENT 'görev kapanışından geldiyse',
  `author`      VARCHAR(120) DEFAULT NULL,
  `created_at`  DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_growth_journal_task` (`task_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promats_growth_tasks` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `due_date`    DATE         NOT NULL,
  `title`       VARCHAR(240) NOT NULL,
  `detail`      TEXT         DEFAULT NULL,
  `owner`       ENUM('ekip','codex') NOT NULL DEFAULT 'ekip',
  `status`      ENUM('acik','yapildi','iptal') NOT NULL DEFAULT 'acik',
  `done_at`     DATETIME(3)  DEFAULT NULL,
  `done_note`   TEXT         DEFAULT NULL,
  `created_at`  DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_growth_task_status` (`status`, `due_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promats_growth_competitors` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `url` VARCHAR(512) NOT NULL,
  `observation` TEXT NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_promats_growth_competitor_url` (`url`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
