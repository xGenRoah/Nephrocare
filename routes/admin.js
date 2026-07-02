/**
 * NEPHROCARE – Admin Dashboard Router
 * All routes require X-Admin-Key header to match ADMIN_API_KEY env var.
 *
 * GET  /api/admin/stats           → summary counts & revenue
 * GET  /api/admin/bookings        → all bookings (with filters)
 * GET  /api/admin/quotas          → all patient quotas
 * GET  /api/admin/emergency       → all emergency messages
 * POST /api/admin/quota/use/:id   → decrement one session from a quota
 */

const express = require('express');
const db      = require('../db');

const router = express.Router();

/* ─── Admin Auth Middleware ─────────────────────────────────────────────────── */
function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'] || req.query.admin_key;
  if (!key || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ success: false, error: 'Unauthorized. Provide a valid X-Admin-Key header.' });
  }
  next();
}

router.use(requireAdmin);

/* ─── GET /api/admin/stats ──────────────────────────────────────────────────── */
router.get('/stats', (req, res) => {
  try {
    const totalBookings   = db.prepare("SELECT COUNT(*) as cnt FROM bookings").get().cnt;
    const pendingBookings = db.prepare("SELECT COUNT(*) as cnt FROM bookings WHERE status = 'Pending'").get().cnt;
    const confirmedBookings = db.prepare("SELECT COUNT(*) as cnt FROM bookings WHERE status = 'Confirmed'").get().cnt;
    const completedBookings = db.prepare("SELECT COUNT(*) as cnt FROM bookings WHERE status = 'Completed'").get().cnt;
    const cancelledBookings = db.prepare("SELECT COUNT(*) as cnt FROM bookings WHERE status = 'Cancelled'").get().cnt;

    const totalRevenue   = db.prepare("SELECT COALESCE(SUM(total_amount),0) as rev FROM bookings WHERE payment_status = 'Paid'").get().rev;
    const pendingRevenue = db.prepare("SELECT COALESCE(SUM(total_amount),0) as rev FROM bookings WHERE payment_status = 'Pending' AND status != 'Cancelled'").get().rev;

    const activePackages  = db.prepare("SELECT COUNT(*) as cnt FROM patient_quotas WHERE is_active = 1").get().cnt;
    const newEmergencies  = db.prepare("SELECT COUNT(*) as cnt FROM emergency_messages WHERE status = 'New'").get().cnt;

    // Today's bookings
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const todayBookings = db.prepare(
      "SELECT COUNT(*) as cnt FROM bookings WHERE booking_date >= ?"
    ).get(todayStart.getTime()).cnt;

    // This month's revenue
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
    const monthRevenue = db.prepare(
      "SELECT COALESCE(SUM(total_amount),0) as rev FROM bookings WHERE created_at >= ? AND payment_status = 'Paid'"
    ).get(monthStart.getTime()).rev;

    return res.json({
      success: true,
      stats: {
        bookings: {
          total: totalBookings,
          pending: pendingBookings,
          confirmed: confirmedBookings,
          completed: completedBookings,
          cancelled: cancelledBookings,
          today: todayBookings
        },
        revenue: {
          total_paid: totalRevenue,
          pending: pendingRevenue,
          this_month: monthRevenue
        },
        packages: { active: activePackages },
        emergencies: { new_unread: newEmergencies }
      }
    });
  } catch (err) {
    console.error('Admin stats error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── GET /api/admin/bookings ───────────────────────────────────────────────── */
router.get('/bookings', (req, res) => {
  const {
    status = '', payment_status = '',
    search = '', limit = 200, offset = 0,
    sort = 'created_at', order = 'DESC'
  } = req.query;

  const allowedSorts = ['created_at','booking_date','patient_name','total_amount','status'];
  const safeSort  = allowedSorts.includes(sort) ? sort : 'created_at';
  const safeOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  let where  = [];
  let params = [];

  if (status)         { where.push('status = ?');         params.push(status); }
  if (payment_status) { where.push('payment_status = ?'); params.push(payment_status); }
  if (search) {
    where.push('(patient_name LIKE ? OR phone LIKE ? OR email LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s, s);
  }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total = db.prepare(`SELECT COUNT(*) as cnt FROM bookings ${whereSQL}`).get(...params).cnt;
    const rows  = db.prepare(
      `SELECT * FROM bookings ${whereSQL} ORDER BY ${safeSort} ${safeOrder} LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Admin bookings error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── GET /api/admin/quotas ─────────────────────────────────────────────────── */
router.get('/quotas', (req, res) => {
  const { search = '', active = '', limit = 200, offset = 0 } = req.query;

  let where  = [];
  let params = [];

  if (search) {
    where.push('(patient_name LIKE ? OR phone LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s);
  }
  if (active !== '') { where.push('is_active = ?'); params.push(Number(active)); }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total = db.prepare(`SELECT COUNT(*) as cnt FROM patient_quotas ${whereSQL}`).get(...params).cnt;
    const rows  = db.prepare(
      `SELECT * FROM patient_quotas ${whereSQL} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Admin quotas error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── GET /api/admin/emergency ──────────────────────────────────────────────── */
router.get('/emergency', (req, res) => {
  const { status = '', limit = 100, offset = 0 } = req.query;

  let where  = [];
  let params = [];
  if (status) { where.push('status = ?'); params.push(status); }

  const whereSQL = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const total = db.prepare(`SELECT COUNT(*) as cnt FROM emergency_messages ${whereSQL}`).get(...params).cnt;
    const rows  = db.prepare(
      `SELECT * FROM emergency_messages ${whereSQL} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, Number(limit), Number(offset));

    return res.json({ success: true, total, count: rows.length, data: rows });
  } catch (err) {
    console.error('Admin emergency error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

/* ─── POST /api/admin/quota/use/:id ─────────────────────────────────────────── */
router.post('/quota/use/:id', (req, res) => {
  const quota = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
  if (!quota) return res.status(404).json({ success: false, error: 'Quota not found.' });
  if (quota.remaining_sessions <= 0)
    return res.status(400).json({ success: false, error: 'No sessions remaining in this package.' });

  try {
    db.prepare(`
      UPDATE patient_quotas
      SET used_sessions = used_sessions + 1,
          remaining_sessions = remaining_sessions - 1,
          updated_at = ?
      WHERE id = ?
    `).run(Date.now(), req.params.id);

    const updated = db.prepare('SELECT * FROM patient_quotas WHERE id = ?').get(req.params.id);
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Quota use error:', err.message);
    return res.status(500).json({ success: false, error: 'Database error.' });
  }
});

module.exports = router;
