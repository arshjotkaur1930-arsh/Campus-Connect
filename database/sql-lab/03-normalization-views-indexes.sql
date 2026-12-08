-- DBMS LAB TOPICS: views, functional dependencies, decomposition, lossless joins,
-- dependency preservation, 1NF/2NF/3NF/BCNF, storage, indexing and B-tree basics.
USE campus_connect;

-- TOPIC: View (updatable only when MySQL's view rules permit it).
CREATE OR REPLACE VIEW v_club_member_summary AS
SELECT c.id AS club_id,c.name AS club_name,
       SUM(CASE WHEN m.status='approved' THEN 1 ELSE 0 END) AS active_members,
       SUM(CASE WHEN m.status='pending' THEN 1 ELSE 0 END) AS pending_members
FROM clubs c LEFT JOIN club_memberships m ON m.club_id=c.id
GROUP BY c.id,c.name;
SELECT * FROM v_club_member_summary;

-- TOPIC: Functional dependency example: roll_no -> name,email,branch,semester for a student.
-- TOPIC: 1NF: values are atomic; do not store comma-separated multiple club IDs in one cell.
-- TOPIC: 2NF: remove partial dependencies on part of a composite key.
-- TOPIC: 3NF: remove transitive dependencies; keep club details in clubs, not repeated per membership.
-- TOPIC: BCNF: every determinant in a non-trivial functional dependency is a candidate key.
-- The application schema decomposes users, clubs, memberships, events and registrations into separate relations.
-- Lossless join: decomposed relations can be joined back without spurious rows when common keys/constraints hold.
-- Dependency preservation: keep key/uniqueness rules in the relevant table (e.g. UNIQUE(club_id,user_id)).

-- TOPIC: Indexing. InnoDB commonly uses B+Tree indexes; inspect the optimizer's plan.
CREATE INDEX idx_lab_events_date ON events(event_date);
EXPLAIN SELECT id,title FROM events WHERE event_date >= NOW() ORDER BY event_date;
-- TOPIC: Hashing. MEMORY tables can use HASH indexes; InnoDB's standard indexes are B-tree/B+Tree.
-- CREATE TABLE hash_index_demo (id INT NOT NULL, label VARCHAR(40), INDEX USING HASH (id)) ENGINE=MEMORY;
-- TOPIC: File structures, record formats, storage organization: InnoDB stores rows/pages and maintains clustered/secondary indexes.
-- DROP INDEX idx_lab_events_date ON events; -- cleanup after lab if desired.
