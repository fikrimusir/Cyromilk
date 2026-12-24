const { getPool } = require('../_db');
const { MILESTONES, requireAdmin, fetchAllStudents } = require('../_admin');

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Prevent spreadsheet formula execution for untrusted text fields.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

function isoDate(ms) {
  return ms === null || ms === undefined ? '' : new Date(ms).toISOString();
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
    const students = await fetchAllStudents(pool, req.query || {});

    const header = [
      'Full name',
      'Matric no',
      'Email',
      'Registered (UTC)',
      'Last activity (UTC)',
      'Milestones completed',
      'Completed milestones',
      'Assessment attempts',
      'Failed attempts',
      'Best score (%)',
      'Certificate ID'
    ];

    const lines = [header.map(csvCell).join(',')];
    for (const s of students) {
      const completedLabels = MILESTONES
        .filter(m => s.modules.includes(m.key))
        .map(m => m.label)
        .join('; ');
      lines.push([
        s.full_name,
        s.matric_no,
        s.email,
        isoDate(s.created_at_ms),
        isoDate(s.last_activity_ms),
        `${s.progress_count}/${MILESTONES.length}`,
        completedLabels,
        s.attempts,
        s.failed_attempts,
        s.best_percentage === null ? '' : s.best_percentage,
        s.certificate_code || ''
      ].map(csvCell).join(','));
    }

    const csv = `\uFEFF${lines.join('\r\n')}\r\n`;
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cryomilk-student-monitoring-${day}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    console.error('Admin export error:', err);
    return res.status(500).json({ error: 'Failed to export student list.' });
  }
};
