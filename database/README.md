# Campus Connect database setup

1. Install MySQL Server 8.0+ and start the MySQL service.
2. Open MySQL Workbench or the MySQL CLI and run `database/schema.sql`.
3. Create a least-privilege app user instead of using root for normal runtime access. Example (run as a database administrator and set a strong password):

```sql
CREATE USER 'campus_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON campus_connect.* TO 'campus_app'@'localhost';
```

4. Copy `.env.example` to `.env` in the project root and enter your local MySQL credentials plus a unique JWT secret and Super Admin password.
5. Run `npm run seed:admin` to create the Super Admin and seed three clearly labelled demo clubs and (if no events exist) three demo events scheduled one week from setup. These are real database rows, not hardcoded dashboard counts; you may delete them if you want an empty database.
6. Run the SQL lab scripts from `database/sql-lab/` individually as needed. Some statements are intentionally commented because they are destructive or require a privileged account.

Never commit `.env`, database passwords, JWT secrets, or real student data. See `ERD.md` for entities, relationships, constraints and normalization notes.
