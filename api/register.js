const bcrypt = require('bcryptjs');
const { getPool } = require('./_db');
const { setAuthCookie } = require('./_auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { full_name, matric_no, email, password } = req.body || {};
  if (!full_name || !matric_no || !email || !password || password.length < 6) {
    return res.status(400).json({
      error: 'Full name, matric no., valid email, and password (min 6 chars) are required.'
    });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(full_name).trim();
  const cleanMatric = String(matric_no).trim().toUpperCase();

  try {
    const pool = getPool();
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.execute(
      'INSERT INTO users (full_name, matric_no, email, password_hash) VALUES (?, ?, ?, ?)',
      [cleanName, cleanMatric, cleanEmail, passwordHash]
    );

    const user = {
      id: result.insertId,
      full_name: cleanName,
      matric_no: cleanMatric,
      email: cleanEmail,
      role: 'student'
    };

    setAuthCookie(res, user);
    return res.status(201).json({ user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This email is already registered.' });
    }
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
};
