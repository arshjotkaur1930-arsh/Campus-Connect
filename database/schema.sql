-- Campus Connect MySQL schema
-- DBMS syllabus: DDL, entities, attributes, keys, relationships, constraints,
-- normalization, referential integrity, transactions and indexing.
CREATE DATABASE IF NOT EXISTS campus_connect CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campus_connect;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(180) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('student','club_admin','admin') NOT NULL DEFAULT 'student',
  roll_no VARCHAR(30) NULL,
  branch VARCHAR(100) NULL,
  semester TINYINT UNSIGNED NULL,
  year TINYINT UNSIGNED NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id), UNIQUE KEY uq_users_email (email), UNIQUE KEY uq_users_roll_no (roll_no),
  CONSTRAINT chk_users_semester CHECK (semester IS NULL OR semester BETWEEN 1 AND 12),
  INDEX idx_users_role_active (role, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clubs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,
  category VARCHAR(80) NULL,
  status ENUM('pending','active','inactive','rejected') NOT NULL DEFAULT 'pending',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id), UNIQUE KEY uq_clubs_name (name),
  CONSTRAINT fk_clubs_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_clubs_status (status)
) ENGINE=InnoDB;

-- History is retained when presidents change; only one current assignment per club.
CREATE TABLE IF NOT EXISTS club_president_assignments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  club_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  assigned_by BIGINT UNSIGNED NOT NULL,
  assignment_method ENUM('direct','election') NOT NULL,
  starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_cpa_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE RESTRICT,
  CONSTRAINT fk_cpa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_cpa_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_cpa_current (club_id, ends_at), INDEX idx_cpa_user_current (user_id, ends_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS club_elections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  club_id BIGINT UNSIGNED NOT NULL,
  candidate_user_id BIGINT UNSIGNED NOT NULL,
  submitted_by BIGINT UNSIGNED NOT NULL,
  result_summary VARCHAR(500) NULL,
  status ENUM('submitted','approved','rejected') NOT NULL DEFAULT 'submitted',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_election_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_election_candidate FOREIGN KEY (candidate_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_election_submitter FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_election_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_elections_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS club_memberships (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  club_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','approved','rejected','left') NOT NULL DEFAULT 'pending',
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  PRIMARY KEY (id), UNIQUE KEY uq_club_membership (club_id, user_id),
  CONSTRAINT fk_membership_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_membership_status (club_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  club_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'General',
  description TEXT NULL,
  event_date DATETIME NOT NULL,
  registration_deadline DATETIME NULL,
  venue VARCHAR(180) NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  capacity INT UNSIGNED NOT NULL DEFAULT 100,
  status ENUM('draft','pending_approval','published','cancelled','completed','rejected') NOT NULL DEFAULT 'pending_approval',
  price DECIMAL(10,2) NOT NULL DEFAULT 0,
  approval_by BIGINT UNSIGNED NULL,
  approved_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_events_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE SET NULL,
  CONSTRAINT fk_events_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_events_approver FOREIGN KEY (approval_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_event_capacity CHECK (capacity > 0), CONSTRAINT chk_event_price CHECK (price >= 0),
  INDEX idx_events_public (status, event_date), INDEX idx_events_club (club_id, event_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('registered','cancelled','attended','waitlisted') NOT NULL DEFAULT 'registered',
  phone VARCHAR(10) NULL,
  department VARCHAR(100) NULL,
  academic_year TINYINT UNSIGNED NULL,
  enrollment_no VARCHAR(40) NULL,
  registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_in_at TIMESTAMP NULL,
  PRIMARY KEY (id), UNIQUE KEY uq_event_registration (event_id, user_id),
  CONSTRAINT fk_registration_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_registration_user (user_id, status), INDEX idx_registration_event (event_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_change_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id BIGINT UNSIGNED NOT NULL,
  changed_by BIGINT UNSIGNED NOT NULL,
  approved_by BIGINT UNSIGNED NULL,
  field_name VARCHAR(80) NOT NULL,
  old_value TEXT NULL,
  new_value TEXT NULL,
  reason VARCHAR(500) NULL,
  approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_change_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_change_actor FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_change_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_event_history (event_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS announcements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scope ENUM('campus','club','event') NOT NULL DEFAULT 'campus',
  club_id BIGINT UNSIGNED NULL,
  event_id BIGINT UNSIGNED NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  priority ENUM('normal','important','urgent') NOT NULL DEFAULT 'normal',
  audience ENUM('everyone','members','registrants') NOT NULL DEFAULT 'everyone',
  status ENUM('draft','pending_approval','published','archived','rejected') NOT NULL DEFAULT 'pending_approval',
  published_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_announcement_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_announcement_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_announcement_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_announcements_published (status, published_at), INDEX idx_announcement_scope (scope, club_id, event_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  announcement_id BIGINT UNSIGNED NULL,
  event_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_announcement FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE SET NULL,
  CONSTRAINT fk_notification_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL,
  INDEX idx_notifications_user_unread (user_id, is_read, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS support_submissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_code VARCHAR(40) NOT NULL,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(180) NOT NULL,
  roll_no VARCHAR(30) NOT NULL,
  branch VARCHAR(100) NOT NULL,
  semester TINYINT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  request_type ENUM('contact','issue') NOT NULL DEFAULT 'contact',
  priority ENUM('normal','important','urgent') NOT NULL DEFAULT 'normal',
  status ENUM('new','in_progress','resolved','closed') NOT NULL DEFAULT 'new',
  browser VARCHAR(300) NULL,
  platform VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id), UNIQUE KEY uq_support_ticket (ticket_code),
  CONSTRAINT chk_support_semester CHECK (semester BETWEEN 1 AND 12),
  INDEX idx_support_status (status, created_at), INDEX idx_support_student (roll_no, email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  details JSON NULL,
  ip_address VARCHAR(45) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_entity (entity_type, entity_id, created_at), INDEX idx_audit_actor (actor_id, created_at)
) ENGINE=InnoDB;

-- View: published events with actual registration counts.
CREATE OR REPLACE VIEW v_published_event_summary AS
SELECT e.id, e.title, e.category, e.event_date, e.venue, e.capacity, e.status,
       c.name AS club_name,
       SUM(CASE WHEN r.status IN ('registered','attended') THEN 1 ELSE 0 END) AS registration_count
FROM events e
LEFT JOIN clubs c ON c.id = e.club_id
LEFT JOIN event_registrations r ON r.event_id = e.id
WHERE e.status = 'published'
GROUP BY e.id, e.title, e.category, e.event_date, e.venue, e.capacity, e.status, c.name;
