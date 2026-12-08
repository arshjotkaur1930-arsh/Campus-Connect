-- DBMS LAB TOPICS: stored-program structure, variables, data types, control flow,
-- cursors, error handling, stored procedures, functions and triggers.
USE campus_connect;
DELIMITER $$
DROP PROCEDURE IF EXISTS sp_count_published_events$$
CREATE PROCEDURE sp_count_published_events(OUT p_total INT)
BEGIN
  -- TOPIC: local variable, SELECT INTO and stored procedure.
  DECLARE v_total INT DEFAULT 0;
  SELECT COUNT(*) INTO v_total FROM events WHERE status='published';
  SET p_total = v_total;
END$$
DROP FUNCTION IF EXISTS fn_event_spots_left$$
CREATE FUNCTION fn_event_spots_left(p_event_id BIGINT UNSIGNED)
RETURNS INT READS SQL DATA
BEGIN
  DECLARE v_capacity INT DEFAULT 0;
  DECLARE v_registered INT DEFAULT 0;
  SELECT capacity INTO v_capacity FROM events WHERE id=p_event_id;
  SELECT COUNT(*) INTO v_registered FROM event_registrations WHERE event_id=p_event_id AND status IN ('registered','attended');
  RETURN GREATEST(v_capacity-v_registered,0);
END$$
DROP PROCEDURE IF EXISTS sp_list_club_members$$
CREATE PROCEDURE sp_list_club_members(IN p_club_id BIGINT UNSIGNED)
BEGIN
  -- TOPIC: cursor and NOT FOUND handler; cursor reads approved members.
  DECLARE finished INT DEFAULT 0;
  DECLARE v_name VARCHAR(100);
  DECLARE member_cursor CURSOR FOR SELECT u.name FROM club_memberships m JOIN users u ON u.id=m.user_id WHERE m.club_id=p_club_id AND m.status='approved';
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished=1;
  OPEN member_cursor;
  member_loop: LOOP
    FETCH member_cursor INTO v_name;
    IF finished=1 THEN LEAVE member_loop; END IF;
    SELECT v_name AS member_name;
  END LOOP;
  CLOSE member_cursor;
END$$
DROP TRIGGER IF EXISTS trg_registration_audit$$
CREATE TRIGGER trg_registration_audit AFTER INSERT ON event_registrations FOR EACH ROW
BEGIN
  -- TOPIC: trigger automates audit trail; the application still uses transactions and constraints.
  INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details)
  VALUES(NEW.user_id,'registration.insert','event_registration',NEW.id,JSON_OBJECT('eventId',NEW.event_id,'status',NEW.status));
END$$
DELIMITER ;

-- TOPIC: Error handling example for stored programs: use DECLARE ... HANDLER FOR SQLEXCEPTION.
-- TOPIC: variables/control flow include DECLARE, SET, IF, CASE, LOOP, LEAVE and handlers.
-- Usage examples:
-- CALL sp_count_published_events(@event_count); SELECT @event_count;
-- SELECT fn_event_spots_left(1);
-- CALL sp_list_club_members(1);
