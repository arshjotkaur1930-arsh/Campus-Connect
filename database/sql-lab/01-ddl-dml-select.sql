-- DBMS LAB TOPICS: File Systems vs DBMS, schemas/instances/metadata, DDL, DML, SELECT.
-- File systems keep independent files; a DBMS centralizes constraints, querying, concurrency and recovery.
USE campus_connect;

-- TOPIC: SELECT all student database records.
SELECT id, name, email, roll_no, branch, semester, role FROM users;

-- TOPIC: WHERE, ORDER BY, DISTINCT, LIMIT.
SELECT * FROM users WHERE role='student' ORDER BY name ASC LIMIT 20;
SELECT DISTINCT branch FROM users WHERE branch IS NOT NULL ORDER BY branch;

-- TOPIC: DDL - CREATE (schema includes normalized application tables).
CREATE TABLE IF NOT EXISTS dbms_lab_demo (
  id INT PRIMARY KEY AUTO_INCREMENT,
  label VARCHAR(80) NOT NULL UNIQUE,
  score DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- TOPIC: DML - INSERT, UPDATE, DELETE.
INSERT INTO dbms_lab_demo(label,score) VALUES ('sample row', 95.00)
ON DUPLICATE KEY UPDATE score=VALUES(score);
UPDATE dbms_lab_demo SET score=96.00 WHERE label='sample row';
SELECT * FROM dbms_lab_demo WHERE score >= 90 ORDER BY score DESC;
DELETE FROM dbms_lab_demo WHERE label='sample row';

-- TOPIC: ALTER - change schema safely; run as a separate exercise if column absent.
-- ALTER TABLE dbms_lab_demo ADD COLUMN notes VARCHAR(255) NULL;
-- TOPIC: TRUNCATE removes all rows but retains table structure; use only in disposable lab DB.
-- TRUNCATE TABLE dbms_lab_demo;
-- TOPIC: DROP removes table structure and data; destructive, so left commented.
-- DROP TABLE dbms_lab_demo;
