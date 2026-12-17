CREATE TABLE district (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL UNIQUE
);
CREATE TABLE station (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 district_id BIGINT NOT NULL,
 name VARCHAR(100) NOT NULL,
 lat DOUBLE NOT NULL, lng DOUBLE NOT NULL,
 UNIQUE(district_id,name),
 FOREIGN KEY(district_id) REFERENCES district(id),
 CHECK(lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
);
CREATE TABLE account (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL, email VARCHAR(254) UNIQUE,
 password_hash VARCHAR(100), nid_digest CHAR(64) UNIQUE, nid_tail CHAR(4),
 nid_status VARCHAR(20) NOT NULL DEFAULT 'MISSING',
 user_role VARCHAR(15) NOT NULL DEFAULT 'CITIZEN',
 district_id BIGINT, station_id BIGINT, revision INT NOT NULL DEFAULT 0,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(district_id) REFERENCES district(id),
 FOREIGN KEY(station_id) REFERENCES station(id),
 CHECK(user_role IN ('CITIZEN','POLICE','DNCRP','ADMIN')),
 CHECK(user_role <> 'POLICE' OR station_id IS NOT NULL),
 CHECK(user_role <> 'DNCRP' OR district_id IS NOT NULL)
);
CREATE INDEX ix_station_role ON account(station_id,user_role);
CREATE INDEX ix_district_role ON account(district_id,user_role);
CREATE TABLE external_identity (
 provider VARCHAR(16), subject_id VARCHAR(128), account_id BIGINT NOT NULL,
 PRIMARY KEY(provider,subject_id), UNIQUE(provider,account_id),
 FOREIGN KEY(account_id) REFERENCES account(id)
);
CREATE TABLE recovery (
 digest CHAR(64) PRIMARY KEY, account_id BIGINT NOT NULL UNIQUE, valid_until TIMESTAMP NOT NULL,
 FOREIGN KEY(account_id) REFERENCES account(id)
);
CREATE TABLE activity (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, actor_id BIGINT NOT NULL,
 action_name VARCHAR(100) NOT NULL, reference_id VARCHAR(80) NOT NULL,
 happened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(actor_id) REFERENCES account(id)
);
CREATE INDEX ix_activity_date ON activity(happened_at);
