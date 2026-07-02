# Nephrocare Backend API

Node.js + Express + SQLite backend for the Nephrocare dialysis center website.

## Quick Start

```bash
cd backend
npm install
node server.js
```

Server runs on **http://localhost:3001** and also serves the frontend from `../index.html`.

---

## Environment Variables (`.env`)

| Variable        | Default                          | Description                              |
|-----------------|----------------------------------|------------------------------------------|
| `PORT`          | `3001`                           | Server port                              |
| `NODE_ENV`      | `development`                    | Environment                              |
| `ADMIN_API_KEY` | `nephrocare-admin-secret-2025`   | **Change this before deploying!**        |
| `ALLOWED_ORIGINS` | *(empty = all)*                | Comma-separated CORS origins             |

---

## API Reference

### Bookings (`/tables/bookings`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/tables/bookings` | Create a new booking |
| `GET` | `/tables/bookings` | List bookings (supports `?search=`, `?status=`, `?limit=`, `?offset=`) |
| `GET` | `/tables/bookings/:id` | Get one booking by ID |
| `PATCH` | `/tables/bookings/:id` | Update status/payment_status/notes |
| `DELETE` | `/tables/bookings/:id` | Soft-cancel booking |

**POST body fields:**
```json
{
  "patient_name": "Rajan Mehta",       // required
  "phone": "+919876543210",             // required
  "email": "rajan@example.com",
  "blood_group": "B+",                  // required
  "session_type": "Single Session",     // required
  "preferred_doctor": "Dr. Tausif",
  "shift": "Morning (6AM-10AM)",        // required
  "booking_date": 1750000000000,        // required – Unix ms timestamp
  "last_dialysis_date": "2025-06-01",
  "notes": "Allergy to heparin",
  "total_amount": 1800,
  "status": "Pending",
  "payment_status": "Pending"
}
```

---

### Patient Quotas (`/tables/patient_quotas`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/tables/patient_quotas` | Create quota after package purchase |
| `GET` | `/tables/patient_quotas` | List / search (`?search=phone`) |
| `GET` | `/tables/patient_quotas/:id` | Get one quota |
| `PATCH` | `/tables/patient_quotas/:id` | Update sessions / expiry |
| `DELETE` | `/tables/patient_quotas/:id` | Deactivate package |

---

### Emergency Messages (`/api/emergency`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/emergency` | Log an emergency message |
| `GET` | `/api/emergency` | List all (admin) |
| `PATCH` | `/api/emergency/:id` | Update status |

---

### RO Water TDS (`/api/ro-tds`)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/ro-tds` | Today's TDS value |
| `POST` | `/api/ro-tds` | Log a new TDS reading |
| `GET` | `/api/ro-tds/history` | Last N days (`?days=30`) |

---

### Admin Dashboard (`/api/admin/*`)
> All admin routes require `X-Admin-Key: <your-key>` header.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/admin/stats` | Dashboard summary counts & revenue |
| `GET` | `/api/admin/bookings` | All bookings with filters |
| `GET` | `/api/admin/quotas` | All patient quotas |
| `GET` | `/api/admin/emergency` | All emergency messages |
| `POST` | `/api/admin/quota/use/:id` | Decrement 1 session from package |

---

### Misc

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check |

---

## Database

SQLite file stored at `backend/data/nephrocare.db`.

**Tables:**
- `bookings` – all session booking records
- `patient_quotas` – package session tracking
- `emergency_messages` – emergency contact form submissions
- `ro_tds_log` – daily RO water TDS readings

---

## File Structure

```
backend/
├── server.js          ← Main Express app entry point
├── db.js              ← SQLite setup & schema
├── package.json
├── .env               ← Environment variables
├── routes/
│   ├── bookings.js        ← /tables/bookings
│   ├── patientQuotas.js   ← /tables/patient_quotas
│   ├── emergency.js       ← /api/emergency
│   ├── roTds.js           ← /api/ro-tds
│   └── admin.js           ← /api/admin/*
└── data/
    └── nephrocare.db  ← SQLite database (auto-created)
```

---

## Production Deployment

1. Set a strong `ADMIN_API_KEY` in `.env`
2. Set `ALLOWED_ORIGINS` to your domain
3. Run behind a reverse proxy (Nginx / Caddy) with HTTPS
4. Use a process manager: `pm2 start server.js --name nephrocare-api`
