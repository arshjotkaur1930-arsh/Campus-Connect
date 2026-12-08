-- DBMS LAB TOPIC: Practice exercise - normalize an unnormalized student/event relation.
-- Run this only in the campus_connect schema; these are separate lab tables.
USE campus_connect;

DROP TABLE IF EXISTS lab_registration_unnormalized;
CREATE TABLE lab_registration_unnormalized (
  roll_no VARCHAR(30) NOT NULL,
  student_name VARCHAR(100) NOT NULL,
  branch VARCHAR(100) NOT NULL,
  event_ids VARCHAR(200) NOT NULL, -- UNNORMALIZED: multiple values in one field (violates 1NF)
  event_titles VARCHAR(500) NOT NULL,
  PRIMARY KEY (roll_no)
);
INSERT INTO lab_registration_unnormalized VALUES
('LAB001','Aarav Demo','CSE','1,2','Code Sprint,Robotics Workshop'),
('LAB002','Diya Demo','CSE (AI & ML)','2','Robotics Workshop');
SELECT * FROM lab_registration_unnormalized;

-- 1NF: each cell contains one atomic value; each row represents one student-event pair.
DROP TABLE IF EXISTS lab_student_1nf;
CREATE TABLE lab_student_1nf (
  roll_no VARCHAR(30) NOT NULL,
  student_name VARCHAR(100) NOT NULL,
  branch VARCHAR(100) NOT NULL,
  event_id INT NOT NULL,
  event_title VARCHAR(180) NOT NULL,
  PRIMARY KEY (roll_no,event_id)
);
INSERT INTO lab_student_1nf VALUES
('LAB001','Aarav Demo','CSE',1,'Code Sprint'),
('LAB001','Aarav Demo','CSE',2,'Robotics Workshop'),
('LAB002','Diya Demo','CSE (AI & ML)',2,'Robotics Workshop');

-- 2NF: with composite key (roll_no,event_id), student_name and branch depend only on roll_no;
-- event_title depends only on event_id. Move these partial dependencies to separate tables.
DROP TABLE IF EXISTS lab_students_2nf;
DROP TABLE IF EXISTS lab_events_2nf;
DROP TABLE IF EXISTS lab_student_event_2nf;
CREATE TABLE lab_students_2nf (roll_no VARCHAR(30) PRIMARY KEY, student_name VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL);
CREATE TABLE lab_events_2nf (event_id INT PRIMARY KEY, event_title VARCHAR(180) NOT NULL);
CREATE TABLE lab_student_event_2nf (roll_no VARCHAR(30) NOT NULL, event_id INT NOT NULL, PRIMARY KEY(roll_no,event_id), FOREIGN KEY(roll_no) REFERENCES lab_students_2nf(roll_no), FOREIGN KEY(event_id) REFERENCES lab_events_2nf(event_id));
INSERT INTO lab_students_2nf VALUES ('LAB001','Aarav Demo','CSE'),('LAB002','Diya Demo','CSE (AI & ML)');
INSERT INTO lab_events_2nf VALUES (1,'Code Sprint'),(2,'Robotics Workshop');
INSERT INTO lab_student_event_2nf VALUES ('LAB001',1),('LAB001',2),('LAB002',2);

-- 3NF: if a non-key attribute depends transitively on the key (e.g. branch_code -> branch_name),
-- move that dependency into a Branch table and store branch_code in Students.
-- BCNF: for every non-trivial dependency X -> Y, X must be a superkey. If one instructor uniquely
-- determines a course but is not a candidate key, decompose InstructorCourse into InstructorCourse and CourseInstructor.
-- Lossless join: joining Students, Events and StudentEvent on their keys recreates the 1NF rows without spurious combinations.
-- Dependency preservation: keep roll_no -> student_name,branch in Students and event_id -> event_title in Events.

-- Demonstrate the lossless reconstruction for the sample data.
SELECT s.roll_no,s.student_name,s.branch,se.event_id,e.event_title
FROM lab_students_2nf s
JOIN lab_student_event_2nf se ON se.roll_no=s.roll_no
JOIN lab_events_2nf e ON e.event_id=se.event_id
ORDER BY s.roll_no,e.event_id;

-- Clean up optional demo tables after completing the exercise:
-- DROP TABLE lab_student_event_2nf; DROP TABLE lab_events_2nf; DROP TABLE lab_students_2nf; DROP TABLE lab_student_1nf; DROP TABLE lab_registration_unnormalized;
