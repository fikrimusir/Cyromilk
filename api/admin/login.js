const bcrypt = require('bcryptjs');
const { getPool } = require('../_db');
const { setAuthCookie, markActivity } = require('../_auth');
const { noStore } = require('../_admin');

module.exports = async function handler(req, res) {
  noStore(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, full_name, matric_no, email, password_hash, role FROM users WHERE email = ? LIMIT 1',
      [String(email).trim().toLowerCase()]
    );
    const row = rows[0];
    if (!row) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const match = await bcrypt.compare(String(password), row.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (row.role !== 'admin') {
      return res.status(403).json({ error: 'This account does not have admin access.' });
    }

    const user = {
      id: row.id,
      full_name: row.full_name,
      matric_no: row.matric_no,
      email: row.email,
      role: 'admin'
    };

    setAuthCookie(res, user);
    await markActivity(row.id);
    return res.status(200).json({ user });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Admin sign-in failed.' });
  }
};
