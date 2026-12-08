import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

const app = express();
const PORT = Number(process.env.API_PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32 || /replace|change_me|example/i.test(JWT_SECRET)) {
  console.error('JWT_SECRET must be set in .env and contain at least 32 characters.');
  process.exit(1);
}
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'campus_connect', waitForConnections: true,
  connectionLimit: 10, queueLimit: 0, charset: 'utf8mb4', decimalNumbers: true,
});
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s => s.trim());
app.use(cors({ origin: (origin, callback) => { if (!origin || allowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return callback(null, true); return callback(new Error('Origin is not allowed by Campus Connect API CORS policy.')); }, credentials: false }));
app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));
app.use('/api/support', rateLimit({ windowMs: 60 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cleanEmail = value => String(value || '').trim().toLowerCase();
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
function mysqlDateTime(value) { const d=value instanceof Date?value:new Date(value); if(Number.isNaN(d.getTime())) return value; const pad=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
function parseEventDate(dateValue, timeValue='') { const d = new Date(dateValue); if (Number.isNaN(d.getTime())) return d; const firstTime = String(timeValue || '').split(/[–—-]/)[0].trim(); const match = firstTime.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i); if (match) { let h=Number(match[1]), m=Number(match[2]||0); const ap=(match[3]||'').toUpperCase(); if (ap==='PM'&&h<12) h+=12; if (ap==='AM'&&h===12) h=0; if (h<=23&&m<=59) d.setHours(h,m,0,0); } return d; }
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, rollNo: u.roll_no, branch: u.branch, semester: u.semester, year: u.year });
function signToken(user) { return jwt.sign({ sub: String(user.id), role: user.role }, JWT_SECRET, { expiresIn: '8h', issuer: 'campus-connect' }); }
const auth = asyncRoute(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ message: 'Sign in to continue.' });
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET, { issuer: 'campus-connect' }); }
  catch { return res.status(401).json({ message: 'Session expired. Please sign in again.' }); }
  const [rows] = await pool.execute('SELECT id,name,email,role,roll_no,branch,semester,year,is_active FROM users WHERE id=? LIMIT 1', [payload.sub]);
  const user = rows[0];
  if (!user || !user.is_active) return res.status(401).json({ message: 'Account is unavailable.' });
  req.user = user;
  next();
});
const allow = (...roles) => (req, res, next) => roles.includes(req.user?.role) ? next() : res.status(403).json({ message: 'You do not have permission to perform this action.' });
const optionalAuth = asyncRoute(async (req, _res, next) => { const header = req.headers.authorization || ''; const token = header.startsWith('Bearer ') ? header.slice(7) : ''; if (!token) return next(); try { const payload = jwt.verify(token, JWT_SECRET, { issuer: 'campus-connect' }); const [rows] = await pool.execute('SELECT id,name,email,role,roll_no,branch,semester,year,is_active FROM users WHERE id=? LIMIT 1', [payload.sub]); if (rows[0]?.is_active) req.user = rows[0]; } catch {} next(); });
async function audit(conn, req, action, entityType, entityId, details = {}) {
  await conn.execute('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details,ip_address) VALUES(?,?,?,?,?,?)', [req.user?.id || null, action, entityType, entityId || null, JSON.stringify(details), req.ip]);
}
async function currentClubIds(userId) {
  const [rows] = await pool.execute('SELECT club_id FROM club_president_assignments WHERE user_id=? AND ends_at IS NULL', [userId]);
  return rows.map(r => Number(r.club_id));
}
async function canManageClub(user, clubId) {
  if (user.role === 'admin') return true;
  if (user.role !== 'club_admin') return false;
  const [rows] = await pool.execute('SELECT id FROM club_president_assignments WHERE club_id=? AND user_id=? AND ends_at IS NULL LIMIT 1', [clubId, user.id]);
  return rows.length > 0;
}
async function notifyUsers(conn, userIds, title, message, { announcementId = null, eventId = null } = {}) {
  const uniqueIds = [...new Set(userIds.map(Number).filter(Number.isFinite))];
  for (const uid of uniqueIds) await conn.execute('INSERT INTO notifications(user_id,announcement_id,event_id,title,message) VALUES(?,?,?,?,?)', [uid, announcementId, eventId, title, message]);
}
app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, database: 'connected', service: 'Campus Connect API' });
}));

// Authentication: passwords are only stored as bcrypt hashes.
app.post('/api/auth/signup', asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(); const email = cleanEmail(req.body.email);
  const password = String(req.body.password || ''); const rollNo = String(req.body.rollNo || '').trim().toUpperCase();
  const branch = String(req.body.branch || '').trim(); const semester = Number(req.body.semester); const year = Number(req.body.year);
  if (name.length < 2 || !isEmail(email) || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password) || !/^[A-Z0-9-]{6,30}$/.test(rollNo) || !branch || !Number.isInteger(semester) || semester < 1 || semester > 12 || !Number.isInteger(year) || year < 1 || year > 6) return res.status(400).json({ message: 'Check all required fields. Use a valid email, roll number, branch, year, semester, and a password with 8+ characters including a letter and number.' });
  const hash = await bcrypt.hash(password, 12);
  try {
    const [result] = await pool.execute('INSERT INTO users(name,email,password_hash,roll_no,branch,semester,year,role) VALUES(?,?,?,?,?,?,?,\'student\')', [name, email, hash, rollNo, branch, semester, year]);
    const user = { id: result.insertId, name, email, role: 'student', roll_no: rollNo, branch, semester, year };
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (e) { if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'An account already exists with this email or roll number.' }); throw e; }
}));
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = cleanEmail(req.body.email); const password = String(req.body.password || '');
  const [rows] = await pool.execute('SELECT * FROM users WHERE email=? LIMIT 1', [email]);
  const user = rows[0];
  if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ message: 'Incorrect email or password.' });
  res.json({ token: signToken(user), user: publicUser(user) });
}));
app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

// Super Admin event CRUD. Cancellation is a status change, not destructive deletion.
app.get('/api/admin/events', auth, allow('admin'), asyncRoute(async (_req,res)=>{
 const [rows]=await pool.execute("SELECT e.id,e.club_id AS clubId,e.title,e.category,e.description,e.event_date AS eventDate,e.registration_deadline AS registrationDeadline,e.venue,e.latitude AS lat,e.longitude AS lng,e.capacity,e.status,e.price,c.name AS organizer,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id AND r.status IN ('registered','attended')) AS registered FROM events e LEFT JOIN clubs c ON c.id=e.club_id ORDER BY e.event_date DESC");res.json({events:rows});
}));
app.post('/api/admin/events', auth, allow('admin'), asyncRoute(async(req,res)=>{
 const title=String(req.body.title||'').trim(),category=String(req.body.category||'General').trim(),description=String(req.body.description||'').trim(),venue=String(req.body.venue||'').trim(),organizer=String(req.body.organizer||'').trim(),date=parseEventDate(req.body.date||'', req.body.time||''),capacity=Number(req.body.capacity||100),lat=Number(req.body.lat),lng=Number(req.body.lng);
 if(title.length<3||!venue||Number.isNaN(date.getTime())||!Number.isInteger(capacity)||capacity<1)return res.status(400).json({message:'Enter a title, valid date/time, venue and positive capacity.'});
 let clubId=null;if(organizer){const [clubs]=await pool.execute('SELECT id FROM clubs WHERE name=? LIMIT 1',[organizer]);if(clubs[0])clubId=clubs[0].id;}
 const [r]=await pool.execute("INSERT INTO events(club_id,created_by,title,category,description,event_date,registration_deadline,venue,latitude,longitude,capacity,status,approval_by,approved_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'published',?,NOW())",[clubId,req.user.id,title,category,description,date,req.body.registrationDeadline?new Date(req.body.registrationDeadline):null,venue,Number.isFinite(lat)&&lat!==0?lat:null,Number.isFinite(lng)&&lng!==0?lng:null,capacity,req.user.id]);
 await pool.execute("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details,ip_address) VALUES(?,'event.create','event',?,?,?)",[req.user.id,r.insertId,JSON.stringify({title,clubId}),req.ip]);res.status(201).json({id:r.insertId,status:'published'});
}));
app.patch('/api/admin/events/:id', auth, allow('admin'), asyncRoute(async(req,res)=>{
 const conn=await pool.getConnection();try{await conn.beginTransaction();const [rows]=await conn.execute('SELECT * FROM events WHERE id=? FOR UPDATE',[req.params.id]);const old=rows[0];if(!old){await conn.rollback();return res.status(404).json({message:'Event not found.'});}
 const next={title:req.body.title??old.title,category:req.body.category??old.category,description:req.body.description??old.description,event_date:req.body.date?parseEventDate(req.body.date, req.body.time||''):old.event_date,registration_deadline:req.body.registrationDeadline?new Date(req.body.registrationDeadline):old.registration_deadline,venue:req.body.venue??old.venue,capacity:req.body.capacity??old.capacity,latitude:req.body.lat??old.latitude,longitude:req.body.lng??old.longitude};
 if(Number.isNaN(new Date(next.event_date).getTime())){await conn.rollback();return res.status(400).json({message:'Invalid event date/time.'});}
 const changed=[];for(const [field,value] of Object.entries(next)){if(String(old[field]??'')!==String(value??'')){changed.push(field);await conn.execute("INSERT INTO event_change_history(event_id,changed_by,approved_by,field_name,old_value,new_value,reason,approval_status) VALUES(?,?,?,?,?,?,?,'approved')",[old.id,req.user.id,req.user.id,field,String(old[field]??''),String(value??''),String(req.body.reason||'Super Admin update').slice(0,500)]);}}
 await conn.execute('UPDATE events SET title=?,category=?,description=?,event_date=?,registration_deadline=?,venue=?,capacity=?,latitude=?,longitude=? WHERE id=?',[next.title,next.category,next.description,next.event_date,next.registration_deadline,next.venue,next.capacity,next.latitude,next.longitude,old.id]);
 if(changed.some(f=>['event_date','registration_deadline','venue','title','category','description'].includes(f))){const [users]=await conn.execute("SELECT user_id FROM event_registrations WHERE event_id=? AND status IN ('registered','attended')",[old.id]);await notifyUsers(conn,users.map(u=>u.user_id),'Event details updated',`“${next.title}” has updated details. Please check the event page for the current date and venue.`,{eventId:old.id});}
 await audit(conn,req,'event.update','event',old.id,{changed});await conn.commit();res.json({ok:true,message:'Event updated in the database and affected students notified.'});
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.delete('/api/admin/events/:id', auth, allow('admin'), asyncRoute(async(req,res)=>{
 const conn=await pool.getConnection();try{await conn.beginTransaction();const [rows]=await conn.execute('SELECT id,title,status FROM events WHERE id=? FOR UPDATE',[req.params.id]);const event=rows[0];if(!event){await conn.rollback();return res.status(404).json({message:'Event not found.'});}
 await conn.execute("UPDATE events SET status='cancelled',approval_by=?,approved_at=NOW() WHERE id=?",[req.user.id,event.id]);const [users]=await conn.execute("SELECT user_id FROM event_registrations WHERE event_id=? AND status='registered'",[event.id]);await notifyUsers(conn,users.map(u=>u.user_id),'Event cancelled',`“${event.title}” has been cancelled by the organizer.`,{eventId:event.id});await audit(conn,req,'event.cancel','event',event.id);await conn.commit();res.json({ok:true,message:'Event cancelled and registered students notified.'});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));

// Public read APIs. Only approved/published events and announcements are returned.
app.get('/api/events', asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute(`SELECT e.id,e.club_id AS clubId,e.title,e.category,e.description,e.event_date AS eventDate,e.registration_deadline AS registrationDeadline,e.venue,e.latitude AS lat,e.longitude AS lng,e.capacity,e.status,e.price,c.name AS organizer,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id AND r.status IN ('registered','attended')) AS registered FROM events e LEFT JOIN clubs c ON c.id=e.club_id WHERE e.status IN ('published','cancelled','completed') AND e.event_date >= DATE_SUB(NOW(), INTERVAL 30 DAY) ORDER BY e.event_date ASC`);
  res.json({ events: rows });
}));
app.get('/api/clubs', asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute(`SELECT c.id,c.name,c.description,c.category,c.status,(SELECT COUNT(*) FROM club_memberships m WHERE m.club_id=c.id AND m.status='approved') AS members,(SELECT u.name FROM club_president_assignments a JOIN users u ON u.id=a.user_id WHERE a.club_id=c.id AND a.ends_at IS NULL ORDER BY a.starts_at DESC LIMIT 1) AS president FROM clubs c WHERE c.status='active' ORDER BY c.name`);
  res.json({ clubs: rows });
}));
app.get('/api/announcements', optionalAuth, asyncRoute(async (req, res) => {
  const clubId = req.query.clubId ? Number(req.query.clubId) : null;
  const eventId = req.query.eventId ? Number(req.query.eventId) : null;
  const userId = Number(req.user?.id || 0);
  const [rows] = await pool.execute(`SELECT a.id,a.scope,a.club_id AS clubId,a.event_id AS eventId,a.title,a.body,a.priority,a.audience,a.published_at AS publishedAt,c.name AS clubName,e.title AS eventTitle,u.name AS authorName FROM announcements a LEFT JOIN clubs c ON c.id=a.club_id LEFT JOIN events e ON e.id=a.event_id JOIN users u ON u.id=a.author_id WHERE a.status='published' AND (a.scope='campus' OR (? IS NOT NULL AND a.club_id=?) OR (? IS NOT NULL AND a.event_id=?) OR EXISTS(SELECT 1 FROM club_memberships mm WHERE mm.club_id=a.club_id AND mm.user_id=? AND mm.status='approved') OR EXISTS(SELECT 1 FROM event_registrations rr WHERE rr.event_id=a.event_id AND rr.user_id=? AND rr.status IN ('registered','attended'))) AND (a.audience='everyone' OR (a.audience='members' AND (EXISTS(SELECT 1 FROM club_memberships m WHERE m.club_id=a.club_id AND m.user_id=? AND m.status='approved') OR EXISTS(SELECT 1 FROM club_president_assignments cp WHERE cp.club_id=a.club_id AND cp.user_id=? AND cp.ends_at IS NULL) OR ?='admin')) OR (a.audience='registrants' AND (EXISTS(SELECT 1 FROM event_registrations r WHERE r.event_id=a.event_id AND r.user_id=? AND r.status IN ('registered','attended')) OR ?='admin')) ORDER BY FIELD(a.priority,'urgent','important','normal'),a.published_at DESC LIMIT 100`, [clubId,clubId,eventId,eventId,userId,userId,userId,userId,req.user?.role || '',userId,req.user?.role || '']);
  res.json({ announcements: rows });
}));

// Persistent support form: intentionally public submit, protected admin view/export.
app.post('/api/support', asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(); const email = cleanEmail(req.body.email); const rollNo = String(req.body.rollNo || '').trim().toUpperCase();
  const branch = String(req.body.branch || '').trim(); const semester = Number(req.body.semester); const description = String(req.body.description || req.body.message || '').trim();
  const type = req.body.type === 'issue' ? 'issue' : 'contact'; const browser = String(req.body.browser || '').slice(0, 300); const platform = String(req.body.platform || '').slice(0, 120);
  if (name.length < 2 || !isEmail(email) || !/^[A-Z0-9-]{6,30}$/.test(rollNo) || !branch || !Number.isInteger(semester) || semester < 1 || semester > 12 || description.length < 5 || description.length > 5000) return res.status(400).json({ message: 'Please complete name, valid email, roll number, branch, semester and a description (5–5000 characters).' });
  const ticket = `CC-SUP-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const [result] = await pool.execute('INSERT INTO support_submissions(ticket_code,name,email,roll_no,branch,semester,description,request_type,browser,platform) VALUES(?,?,?,?,?,?,?,?,?,?)', [ticket, name, email, rollNo, branch, semester, description, type, browser, platform]);
  res.status(201).json({ message: 'Your request was saved for the support team.', ticket, id: result.insertId, status: 'new' });
}));
app.get('/api/admin/support', auth, allow('admin'), asyncRoute(async (req, res) => {
  const q = `%${String(req.query.q || '').slice(0, 100)}%`; const [rows] = await pool.execute(`SELECT id,ticket_code AS ticket,name,email,roll_no AS rollNo,branch,semester,description,request_type AS type,priority,status,browser,platform,created_at AS createdAt,updated_at AS updatedAt FROM support_submissions WHERE name LIKE ? OR email LIKE ? OR roll_no LIKE ? ORDER BY created_at DESC LIMIT 500`, [q,q,q]);
  res.json({ submissions: rows });
}));
app.get('/api/admin/support.csv', auth, allow('admin'), asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute('SELECT ticket_code,name,email,roll_no,branch,semester,description,request_type,priority,status,created_at FROM support_submissions ORDER BY created_at DESC');
  const cell = v => { let value=String(v ?? ''); if (/^[=+@\-\t\r]/.test(value)) value="'"+value; return `"${value.replaceAll('\"','\"\"')}"`; };
  const csv = ['ticket,name,email,roll_no,branch,semester,description,type,priority,status,created_at', ...rows.map(r => [r.ticket_code,r.name,r.email,r.roll_no,r.branch,r.semester,r.description,r.request_type,r.priority,r.status,r.created_at].map(cell).join(','))].join('\r\n');
  res.setHeader('Content-Type','text/csv; charset=utf-8'); res.setHeader('Content-Disposition','attachment; filename="campus-support-submissions.csv"'); res.send('\ufeff'+csv);
}));
app.get('/api/admin/support/:id', auth, allow('admin'), asyncRoute(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,ticket_code AS ticket,name,email,roll_no AS rollNo,branch,semester,description,request_type AS type,priority,status,browser,platform,created_at AS createdAt,updated_at AS updatedAt FROM support_submissions WHERE id=?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ message: 'Submission not found.' }); res.json({ submission: rows[0] });
}));
app.patch('/api/admin/support/:id', auth, allow('admin'), asyncRoute(async (req, res) => {
  const allowed = ['new','in_progress','resolved','closed']; if (!allowed.includes(req.body.status)) return res.status(400).json({ message: 'Invalid support status.' });
  const [result] = await pool.execute('UPDATE support_submissions SET status=? WHERE id=?', [req.body.status, req.params.id]); if (!result.affectedRows) return res.status(404).json({ message: 'Submission not found.' }); res.json({ ok: true });
}));

// Public landing-page statistics are database counts, refreshed by the frontend every 15 seconds.
app.get('/api/stats', asyncRoute(async (_req, res) => {
  res.setHeader('Cache-Control','no-store');
  const [[students]] = await pool.query("SELECT COUNT(*) AS count FROM users WHERE role IN ('student','club_admin') AND is_active=1");
  const [[clubs]] = await pool.query("SELECT COUNT(*) AS count FROM clubs WHERE status='active'");
  const [[events]] = await pool.query("SELECT COUNT(*) AS count FROM events WHERE status='published' AND event_date >= NOW()");
  res.setHeader('Cache-Control', 'no-store');
  res.json({ students: students.count, activeClubs: clubs.count, liveEvents: events.count, generatedAt: new Date().toISOString() });
}));

// Live statistics are computed from database rows, never hardcoded counters.
app.get('/api/admin/stats', auth, allow('admin'), asyncRoute(async (_req, res) => {
  res.setHeader('Cache-Control','no-store');
  const [[students]] = await pool.query("SELECT COUNT(*) AS count FROM users WHERE role IN ('student','club_admin') AND is_active=1");
  const [[clubs]] = await pool.query("SELECT COUNT(*) AS count FROM clubs WHERE status='active'");
  const [[events]] = await pool.query("SELECT COUNT(*) AS count FROM events WHERE status='published' AND event_date >= NOW()");
  const [[upcoming]] = await pool.query("SELECT COUNT(*) AS count FROM events WHERE status='published' AND event_date >= NOW()");
  const [[registrations]] = await pool.query("SELECT COUNT(*) AS count FROM event_registrations WHERE status IN ('registered','attended')");
  const [[support]] = await pool.query("SELECT COUNT(*) AS count FROM support_submissions WHERE status IN ('new','in_progress')");
  res.json({ students: students.count, activeClubs: clubs.count, liveEvents: events.count, upcomingEvents: upcoming.count, registrations: registrations.count, openSupportRequests: support.count, generatedAt: new Date().toISOString() });
}));

app.delete('/api/events/:id/register', auth, allow('student','club_admin'), asyncRoute(async (req, res) => {
  const [r] = await pool.execute("UPDATE event_registrations SET status='cancelled' WHERE event_id=? AND user_id=? AND status='registered'", [req.params.id,req.user.id]);
  if (!r.affectedRows) return res.status(404).json({ message: 'No active registration found for this event.' });
  res.json({ message: 'Registration cancelled.' });
}));
app.get('/api/my/registrations', auth, allow('student','club_admin','admin'), asyncRoute(async (req, res) => {
  const [rows] = await pool.execute("SELECT r.id,r.event_id AS eventId,r.status,r.registered_at AS registeredAt,r.phone,r.department,r.academic_year AS year,r.enrollment_no AS enrollment,e.title,e.event_date AS eventDate,e.venue,e.status AS eventStatus FROM event_registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=? ORDER BY r.registered_at DESC", [req.user.id]); res.json({ registrations: rows });
}));
app.get('/api/my/clubs', auth, allow('student','club_admin','admin'), asyncRoute(async (req, res) => {
  const [rows] = await pool.execute("SELECT m.id,m.club_id AS clubId,c.name,c.description,m.status,m.applied_at AS appliedAt FROM club_memberships m JOIN clubs c ON c.id=m.club_id WHERE m.user_id=? ORDER BY m.applied_at DESC", [req.user.id]); res.json({ memberships: rows });
}));

// Authenticated event registration uses a transaction and row lock to enforce capacity.
app.post('/api/events/:id/register', auth, allow('student','club_admin'), asyncRoute(async (req, res) => {
  const details = req.body?.details || {};
  const phone = String(details.phone || '').trim(); const department = String(details.department || req.user.branch || '').trim(); const academicYear = Number(details.year || req.user.year || 0); const enrollmentNo = String(details.enrollment || '').trim();
  if (!/^\d{10}$/.test(phone) || !department || !Number.isInteger(academicYear) || academicYear < 1 || academicYear > 6 || !enrollmentNo) return res.status(400).json({ message: 'Complete the phone, department, year and enrollment fields before registering.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [events] = await conn.execute("SELECT id,title,capacity,status,event_date,registration_deadline FROM events WHERE id=? FOR UPDATE", [req.params.id]);
    const event = events[0]; if (!event || event.status !== 'published') { await conn.rollback(); return res.status(404).json({ message: 'Event is not available for registration.' }); }
    if (event.registration_deadline && new Date(event.registration_deadline).getTime() < Date.now()) { await conn.rollback(); return res.status(409).json({ message: 'Registration for this event has closed.' }); }
    const [existing] = await conn.execute('SELECT id,status FROM event_registrations WHERE event_id=? AND user_id=? FOR UPDATE', [event.id, req.user.id]);
    if (existing[0]?.status === 'registered' || existing[0]?.status === 'attended') { await conn.rollback(); return res.status(409).json({ message: 'You are already registered for this event.' }); }
    const [[counts]] = await conn.execute("SELECT COUNT(*) AS count FROM event_registrations WHERE event_id=? AND status IN ('registered','attended')", [event.id]);
    if (counts.count >= event.capacity) { await conn.rollback(); return res.status(409).json({ message: 'This event is full.' }); }
    if (existing[0]) await conn.execute("UPDATE event_registrations SET status='registered',phone=?,department=?,academic_year=?,enrollment_no=?,registered_at=CURRENT_TIMESTAMP WHERE id=?", [phone,department,academicYear,enrollmentNo,existing[0].id]);
    else await conn.execute("INSERT INTO event_registrations(event_id,user_id,status,phone,department,academic_year,enrollment_no) VALUES(?,?,'registered',?,?,?,?)", [event.id, req.user.id,phone,department,academicYear,enrollmentNo]);
    await notifyUsers(conn, [req.user.id], 'Registration confirmed', `Your registration for ${event.title} is confirmed.`, { eventId: event.id });
    await audit(conn, req, 'event.register', 'event', event.id, { eventTitle: event.title });
    await conn.commit(); res.status(201).json({ message: 'Registration confirmed.' });
  } catch (e) { await conn.rollback(); if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'You are already registered for this event.' }); throw e; }
  finally { conn.release(); }
}));

// Club membership applications and club-president-scoped management.
app.post('/api/clubs/:id/membership', auth, allow('student','club_admin'), asyncRoute(async (req, res) => {
  const [clubs] = await pool.execute("SELECT id FROM clubs WHERE id=? AND status='active'", [req.params.id]); if (!clubs[0]) return res.status(404).json({ message: 'Club not found or not active.' });
  const conn=await pool.getConnection();try{await conn.beginTransaction();const [existing]=await conn.execute('SELECT id,status FROM club_memberships WHERE club_id=? AND user_id=? FOR UPDATE',[req.params.id,req.user.id]);
    if(existing[0]&&['pending','approved'].includes(existing[0].status)){await conn.rollback();return res.status(409).json({message:existing[0].status==='approved'?'You are already a member of this club.':'Your application is already pending.'});}
    if(existing[0])await conn.execute("UPDATE club_memberships SET status='pending',applied_at=NOW(),reviewed_by=NULL,reviewed_at=NULL WHERE id=?",[existing[0].id]);else await conn.execute("INSERT INTO club_memberships(club_id,user_id,status) VALUES(?,?,'pending')",[req.params.id,req.user.id]);
    await conn.commit();res.status(201).json({message:'Membership application submitted and saved to the database.'});
  }catch(e){await conn.rollback();if(e.code==='ER_DUP_ENTRY')return res.status(409).json({message:'A membership request already exists.'});throw e;}finally{conn.release();}
}));
app.get('/api/club-admin/overview', auth, allow('club_admin','admin'), asyncRoute(async (req, res) => {
  const [clubRows] = req.user.role === 'admin' && req.query.clubId ? await pool.execute('SELECT id,name,status FROM clubs WHERE id=?', [req.query.clubId]) : await pool.execute("SELECT c.id,c.name,c.status FROM clubs c JOIN club_president_assignments a ON a.club_id=c.id WHERE a.user_id=? AND a.ends_at IS NULL", [req.user.id]);
  const clubIds = clubRows.map(c => Number(c.id));
  if (!clubIds.length) return res.json({ clubs: [], events: [], memberships: [], announcements: [] });
  const placeholders = clubIds.map(() => '?').join(',');
  const [events] = await pool.execute(`SELECT e.id,e.club_id AS clubId,e.title,e.category,e.description,e.event_date AS eventDate,e.registration_deadline AS registrationDeadline,e.venue,e.capacity,e.price,e.latitude AS lat,e.longitude AS lng,e.status,(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id=e.id AND r.status IN ('registered','attended')) AS registrations FROM events e WHERE e.club_id IN (${placeholders}) ORDER BY e.event_date DESC LIMIT 200`, clubIds);
  const [memberships] = await pool.execute(`SELECT m.id,m.club_id AS clubId,m.user_id AS userId,u.name,u.email,u.roll_no AS rollNo,u.branch,u.semester,m.status,m.applied_at AS appliedAt FROM club_memberships m JOIN users u ON u.id=m.user_id WHERE m.club_id IN (${placeholders}) ORDER BY m.applied_at DESC LIMIT 500`, clubIds);
  const [announcements] = await pool.execute(`SELECT id,club_id AS clubId,title,body,priority,audience,status,created_at AS createdAt FROM announcements WHERE club_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 100`, clubIds);
  res.json({ clubs: clubRows, events, memberships, announcements });
}));
app.post('/api/clubs/:id/events', auth, allow('club_admin','admin'), asyncRoute(async (req, res) => {
  const clubId = Number(req.params.id); if (!(await canManageClub(req.user, clubId))) return res.status(403).json({ message: 'You can only create events for your assigned club.' });
  const title = String(req.body.title || '').trim(); const category = String(req.body.category || 'General').trim(); const description = String(req.body.description || '').trim(); const date = new Date(req.body.eventDate); const venue = String(req.body.venue || '').trim(); const capacity = Number(req.body.capacity || 100); const price = Number(req.body.price || 0);
  if (title.length < 3 || !venue || Number.isNaN(date.getTime()) || !Number.isInteger(capacity) || capacity < 1 || price < 0) return res.status(400).json({ message: 'Provide a title, valid date, venue, positive capacity and non-negative price.' });
  const status = req.user.role === 'admin' ? 'published' : 'pending_approval';
  const [result] = await pool.execute('INSERT INTO events(club_id,created_by,title,category,description,event_date,venue,latitude,longitude,capacity,price,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [clubId, req.user.id, title, category, description, date, venue, req.body.lat ?? null, req.body.lng ?? null, capacity, price, status]);
  res.status(201).json({ id: result.insertId, status, message: status === 'published' ? 'Event published.' : 'Event submitted for Super Admin approval.' });
}));
app.patch('/api/clubs/:clubId/events/:eventId', auth, allow('club_admin','admin'), asyncRoute(async (req, res) => {
  const clubId = Number(req.params.clubId), eventId = Number(req.params.eventId);
  if (!(await canManageClub(req.user, clubId))) return res.status(403).json({ message: 'You cannot manage another club.' });
  const [oldRows] = await pool.execute('SELECT * FROM events WHERE id=? AND club_id=?', [eventId, clubId]); if (!oldRows[0]) return res.status(404).json({ message: 'Event not found in your club.' });
  const old = oldRows[0]; const fields = { title: req.body.title ?? old.title, category: req.body.category ?? old.category, description: req.body.description ?? old.description, event_date: req.body.eventDate ? mysqlDateTime(req.body.eventDate) : old.event_date, venue: req.body.venue ?? old.venue, capacity: req.body.capacity ?? old.capacity, price: req.body.price ?? old.price, latitude: req.body.lat ?? old.latitude, longitude: req.body.lng ?? old.longitude };
  const conn = await pool.getConnection(); try {
    await conn.beginTransaction();
    for (const [field, newValue] of Object.entries(fields)) if (String(old[field] ?? '') !== String(newValue ?? '')) await conn.execute('INSERT INTO event_change_history(event_id,changed_by,field_name,old_value,new_value,reason,approval_status) VALUES(?,?,?,?,?,?,?)', [eventId, req.user.id, field, String(old[field] ?? ''), String(newValue ?? ''), String(req.body.reason || '').slice(0,500), req.user.role === 'admin' ? 'approved' : 'pending']);
    if (req.user.role === 'admin') {
      await conn.execute('UPDATE events SET title=?,category=?,description=?,event_date=?,venue=?,capacity=?,price=?,latitude=?,longitude=? WHERE id=? AND club_id=?', [fields.title,fields.category,fields.description,fields.event_date,fields.venue,fields.capacity,fields.price,fields.latitude,fields.longitude,eventId,clubId]);
    }
    // Pending edits do not overwrite the currently approved event details; students continue seeing the last approved version.
    await audit(conn, req, 'event.update', 'event', eventId, { clubId, requiresApproval: req.user.role !== 'admin' });
    await conn.commit(); res.json({ message: req.user.role === 'admin' ? 'Event updated.' : 'Changes saved for Super Admin review. The published details remain unchanged until approval.', status: req.user.role === 'admin' ? old.status : 'pending_approval' });
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.get('/api/club-admin/events/:eventId/registrations', auth, allow('club_admin','admin'), asyncRoute(async(req,res)=>{
 const [events]=await pool.execute('SELECT id,club_id FROM events WHERE id=?',[req.params.eventId]);if(!events[0])return res.status(404).json({message:'Event not found.'});if(!(await canManageClub(req.user,Number(events[0].club_id))))return res.status(403).json({message:'You cannot view another club’s registrations.'});
 const [rows]=await pool.execute("SELECT r.id,r.status,r.registered_at AS registeredAt,r.checked_in_at AS checkedInAt,r.phone,r.department,r.academic_year AS year,r.enrollment_no AS enrollment,u.name,u.email,u.roll_no AS rollNo,u.branch,u.semester FROM event_registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.registered_at DESC",[req.params.eventId]);res.json({registrations:rows});
}));
app.get('/api/club-admin/events/:eventId/registrations.csv', auth, allow('club_admin','admin'), asyncRoute(async(req,res)=>{
 const [events]=await pool.execute('SELECT id,club_id,title FROM events WHERE id=?',[req.params.eventId]);if(!events[0])return res.status(404).json({message:'Event not found.'});if(!(await canManageClub(req.user,Number(events[0].club_id))))return res.status(403).json({message:'You cannot export another club’s registrations.'});
 const [rows]=await pool.execute("SELECT u.name,u.email,u.roll_no,u.branch,u.semester,r.status,r.phone,r.department,r.academic_year,r.enrollment_no,r.registered_at,r.checked_in_at FROM event_registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.registered_at DESC",[req.params.eventId]);const cell=v=>{let value=String(v??'');if(/^[=+@\-\t\r]/.test(value))value="'"+value;return `"${value.replaceAll('\"','\"\"')}"`;};const csv=['name,email,roll_no,branch,semester,status,phone,department,year,enrollment,registered_at,checked_in_at',...rows.map(r=>[r.name,r.email,r.roll_no,r.branch,r.semester,r.status,r.phone,r.department,r.academic_year,r.enrollment_no,r.registered_at,r.checked_in_at].map(cell).join(','))].join('\r\n');res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition',`attachment; filename="event-${events[0].id}-registrations.csv"`);res.send('\ufeff'+csv);
}));
app.patch('/api/club-admin/registrations/:id/attendance', auth, allow('club_admin','admin'), asyncRoute(async(req,res)=>{
 const [rows]=await pool.execute('SELECT r.id,r.event_id,e.club_id FROM event_registrations r JOIN events e ON e.id=r.event_id WHERE r.id=?',[req.params.id]);if(!rows[0])return res.status(404).json({message:'Registration not found.'});if(!(await canManageClub(req.user,Number(rows[0].club_id))))return res.status(403).json({message:'You cannot update attendance for another club.'});
 const status=req.body.status==='registered'?'registered':'attended';await pool.execute('UPDATE event_registrations SET status=?,checked_in_at=? WHERE id=?',[status,status==='attended'?new Date():null,req.params.id]);res.json({ok:true,message:status==='attended'?'Attendance recorded.':'Attendance reset.'});
}));

app.post('/api/clubs/:id/announcements', auth, allow('club_admin','admin'), asyncRoute(async (req, res) => {
  const clubId = Number(req.params.id); if (!(await canManageClub(req.user, clubId))) return res.status(403).json({ message: 'You can only publish for your assigned club.' });
  const title = String(req.body.title || '').trim(), body = String(req.body.body || '').trim(); const priority = ['normal','important','urgent'].includes(req.body.priority) ? req.body.priority : 'normal'; const audience = ['everyone','members','registrants'].includes(req.body.audience) ? req.body.audience : 'everyone';
  if (title.length < 3 || body.length < 3) return res.status(400).json({ message: 'Enter a title and message.' });
  const status = req.user.role === 'admin' ? 'published' : 'pending_approval';
  const [result] = await pool.execute('INSERT INTO announcements(scope,club_id,author_id,title,body,priority,audience,status,published_at) VALUES(\'club\',?,?,?,?,?,?,?,?)', [clubId,req.user.id,title,body,priority,audience,status,status==='published'?new Date():null]);
  res.status(201).json({ id: result.insertId, status, message: status === 'published' ? 'Announcement published.' : 'Announcement sent for approval.' });
}));
app.patch('/api/club-admin/memberships/:id', auth, allow('club_admin','admin'), asyncRoute(async (req, res) => {
  if (!['approved','rejected','left'].includes(req.body.status)) return res.status(400).json({ message: 'Invalid membership status.' });
  const [rows] = await pool.execute('SELECT club_id FROM club_memberships WHERE id=?', [req.params.id]); if (!rows[0]) return res.status(404).json({ message: 'Membership not found.' });
  if (!(await canManageClub(req.user, Number(rows[0].club_id)))) return res.status(403).json({ message: 'You cannot manage memberships for another club.' });
  await pool.execute('UPDATE club_memberships SET status=?,reviewed_by=?,reviewed_at=NOW() WHERE id=?', [req.body.status,req.user.id,req.params.id]); res.json({ ok: true });
}));

// Super Admin review queue: all records are fetched from MySQL.
app.get('/api/admin/workflow', auth, allow('admin'), asyncRoute(async (_req, res) => {
  const [clubs] = await pool.execute("SELECT id,name,description,category,status,created_at AS createdAt FROM clubs WHERE status IN ('pending','inactive') ORDER BY created_at DESC");
  const [events] = await pool.execute("SELECT e.id,e.club_id AS clubId,c.name AS clubName,e.title,e.event_date AS eventDate,e.venue,e.status,e.created_by AS createdBy FROM events e LEFT JOIN clubs c ON c.id=e.club_id WHERE e.status='pending_approval' OR EXISTS(SELECT 1 FROM event_change_history h WHERE h.event_id=e.id AND h.approval_status='pending') ORDER BY e.updated_at DESC");
  const [announcements] = await pool.execute("SELECT a.id,a.scope,a.club_id AS clubId,c.name AS clubName,a.title,a.body,a.priority,a.audience,a.status,a.created_at AS createdAt FROM announcements a LEFT JOIN clubs c ON c.id=a.club_id WHERE a.status='pending_approval' ORDER BY a.created_at DESC");
  const [students] = await pool.execute("SELECT id,name,email,roll_no AS rollNo,branch,semester,role FROM users WHERE role IN ('student','club_admin') AND is_active=1 ORDER BY name LIMIT 1000");
  const [elections] = await pool.execute("SELECT e.id,e.club_id AS clubId,c.name AS clubName,e.candidate_user_id AS candidateUserId,u.name AS candidateName,u.email,e.result_summary AS resultSummary,e.status,e.created_at AS createdAt FROM club_elections e JOIN clubs c ON c.id=e.club_id JOIN users u ON u.id=e.candidate_user_id WHERE e.status='submitted' ORDER BY e.created_at DESC");
  const [activeClubs] = await pool.execute("SELECT id,name,status FROM clubs WHERE status='active' ORDER BY name");
  res.json({ clubs, events, announcements, students, elections, activeClubs });
}));

// Super Admin: club approval, president appointment/election approval, event/announcement approval.
app.post('/api/admin/clubs', auth, allow('admin'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(); if (name.length < 2) return res.status(400).json({ message: 'Club name is required.' });
  try { const [r] = await pool.execute('INSERT INTO clubs(name,description,category,status,created_by) VALUES(?,?,?,\'pending\',?)', [name,String(req.body.description || '').trim(),String(req.body.category || 'General').trim(),req.user.id]); res.status(201).json({ id: r.insertId, status: 'pending' }); }
  catch (e) { if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'A club with this name already exists.' }); throw e; }
}));
app.patch('/api/admin/clubs/:id/status', auth, allow('admin'), asyncRoute(async (req, res) => {
  if (!['active','inactive','rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Invalid club status.' });
  const [r] = await pool.execute('UPDATE clubs SET status=? WHERE id=?', [req.body.status,req.params.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Club not found.' }); res.json({ ok: true });
}));
app.post('/api/admin/clubs/:id/president', auth, allow('admin'), asyncRoute(async (req, res) => {
  const clubId = Number(req.params.id), userId = Number(req.body.userId); const method = req.body.method === 'election' ? 'election' : 'direct';
  const conn = await pool.getConnection(); try {
    await conn.beginTransaction();
    const [[club]] = await conn.execute('SELECT id,name FROM clubs WHERE id=? FOR UPDATE', [clubId]); const [[user]] = await conn.execute("SELECT id,role FROM users WHERE id=? AND is_active=1 FOR UPDATE", [userId]);
    if (!club || !user || user.role === 'admin') { await conn.rollback(); return res.status(400).json({ message: 'Select an active student account and valid club.' }); }
    if (method === 'election') {
      const [elections] = await conn.execute("SELECT id FROM club_elections WHERE club_id=? AND candidate_user_id=? AND status='approved' ORDER BY reviewed_at DESC LIMIT 1 FOR UPDATE", [clubId,userId]);
      if (!elections.length) { await conn.rollback(); return res.status(400).json({ message: 'Approve a submitted election result for this candidate before assigning by election.' }); }
    }
    await conn.execute('UPDATE club_president_assignments SET ends_at=NOW() WHERE club_id=? AND ends_at IS NULL', [clubId]);
    await conn.execute("UPDATE users SET role='student' WHERE role='club_admin' AND NOT EXISTS (SELECT 1 FROM club_president_assignments a WHERE a.user_id=users.id AND a.ends_at IS NULL)");
    await conn.execute("INSERT INTO club_president_assignments(club_id,user_id,assigned_by,assignment_method) VALUES(?,?,?,?)", [clubId,userId,req.user.id,method]);
    await conn.execute("UPDATE users SET role='club_admin' WHERE id=? AND role='student'", [userId]);
    await notifyUsers(conn,[userId],'Club President role assigned',`You have been assigned as president of ${club.name}. Sign out and sign back in to access your Club Admin Dashboard.`,{});
    await audit(conn, req, 'club.president.assign', 'club', clubId, { userId, method }); await conn.commit(); res.json({ ok: true, message: 'Club president assigned.' });
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.post('/api/clubs/:id/elections', auth, allow('student','club_admin'), asyncRoute(async (req, res) => {
  const clubId = Number(req.params.id), candidateId = Number(req.body.candidateUserId || req.user.id);
  if (req.user.role === 'club_admin' && !(await canManageClub(req.user, clubId))) return res.status(403).json({ message: 'You can submit election results only for your assigned club.' });
  if (candidateId !== Number(req.user.id) && req.user.role !== 'club_admin') return res.status(403).json({ message: 'Students can submit their own candidacy only.' });
  const [r] = await pool.execute("INSERT INTO club_elections(club_id,candidate_user_id,submitted_by,result_summary,status) VALUES(?,?,?,?, 'submitted')", [clubId,candidateId,req.user.id,String(req.body.resultSummary || '').slice(0,500)]); res.status(201).json({ id: r.insertId, status: 'submitted' });
}));
app.get('/api/admin/elections', auth, allow('admin'), asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute('SELECT e.id,e.club_id AS clubId,c.name AS clubName,e.candidate_user_id AS candidateUserId,u.name AS candidateName,u.email,e.result_summary AS resultSummary,e.status,e.created_at AS createdAt FROM club_elections e JOIN clubs c ON c.id=e.club_id JOIN users u ON u.id=e.candidate_user_id ORDER BY e.created_at DESC'); res.json({ elections: rows });
}));
app.patch('/api/admin/elections/:id', auth, allow('admin'), asyncRoute(async (req, res) => {
  const status = req.body.status; if (!['approved','rejected'].includes(status)) return res.status(400).json({ message: 'Status must be approved or rejected.' });
  const [r] = await pool.execute('UPDATE club_elections SET status=?,reviewed_by=?,reviewed_at=NOW() WHERE id=? AND status=\'submitted\'', [status,req.user.id,req.params.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Pending election result not found.' }); res.json({ ok: true });
}));
app.patch('/api/admin/events/:id/approve', auth, allow('admin'), asyncRoute(async (req, res) => {
  const action = req.body.action === 'reject' ? 'rejected' : 'published'; const conn = await pool.getConnection(); try {
    await conn.beginTransaction(); const [rows] = await conn.execute('SELECT id,title,club_id,status FROM events WHERE id=? FOR UPDATE', [req.params.id]); const event = rows[0]; if (!event) { await conn.rollback(); return res.status(404).json({ message: 'Event not found.' }); }
    if (action === 'published') {
      const [changes] = await conn.execute("SELECT field_name,new_value FROM event_change_history WHERE event_id=? AND approval_status='pending' ORDER BY id", [event.id]);
      const allowedFields = new Set(['title','category','description','event_date','venue','capacity','price','latitude','longitude']);
      for (const change of changes) {
        if (!allowedFields.has(change.field_name)) continue;
        const column = change.field_name;
        await conn.execute(`UPDATE events SET ${column}=? WHERE id=?`, [change.new_value,event.id]);
      }
      await conn.execute("UPDATE events SET status='published',approval_by=?,approved_at=NOW() WHERE id=?", [req.user.id,event.id]);
      await conn.execute("UPDATE event_change_history SET approval_status='approved',approved_by=? WHERE event_id=? AND approval_status='pending'", [req.user.id,event.id]);
      const [registrants] = await conn.execute("SELECT user_id FROM event_registrations WHERE event_id=? AND status IN ('registered','attended')", [event.id]);
      if (changes.length) await notifyUsers(conn, registrants.map(r=>r.user_id), 'Event details updated', `The event “${event.title}” has approved changes. Check the event page for the current details.`, { eventId: event.id });
    } else {
      await conn.execute("UPDATE event_change_history SET approval_status='rejected',approved_by=? WHERE event_id=? AND approval_status='pending'", [req.user.id,event.id]);
      if (event.status === 'pending_approval') await conn.execute("UPDATE events SET status='rejected',approval_by=?,approved_at=NOW() WHERE id=?", [req.user.id,event.id]);
    }
    await audit(conn, req, `event.${action}`, 'event', event.id); await conn.commit(); res.json({ ok: true, status: action });
  } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.post('/api/admin/announcements', auth, allow('admin'), asyncRoute(async (req, res) => {
  const title=String(req.body.title||'').trim(), body=String(req.body.body||'').trim(); const scope=['campus','club','event'].includes(req.body.scope)?req.body.scope:'campus'; const priority=['normal','important','urgent'].includes(req.body.priority)?req.body.priority:'normal'; const audience=['everyone','members','registrants'].includes(req.body.audience)?req.body.audience:'everyone';
  if(title.length<3||body.length<3)return res.status(400).json({message:'Enter a title and message.'});
  const clubId=scope==='club'&&req.body.clubId?Number(req.body.clubId):null, eventId=scope==='event'&&req.body.eventId?Number(req.body.eventId):null;
  if(scope==='club'&&!clubId)return res.status(400).json({message:'Choose a club for a club announcement.'}); if(scope==='event'&&!eventId)return res.status(400).json({message:'Choose an event for an event announcement.'});
  const conn=await pool.getConnection();try{await conn.beginTransaction();const [r]=await conn.execute(`INSERT INTO announcements(scope,club_id,event_id,author_id,title,body,priority,audience,status,published_at) VALUES(?,?,?,?,?,?,?,?,'published',NOW())`,[scope,clubId,eventId,req.user.id,title,body,priority,audience]);
    let ids=[];if(audience==='everyone'){const [users]=await conn.execute("SELECT id FROM users WHERE is_active=1 AND role IN ('student','club_admin')");ids=users.map(u=>u.id);}else if(audience==='members'&&clubId){const [users]=await conn.execute("SELECT user_id AS id FROM club_memberships WHERE club_id=? AND status='approved'",[clubId]);ids=users.map(u=>u.id);}else if(audience==='registrants'&&eventId){const [users]=await conn.execute("SELECT user_id AS id FROM event_registrations WHERE event_id=? AND status IN ('registered','attended')",[eventId]);ids=users.map(u=>u.id);}
    await notifyUsers(conn,ids,title,body,{announcementId:r.insertId,eventId});await audit(conn,req,'announcement.publish','announcement',r.insertId,{scope,clubId,eventId,priority,audience});await conn.commit();res.status(201).json({id:r.insertId,status:'published',message:'Announcement published and relevant in-app notifications created.'});
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));

app.patch('/api/admin/announcements/:id/approve', auth, allow('admin'), asyncRoute(async (req, res) => {
  const action = req.body.action === 'reject' ? 'rejected' : 'published'; const conn = await pool.getConnection(); try {
    await conn.beginTransaction(); const [rows] = await conn.execute('SELECT * FROM announcements WHERE id=? FOR UPDATE', [req.params.id]); const a = rows[0]; if (!a) { await conn.rollback(); return res.status(404).json({ message: 'Announcement not found.' }); }
    await conn.execute('UPDATE announcements SET status=?,published_at=? WHERE id=?', [action,action==='published'?new Date():null,a.id]);
    if (action === 'published') {
      let ids = [];
      if (a.scope==='campus' || a.audience==='everyone') { const [users] = await conn.execute("SELECT id FROM users WHERE is_active=1 AND role IN ('student','club_admin')"); ids=users.map(u=>u.id); }
      else if (a.audience==='members' && a.club_id) { const [users] = await conn.execute("SELECT user_id AS id FROM club_memberships WHERE club_id=? AND status='approved'",[a.club_id]); ids=users.map(u=>u.id); }
      else if (a.audience==='registrants' && a.event_id) { const [users] = await conn.execute("SELECT user_id AS id FROM event_registrations WHERE event_id=? AND status IN ('registered','attended')",[a.event_id]); ids=users.map(u=>u.id); }
      await notifyUsers(conn, ids, a.title, a.body, { announcementId:a.id, eventId:a.event_id });
    }
    await audit(conn, req, `announcement.${action}`, 'announcement', a.id); await conn.commit(); res.json({ ok:true,status:action });
  } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.get('/api/notifications', auth, asyncRoute(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,title,message,is_read AS isRead,created_at AS createdAt,event_id AS eventId,announcement_id AS announcementId FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [req.user.id]); res.json({ notifications: rows });
}));
app.patch('/api/notifications/:id/read', auth, asyncRoute(async (req, res) => {
  const [r] = await pool.execute('UPDATE notifications SET is_read=TRUE,read_at=NOW() WHERE id=? AND user_id=?', [req.params.id,req.user.id]); if (!r.affectedRows) return res.status(404).json({ message: 'Notification not found.' }); res.json({ ok:true });
}));

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ECONNREFUSED') return res.status(503).json({ message: 'Database is unavailable. Start MySQL and run database/schema.sql.' });
  res.status(500).json({ message: 'Unexpected server error. Check the API terminal logs.' });
});
app.listen(PORT, async () => {
  try { await pool.query('SELECT 1'); console.log(`Campus Connect API listening on http://localhost:${PORT} (MySQL connected)`); }
  catch { console.log(`Campus Connect API listening on http://localhost:${PORT}; MySQL connection pending. Run database/schema.sql and check .env.`); }
});
