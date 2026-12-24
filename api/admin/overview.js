const { getPool } = require('../_db');
const {
  MILESTONES,
  MILESTONE_KEYS,
  STALL_DAYS,
  BASE_PARAMS,
  requireAdmin,
  studentActivitySql,
  toNumberOrNull
} = require('../_admin');

async function fetchAttention(pool, condition, orderBy) {
  const countSql = `SELECT COUNT(*) AS total FROM (${studentActivitySql()}) f WHERE ${condition}`;
  const listSql = `
    SELECT
      f.id,
      f.full_name,
      f.matric_no,
      f.progress_count,
      f.failed_attempts,
      CAST(UNIX_TIMESTAMP(f.created_at) * 1000 AS SIGNED) AS created_at_ms,
      CAST(UNIX_TIMESTAMP(f.last_activity_at) * 1000 AS SIGNED) AS last_activity_ms
    FROM (${studentActivitySql()}) f
    WHERE ${condition}
    ORDER BY ${orderBy}
    LIMIT 6
  `;
  const [[countRows], [rows]] = await Promise.all([
    pool.execute(countSql, BASE_PARAMS),
    pool.execute(listSql, BASE_PARAMS)
  ]);
  return {
    count: Number(countRows[0]?.total) || 0,
    students: rows.map(row => ({
      id: Number(row.id),
      full_name: row.full_name,
      matric_no: row.matric_no,
      progress_count: Number(row.progress_count) || 0,
      failed_attempts: Number(row.failed_attempts) || 0,
      created_at_ms: toNumberOrNull(row.created_at_ms),
      last_activity_ms: toNumberOrNull(row.last_activity_ms)
    }))
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    const pool = getPool();

    const countsSql = `
      SELECT
        COUNT(*) AS total_students,
        COALESCE(SUM(CASE WHEN f.created_at >= NOW() - INTERVAL 7 DAY THEN 1 ELSE 0 END), 0) AS new_7d,
        COALESCE(SUM(CASE WHEN f.last_activity_at >= NOW() - INTERVAL 1 DAY THEN 1 ELSE 0 END), 0) AS active_24h,
        COALESCE(SUM(CASE WHEN f.last_activity_at >= NOW() - INTERVAL 7 DAY THEN 1 ELSE 0 END), 0) AS active_7d
      FROM (
        SELECT
          u.id,
          u.created_at,
          GREATEST(
            COALESCE(u.last_seen_at, u.created_at),
            COALESCE((SELECT MAX(p.completed_at) FROM user_progress p WHERE p.user_id = u.id), u.created_at),
            COALESCE((SELECT MAX(a.taken_at) FROM assessment_attempts a WHERE a.user_id = u.id), u.created_at)
          ) AS last_activity_at
        FROM users u
        WHERE u.role = 'student'
      ) f
    `;

    const milestoneSql = `
      SELECT p.module_key, COUNT(DISTINCT p.user_id) AS total
      FROM user_progress p
      JOIN users u ON u.id = p.user_id AND u.role = 'student'
      WHERE p.module_key IN (${MILESTONE_KEYS.map(() => '?').join(',')})
      GROUP BY p.module_key
    `;

    const assessmentSql = `
      SELECT
        COUNT(*) AS attempts,
        COUNT(DISTINCT a.user_id) AS attempted_students,
        COUNT(DISTINCT CASE WHEN a.passed = 1 AND a.certificate_code IS NOT NULL THEN a.user_id END) AS certified_students
      FROM assessment_attempts a
      JOIN users u ON u.id = a.user_id AND u.role = 'student'
    `;

    const [countRows, milestoneRows, assessmentRows, notStarted, stalled, failed] = await Promise.all([
      pool.execute(countsSql).then(([rows]) => rows),
      pool.execute(milestoneSql, MILESTONE_KEYS).then(([rows]) => rows),
      pool.execute(assessmentSql).then(([rows]) => rows),
      fetchAttention(
        pool,
        `f.progress_count = 0 AND f.created_at < NOW() - INTERVAL ${STALL_DAYS} DAY`,
        'f.created_at ASC, f.full_name ASC'
      ),
      fetchAttention(
        pool,
        `f.progress_count > 0 AND f.progress_count < ${MILESTONE_KEYS.length} ` +
        `AND f.last_activity_at < NOW() - INTERVAL ${STALL_DAYS} DAY`,
        'f.last_activity_at ASC, f.full_name ASC'
      ),
      fetchAttention(
        pool,
        'f.failed_attempts > 0 AND f.certificate_code IS NULL',
        'f.last_attempt_at ASC, f.full_name ASC'
      )
    ]);

    const c = countRows[0] || {};
    const a = assessmentRows[0] || {};
    const attemptedStudents = Number(a.attempted_students) || 0;
    const certifiedStudents = Number(a.certified_students) || 0;
    const passRate = attemptedStudents > 0
      ? Math.round((certifiedStudents / attemptedStudents) * 1000) / 10
      : null;

    const milestoneCounts = new Map(
      milestoneRows.map(row => [row.module_key, Number(row.total) || 0])
    );

    return res.status(200).json({
      generated_at_ms: Date.now(),
      counts: {
        total_students: Number(c.total_students) || 0,
        new_7d: Number(c.new_7d) || 0,
        active_24h: Number(c.active_24h) || 0,
        active_7d: Number(c.active_7d) || 0,
        attempts: Number(a.attempts) || 0,
        attempted_students: attemptedStudents,
        certified_students: certifiedStudents,
        pass_rate: passRate
      },
      milestones: MILESTONES.map(m => ({
        key: m.key,
        label: m.label,
        count: milestoneCounts.get(m.key) || 0
      })),
      attention: {
        not_started_7d: notStarted,
        stalled_7d: stalled,
        failed_no_pass: failed
      }
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    return res.status(500).json({ error: 'Failed to load monitoring overview.' });
  }
};
