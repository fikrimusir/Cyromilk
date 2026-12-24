const { getPool } = require('../../_db');
const { MILESTONES, requireAdmin, toNumberOrNull } = require('../../_admin');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const id = Number.parseInt(req.query?.id, 10);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid student id.' });
  }

  try {
    const pool = getPool();
    const [studentRows] = await pool.execute(
      `SELECT
         u.id, u.full_name, u.matric_no, u.email,
         CAST(UNIX_TIMESTAMP(u.created_at) * 1000 AS SIGNED) AS created_at_ms,
         CAST(UNIX_TIMESTAMP(u.last_seen_at) * 1000 AS SIGNED) AS last_seen_ms
       FROM users u
       WHERE u.id = ? AND u.role = 'student'
       LIMIT 1`,
      [id]
    );
    const student = studentRows[0];
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const [[progressRows], [attemptRows]] = await Promise.all([
      pool.execute(
        `SELECT
           p.module_key,
           CAST(UNIX_TIMESTAMP(MIN(p.completed_at)) * 1000 AS SIGNED) AS completed_at_ms
         FROM user_progress p
         WHERE p.user_id = ?
         GROUP BY p.module_key`,
        [id]
      ),
      pool.execute(
        `SELECT
           a.id, a.score, a.total_questions, a.percentage, a.passed, a.certificate_code,
           CAST(UNIX_TIMESTAMP(a.taken_at) * 1000 AS SIGNED) AS taken_at_ms
         FROM assessment_attempts a
         WHERE a.user_id = ?
         ORDER BY a.taken_at DESC, a.id DESC`,
        [id]
      )
    ]);

    const completedByKey = new Map(
      progressRows.map(row => [row.module_key, toNumberOrNull(row.completed_at_ms)])
    );
    const milestones = MILESTONES.map(m => ({
      key: m.key,
      label: m.label,
      completed: completedByKey.has(m.key),
      completed_at_ms: completedByKey.has(m.key) ? completedByKey.get(m.key) : null
    }));

    const attempts = attemptRows.map(row => ({
      id: Number(row.id),
      score: Number(row.score),
      total_questions: Number(row.total_questions),
      percentage: Number(row.percentage),
      passed: Boolean(Number(row.passed)),
      certificate_code: row.certificate_code || null,
      taken_at_ms: toNumberOrNull(row.taken_at_ms)
    }));

    const passedAttempts = attempts
      .filter(a => a.passed && a.certificate_code)
      .sort((a, b) => (b.percentage - a.percentage) || ((b.taken_at_ms || 0) - (a.taken_at_ms || 0)));
    const certAttempt = passedAttempts[0] || null;

    const activityTimes = [
      toNumberOrNull(student.created_at_ms),
      toNumberOrNull(student.last_seen_ms),
      ...milestones.map(m => m.completed_at_ms),
      ...attempts.map(a => a.taken_at_ms)
    ].filter(v => v !== null && Number.isFinite(v));
    const lastActivityMs = activityTimes.length ? Math.max(...activityTimes) : null;

    return res.status(200).json({
      student: {
        id: Number(student.id),
        full_name: student.full_name,
        matric_no: student.matric_no,
        email: student.email,
        created_at_ms: toNumberOrNull(student.created_at_ms),
        last_seen_ms: toNumberOrNull(student.last_seen_ms),
        last_activity_ms: lastActivityMs
      },
      milestones,
      attempts,
      summary: {
        progress_count: milestones.filter(m => m.completed).length,
        attempts_count: attempts.length,
        best_percentage: attempts.length ? Math.max(...attempts.map(a => a.percentage)) : null,
        certificate_code: certAttempt ? certAttempt.certificate_code : null,
        certificate_percentage: certAttempt ? certAttempt.percentage : null
      }
    });
  } catch (err) {
    console.error('Admin student detail error:', err);
    return res.status(500).json({ error: 'Failed to load student record.' });
  }
};
