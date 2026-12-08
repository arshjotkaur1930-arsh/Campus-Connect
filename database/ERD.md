# Campus Connect conceptual and logical data model

## Conceptual ER model

- **User** (student, club president, Super Admin) can have many **EventRegistration** records and many **ClubMembership** records.
- **Club** has many **Event** records and many **ClubMembership** records.
- A **ClubPresidentAssignment** connects one user to one club for a time period. Old assignments remain as history; a row with `ends_at IS NULL` is current.
- **Event** has many **EventRegistration** records and many **EventChangeHistory** records.
- **Announcement** is campus-wide, club-scoped, or event-scoped. It is authored by a user and can produce many **Notification** records.
- **SupportSubmission** is a separate support ticket submitted by a student and visible only to authorized administrators.
- **AuditLog** records important actions for accountability.

## Cardinality and participation

- User 1 — 0..N EventRegistration; each EventRegistration belongs to exactly one User and one Event.
- Event 1 — 0..N EventRegistration; `UNIQUE(event_id, user_id)` prevents duplicate registration records for the same event/student.
- User 1 — 0..N ClubMembership and Club 1 — 0..N ClubMembership; `UNIQUE(club_id, user_id)` prevents duplicate membership records.
- Club 1 — 0..N Event; an event may have no club when it is campus-wide.
- Club 1 — 0..N ClubPresidentAssignment and User 1 — 0..N ClubPresidentAssignment; assignment history supports direct appointment and approved election.
- User 1 — 0..N Announcement; a published announcement must have an author.
- User 1 — 0..N Notification; a notification belongs to exactly one recipient.

## Logical mapping

- Strong entities: `users`, `clubs`, `events`, `announcements`, `support_submissions`.
- Associative entities for many-to-many relationships: `club_memberships`, `event_registrations`.
- History/workflow entities: `club_president_assignments`, `club_elections`, `event_change_history`, `audit_logs`.
- Referential integrity uses primary keys and foreign keys; unique keys prevent duplicates; check constraints validate positive capacity, non-negative price, and semester range.

## Normalization notes

The design separates student attributes from club attributes and event attributes. Membership and registration facts live in associative tables rather than comma-separated lists in a user row. Event title/date/venue live in `events`, while change history stores the audit trail. This supports 1NF atomic values, 2NF for associative keys, and 3NF by avoiding repeated club/user descriptions in transaction rows. BCNF and lossless-join examples are documented in `sql-lab/03-normalization-views-indexes.sql`.
