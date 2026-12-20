const { getPool } = require('./_db');
const { getAuthUser } = require('./_auth');

const ALLOWED_MODULES = new Set([
  'notes_read',
  'freeze_test',
  'calc_used',
  'practice_3',
  'quiz_done',
  'final_passed'
]);

module.exports = async function handler(req, res) {
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Please log in first.' });
  }

  const pool = getPool();

  if (req.method === 'GET') {
    const [rows] = await pool.execute(
      'SELECT module_key, completed_at FROM user_progress WHERE user_id = ?',
      [user.id]
    );
    return res.status(200).json({ progress: rows.map(r => r.module_key) });
  }

  if (req.method === 'POST') {
    const { module_key } = req.body || {};
    if (!ALLOWED_MODULES.has(module_key)) {
      return res.status(400).json({ error: 'Invalid module_key.' });
    }

    await pool.execute(
      'INSERT IGNORE INTO user_progress (user_id, module_key) VALUES (?, ?)',
      [user.id, module_key]
    );

    const [rows] = await pool.execute(
      'SELECT module_key FROM user_progress WHERE user_id = ?',
      [user.id]
    );
    return res.status(200).json({ progress: rows.map(r => r.module_key) });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
