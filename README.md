# Campus Connect — React + Express + MySQL

Campus Connect keeps the existing React/legacy HTML and CSS design while adding a MySQL-backed API for persistent events, club membership, support tickets, role-based club administration, announcements, notifications, audit logs, and database-backed dashboard statistics.

## Requirements

- Node.js 20+ (Node 22 recommended)
- MySQL Server 8.0+ and MySQL Workbench or MySQL CLI

## First-time setup (Windows / VS Code)

1. Extract this ZIP and open the `Campus_Connect_GitHub` folder in VS Code.
2. In MySQL Workbench, open and execute `database/schema.sql` using a database administrator account. Then create the least-privilege runtime account (choose your own strong password):

   ```sql
   CREATE USER 'campus_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';
   GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON campus_connect.* TO 'campus_app'@'localhost';
   ```

3. Copy `.env.example` to `.env`. Set `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET` (at least 32 characters; use a random secret), and a unique `BOOTSTRAP_ADMIN_PASSWORD` of at least 12 characters. Do not use the example password for real data.
4. Open a terminal in the project folder and run:

   ```powershell
   npm install
   npm run seed:admin
   ```

5. Start the API in **Terminal 1**:

   ```powershell
   npm run server
   ```

   The API uses `http://localhost:3000`. Test it at `http://localhost:3000/api/health`; it should return `ok: true` and `database: connected`.

6. Start the frontend in **Terminal 2**:

   ```powershell
   npm run dev
   ```

   Open the Vite URL printed in Terminal 2 (normally `http://localhost:5173`). Keep both terminals running.

7. Log in using the Super Admin email and password you configured in `.env`. Students can create accounts through Sign Up. The Super Admin can assign a club president from the Admin → Super Admin review queue.

## What is included in this implementation pass

1. **Campus map selection:** the selected event pin becomes red, while other pins remain blue. Clicking “View on campus map” selects and highlights that event.
2. **Persistent MySQL API:** database schema, parameterized queries, hashed passwords, JWT-backed sessions, event CRUD, event registration/cancellation, membership requests, and a transactional registration capacity check.
3. **Database-backed live counts:** home-page counts are queried from MySQL and refreshed every 15 seconds; the Super Admin dashboard also displays live database counts and open support-request counts.
4. **Contact Support:** required name, college email, roll number, branch, semester, and description are validated on the server and saved as support tickets. The Admin dashboard has search, status updates, an eye-icon detail popup, and per-student CSV export.
5. **Club management:** Student / Club Admin / Super Admin roles, club-scoped president dashboard, direct appointment or election-result appointment, club creation review, event approval, membership review, club announcements, and backend checks that reject cross-club event/membership actions.
6. **Announcements and notifications:** campus announcements, club/event scoped announcements, priority labels, publication approval, persistent in-app notifications, event change history, and notifications for registered students when important event details change or an event is cancelled.

## Important behaviour and limitations

- Dashboard values are counts of database rows; they are not seeded to `32`, `18`, or `6.2k`. Demo clubs/events inserted by `npm run seed:admin` are actual rows and can be removed.
- Club president changes preserve assignment history. A president's permissions are checked on the server for protected operations.
- Club presidents' new events and announcements require Super Admin approval. Pending edits to an already-published event do not replace the approved event details until approval.
- The notification centre is database-backed and refreshes while the website is open. This package does not yet send real email/SMS notifications. The older UI's OTP screens are still demo-only and must not be treated as proof of student identity.
- Student support tickets are available only through the authenticated Super Admin APIs. Avoid using real personal data until you have configured a secure environment and reviewed access policies.
- The SQL lab scripts cover the requested DBMS syllabus topics through runnable examples and commented exercises. A few destructive commands and privileged DCL commands are intentionally commented. MySQL has dialect differences (for example, FULL OUTER JOIN and MINUS), and the scripts show MySQL-compatible alternatives.
- This is a first integration pass. I could run static JavaScript syntax checks in this environment, but I could not run the full production build or integration tests because npm package installation timed out here and no local MySQL server was available. Install dependencies and test with your own MySQL instance before using the project with real student data.

## Useful API endpoints

- `GET /api/health` — API/database health
- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/events`, `GET /api/clubs`, `GET /api/announcements`, `GET /api/stats`
- `POST /api/support` — public support submission; validated and persisted
- `GET /api/admin/stats`, `GET /api/admin/support`, `GET /api/admin/support.csv`, `PATCH /api/admin/support/:id`
- `GET /api/admin/workflow`, `POST /api/admin/clubs`, `POST /api/admin/clubs/:id/president`
- `POST /api/admin/events`, `PATCH /api/admin/events/:id`, `DELETE /api/admin/events/:id`
- `POST /api/events/:id/register`, `DELETE /api/events/:id/register`
- `GET /api/club-admin/overview`, `POST /api/clubs/:id/events`, `PATCH /api/clubs/:clubId/events/:eventId`, `POST /api/clubs/:id/announcements`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`

## Database syllabus files

- `database/schema.sql` — relational schema, keys, constraints, indexes and view
- `database/ERD.md` — entities, cardinalities, mapping and normalization notes
- `database/sql-lab/01-ddl-dml-select.sql` — DDL, DML, SELECT and filters
- `database/sql-lab/02-relations-joins-aggregates.sql` — relational algebra, joins, set operations and aggregates
- `database/sql-lab/03-normalization-views-indexes.sql` — views, normalization, dependencies and indexes
- `database/sql-lab/04-procedures-functions-cursors-triggers.sql` — stored procedures, functions, cursors, handlers and triggers
- `database/sql-lab/05-transactions-concurrency-recovery-security.sql` — ACID, transactions, locking, deadlocks, recovery and DCL
- `database/sql-lab/06-normalization-practice.sql` — worked 1NF/2NF decomposition exercise, 3NF/BCNF notes, lossless join and dependency preservation
