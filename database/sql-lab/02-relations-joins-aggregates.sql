-- DBMS LAB TOPICS: relational model, domains, tuples, constraints, relational algebra,
-- selection, projection, set operations, Cartesian product, joins, division, aggregates.
USE campus_connect;

-- RELATIONAL ALGEBRA: selection sigma (filter rows) -> WHERE.
SELECT * FROM events WHERE status='published';
-- RELATIONAL ALGEBRA: projection pi (choose columns) -> SELECT column list.
SELECT id,title,event_date,venue FROM events;
-- RELATIONAL ALGEBRA: Cartesian product -> CROSS JOIN (can grow rapidly).
-- SELECT c.name, e.title FROM clubs c CROSS JOIN events e;
-- RELATIONAL ALGEBRA: join -> INNER JOIN.
SELECT c.name AS club, e.title AS event_title, e.event_date
FROM clubs c INNER JOIN events e ON e.club_id=c.id;
-- LEFT JOIN includes clubs with no events.
SELECT c.name,e.title FROM clubs c LEFT JOIN events e ON e.club_id=c.id;
-- RIGHT JOIN includes all events even when no matching club exists.
SELECT c.name,e.title FROM clubs c RIGHT JOIN events e ON e.club_id=c.id;
-- FULL OUTER JOIN concept: MySQL has no native FULL OUTER JOIN; combine LEFT and RIGHT joins with UNION.
SELECT c.id AS club_id,c.name,e.id AS event_id,e.title FROM clubs c LEFT JOIN events e ON e.club_id=c.id
UNION
SELECT c.id,c.name,e.id,e.title FROM clubs c RIGHT JOIN events e ON e.club_id=c.id;
-- Set operations: UNION removes duplicates; UNION ALL keeps them.
SELECT email FROM users WHERE role='student' UNION SELECT email FROM users WHERE role='club_admin';
SELECT email FROM users WHERE role='student' UNION ALL SELECT email FROM users WHERE role='club_admin';
-- INTERSECT is supported in MySQL 8.0.31+; for older versions use EXISTS.
-- SELECT user_id FROM club_memberships WHERE status='approved' INTERSECT SELECT user_id FROM event_registrations WHERE status='registered';
-- MINUS equivalent: MySQL uses EXCEPT in newer versions; NOT EXISTS is portable.
SELECT u.id,u.name FROM users u WHERE NOT EXISTS (SELECT 1 FROM event_registrations r WHERE r.user_id=u.id);
-- Relational division concept: students who attended every published event (NOT EXISTS double negative).
SELECT u.id,u.name FROM users u WHERE u.role='student' AND NOT EXISTS (
 SELECT 1 FROM events e WHERE e.status='published' AND NOT EXISTS (
  SELECT 1 FROM event_registrations r WHERE r.event_id=e.id AND r.user_id=u.id AND r.status='attended'
 )
);
-- Aggregate functions, GROUP BY, HAVING.
SELECT c.name,COUNT(e.id) AS event_count FROM clubs c LEFT JOIN events e ON e.club_id=c.id GROUP BY c.id,c.name HAVING COUNT(e.id)>=0;
SELECT status,COUNT(*) AS event_count,MIN(event_date) AS earliest,MAX(event_date) AS latest FROM events GROUP BY status;
