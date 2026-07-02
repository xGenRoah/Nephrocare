/**
 * NEPHROCARE – Patient Quotas Router
 * Matches the frontend fetch() calls in main.js:
 *   POST   /tables/patient_quotas          → create quota record after package purchase
 *   GET    /tables/patient_quotas          → list / search quotas (?search=phone, ?limit=)
 *   GET    /tables/patient_quotas/:id      → get single quota
 *   PATCH  /tables/patient_quotas/:id      → update used_sessions / remaining_sessions (admin)
 *   DELETE /tables/patient_quotas/:id      → deactivate package (admin)
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router();

/* ─── Helper: auto-expire quotas past their expiry date ────────────────────── */
function autoExpire(phone) {
  const now = Date.now();
  db.prepare(
    `UPDATE patient_quotas SET is_active = 0, updated_at = ?
     WHERE phone LIKE ? AND package_expiry < ? AND is_active = 1`
  ).run(now, `%${phone}%`, now);
}

/* ─── POST /tables/patient_quotas ──────────────────────────────────────────── */
router.post('/', (req, res) => {
  const {
    patient_name, phone, package_type,
    total_sessions, used_sessions = 0,
    remaining_sessions,
    package_start, package_expiry,
    amount_paid = 0
  } = req.body;

  const errors = [];
  if (!patient_name) errors.push('patient_name is required');
  if (!phone)        errors.push('phone is required');
  if (!package_type) errors.push('package_type is required');
  if (!total_sessions || isNaN(Number(total_sessions))) errors.push('total_sessions must be a number');
  if (!package_start)  errors.push('package_start (ms timestamp) is required');
  if (!package_expiry) errors.push('package_expiry (ms timestamp) is required');
  if (errors.length > 0) return res.status(400).json({ success: false, errors });

  const id  = uuidv4();
  const now = Date.now();
  const remaining = remaining_sessions !== undefined
    ? Number(remaining_sessions)
    : Number(total_sessions) - Number(used_sessions);

  try {
    db.prepare(`
      INSERT INTO patient_quotas
        (id, patient_name, phone, package_type, total_sessions,
         used_sessions, remaining_sessions, package_start,
         package_expiry, amount_paid, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id, patient_name.trim(), phone.trim(), package_type,
      Number(total_sessions), Number(used_sessions), remaining,
      Number(package_start), Number(package_expiry),
      Number(amount_paid), now, now
    );

    const quota = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(id);
    return res.status(201).json({ success: true, id, data: quota });
  } catch (err) {
    console.error('Quota insert error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while creating quota.' });
  }
});

/* ─── GET /tables/patient_quotas ───────────────────────────────────────────── */
router.get('/', (req, res) => {
  const {
    search  = '',
    limit   = 50,
    offset  = 0,
    active  = '',       // '1' | '0' | '' (all)
    sort    = 'created_at',
    order   = 'DESC'
  } = req.query;

  const allowedSorts = ['created_at', 'package_expiry', 'patient_name', 'remaining_sessions'];
  const safeSort     = allowedSorts.includes(sort) ? sort : 'created_at';
  const safeOrder    = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  let where  = [];
  let params = [];

  if (search) {
    where.push('(patient_name LIKE ? OR phone LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s);
  }
  if (active !== '') {
    where.push('is_active = ?');
    params.push(Number(active));
  }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total = db.prepare(`SELECT COUNT(*) as cnt FROM patient_quotas ${whereSQL}`).get(...params).cnt;
    const rows  = db.prepare(
      `SELECT * FROM patient_quotas ${whereSQL} ORDER BY ${safeSort} ${safeOrder} LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Quotas list error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while fetching quotas.' });
  }
});

/* ─── GET /tables/patient_quotas/:id ───────────────────────────────────────── */
router.get('/:id', (req, res) => {
  const quota = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
  if (!quota) return res.status(404).json({ success: false, error: 'Quota not found.' });
  return res.json({ success: true, data: quota });
});

/* ─── PATCH /tables/patient_quotas/:id ─────────────────────────────────────── */
router.patch('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Quota not found.' });

  const allowed = ['used_sessions', 'remaining_sessions', 'is_active', 'package_expiry', 'amount_paid'];
  const updates = [];
  const values  = [];

  allowed.forEach(field => {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      values.push(req.body[field]);
    }
  });

  // Special helper: increment used_sessions by 1 atomically
  if (req.body.use_session === true) {
    if (existing.remaining_sessions <= 0)
      return res.status(400).json({ success: false, error: 'No sessions remaining.' });
    updates.push('used_sessions = used_sessions + 1', 'remaining_sessions = remaining_sessions - 1');
  }

  if (updates.length === 0)
    return res.status(400).json({ success: false, error: 'No valid fields to update.' });

  updates.push('updated_at = ?');
  values.push(Date.now());
  values.push(req.params.id);

  try {
    db.prepare(`UPDATE patient_quotas SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    const updated = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Quota update error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while updating quota.' });
  }
});

/* ─── DELETE /tables/patient_quotas/:id ────────────────────────────────────── */
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Quota not found.' });

  try {
    db.prepare('UPDATE patient_quotas SET is_active = 0, updated_at = ? WHERE id = ?')
      .run(Date.now(), req.params.id);
    return res.json({ success: true, message: 'Package deactivated.' });
  } catch (err) {
    console.error('Quota delete error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

module.exports = router;
