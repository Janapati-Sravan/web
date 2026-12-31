import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data');
const DB_FILE = join(DATA_DIR, 'db.json');

function ensureDataFile() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(DB_FILE)) writeFileSync(DB_FILE, JSON.stringify(seed(), null, 2), 'utf8');
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return stored === password;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function signToken(payload) {
  const secret = process.env.NEXTGEN_SECRET || 'nextgen-dev-secret-change-in-production';
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + 1000 * 60 * 60 * 12 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  const secret = process.env.NEXTGEN_SECRET || 'nextgen-dev-secret-change-in-production';
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch { return null; }
}

function seed() {
  const now = new Date().toISOString();
  const day = now.slice(0, 10);
  const users = [
    { id: 'u_admin', name: 'Dr. Mira Sharma', fullName: 'Dr. Mira Sharma', email: 'admin@nextgen.edu', passwordHash: hashPassword('Admin@123'), role: 'admin', avatarHue: 188, enrolled: true, faceEnrolled: true, faceTemplate: 'admin-template', createdAt: now },
    { id: 'u_teacher', name: 'Prof. Arjun Mehta', fullName: 'Prof. Arjun Mehta', email: 'teacher@nextgen.edu', passwordHash: hashPassword('Teach@123'), role: 'teacher', avatarHue: 262, enrolled: true, faceEnrolled: true, faceTemplate: 'teacher-template', createdAt: now },
    { id: 'u_aisha', name: 'Aisha Khan', fullName: 'Aisha Khan', email: 'aisha@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-001', avatarHue: 24, enrolled: true, faceEnrolled: true, faceTemplate: 'aisha-template', createdAt: now },
    { id: 'u_rohan', name: 'Rohan Patel', fullName: 'Rohan Patel', email: 'rohan@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-002', avatarHue: 150, enrolled: true, faceEnrolled: true, faceTemplate: 'rohan-template', createdAt: now },
    { id: 'u_sneha', name: 'Sneha Reddy', fullName: 'Sneha Reddy', email: 'sneha@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-003', avatarHue: 330, enrolled: true, faceEnrolled: true, faceTemplate: 'sneha-template', createdAt: now },
    { id: 'u_kabir', name: 'Kabir Singh', fullName: 'Kabir Singh', email: 'kabir@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-004', avatarHue: 200, enrolled: true, faceEnrolled: false, faceTemplate: null, createdAt: now },
    { id: 'u_diya', name: 'Diya Nair', fullName: 'Diya Nair', email: 'diya@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-005', avatarHue: 48, enrolled: true, faceEnrolled: true, faceTemplate: 'diya-template', createdAt: now },
    { id: 'u_vikram', name: 'Vikram Joshi', fullName: 'Vikram Joshi', email: 'vikram@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-006', avatarHue: 280, enrolled: true, faceEnrolled: true, faceTemplate: 'vikram-template', createdAt: now },
    { id: 'u_pending', name: 'Priya Verma', fullName: 'Priya Verma', email: 'priya@nextgen.edu', passwordHash: hashPassword('Student@1'), role: 'student', studentId: 'NG-2026-007', avatarHue: 170, enrolled: false, faceEnrolled: false, faceTemplate: null, createdAt: now },
  ];
  const sessions = [
    { id: 's_ai101', code: 'AI-101-A', title: 'Introduction to Artificial Intelligence', subject: 'Artificial Intelligence', hostId: 'u_teacher', hostName: 'Prof. Arjun Mehta', date: day, startTime: '10:00', durationMin: 60, status: 'scheduled', roster: ['u_aisha','u_rohan','u_sneha','u_kabir','u_diya','u_vikram'], createdAt: now },
    { id: 's_cs201', code: 'CS-201-B', title: 'Data Structures & Algorithms Lab', subject: 'Computer Science', hostId: 'u_teacher', hostName: 'Prof. Arjun Mehta', date: day, startTime: '13:00', durationMin: 90, status: 'scheduled', roster: ['u_aisha','u_rohan','u_sneha','u_diya'], createdAt: now },
    { id: 's_math', code: 'MATH-301', title: 'Discrete Mathematics — Graph Theory', subject: 'Mathematics', hostId: 'u_admin', hostName: 'Dr. Mira Sharma', date: day, startTime: '15:30', durationMin: 45, status: 'scheduled', roster: ['u_rohan','u_kabir','u_vikram'], createdAt: now },
  ];
  const attendance = [
    { id: 'att_seed1', sessionId: 's_ai101', userId: 'u_aisha', name: 'Aisha Khan', studentId: 'NG-2026-001', method: 'face', confidence: 97.4, status: 'present', markedAt: now },
    { id: 'att_seed2', sessionId: 's_ai101', userId: 'u_rohan', name: 'Rohan Patel', studentId: 'NG-2026-002', method: 'face', confidence: 94.1, status: 'present', markedAt: now },
    { id: 'att_seed3', sessionId: 's_ai101', userId: 'u_sneha', name: 'Sneha Reddy', studentId: 'NG-2026-003', method: 'manual', confidence: 100, status: 'present', markedAt: now },
  ];
  return { users, sessions, attendance, messages: [], violations: [], actions: [], audits: [], reports: [], counters: { studentSeq: 8 } };
}

let cache = null;
function load() {
  ensureDataFile();
  if (cache) return cache;
  try { cache = JSON.parse(readFileSync(DB_FILE, 'utf8')); }
  catch { cache = seed(); persist(); }
  for (const key of ['users','sessions','attendance','messages','violations','actions','audits','reports']) {
    if (!Array.isArray(cache[key])) cache[key] = [];
  }
  if (!cache.counters) cache.counters = { studentSeq: 8 };
  return cache;
}
function persist() {
  ensureDataFile();
  writeFileSync(DB_FILE, JSON.stringify(cache, null, 2), 'utf8');
}
export const db = {
  get state() { return load(); },
  save() { persist(); },
  reset() { cache = seed(); persist(); return cache; },
};
export function publicUser(u) {
  if (!u) return null;
  const { passwordHash, faceTemplate, ...rest } = u;
  return rest;
}
export function audit(type, actor, detail, meta = {}) {
  const s = load();
  const entry = { id: uid('audit'), type, actor: actor || 'system', detail, meta, at: new Date().toISOString() };
  s.audits.unshift(entry);
  return entry;
}
