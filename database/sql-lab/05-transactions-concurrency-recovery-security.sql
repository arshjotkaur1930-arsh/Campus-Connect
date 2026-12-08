-- DBMS LAB TOPICS: transactions, ACID, concurrency, serializability, locking, deadlocks,
-- recovery, DCL, GRANT/REVOKE and embedded SQL.
USE campus_connect;

-- TOPIC: transaction, COMMIT and ROLLBACK. Use only a test record.
START TRANSACTION;
INSERT INTO dbms_lab_demo(label,score) VALUES ('transaction-demo',10)
ON DUPLICATE KEY UPDATE score=10;
UPDATE dbms_lab_demo SET score=20 WHERE label='transaction-demo';
-- ROLLBACK; -- run this to undo the transaction instead of committing it.
COMMIT;

-- TOPIC: ACID: Atomicity (all-or-nothing), Consistency (constraints), Isolation (concurrent sessions), Durability (committed data survives failures).
-- TOPIC: concurrency problems: dirty reads, non-repeatable reads, phantom reads and lost updates.
-- TOPIC: lock-based protocol and row-level locking. Test in two separate SQL sessions.
START TRANSACTION;
SELECT id,title,capacity FROM events WHERE id=1 FOR UPDATE;
-- Perform a related registration/count operation in the same transaction, then COMMIT or ROLLBACK.
COMMIT;
-- TOPIC: serializability: a concurrent schedule is serializable if its result matches a valid serial execution.
-- TOPIC: deadlocks: transactions can wait cyclically for locks; InnoDB detects many deadlocks and aborts a victim.
-- TOPIC: recovery: keep tested backups and verify restores; example backup/restore commands are run in a terminal:
-- mysqldump -u campus_app -p campus_connect > campus_connect_backup.sql
-- mysql -u campus_app -p campus_connect < campus_connect_backup.sql

-- TOPIC: DCL - run as a privileged database administrator and replace the account/host deliberately.
-- CREATE USER 'campus_readonly'@'localhost' IDENTIFIED BY 'replace-with-a-strong-password';
-- GRANT SELECT ON campus_connect.* TO 'campus_readonly'@'localhost';
-- REVOKE SELECT ON campus_connect.* FROM 'campus_readonly'@'localhost';

-- TOPIC: embedded SQL from Node.js is implemented with parameterized mysql2 queries.
-- Example JavaScript (not SQL): await pool.execute('SELECT * FROM users WHERE email=?',[email]);
-- Never concatenate user-supplied values into SQL; placeholders protect values from SQL injection.
