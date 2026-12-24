const { getPool } = require('./_db');
const { getAuthUser, markActivity } = require('./_auth');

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
    const [userRows] = await pool.execute(
      'SELECT id, full_name, matric_no, email, role FROM users WHERE id = ? LIMIT 1',
      [sessionUser.id]
    );
    const user = userRows[0];
    if (!user) {
      return res.status(200).json({ user: null, progress: [], bestCertificate: null });
    }

    const [progressRows] = await pool.execute(
      'SELECT module_key, completed_at FROM user_progress WHERE user_id = ?',
      [user.id]
    );

    const [certRows] = await pool.execute(
      `SELECT score, total_questions, percentage, certificate_code, taken_at
       FROM assessment_attempts
       WHERE user_id = ? AND passed = 1
       ORDER BY percentage DESC, taken_at DESC
       LIMIT 1`,
      [user.id]
    );

    await markActivity(user.id);

    return res.status(200).json({
      user: {
        id: user.id,
        full_name: user.full_name,
        matric_no: user.matric_no,
        email: user.email,
        role: user.role || 'student'
      },
      progress: progressRows.map(r => r.module_key),
      bestCertificate: certRows[0] || null
    });
  } catch (err) {
    console.error('Me error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
};
