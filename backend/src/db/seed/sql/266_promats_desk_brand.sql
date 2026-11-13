-- Normalize the imported desk label while retaining record IDs, actors and times.
SET @desk_legacy_pattern = '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?';
START TRANSACTION;
UPDATE page_feedback_comments
SET created_by_name = REGEXP_REPLACE(created_by_name, @desk_legacy_pattern, 'Promats Desk')
WHERE created_by_name REGEXP @desk_legacy_pattern;
UPDATE page_feedback_comments
SET body = REGEXP_REPLACE(body, @desk_legacy_pattern, 'Promats Desk')
WHERE body REGEXP @desk_legacy_pattern;
UPDATE admin_audit_logs
SET payload = REGEXP_REPLACE(CAST(payload AS CHAR), @desk_legacy_pattern, 'Promats Desk')
WHERE CAST(payload AS CHAR) REGEXP @desk_legacy_pattern;
COMMIT;
