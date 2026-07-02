/**
 * NEPHROCARE – Bookings Router
 * Matches the frontend fetch() calls in main.js:
 *   POST   /tables/bookings          → create a new booking
 *   GET    /tables/bookings          → list bookings (admin; supports ?search=, ?status=, ?limit=, ?offset=)
 *   GET    /tables/bookings/:id      → get single booking
 *   PATCH  /tables/bookings/:id      → update status / payment_status (admin)
 *   DELETE /tables/bookings/:id      → soft-delete / cancel (admin)
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router();

/* ─── Helper: validate booking payload ────────────────────────────────────── */
function validateBooking(body) {
  const errors = [];
  if (!body.patient_name || body.patient_name.trim().length < 2)
    errors.push('patient_name is required (min 2 characters)');
  if (!body.phone || !/^[0-9+\s\-]{7,15}$/.test(body.phone.replace(/\s/g, '')))
    errors.push('phone is required and must be a valid number');
  if (!body.session_type)
    errors.push('session_type is required');
  if (!body.shift)
    errors.push('shift is required');
  if (!body.booking_date)
    errors.push('booking_date (Unix timestamp ms) is required');
  return errors;
}

/* ─── POST /tables/bookings ────────────────────────────────────────────────── */
router.post('/', (req, res) => {
  const errors = validateBooking(req.body);
  if (errors.length > 0) return res.status(400).json({ success: false, errors });

  const {
    patient_name, phone, email = '', blood_group = '',
    session_type, preferred_doctor = 'Any Available',
    shift, booking_date, last_dialysis_date = '',
    notes = '', total_amount = 0,
    status = 'Pending', payment_status = 'Pending'
  } = req.body;

  const id  = uuidv4();
  const now = Date.now();

  const stmt = db.prepare(`
    INSERT INTO bookings
      (id, patient_name, phone, email, blood_group, session_type,
       preferred_doctor, shift, booking_date, last_dialysis_date,
       notes, total_amount, status, payment_status, created_at, updated_at)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  try {
    stmt.run(
      id, patient_name.trim(), phone.trim(), email.trim(), blood_group,
      session_type, preferred_doctor, shift, Number(booking_date),
      last_dialysis_date, notes.trim(), Number(total_amount),
      status, payment_status, now, now
    );

    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    return res.status(201).json({ success: true, id, data: booking });
  } catch (err) {
    console.error('Booking insert error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while creating booking.' });
  }
});

/* ─── GET /tables/bookings ─────────────────────────────────────────────────── */
router.get('/', (req, res) => {
  const {
    search   = '',
    status   = '',
    limit    = 100,
    offset   = 0,
    date_from,
    date_to,
    sort     = 'created_at',
    order    = 'DESC'
  } = req.query;

  const allowedSorts = ['created_at', 'booking_date', 'patient_name', 'total_amount', 'status'];
  const safeSort     = allowedSorts.includes(sort) ? sort : 'created_at';
  const safeOrder    = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  let where   = [];
  let params  = [];

  if (search) {
    where.push('(patient_name LIKE ? OR phone LIKE ? OR email LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s, s);
  }
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (date_from) {
    where.push('booking_date >= ?');
    params.push(Number(date_from));
  }
  if (date_to) {
    where.push('booking_date <= ?');
    params.push(Number(date_to));
  }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total  = db.prepare(`SELECT COUNT(*) as cnt FROM bookings ${whereSQL}`).get(...params).cnt;
    const rows   = db.prepare(
      `SELECT * FROM bookings ${whereSQL} ORDER BY ${safeSort} ${safeOrder} LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Bookings list error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while fetching bookings.' });
  }
});

/* ─── GET /tables/bookings/:id ─────────────────────────────────────────────── */
router.get('/:id', (req, res) => {
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!booking) return res.status(404).json({ success: false, error: 'Booking not found.' });
  return res.json({ success: true, data: booking });
});

/* ─── PATCH /tables/bookings/:id ───────────────────────────────────────────── */
router.patch('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Booking not found.' });

  const allowed = ['status', 'payment_status', 'notes', 'preferred_doctor', 'shift', 'booking_date', 'total_amount'];
  const updates = [];
  const values  = [];

  allowed.forEach(field => {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      values.push(req.body[field]);
    }
  });

  if (updates.length === 0)
    return res.status(400).json({ success: false, error: 'No valid fields to update.' });

  updates.push('updated_at = ?');
  values.push(Date.now());
  values.push(req.params.id);

  try {
    db.prepare(`UPDATE bookings SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Booking update error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while updating booking.' });
  }
});

/* ─── DELETE /tables/bookings/:id ──────────────────────────────────────────── */
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ success: false, error: 'Booking not found.' });

  try {
    // Soft-cancel rather than hard-delete to preserve records
    db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?')
      .run('Cancelled', Date.now(), req.params.id);
    return res.json({ success: true, message: 'Booking cancelled.' });
  } catch (err) {
    console.error('Booking delete error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error while cancelling booking.' });
  }
});

module.exports = router;
