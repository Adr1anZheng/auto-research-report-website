-- Synthetic fixture produced by original auth module at e485fd15571c5d7010518ff00352d37d8346ece4 (identical to T01 0ce15fb).
PRAGMA user_version=42;
BEGIN TRANSACTION;
CREATE TABLE migration_unrelated_private_sentinel(id TEXT PRIMARY KEY, owner TEXT, title TEXT, body BLOB, charged INTEGER);
INSERT INTO "migration_unrelated_private_sentinel" VALUES('legacy-study','fb437f76-adca-4d18-9350-a67100220e3a','controlled old private title',X'636F6E74726F6C6C6564206F6C64207265706F727420627974657300FF',3);
CREATE TABLE wb_auth_audit (
                    event_id TEXT PRIMARY KEY,
                    actor_user_id TEXT,
                    action TEXT NOT NULL,
                    target_user_id TEXT,
                    created_at REAL NOT NULL,
                    result TEXT NOT NULL
                );
INSERT INTO "wb_auth_audit" VALUES('049959f1-e739-41be-9ca5-28bcb338f73c',NULL,'administrator.bootstrap','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('d723d030-d8dc-4776-9419-00101ea523d3','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','login','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('daa956f2-39c7-488b-87f3-ba142b60fe48','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','member.admit','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('ddc90ed0-e9b9-4714-8bfe-8bd4eaeacb83','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','member.admit','685bfe2a-e6a5-4829-b89c-6639e8a252c4',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('0eb7e01d-bfd3-4244-8fba-a95012eae753','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','member.admit','d908a1fd-4d6d-4dcc-a07a-38b880913bd6',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('375f800a-3274-4a97-bbb3-70e9a27d3087','fb437f76-adca-4d18-9350-a67100220e3a','login','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('ce475a3e-9b1b-43ce-843c-b620111dae10','fb437f76-adca-4d18-9350-a67100220e3a','login','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('de7982d1-735d-49dd-aaf3-f854f721074a','685bfe2a-e6a5-4829-b89c-6639e8a252c4','login','685bfe2a-e6a5-4829-b89c-6639e8a252c4',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('88945633-2f4b-4fd3-846b-a30193f2b95b','685bfe2a-e6a5-4829-b89c-6639e8a252c4','logout','685bfe2a-e6a5-4829-b89c-6639e8a252c4',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('5e1f1a26-685f-4c33-9b2f-402f4532cb8b','d908a1fd-4d6d-4dcc-a07a-38b880913bd6','login','d908a1fd-4d6d-4dcc-a07a-38b880913bd6',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('7e52ab1c-6a9a-4b90-b58a-eae23c43a188','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','member.update','d908a1fd-4d6d-4dcc-a07a-38b880913bd6',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('e462aab8-75a9-4fbc-9265-d5c454d1ec93','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8','member.update','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,'success');
INSERT INTO "wb_auth_audit" VALUES('8cfba42e-9a1f-472e-86e4-bb02826bcbb9',NULL,'oauth.callback',NULL,1800000000.0,'member_not_allowed');
CREATE TABLE wb_auth_invitations (
                    token_hash TEXT PRIMARY KEY,
                    actor_user_id TEXT NOT NULL REFERENCES wb_auth_members(user_id),
                    github_id INTEGER NOT NULL,
                    github_login TEXT NOT NULL,
                    expires_at REAL NOT NULL
                );
INSERT INTO "wb_auth_invitations" VALUES('3415851a6c3ce435c4c60951aae27d4acd220f336fa5556d9ce58e742a9c111f','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8',501,'pending-member',1800000300.0);
CREATE TABLE wb_auth_members (
                    user_id TEXT PRIMARY KEY,
                    github_id INTEGER NOT NULL UNIQUE CHECK(github_id > 0),
                    github_login TEXT NOT NULL,
                    is_admin INTEGER NOT NULL CHECK(is_admin IN (0,1)),
                    status TEXT NOT NULL CHECK(status IN ('active','disabled')),
                    daily_generation_limit INTEGER NOT NULL CHECK(daily_generation_limit BETWEEN 0 AND 100000),
                    active_job_limit INTEGER NOT NULL CHECK(active_job_limit BETWEEN 1 AND 100),
                    created_at REAL NOT NULL,
                    last_login_at REAL
                );
INSERT INTO "wb_auth_members" VALUES('bd2b766a-798d-4b6d-90d8-1c458bd0a0e8',101,'admin',1,'active',5,1,1800000000.0,1800000000.0);
INSERT INTO "wb_auth_members" VALUES('fb437f76-adca-4d18-9350-a67100220e3a',201,'alice',0,'active',0,3,1800000000.0,1800000000.0);
INSERT INTO "wb_auth_members" VALUES('685bfe2a-e6a5-4829-b89c-6639e8a252c4',301,'bob',0,'active',5,1,1800000000.0,1800000000.0);
INSERT INTO "wb_auth_members" VALUES('d908a1fd-4d6d-4dcc-a07a-38b880913bd6',401,'disabled-member',0,'disabled',5,1,1800000000.0,1800000000.0);
CREATE TABLE wb_auth_notices (
                    token_hash TEXT PRIMARY KEY,
                    code TEXT NOT NULL,
                    github_login TEXT,
                    expires_at REAL NOT NULL
                );
INSERT INTO "wb_auth_notices" VALUES('eb803d4b9c18c702d2ea4275fe9d8b903be4629b828617fe4238600b76ff5c0b','member_not_allowed','not-admitted',1800000120.0);
CREATE TABLE wb_auth_oauth (
                    state_hash TEXT PRIMARY KEY,
                    binding_hash TEXT NOT NULL,
                    verifier TEXT NOT NULL,
                    return_to TEXT NOT NULL,
                    expires_at REAL NOT NULL
                );
INSERT INTO "wb_auth_oauth" VALUES('e622077952ee5d77e8b8a30f2714ed5ca506fc06e404147c1bd76b9c739dccdf','ba5f016f9dd8802bb7d214190732073529a29664eef2de2ea32e69ab7f9ea2a2','KgMcJbXI5Xw-NXI2fdfHTu992GVdVw_UBjvUsHIaphc','/research#/studies/legacy-study',1800000600.0);
CREATE TABLE wb_auth_schema (version INTEGER PRIMARY KEY);
INSERT INTO "wb_auth_schema" VALUES(1);
CREATE TABLE wb_auth_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES wb_auth_members(user_id),
                    created_at REAL NOT NULL,
                    last_seen_at REAL NOT NULL,
                    expires_at REAL NOT NULL,
                    revoked_at REAL,
                    revoke_reason TEXT
                );
INSERT INTO "wb_auth_sessions" VALUES('0cc35b4510832b2180cc0183fd6620ff9f30ad24147eaeffdd9c8c40ee1551e1','bd2b766a-798d-4b6d-90d8-1c458bd0a0e8',1800000000.0,1800000000.0,1800604800.0,NULL,NULL);
INSERT INTO "wb_auth_sessions" VALUES('931a799beb03b0892cdaa899641e56113a20751bbbb45807ac8af92f66f401be','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,1800000000.0,1800604800.0,NULL,NULL);
INSERT INTO "wb_auth_sessions" VALUES('fdca9ab326984ee66a529b7319142bdd8b06e9d28ef2c83a8bae436b470c513f','fb437f76-adca-4d18-9350-a67100220e3a',1800000000.0,1800000000.0,1800604800.0,NULL,NULL);
INSERT INTO "wb_auth_sessions" VALUES('f79c2a896790666b9e5d1cf5a330219c1c3eedc377155e647456b683a31311a8','685bfe2a-e6a5-4829-b89c-6639e8a252c4',1800000000.0,1800000000.0,1800604800.0,1800000000.0,'logout');
INSERT INTO "wb_auth_sessions" VALUES('00f28d9ca98d404a2da314f21a62d62bb57a2db0f09444e651beb93416629510','d908a1fd-4d6d-4dcc-a07a-38b880913bd6',1800000000.0,1800000000.0,1800604800.0,1800000000.0,'disabled');
CREATE INDEX wb_auth_session_user ON wb_auth_sessions(user_id);
COMMIT;
