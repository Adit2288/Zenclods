CREATE TABLE product (
 barcode VARCHAR(20) PRIMARY KEY, name VARCHAR(130) NOT NULL, manufacturer VARCHAR(150) NOT NULL,
 license_no VARCHAR(80) NOT NULL, source_note VARCHAR(250) NOT NULL, mrp DECIMAL(12,2) NOT NULL,
 changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CHECK(mrp>0)
);
CREATE TABLE price_version (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, barcode VARCHAR(20) NOT NULL,
 mrp DECIMAL(12,2) NOT NULL, editor_id BIGINT NOT NULL, entered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(barcode) REFERENCES product(barcode), FOREIGN KEY(editor_id) REFERENCES account(id)
);
CREATE INDEX ix_product_history ON price_version(barcode,id);
CREATE TABLE complaint (
 ref VARCHAR(24) PRIMARY KEY, shop VARCHAR(120) NOT NULL, address VARCHAR(250) NOT NULL,
 barcode VARCHAR(20), paid DECIMAL(12,2) NOT NULL, mrp DECIMAL(12,2) NOT NULL,
 fine DECIMAL(12,2) NOT NULL DEFAULT 0, reward DECIMAL(12,2) NOT NULL DEFAULT 0,
 reward_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
 FOREIGN KEY(ref) REFERENCES filing(ref), FOREIGN KEY(barcode) REFERENCES product(barcode),
 CHECK(paid>0 AND mrp>0 AND reward>=0 AND fine>=0)
);
CREATE TABLE enforcement (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(24) NOT NULL, officer_id BIGINT NOT NULL,
 action_taken VARCHAR(600) NOT NULL, fine DECIMAL(12,2) NOT NULL, reward DECIMAL(12,2) NOT NULL,
 reward_status VARCHAR(20) NOT NULL, phase VARCHAR(24) NOT NULL,
 recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(officer_id) REFERENCES account(id), FOREIGN KEY(ref) REFERENCES complaint(ref)
);
CREATE INDEX ix_district_complaint ON filing(district_id,kind,phase);
