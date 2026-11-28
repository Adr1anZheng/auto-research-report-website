BEGIN TRANSACTION;
CREATE TABLE wb_research_audit (
 sequence INTEGER PRIMARY KEY, actor_user_id TEXT NOT NULL, action TEXT NOT NULL,
 study_id TEXT, job_id TEXT, at REAL NOT NULL, result TEXT NOT NULL
);
INSERT INTO "wb_research_audit" VALUES(1,'A','study.create','00000000-0000-0000-0000-000000000001',NULL,1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(2,'B','study.create','00000000-0000-0000-0000-000000000002',NULL,1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(3,'A','job.submit','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(4,'A','job.complete','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(5,'A','job.submit','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(6,'A','job.complete','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(7,'B','job.submit','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000005',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(8,'B','job.complete','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000005',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(9,'A','job.submit','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(10,'A','job.fail','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(11,'A','job.delete','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006',1795892400.0,'ok');
CREATE TABLE wb_research_jobs (
 id TEXT PRIMARY KEY,
 study_id TEXT NOT NULL REFERENCES wb_research_studies(id) ON DELETE CASCADE,
 owner_user_id TEXT NOT NULL, number INTEGER NOT NULL, query TEXT NOT NULL, days INTEGER NOT NULL,
 fingerprint TEXT NOT NULL, model_json TEXT NOT NULL, retry_of TEXT,
 status TEXT NOT NULL CHECK(status IN ('queued','running','complete','failed')),
 stage TEXT, stages_json TEXT NOT NULL DEFAULT '[]',
 created_at REAL NOT NULL, updated_at REAL NOT NULL, finished_at REAL, started_at REAL,
 error_code TEXT, retryable INTEGER NOT NULL DEFAULT 0,
 report_expires_at REAL, report_json TEXT, html TEXT, pdf BLOB,
 report_version TEXT, synthesis_status TEXT, review_status TEXT,
 UNIQUE(study_id,number)
);
INSERT INTO "wb_research_jobs" VALUES('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','A',1,'Legacy first',30,'16b85b512f01bf7a35f4e17e31c55ec5e8cb37e019a98564f46ae3a0d1fca16c','null',NULL,'complete',NULL,'["searching"]',1795892400.0,1795892400.0,1795892400.0,1795892400.0,NULL,0,1803668400.0,'{"review":{"status":"needs_revision"},"synthesisStatus":"insufficient_evidence","title":"Legacy first","version":"Legacy first"}','<p>受控旧报告 Legacy first</p>',X'255044462D6C65676163792D4C6567616379206669727374','Legacy first','insufficient_evidence','needs_revision');
INSERT INTO "wb_research_jobs" VALUES('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001','A',2,'Legacy second',30,'9645d41a8f3e85dc3a1998c8e8369e424fb116982ba36bed34006e6effd6a15e','null',NULL,'complete',NULL,'["searching"]',1795892400.0,1795892400.0,1795892400.0,1795892400.0,NULL,0,1803668400.0,'{"review":{"status":"needs_revision"},"synthesisStatus":"insufficient_evidence","title":"Legacy second","version":"Legacy second"}','<p>受控旧报告 Legacy second</p>',X'255044462D6C65676163792D4C6567616379207365636F6E64','Legacy second','insufficient_evidence','needs_revision');
INSERT INTO "wb_research_jobs" VALUES('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000002','B',1,'Legacy B',30,'072a0e4476b30ff0c772e9bad96ed732669787b12e6c80c6029dcfd3df38b43d','null',NULL,'complete',NULL,'["searching"]',1795892400.0,1795892400.0,1795892400.0,1795892400.0,NULL,0,1803668400.0,'{"review":{"status":"needs_revision"},"synthesisStatus":"insufficient_evidence","title":"Legacy B","version":"Legacy B"}','<p>受控旧报告 Legacy B</p>',X'255044462D6C65676163792D4C65676163792042','Legacy B','insufficient_evidence','needs_revision');
CREATE TABLE wb_research_keys (
 owner_user_id TEXT NOT NULL, operation TEXT NOT NULL, key_hash TEXT NOT NULL,
 body_hash TEXT NOT NULL, target_id TEXT NOT NULL, study_id TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,operation,key_hash)
);
INSERT INTO "wb_research_keys" VALUES('A','study','c3b97cf8c097fa836224bbfbfbfaf2eeed2b05dff29cfcbb9d5d3b212be42506','d96e8e8bacb5cdd2a091d3d9545859765b9e009393f79a0c215902807be422de','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001');
INSERT INTO "wb_research_keys" VALUES('B','study','db2b917645585cb39445cebb45d92fc67278e645a4e66d52264fd11407310e42','d96e8e8bacb5cdd2a091d3d9545859765b9e009393f79a0c215902807be422de','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002');
INSERT INTO "wb_research_keys" VALUES('A','job','d6ba61908e02a1a461b2d4f7271dc4fbe0aa2196cc123afa9c6aa4df180ea4bf','335a33d411b6cc9af7500bca262aa78da1099048bf2b459221c927133c60b64a','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001');
INSERT INTO "wb_research_keys" VALUES('A','job','2257ab040639a8fc8cbe971906089ed668b5f5c7b61552852a6fa45be9660f4e','f11a96ea2476f4eedd41087e8b94294e83d750d650649c0833bd2001e26afdbc','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001');
INSERT INTO "wb_research_keys" VALUES('B','job','80da6153fea8662c408a62207c58b47600cb4dd683448a33e4b167da7cc210f9','dc0719ecbcc56c294631d4f43ead008c77f5b24547a8ce0168d2a22de2ea58e9','00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000002');
INSERT INTO "wb_research_keys" VALUES('A','job','9145f0f2b2c92e83319f2a1ef7c0eeb953fdb7158fcb254cd631c75d939b3aa6','119e8a24375931c0885af20626730cf0f6794963c5205720946a1d499d82d4b3','00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000001');
CREATE TABLE wb_research_meta (version INTEGER NOT NULL);
INSERT INTO "wb_research_meta" VALUES(1);
CREATE TABLE wb_research_studies (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, name TEXT NOT NULL,
 description TEXT NOT NULL, created_at REAL NOT NULL, updated_at REAL NOT NULL,
 next_number INTEGER NOT NULL DEFAULT 1
);
INSERT INTO "wb_research_studies" VALUES('00000000-0000-0000-0000-000000000001','A','Legacy synthetic study','',1795892400.0,1795892400.0,4);
INSERT INTO "wb_research_studies" VALUES('00000000-0000-0000-0000-000000000002','B','Legacy synthetic study','',1795892400.0,1795892400.0,2);
CREATE TABLE wb_research_tombstones (
 kind TEXT NOT NULL, object_id TEXT NOT NULL, owner_user_id TEXT NOT NULL,
 study_id TEXT NOT NULL, deleted_at REAL NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY(kind,object_id)
);
INSERT INTO "wb_research_tombstones" VALUES('job','00000000-0000-0000-0000-000000000006','A','00000000-0000-0000-0000-000000000001',1795892400.0,'deleted');
CREATE TABLE wb_research_usage (
 job_id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, study_id TEXT NOT NULL,
 day TEXT NOT NULL, accepted_at REAL NOT NULL, charged INTEGER NOT NULL DEFAULT 1,
 refunded INTEGER NOT NULL DEFAULT 0, outcome TEXT NOT NULL DEFAULT 'queued'
);
INSERT INTO "wb_research_usage" VALUES('00000000-0000-0000-0000-000000000003','A','00000000-0000-0000-0000-000000000001','2026-11-29',1795892400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('00000000-0000-0000-0000-000000000004','A','00000000-0000-0000-0000-000000000001','2026-11-29',1795892400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('00000000-0000-0000-0000-000000000005','B','00000000-0000-0000-0000-000000000002','2026-11-29',1795892400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('00000000-0000-0000-0000-000000000006','A','00000000-0000-0000-0000-000000000001','2026-11-29',1795892400.0,0,1,'failed');
CREATE INDEX wb_research_owner ON wb_research_studies(owner_user_id,updated_at);
CREATE INDEX wb_research_queue ON wb_research_jobs(status,created_at);
CREATE INDEX wb_research_job_owner ON wb_research_jobs(owner_user_id,study_id);
CREATE INDEX wb_research_usage_day ON wb_research_usage(owner_user_id,day);
COMMIT;
