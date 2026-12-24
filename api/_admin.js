const { getPool } = require('./_db');
const { getAuthUser } = require('./_auth');

const MILESTONES = [
  { key: 'notes_read', label: 'Read Interactive Notes' },
  { key: 'freeze_test', label: 'Run Cryoscope Freeze Test' },
  { key: 'calc_used', label: 'Use Lab Calculator' },
  { key: 'practice_3', label: 'Solve 3 Practice Lab Samples' },
  { key: 'quiz_done', label: 'Complete 1 Practice Quiz' },
  { key: 'final_passed', label: 'Pass 25-Q Final Assessment' }
];

const MILESTONE_KEYS = MILESTONES.map(m => m.key);
const MILESTONE_COUNT = MILESTONE_KEYS.length;
const STALL_DAYS = 7;
const KEYS_PLACEHOLDERS = MILESTONE_KEYS.map(() => '?').join(',');
const BASE_PARAMS = [...MILESTONE_KEYS, ...MILESTONE_KEYS, ...MILESTONE_KEYS];

const ALLOWED_FILTERS = new Set([
  'all',
  'not_started',
  'not_started_7d',
  'in_progress',
  'completed',
  'stalled',
  'failed',
  'certified'
]);

const SORT_SQL = {
  name: 'f.full_name ASC, f.id ASC',
  progress_desc: 'f.progress_count DESC, f.full_name ASC, f.id ASC',
  progress_asc: 'f.progress_count ASC, f.full_name ASC, f.id ASC',
  last_activity_desc: 'f.last_activity_at DESC, f.id DESC',
  last_activity_asc: 'f.last_activity_at ASC, f.id ASC',
  created_desc: 'f.created_at DESC, f.id DESC',
  score_desc: '(f.best_percentage IS NULL) ASC, f.best_percentage DESC, f.full_name ASC'
};

function noStore(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

async function requireAdmin(req, res) {
  noStore(res);
  const session = getAuthUser(req);
  if (!session) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return null;
  }
  try {
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, full_name, matric_no, email, role, created_at FROM users WHERE id = ? LIMIT 1',
      [session.id]
    );
    const user = rows[0];
    if (!user) {
      res.status(401).json({ error: 'Admin sign-in required.' });
      return null;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'This account does not have admin access.' });
      return null;
    }
    return user;
  } catch (err) {
    console.error('Admin auth error:', err);
    res.status(500).json({ error: 'Failed to verify admin access.' });
    return null;
  }
}

function parseStudentQuery(query) {
  const rawQ = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const filter = ALLOWED_FILTERS.has(query.filter) ? query.filter : 'all';
  const sort = Object.prototype.hasOwnProperty.call(SORT_SQL, query.sort) ? query.sort : 'last_activity_desc';
  let page = Number.parseInt(query.page, 10);
  if (!Number.isInteger(page) || page < 1) page = 1;
  let pageSize = Number.parseInt(query.pageSize, 10);
  if (!Number.isInteger(pageSize) || pageSize < 1) pageSize = 15;
  pageSize = Math.min(pageSize, 100);
  return { q: rawQ, filter, sort, page, pageSize };
}

// Per-student aggregate columns with the four milestone-list placeholders.
function studentMiddleSql() {
  return `
    SELECT
      u.id,
      u.full_name,
      u.matric_no,
      u.email,
      u.created_at,
      u.last_seen_at,
      (SELECT COUNT(DISTINCT p.module_key)
         FROM user_progress p
        WHERE p.user_id = u.id AND p.module_key IN (${KEYS_PLACEHOLDERS})) AS progress_count,
      (SELECT GROUP_CONCAT(DISTINCT p.module_key ORDER BY p.module_key SEPARATOR ',')
         FROM user_progress p
        WHERE p.user_id = u.id AND p.module_key IN (${KEYS_PLACEHOLDERS})) AS modules,
      (SELECT MAX(p.completed_at)
         FROM user_progress p
        WHERE p.user_id = u.id AND p.module_key IN (${KEYS_PLACEHOLDERS})) AS last_progress_at,
      (SELECT COUNT(*)
         FROM assessment_attempts a
        WHERE a.user_id = u.id) AS attempts,
      (SELECT COUNT(*)
         FROM assessment_attempts a
        WHERE a.user_id = u.id AND a.passed = 0) AS failed_attempts,
      (SELECT MAX(a.percentage)
         FROM assessment_attempts a
        WHERE a.user_id = u.id) AS best_percentage,
      (SELECT a.certificate_code
         FROM assessment_attempts a
        WHERE a.user_id = u.id AND a.passed = 1
        ORDER BY a.percentage DESC, a.taken_at DESC, a.id DESC
        LIMIT 1) AS certificate_code,
      (SELECT MAX(a.taken_at)
         FROM assessment_attempts a
        WHERE a.user_id = u.id) AS last_attempt_at
    FROM users u
    WHERE u.role = 'student'
  `;
}

// Student aggregate columns plus computed last activity timestamp.
function studentActivitySql() {
  return `
    SELECT
      f.*,
      GREATEST(
        COALESCE(f.last_seen_at, f.created_at),
        COALESCE(f.last_progress_at, f.created_at),
        COALESCE(f.last_attempt_at, f.created_at)
      ) AS last_activity_at
    FROM (${studentMiddleSql()}) f
  `;
}

function studentRowSelectSql() {
  return `
    SELECT
      f.id,
      f.full_name,
      f.matric_no,
      f.email,
      CAST(UNIX_TIMESTAMP(f.created_at) * 1000 AS SIGNED) AS created_at_ms,
      CAST(UNIX_TIMESTAMP(f.last_seen_at) * 1000 AS SIGNED) AS last_seen_ms,
      CAST(UNIX_TIMESTAMP(f.last_progress_at) * 1000 AS SIGNED) AS last_progress_ms,
      CAST(UNIX_TIMESTAMP(f.last_attempt_at) * 1000 AS SIGNED) AS last_attempt_ms,
      CAST(UNIX_TIMESTAMP(f.last_activity_at) * 1000 AS SIGNED) AS last_activity_ms,
      f.progress_count,
      f.modules,
      f.attempts,
      f.failed_attempts,
      f.best_percentage,
      f.certificate_code
    FROM (${studentActivitySql()}) f
  `;
}

function buildFilterWhere({ q, filter }, params) {
  const clauses = [];
  if (q) {
    clauses.push("LOCATE(?, CONCAT_WS(' ', f.full_name, f.matric_no, f.email)) > 0");
    params.push(q);
  }
  switch (filter) {
    case 'not_started':
      clauses.push('f.progress_count = 0');
      break;
    case 'not_started_7d':
      clauses.push(`f.progress_count = 0 AND f.created_at < NOW() - INTERVAL ${STALL_DAYS} DAY`);
      break;
    case 'in_progress':
      clauses.push(`f.progress_count > 0 AND f.progress_count < ${MILESTONE_COUNT}`);
      break;
    case 'completed':
      clauses.push(`f.progress_count >= ${MILESTONE_COUNT}`);
      break;
    case 'stalled':
      clauses.push(
        `f.progress_count > 0 AND f.progress_count < ${MILESTONE_COUNT} ` +
        `AND f.last_activity_at < NOW() - INTERVAL ${STALL_DAYS} DAY`
      );
      break;
    case 'failed':
      clauses.push('f.failed_attempts > 0 AND f.certificate_code IS NULL');
      break;
    case 'certified':
      clauses.push('f.certificate_code IS NOT NULL');
      break;
    default:
      break;
  }
  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeStudentRow(row) {
  return {
    id: Number(row.id),
    full_name: row.full_name,
    matric_no: row.matric_no,
    email: row.email,
    created_at_ms: toNumberOrNull(row.created_at_ms),
    last_seen_ms: toNumberOrNull(row.last_seen_ms),
    last_progress_ms: toNumberOrNull(row.last_progress_ms),
    last_attempt_ms: toNumberOrNull(row.last_attempt_ms),
    last_activity_ms: toNumberOrNull(row.last_activity_ms),
    progress_count: Number(row.progress_count) || 0,
    modules: row.modules ? String(row.modules).split(',').filter(Boolean) : [],
    attempts: Number(row.attempts) || 0,
    failed_attempts: Number(row.failed_attempts) || 0,
    best_percentage: toNumberOrNull(row.best_percentage),
    certificate_code: row.certificate_code || null
  };
}

async function fetchStudentsPage(pool, rawQuery) {
  const parsed = parseStudentQuery(rawQuery || {});
  const params = [...BASE_PARAMS];
  const where = buildFilterWhere(parsed, params);
  const orderBy = SORT_SQL[parsed.sort];

  const countSql = `SELECT COUNT(*) AS total FROM (${studentActivitySql()}) f ${where}`;
  const [countRows] = await pool.execute(countSql, params);
  const total = Number(countRows[0]?.total) || 0;
  const totalPages = Math.max(1, Math.ceil(total / parsed.pageSize));
  const page = Math.min(parsed.page, totalPages);
  const offset = (page - 1) * parsed.pageSize;

  let rows = [];
  if (total > 0) {
    const rowsSql = `${studentRowSelectSql()} ${where} ORDER BY ${orderBy} LIMIT ${parsed.pageSize} OFFSET ${offset}`;
    [rows] = await pool.execute(rowsSql, params);
  }

  return {
    students: rows.map(normalizeStudentRow),
    pagination: {
      page,
      pageSize: parsed.pageSize,
      total,
      totalPages
    },
    query: { q: parsed.q, filter: parsed.filter, sort: parsed.sort }
  };
}

async function fetchAllStudents(pool, rawQuery) {
  const parsed = parseStudentQuery(rawQuery || {});
  const params = [...BASE_PARAMS];
  const where = buildFilterWhere(parsed, params);
  const orderBy = SORT_SQL[parsed.sort];
  const sql = `${studentRowSelectSql()} ${where} ORDER BY ${orderBy} LIMIT 10000`;
  const [rows] = await pool.execute(sql, params);
  return rows.map(normalizeStudentRow);
}

module.exports = {
  MILESTONES,
  MILESTONE_KEYS,
  STALL_DAYS,
  ALLOWED_FILTERS,
  SORT_SQL,
  BASE_PARAMS,
  noStore,
  requireAdmin,
  parseStudentQuery,
  studentActivitySql,
  studentRowSelectSql,
  buildFilterWhere,
  normalizeStudentRow,
  fetchStudentsPage,
  fetchAllStudents,
  toNumberOrNull
};
