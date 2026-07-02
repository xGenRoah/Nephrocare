/**
 * NEPHROCARE – Emergency Messages Router
 * POST   /api/emergency          → log an emergency message
 * GET    /api/emergency          → list all emergency messages (admin)
 * PATCH  /api/emergency/:id      → update status (admin)
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router();

/* ─── POST /api/emergency ───────────────────────────────────────────────────── */
router.post('/', (req, res) => {
  const { name, phone, message = '' } = req.body;

  if (!name || name.trim().length < 1)
    return res.status(400).json({ success: false, error: 'name is required.' });
  if (!phone || phone.trim().length < 5)
    return res.status(400).json({ success: false, error: 'phone is required.' });

  const id  = uuidv4();
  const now = Date.now();

  try {
    db.prepare(
      'INSERT INTO emergency_messages (id, name, phone, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, name.trim(), phone.trim(), message.trim(), 'New', now);

    return res.status(201).json({ success: true, id, message: 'Emergency message logged.' });
  } catch (err) {
    console.error('Emergency insert error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── GET /api/emergency ────────────────────────────────────────────────────── */
router.get('/', (req, res) => {
  const { status = '', limit = 100, offset = 0 } = req.query;

  let where  = [];
  let params = [];

  if (status) {
    where.push('status = ?');
    params.push(status);
  }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total = db.prepare(`SELECT COUNT(*) as cnt FROM emergency_messages ${whereSQL}`).get(...params).cnt;
    const rows  = db.prepare(
      `SELECT * FROM emergency_messages ${whereSQL} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Emergency list error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── PATCH /api/emergency/:id ──────────────────────────────────────────────── */
router.patch('/:id', (req, res) => {
  const { status } = req.body;
  const allowed = ['New', 'Acknowledged', 'Resolved'];

  if (!status || !allowed.includes(status))
    return res.status(400).json({ success: false, error: `status must be one of: ${allowed.join(', ')}` });

  try {
    db.prepare('UPDATE emergency_messages SET status = ? WHERE id = ?').run(status, req.params.id);
    return res.json({ success: true, message: 'Status updated.' });
  } catch (err) {
    console.error('Emergency update error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

module.exports = router;
