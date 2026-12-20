const { getPool } = require('./_db');
const { getAuthUser } = require('./_auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sessionUser = getAuthUser(req);
  if (!sessionUser) {
    return res.status(200).json({ user: null, progress: [], bestCertificate: null });
  }

  try {
    const pool = getPool();
    const [progressRows] = await pool.execute(
      'SELECT module_key, completed_at FROM user_progress WHERE user_id = ?',
      [sessionUser.id]
    );

    const [certRows] = await pool.execute(
      `SELECT score, total_questions, percentage, certificate_code, taken_at
       FROM assessment_attempts
       WHERE user_id = ? AND passed = 1
       ORDER BY percentage DESC, taken_at DESC
       LIMIT 1`,
      [sessionUser.id]
    );

    return res.status(200).json({
      user: sessionUser,
      progress: progressRows.map(r => r.module_key),
      bestCertificate: certRows[0] || null
    });
  } catch (err) {
    console.error('Me error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
};
