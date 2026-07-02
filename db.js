/**
 * NEPHROCARE – Database Layer (SQLite via better-sqlite3)
 * Tables:
 *   - bookings        : all session booking records
 *   - patient_quotas  : package quota tracking per patient
 *   - emergency_msgs  : standalone emergency messages from the contact section
 *   - ro_tds_log      : daily RO water TDS readings (optional admin input)
 */

const Database = require('better-sqlite3');
const path     = require('path');
const fs       = require('fs');

// Ensure data directory exists
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'nephrocare.db');
const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── SCHEMA ─────────────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    id                TEXT PRIMARY KEY,
    patient_name      TEXT NOT NULL,
    phone             TEXT NOT NULL,
    email             TEXT DEFAULT '',
    blood_group       TEXT DEFAULT '',
    session_type      TEXT NOT NULL,
    preferred_doctor  TEXT DEFAULT 'Any Available',
    shift             TEXT NOT NULL,
    booking_date      INTEGER NOT NULL,       -- Unix timestamp (ms)
    last_dialysis_date TEXT DEFAULT '',
    notes             TEXT DEFAULT '',
    total_amount      REAL DEFAULT 0,
    status            TEXT DEFAULT 'Pending', -- Pending | Confirmed | Completed | Cancelled
    payment_status    TEXT DEFAULT 'Pending', -- Pending | Paid | Partial | Refunded
    created_at        INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at        INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_bookings_phone    ON bookings(phone);
  CREATE INDEX IF NOT EXISTS idx_bookings_date     ON bookings(booking_date);
  CREATE INDEX IF NOT EXISTS idx_bookings_status   ON bookings(status);

  CREATE TABLE IF NOT EXISTS patient_quotas (
    id                TEXT PRIMARY KEY,
    patient_name      TEXT NOT NULL,
    phone             TEXT NOT NULL,
    package_type      TEXT NOT NULL,
    total_sessions    INTEGER NOT NULL,
    used_sessions     INTEGER DEFAULT 0,
    remaining_sessions INTEGER NOT NULL,
    package_start     INTEGER NOT NULL,       -- Unix timestamp (ms)
    package_expiry    INTEGER NOT NULL,       -- Unix timestamp (ms)
    amount_paid       REAL DEFAULT 0,
    is_active         INTEGER DEFAULT 1,      -- 1 = active, 0 = expired/cancelled
    created_at        INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at        INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_quotas_phone ON patient_quotas(phone);
  CREATE INDEX IF NOT EXISTS idx_quotas_active ON patient_quotas(is_active);

  CREATE TABLE IF NOT EXISTS emergency_messages (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    phone      TEXT NOT NULL,
    message    TEXT DEFAULT '',
    status     TEXT DEFAULT 'New',           -- New | Acknowledged | Resolved
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS ro_tds_log (
    id         TEXT PRIMARY KEY,
    tds_value  REAL NOT NULL,
    logged_by  TEXT DEFAULT 'admin',
    log_date   TEXT NOT NULL,               -- YYYY-MM-DD
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_ro_date ON ro_tds_log(log_date);
`);

module.exports = db;
