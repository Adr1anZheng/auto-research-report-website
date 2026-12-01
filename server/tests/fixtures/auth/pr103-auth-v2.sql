-- Frozen PR #103 auth DDL from 8051d5cefb2b065d8bf481eaaeea64435f264042.
-- Apply to a v1 fixture with foreign_keys=OFF before beginning.
BEGIN IMMEDIATE;
CREATE TABLE wb_auth_members_pr103 (
                    user_id TEXT PRIMARY KEY,
                    github_id INTEGER UNIQUE CHECK(github_id IS NULL OR github_id > 0),
                    github_login TEXT NOT NULL,
                    is_admin INTEGER NOT NULL CHECK(is_admin IN (0,1)),
                    status TEXT NOT NULL CHECK(status IN ('active','disabled')),
                    daily_generation_limit INTEGER NOT NULL CHECK(daily_generation_limit BETWEEN 0 AND 100000),
                    active_job_limit INTEGER NOT NULL CHECK(active_job_limit BETWEEN 1 AND 100),
                    created_at REAL NOT NULL,
                    last_login_at REAL,
                    auth_kind TEXT NOT NULL DEFAULT 'github' CHECK(auth_kind IN ('github','local')),
                    CHECK((auth_kind='github' AND github_id IS NOT NULL AND github_id > 0)
                        OR (auth_kind='local' AND github_id IS NULL))
                );
INSERT INTO wb_auth_members_pr103 SELECT *, 'github' FROM wb_auth_members;
DROP TABLE wb_auth_members;
ALTER TABLE wb_auth_members_pr103 RENAME TO wb_auth_members;
CREATE TABLE IF NOT EXISTS wb_auth_local_credentials (
                    user_id TEXT PRIMARY KEY REFERENCES wb_auth_members(user_id) ON DELETE CASCADE,
                    username TEXT NOT NULL,
                    username_norm TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    password_rotated_at REAL NOT NULL,
                    disabled_at REAL
                );
UPDATE wb_auth_schema SET version=2;
COMMIT;
