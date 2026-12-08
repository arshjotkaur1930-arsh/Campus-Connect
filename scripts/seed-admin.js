import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
const { DB_HOST='127.0.0.1', DB_PORT='3306', DB_USER='root', DB_PASSWORD='', DB_NAME='campus_connect', BOOTSTRAP_ADMIN_NAME='Campus Super Admin', BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD } = process.env;
if (!BOOTSTRAP_ADMIN_EMAIL || !BOOTSTRAP_ADMIN_PASSWORD || BOOTSTRAP_ADMIN_PASSWORD.length < 12 || /change-this-before-use|replace|example/i.test(BOOTSTRAP_ADMIN_PASSWORD)) {
  console.error('Set BOOTSTRAP_ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters in .env first.'); process.exit(1);
}
const db = await mysql.createConnection({ host: DB_HOST, port: Number(DB_PORT), user: DB_USER, password: DB_PASSWORD, database: DB_NAME });
try {
 const hash = await bcrypt.hash(BOOTSTRAP_ADMIN_PASSWORD, 12);
 await db.execute("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin') ON DUPLICATE KEY UPDATE name=VALUES(name),password_hash=VALUES(password_hash),role='admin',is_active=TRUE", [BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase(), hash]);
 const clubs = [
  ['Coding Club','A community for programming, development and competitive coding.','Technical'],
  ['Cultural Committee','Plans and runs campus dance, drama and music events.','Cultural'],
  ['Sports Club','Organises inter-department sports and tournaments.','Sports'],
 ];
 for (const [name,description,category] of clubs) await db.execute("INSERT INTO clubs(name,description,category,status) VALUES(?,?,?,'active') ON DUPLICATE KEY UPDATE description=VALUES(description),category=VALUES(category)",[name,description,category]);
 const [[eventCount]] = await db.query('SELECT COUNT(*) AS count FROM events');
 if (Number(eventCount.count) === 0) {
  const [[coding]] = await db.execute("SELECT id FROM clubs WHERE name='Coding Club'");
  const [[culture]] = await db.execute("SELECT id FROM clubs WHERE name='Cultural Committee'");
  const [[sports]] = await db.execute("SELECT id FROM clubs WHERE name='Sports Club'");
  const samples = [
   [coding.id,'Campus Code Sprint','Technical','A campus coding challenge for student teams.','Innovation Lab, Block A',30.51665,76.65865,120,0],
   [culture.id,'Campus Culture Evening','Cultural','An evening of student performances.','Open Air Amphitheatre',30.51605,76.65995,300,0],
   [sports.id,'Inter-Department Sports Day','Sports','A campus sports day with multiple competitions.','Main Sports Ground',30.5173,76.6601,200,0],
  ];
  for (const [clubId,title,category,description,venue,lat,lng,capacity,price] of samples) {
   await db.execute("INSERT INTO events(club_id,title,category,description,event_date,venue,latitude,longitude,capacity,price,status,approved_at) VALUES(?,?,?,?,DATE_ADD(NOW(),INTERVAL 7 DAY),?,?,?,?,?,'published',NOW())",[clubId,title,category,description,venue,lat,lng,capacity,price]);
  }
  console.log('Inserted 3 clearly-labelled demo events (scheduled one week from setup). Delete them if you want a completely empty database.');
 }
 console.log(`Super Admin account ready: ${BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase()}`);
 console.log('Seeded/verified 3 active demo clubs. Assign presidents from Admin → Super Admin review queue after students create accounts.');
} finally { await db.end(); }
