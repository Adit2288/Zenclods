CREATE TABLE alert (
 ref VARCHAR(24) PRIMARY KEY, request_key CHAR(36) NOT NULL, citizen_id BIGINT NOT NULL,
 station_id BIGINT NOT NULL, lat DOUBLE NOT NULL, lng DOUBLE NOT NULL, landmark VARCHAR(180) NOT NULL,
 phase VARCHAR(20) NOT NULL, responder_id BIGINT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE (citizen_id,request_key),
 FOREIGN KEY(citizen_id) REFERENCES account(id), FOREIGN KEY(station_id) REFERENCES station(id),
 FOREIGN KEY(responder_id) REFERENCES account(id)
);
CREATE INDEX ix_dispatch ON alert(station_id,phase,created_at);
CREATE TABLE alert_event (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(24) NOT NULL,actor_id BIGINT NOT NULL,
 phase VARCHAR(20) NOT NULL, happened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(ref) REFERENCES alert(ref), FOREIGN KEY(actor_id) REFERENCES account(id)
);
CREATE TABLE forecast (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, station_id BIGINT NOT NULL, actor_id BIGINT NOT NULL,
 target_hour DATETIME NOT NULL, weather VARCHAR(32) NOT NULL,
 sample_size INT NOT NULL, score DECIMAL(6,2) NOT NULL, generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(station_id) REFERENCES station(id), FOREIGN KEY(actor_id) REFERENCES account(id)
);
CREATE INDEX ix_forecast ON forecast(station_id,id);
CREATE TABLE assistant_activity (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, citizen_id BIGINT NOT NULL, intent VARCHAR(32) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(citizen_id) REFERENCES account(id)
);
