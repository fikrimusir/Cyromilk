const { requireAdmin } = require('../_admin');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  return res.status(200).json({
    user: {
      id: Number(admin.id),
      full_name: admin.full_name,
      matric_no: admin.matric_no,
      email: admin.email,
      role: admin.role
    }
  });
};
