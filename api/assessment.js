const crypto = require('crypto');
const { getPool } = require('./_db');
const { getAuthUser } = require('./_auth');

const TOTAL_QUESTIONS = 25;
const PASS_PERCENTAGE = 70; // Matches the 70% pass mark shown in the student UI.

module.exports = async function handler(req, res) {
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Please log in to submit the Final Assessment.' });
  }

  const pool = getPool();

  if (req.method === 'GET') {
    const [rows] = await pool.execute(
      `SELECT id, score, total_questions, percentage, passed, certificate_code, taken_at
       FROM assessment_attempts
       WHERE user_id = ?
       ORDER BY taken_at DESC
       LIMIT 10`,
      [user.id]
    );
    return res.status(200).json({ attempts: rows });
  }

  if (req.method === 'POST') {
    const rawScore = Number(req.body?.score);
    if (!Number.isInteger(rawScore) || rawScore < 0 || rawScore > TOTAL_QUESTIONS) {
      return res.status(400).json({ error: `Score must be an integer between 0 and ${TOTAL_QUESTIONS}.` });
    }

    const percentage = Number(((rawScore / TOTAL_QUESTIONS) * 100).toFixed(2));
    const passed = percentage >= PASS_PERCENTAGE ? 1 : 0;
    const certCode = passed
      ? `CM-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
      : null;

    await pool.execute(
      `INSERT INTO assessment_attempts
         (user_id, score, total_questions, percentage, passed, certificate_code)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, rawScore, TOTAL_QUESTIONS, percentage, passed, certCode]
    );

    if (passed) {
      await pool.execute(
        'INSERT IGNORE INTO user_progress (user_id, module_key) VALUES (?, ?)',
        [user.id, 'final_passed']
      );
    }

    return res.status(201).json({
      score: rawScore,
      total_questions: TOTAL_QUESTIONS,
      percentage,
      passed: Boolean(passed),
      certificate_code: certCode,
      student_name: user.full_name,
      matric_no: user.matric_no,
      issued_at: new Date().toISOString()
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
