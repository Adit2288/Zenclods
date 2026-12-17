CREATE TABLE filing (
 ref VARCHAR(24) PRIMARY KEY, kind VARCHAR(15) NOT NULL, citizen_id BIGINT NOT NULL,
 district_id BIGINT NOT NULL, station_id BIGINT, officer_id BIGINT,
 title VARCHAR(160) NOT NULL, description TEXT NOT NULL,
 phase VARCHAR(24) NOT NULL DEFAULT 'SUBMITTED', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(citizen_id) REFERENCES account(id), FOREIGN KEY(officer_id) REFERENCES account(id),
 FOREIGN KEY(district_id) REFERENCES district(id), FOREIGN KEY(station_id) REFERENCES station(id)
);
CREATE INDEX ix_owner ON filing(citizen_id,created_at);
CREATE INDEX ix_police_queue ON filing(station_id,kind,phase);
CREATE INDEX ix_officer ON filing(officer_id,phase);
CREATE TABLE incident (
 ref VARCHAR(24) PRIMARY KEY, category VARCHAR(70) NOT NULL, landmark VARCHAR(180) NOT NULL,
 occurred_at DATETIME NOT NULL, lat DOUBLE NOT NULL, lng DOUBLE NOT NULL,
 weather VARCHAR(32) NOT NULL, FOREIGN KEY(ref) REFERENCES filing(ref)
);
CREATE INDEX ix_incident_history ON incident(occurred_at,category);
CREATE TABLE case_note (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(24) NOT NULL, author_id BIGINT NOT NULL,
 message VARCHAR(1500) NOT NULL, phase VARCHAR(24) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(ref) REFERENCES filing(ref), FOREIGN KEY(author_id) REFERENCES account(id)
);
CREATE INDEX ix_thread ON case_note(ref,id);
CREATE TABLE attachment (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(24) NOT NULL, author_id BIGINT NOT NULL,
 mime VARCHAR(40) NOT NULL, content MEDIUMBLOB NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(ref) REFERENCES filing(ref), FOREIGN KEY(author_id) REFERENCES account(id)
);
