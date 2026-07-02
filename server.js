/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║           NEPHROCARE – Backend API Server                   ║
 * ║           Node.js + Express + SQLite (better-sqlite3)       ║
 * ╠══════════════════════════════════════════════════════════════╣
 * ║  Endpoints:                                                  ║
 * ║   POST   /tables/bookings            Create booking          ║
 * ║   GET    /tables/bookings            List bookings           ║
 * ║   GET    /tables/bookings/:id        Get booking             ║
 * ║   PATCH  /tables/bookings/:id        Update booking          ║
 * ║   DELETE /tables/bookings/:id        Cancel booking          ║
 * ║                                                              ║
 * ║   POST   /tables/patient_quotas      Create quota            ║
 * ║   GET    /tables/patient_quotas      List / search quotas    ║
 * ║   GET    /tables/patient_quotas/:id  Get quota               ║
 * ║   PATCH  /tables/patient_quotas/:id  Update quota            ║
 * ║   DELETE /tables/patient_quotas/:id  Deactivate quota        ║
 * ║                                                              ║
 * ║   POST   /api/emergency              Log emergency msg        ║
 * ║   GET    /api/emergency              List emergency msgs      ║
 * ║   PATCH  /api/emergency/:id          Update msg status       ║
 * ║                                                              ║
 * ║   GET    /api/ro-tds                 Today's RO TDS          ║
 * ║   POST   /api/ro-tds                 Log TDS reading         ║
 * ║   GET    /api/ro-tds/history         30-day TDS history      ║
 * ║                                                              ║
 * ║   GET    /api/admin/stats            Dashboard stats         ║
 * ║   GET    /api/admin/bookings         All bookings (admin)    ║
 * ║   GET    /api/admin/quotas           All quotas (admin)      ║
 * ║   GET    /api/admin/emergency        All emergencies (admin) ║
 * ║   POST   /api/admin/quota/use/:id    Use 1 session (admin)   ║
 * ║                                                              ║
 * ║   GET    /health                     Health check            ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const path       = require('path');

// ─── Routes ──────────────────────────────────────────────────────────────────
const bookingsRouter      = require('./routes/bookings');
const patientQuotasRouter = require('./routes/patientQuotas');
const emergencyRouter     = require('./routes/emergency');
const roTdsRouter         = require('./routes/roTds');
const adminRouter         = require('./routes/admin');

// ─── App ─────────────────────────────────────────────────────────────────────
const app  = express();
const PORT = process.env.PORT || 3001;

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (Postman, direct calls) and configured origins
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key'],
  credentials: true,
}));

// ─── Body Parser ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Request Logger ───────────────────────────────────────────────────────────
app.use((req, _res, next) => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${req.method} ${req.path}`);
  next();
});

// ─── Serve Static Frontend ───────────────────────────────────────────────────
// Serves the index.html and assets from the parent /webapp directory
app.use(express.static(path.join(__dirname, '..')));

// ─── API Routes ───────────────────────────────────────────────────────────────

// These paths exactly match what the frontend fetches:
//   fetch('tables/bookings', ...)          relative to the page origin
//   fetch('tables/patient_quotas?...', ...)
app.use('/tables/bookings',       bookingsRouter);
app.use('/tables/patient_quotas', patientQuotasRouter);

// Additional API routes
app.use('/api/emergency', emergencyRouter);
app.use('/api/ro-tds',    roTdsRouter);
app.use('/api/admin',     adminRouter);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status  : 'ok',
    service : 'Nephrocare API',
    version : '1.0.0',
    time    : new Date().toISOString(),
  });
});

// ─── 404 Catch-all ───────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route ${req.method} ${req.path} not found.` });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ success: false, error: err.message || 'Internal server error.' });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║   🏥  NEPHROCARE API SERVER  –  RUNNING          ║');
  console.log(`║   Port  : ${PORT}                                    ║`);
  console.log(`║   ENV   : ${(process.env.NODE_ENV || 'development').padEnd(40)}║`);
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');
  console.log('  Tables API  →  http://localhost:' + PORT + '/tables/bookings');
  console.log('  Quota API   →  http://localhost:' + PORT + '/tables/patient_quotas');
  console.log('  Emergency   →  http://localhost:' + PORT + '/api/emergency');
  console.log('  RO TDS      →  http://localhost:' + PORT + '/api/ro-tds');
  console.log('  Admin       →  http://localhost:' + PORT + '/api/admin/stats');
  console.log('  Health      →  http://localhost:' + PORT + '/health');
  console.log('  Frontend    →  http://localhost:' + PORT + '/');
  console.log('');
});

module.exports = app;
