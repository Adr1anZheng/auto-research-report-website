BEGIN TRANSACTION;
CREATE TABLE wb_research_audit (
 sequence INTEGER PRIMARY KEY, actor_user_id TEXT NOT NULL, action TEXT NOT NULL,
 study_id TEXT, job_id TEXT, at REAL NOT NULL, result TEXT NOT NULL
);
INSERT INTO "wb_research_audit" VALUES(4,'A','study.create','c78132b5-c8df-4f47-9e0e-4f0843c531bc',NULL,1790708400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(5,'A','job.submit','c78132b5-c8df-4f47-9e0e-4f0843c531bc','2c73a9e0-64eb-480a-87c2-bc73c9f159ee',1790708400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(6,'A','job.complete','c78132b5-c8df-4f47-9e0e-4f0843c531bc','2c73a9e0-64eb-480a-87c2-bc73c9f159ee',1790708406.0,'ok');
INSERT INTO "wb_research_audit" VALUES(7,'A','study.create','63707dee-07d2-433c-a6e2-69d2467c255d',NULL,1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(8,'A','job.submit','63707dee-07d2-433c-a6e2-69d2467c255d','f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d',1795892400.0,'ok');
INSERT INTO "wb_research_audit" VALUES(9,'A','job.complete','63707dee-07d2-433c-a6e2-69d2467c255d','f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d',1795892406.0,'ok');
INSERT INTO "wb_research_audit" VALUES(10,'A','study.create','5cad3650-9164-47c9-8cde-944e7ad3a392',NULL,1795892406.0,'ok');
INSERT INTO "wb_research_audit" VALUES(11,'A','job.submit','5cad3650-9164-47c9-8cde-944e7ad3a392','21291302-b0b5-4c0d-ac31-9d2dea0699a8',1795892406.0,'ok');
INSERT INTO "wb_research_audit" VALUES(12,'A','job.complete','5cad3650-9164-47c9-8cde-944e7ad3a392','21291302-b0b5-4c0d-ac31-9d2dea0699a8',1795892412.0,'ok');
INSERT INTO "wb_research_audit" VALUES(13,'A','job.delete','5cad3650-9164-47c9-8cde-944e7ad3a392','21291302-b0b5-4c0d-ac31-9d2dea0699a8',1795892412.0,'ok');
INSERT INTO "wb_research_audit" VALUES(14,'A','study.create','ebd4ca5e-7aaf-4123-983a-6017f944b3e4',NULL,1795892412.0,'ok');
INSERT INTO "wb_research_audit" VALUES(15,'A','job.submit','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','cb6479c2-aba9-4fbc-a430-4034b5be116a',1795892412.0,'ok');
INSERT INTO "wb_research_audit" VALUES(16,'A','job.fail','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','cb6479c2-aba9-4fbc-a430-4034b5be116a',1795892418.0,'ok');
CREATE TABLE wb_research_deliveries (
 job_id TEXT PRIMARY KEY, execution_id TEXT NOT NULL UNIQUE,
 owner_user_id TEXT NOT NULL, study_id TEXT NOT NULL,
 request_digest TEXT NOT NULL, generation_config TEXT NOT NULL, expires_at INTEGER NOT NULL,
 created_at REAL NOT NULL, attempted INTEGER NOT NULL DEFAULT 0,
 remote_revision INTEGER NOT NULL DEFAULT 0, remote_state TEXT,
 remote_started INTEGER, snapshot_hash TEXT, snapshot_json TEXT,
 cancel_requested INTEGER NOT NULL DEFAULT 0,
 finalized INTEGER NOT NULL DEFAULT 0, cleaned INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT, lease_until REAL, next_at REAL NOT NULL DEFAULT 0, sync_error TEXT
);
INSERT INTO "wb_research_deliveries" VALUES('2f6fa229-2d12-496e-b46b-7b796248ab26','2f6fa229-2d12-496e-b46b-7b796248ab26','A','6822d38a-8530-4594-b35f-3d687bfe5a80','bc3691a67303fef33987768fe88a2342698a1b7f296addf105ae0761a27ca2e9','controlled-v1',1787857200,1787252400.0,1,4,'cleared',1,'c55607c287effc64a8c87bb0c030ef7814ec34a92e9ab65c063aa01081c5beb5','{"artifacts":{},"cancelRequested":false,"createdAt":1787252403.0,"errorCode":null,"executionId":"2f6fa229-2d12-496e-b46b-7b796248ab26","finishedAt":1787252403.0,"generationConfig":"controlled-v1","protocolVersion":1,"requestDigest":"bc3691a67303fef33987768fe88a2342698a1b7f296addf105ae0761a27ca2e9","revision":4,"stage":null,"started":true,"startedAt":1787252403.0,"status":"cleared","updatedAt":1787252406.0}',1,1,1,NULL,NULL,0.0,NULL);
INSERT INTO "wb_research_deliveries" VALUES('2c73a9e0-64eb-480a-87c2-bc73c9f159ee','2c73a9e0-64eb-480a-87c2-bc73c9f159ee','A','c78132b5-c8df-4f47-9e0e-4f0843c531bc','d86253172a6f6928276b900e440bc3b764f4d1e70366d5a68c5999846d00ac60','controlled-v1',1791313200,1790708400.0,1,4,'cleared',1,'dc9c6e454f858b6505db5ed4ce9522f2b8432310ba2b75378a7ef26596aeb065','{"artifacts":{},"cancelRequested":false,"createdAt":1790708403.0,"errorCode":null,"executionId":"2c73a9e0-64eb-480a-87c2-bc73c9f159ee","finishedAt":1790708403.0,"generationConfig":"controlled-v1","protocolVersion":1,"requestDigest":"d86253172a6f6928276b900e440bc3b764f4d1e70366d5a68c5999846d00ac60","revision":4,"stage":null,"started":true,"startedAt":1790708403.0,"status":"cleared","updatedAt":1790708406.0}',0,1,1,NULL,NULL,1790708408.0,NULL);
INSERT INTO "wb_research_deliveries" VALUES('f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','A','63707dee-07d2-433c-a6e2-69d2467c255d','e29da45427e05438f29102b20daa7d4a3f89ad784ebb4a71c27cc04690ddafb9','controlled-v1',1796497200,1795892400.0,1,4,'cleared',1,'96edd253b84c3c89665749ee21ccb11045dcb4eb86ea89f5c008921c86038f17','{"artifacts":{},"cancelRequested":false,"createdAt":1795892403.0,"errorCode":null,"executionId":"f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d","finishedAt":1795892403.0,"generationConfig":"controlled-v1","protocolVersion":1,"requestDigest":"e29da45427e05438f29102b20daa7d4a3f89ad784ebb4a71c27cc04690ddafb9","revision":4,"stage":null,"started":true,"startedAt":1795892403.0,"status":"cleared","updatedAt":1795892406.0}',0,1,1,NULL,NULL,1795892408.0,NULL);
INSERT INTO "wb_research_deliveries" VALUES('21291302-b0b5-4c0d-ac31-9d2dea0699a8','21291302-b0b5-4c0d-ac31-9d2dea0699a8','A','5cad3650-9164-47c9-8cde-944e7ad3a392','9dd1a5389281a8493b0afb8da2544987489ed49d32650fbb9a092e618766e086','controlled-v1',1796497206,1795892406.0,1,4,'cleared',1,'e7403f2a919113572fc8d0f04ff67c09c32bc8e7914aaa26086fc3e1375adafb','{"artifacts":{},"cancelRequested":false,"createdAt":1795892409.0,"errorCode":null,"executionId":"21291302-b0b5-4c0d-ac31-9d2dea0699a8","finishedAt":1795892409.0,"generationConfig":"controlled-v1","protocolVersion":1,"requestDigest":"9dd1a5389281a8493b0afb8da2544987489ed49d32650fbb9a092e618766e086","revision":4,"stage":null,"started":true,"startedAt":1795892409.0,"status":"cleared","updatedAt":1795892412.0}',1,1,1,NULL,NULL,0.0,NULL);
INSERT INTO "wb_research_deliveries" VALUES('cb6479c2-aba9-4fbc-a430-4034b5be116a','cb6479c2-aba9-4fbc-a430-4034b5be116a','A','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','83ab9d32cf0245e55d05ea0f9263d64d764349ca97fb9055de6804b9f92c0031','controlled-v1',1796497212,1795892412.0,1,3,'cleared',0,'34c6041fe3e5a15f68a48e4abde06eaa2010406077bfd35bc9b9a404f3abb837','{"artifacts":{},"cancelRequested":false,"createdAt":1795892415.0,"errorCode":"generation_failed","executionId":"cb6479c2-aba9-4fbc-a430-4034b5be116a","finishedAt":1795892415.0,"generationConfig":"controlled-v1","protocolVersion":1,"requestDigest":"83ab9d32cf0245e55d05ea0f9263d64d764349ca97fb9055de6804b9f92c0031","revision":3,"stage":null,"started":false,"startedAt":null,"status":"cleared","updatedAt":1795892418.0}',0,1,1,NULL,NULL,1795892420.0,NULL);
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
INSERT INTO "wb_research_jobs" VALUES('2f6fa229-2d12-496e-b46b-7b796248ab26','6822d38a-8530-4594-b35f-3d687bfe5a80','A',1,'controlled legacy-cleared',30,'0dc6b8c7abd7b83619122b157f9ef5d1af19c9ef7a6b7c65f52a510f61665f8c','null',NULL,'complete',NULL,'["processing"]',1787252400.0,1787252406.0,1787252403.0,1787252403.0,NULL,0,1795028403.0,NULL,NULL,NULL,'controlled-report-2f6fa229-2d12-496e-b46b-7b796248ab26','insufficient_evidence','needs_revision');
INSERT INTO "wb_research_jobs" VALUES('2c73a9e0-64eb-480a-87c2-bc73c9f159ee','c78132b5-c8df-4f47-9e0e-4f0843c531bc','A',1,'controlled cold-retained',30,'233c75a92600282d64fc104d3f0fd73841c36075341fe80aa211966718710c35','null',NULL,'complete',NULL,'["processing"]',1790708400.0,1790708406.0,1790708403.0,1790708403.0,NULL,0,1798484403.0,'{
  "version": "controlled-report-2c73a9e0-64eb-480a-87c2-bc73c9f159ee",
  "title": "PRIVATE_RESULT",
  "synthesisStatus": "insufficient_evidence",
  "review": {
    "status": "needs_revision"
  }
}','<p>受控 PRIVATE_RESULT</p>',X'255044462D636F6E74726F6C6C6564','controlled-report-2c73a9e0-64eb-480a-87c2-bc73c9f159ee','insufficient_evidence','needs_revision');
INSERT INTO "wb_research_jobs" VALUES('f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','63707dee-07d2-433c-a6e2-69d2467c255d','A',1,'controlled online',30,'1111fb0c1ba9c24bcc9701c4c13becaf793c1f038cd9d95d39f645ab02e507c1','null',NULL,'complete',NULL,'["processing"]',1795892400.0,1795892406.0,1795892403.0,1795892403.0,NULL,0,1803668403.0,'{
  "version": "controlled-report-f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d",
  "title": "PRIVATE_RESULT",
  "synthesisStatus": "insufficient_evidence",
  "review": {
    "status": "needs_revision"
  }
}','<p>受控 PRIVATE_RESULT</p>',NULL,'controlled-report-f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','insufficient_evidence','needs_revision');
INSERT INTO "wb_research_jobs" VALUES('cb6479c2-aba9-4fbc-a430-4034b5be116a','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','A',1,'controlled failed',30,'5cb202e04f1000e23d4a9bc53f2fd3a60b855188a4e843f19c198df557e06d2e','null',NULL,'failed',NULL,'[]',1795892412.0,1795892418.0,1795892415.0,NULL,'generation_failed',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
CREATE TABLE wb_research_keys (
 owner_user_id TEXT NOT NULL, operation TEXT NOT NULL, key_hash TEXT NOT NULL,
 body_hash TEXT NOT NULL, target_id TEXT NOT NULL, study_id TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,operation,key_hash)
);
INSERT INTO "wb_research_keys" VALUES('A','study','be86f837e6fb3ac123b97cb750df5b1ada83ab614acc986d53e8a9fb9ce862b2','61cf8596fa219772446c2f635d7e2622668f62f9fe30b51a297501fe1bcd4671','6822d38a-8530-4594-b35f-3d687bfe5a80','6822d38a-8530-4594-b35f-3d687bfe5a80');
INSERT INTO "wb_research_keys" VALUES('A','job','a55e54133a2d30080324aa8285cf2363023c39402f84f7d6eafe01a83f596d3b','5fe84a7fc54e42ca494e799e69eaba3cda9ee4cab7c9ff9e779f890d5efdd92f','2f6fa229-2d12-496e-b46b-7b796248ab26','6822d38a-8530-4594-b35f-3d687bfe5a80');
INSERT INTO "wb_research_keys" VALUES('A','study','7995f6c70a92663aab815066b32d9492f392591a953f121e057e5ab8c4611411','e0ba73fe456e23db650d7471b166bdfb8b3af611d5dde16d55ddd82957006769','c78132b5-c8df-4f47-9e0e-4f0843c531bc','c78132b5-c8df-4f47-9e0e-4f0843c531bc');
INSERT INTO "wb_research_keys" VALUES('A','job','3b87b8871f2550eac23ce5ee1d14c33484dc0583107353cf6a87c9a618ad8f19','311a252073f40d60f0cb39ddbdc905f11cc1f1e40f8b154bd35830839cc55863','2c73a9e0-64eb-480a-87c2-bc73c9f159ee','c78132b5-c8df-4f47-9e0e-4f0843c531bc');
INSERT INTO "wb_research_keys" VALUES('A','study','793db9accf5bdb2c8a71c07e4c8e529f775ccf0aa2aef9b8cc6fb49951afa3d1','9c6751cbe29f2e20b3323a374d2d9626ea75174b64dbf612df5eddf6d2f95e79','63707dee-07d2-433c-a6e2-69d2467c255d','63707dee-07d2-433c-a6e2-69d2467c255d');
INSERT INTO "wb_research_keys" VALUES('A','job','3e01de9672754f1a3a0249f096b2dbdfcd1cd67fbf2dbc0aad7319022d3aee0e','6a02422a6bf5f4d5655003ab087ad5374b588f0bf319e6be6cc3471ba239d2f3','f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','63707dee-07d2-433c-a6e2-69d2467c255d');
INSERT INTO "wb_research_keys" VALUES('A','study','453006f4cd6fe036bf53f0acbb9f5c81b137f8b92a5ae5a3d8716c38f4eed85f','b50d6f9144dbf74880ca30549ec5f9ad57f4690e9a1f81b5e948efd295d43477','5cad3650-9164-47c9-8cde-944e7ad3a392','5cad3650-9164-47c9-8cde-944e7ad3a392');
INSERT INTO "wb_research_keys" VALUES('A','job','29336b06d9584993099c8fd2faadbcf60a01af01004f6f850aa304bf7a8add07','b7191b8effc41079b779864bd51eda5bb4ab4a51abbb82020f1dc7b157bfc2b7','21291302-b0b5-4c0d-ac31-9d2dea0699a8','5cad3650-9164-47c9-8cde-944e7ad3a392');
INSERT INTO "wb_research_keys" VALUES('A','study','64074381597ac329760d43c145cf1a4f7bdf4db22465ff2ef10783a01564ed38','43a09e72038444e2cb2ecc7832f8b4ccd9842f5fb6c384e9c4c243742e0534e1','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','ebd4ca5e-7aaf-4123-983a-6017f944b3e4');
INSERT INTO "wb_research_keys" VALUES('A','job','12148bc495624d1ffd611977524995c361bd6948ce5e2f106cc4ce57f55bd227','2356069889fb9f980789cab4974c66a3a315a866e99ae7d2b803fb1b809fc2a2','cb6479c2-aba9-4fbc-a430-4034b5be116a','ebd4ca5e-7aaf-4123-983a-6017f944b3e4');
CREATE TABLE wb_research_meta (version INTEGER NOT NULL);
INSERT INTO "wb_research_meta" VALUES(2);
CREATE TABLE wb_research_studies (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, name TEXT NOT NULL,
 description TEXT NOT NULL, created_at REAL NOT NULL, updated_at REAL NOT NULL,
 next_number INTEGER NOT NULL DEFAULT 1
);
INSERT INTO "wb_research_studies" VALUES('6822d38a-8530-4594-b35f-3d687bfe5a80','A','controlled legacy-cleared','',1787252400.0,1787252406.0,2);
INSERT INTO "wb_research_studies" VALUES('c78132b5-c8df-4f47-9e0e-4f0843c531bc','A','controlled cold-retained','',1790708400.0,1790708406.0,2);
INSERT INTO "wb_research_studies" VALUES('63707dee-07d2-433c-a6e2-69d2467c255d','A','controlled online','',1795892400.0,1795892406.0,2);
INSERT INTO "wb_research_studies" VALUES('5cad3650-9164-47c9-8cde-944e7ad3a392','A','controlled deleted','',1795892406.0,1795892412.0,2);
INSERT INTO "wb_research_studies" VALUES('ebd4ca5e-7aaf-4123-983a-6017f944b3e4','A','controlled failed','',1795892412.0,1795892418.0,2);
CREATE TABLE wb_research_tombstones (
 kind TEXT NOT NULL, object_id TEXT NOT NULL, owner_user_id TEXT NOT NULL,
 study_id TEXT NOT NULL, deleted_at REAL NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY(kind,object_id)
);
INSERT INTO "wb_research_tombstones" VALUES('report','2f6fa229-2d12-496e-b46b-7b796248ab26','A','6822d38a-8530-4594-b35f-3d687bfe5a80',1795028403.0,'expired');
INSERT INTO "wb_research_tombstones" VALUES('job','21291302-b0b5-4c0d-ac31-9d2dea0699a8','A','5cad3650-9164-47c9-8cde-944e7ad3a392',1795892412.0,'deleted');
CREATE TABLE wb_research_usage (
 job_id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, study_id TEXT NOT NULL,
 day TEXT NOT NULL, accepted_at REAL NOT NULL, charged INTEGER NOT NULL DEFAULT 1,
 refunded INTEGER NOT NULL DEFAULT 0, outcome TEXT NOT NULL DEFAULT 'queued'
);
INSERT INTO "wb_research_usage" VALUES('2f6fa229-2d12-496e-b46b-7b796248ab26','A','6822d38a-8530-4594-b35f-3d687bfe5a80','2026-08-21',1787252400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('2c73a9e0-64eb-480a-87c2-bc73c9f159ee','A','c78132b5-c8df-4f47-9e0e-4f0843c531bc','2026-09-30',1790708400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('f19c4f1f-19b0-4aaa-93a0-b80cd1782c7d','A','63707dee-07d2-433c-a6e2-69d2467c255d','2026-11-29',1795892400.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('21291302-b0b5-4c0d-ac31-9d2dea0699a8','A','5cad3650-9164-47c9-8cde-944e7ad3a392','2026-11-29',1795892406.0,1,0,'complete');
INSERT INTO "wb_research_usage" VALUES('cb6479c2-aba9-4fbc-a430-4034b5be116a','A','ebd4ca5e-7aaf-4123-983a-6017f944b3e4','2026-11-29',1795892412.0,0,1,'failed');
CREATE INDEX wb_research_owner ON wb_research_studies(owner_user_id,updated_at);
CREATE INDEX wb_research_queue ON wb_research_jobs(status,created_at);
CREATE INDEX wb_research_job_owner ON wb_research_jobs(owner_user_id,study_id);
CREATE INDEX wb_research_usage_day ON wb_research_usage(owner_user_id,day);
CREATE INDEX wb_research_delivery_due
ON wb_research_deliveries(cleaned,next_at,lease_until);
COMMIT;
