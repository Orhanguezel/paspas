-- Normalize the imported desk label while retaining record IDs, actors and times.
START TRANSACTION;
UPDATE page_feedback_comments
SET created_by_name = REGEXP_REPLACE(created_by_name, '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?', 'Promats Desk')
WHERE created_by_name REGEXP '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?';
UPDATE page_feedback_comments
SET body = REGEXP_REPLACE(body, '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?', 'Promats Desk')
WHERE body REGEXP '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?';
UPDATE admin_audit_logs
SET payload = REGEXP_REPLACE(CAST(payload AS CHAR), '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?', 'Promats Desk')
WHERE CAST(payload AS CHAR) REGEXP '(?i)aktif[[:space:]]*360(?:[[:space:]]+desk)?';
COMMIT;
