const { getPool } = require('../../_db');
const { requireAdmin, fetchStudentsPage } = require('../../_admin');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    const pool = getPool();
    const result = await fetchStudentsPage(pool, req.query || {});
    return res.status(200).json(result);
  } catch (err) {
    console.error('Admin students error:', err);
    return res.status(500).json({ error: 'Failed to load students.' });
  }
};
