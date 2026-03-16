# 🎓 Coursera Clone — Full Backend API

Production-ready REST API — MongoDB, JWT, Calendar Booking, User + Admin full flows.

## 🚀 Deploy on Render

1. MongoDB Atlas pe free cluster banao, connection string lo
2. GitHub pe push karo
3. Render → New Web Service → Build: `npm install`, Start: `npm start`
4. Environment variables set karo (.env.example dekho)
5. Deploy → Live URL milega!
6. `node scripts/seed.js` se DB seed karo

**Default credentials after seeding:**
| Role | Email | Password |
|------|-------|----------|
| Admin | admin@courseraclone.com | Admin@123456 |
| Instructor | instructor@courseraclone.com | Instructor@123 |
| Student | student@courseraclone.com | Student@123 |

---

## API Routes Summary

### AUTH  `/api/auth`
- POST `/register` — Register
- POST `/login` — Login (returns accessToken + refreshToken)
- GET  `/me` — Current user
- POST `/forgot-password` — Reset email
- PUT  `/reset-password/:token` — Reset password
- POST `/become-instructor` — Apply as instructor

---

### USER Flow  `/api/user`  (Bearer token required)

**Profile**
- GET `/profile` — Full profile + stats
- PUT `/profile` — Update profile
- GET `/dashboard` — Snapshot: upcoming sessions, recent courses, activity
- GET `/public/:id` — Any user's public profile

**Bookings**
- POST `/bookings` — Book a session with instructor
- GET  `/bookings` — My bookings (filter: status, upcoming=true)
- GET  `/bookings/calendar?month=3&year=2026` — Calendar view grouped by date
- GET  `/bookings/:id` — Single booking detail
- PUT  `/bookings/:id/cancel` — Cancel booking

**Courses**
- GET `/courses` — My enrolled courses + progress summary
- GET `/courses/:courseId` — Single course with full progress
- GET `/wishlist` — My wishlist
- PUT `/wishlist/:courseId` — Add/remove wishlist
- GET `/certificates` — My certificates

**Activity**
- GET `/activity` — My activity log (filter by type)

---

### ADMIN Flow  `/api/admin`  (Admin Bearer token required)

**Dashboard**
- GET `/dashboard` — Stats, revenue, top courses, recent users & bookings

**User Management**
- GET    `/users` — All users (filter: role, search, isActive)
- GET    `/users/:id` — User detail + enrollments + bookings
- PUT    `/users/:id/status` — Activate/Deactivate
- PUT    `/users/:id/role` — Change role
- DELETE `/users/:id` — Delete user (cascade)
- GET    `/users/:id/activity` — User activity history
- PUT    `/instructors/:id/approve` — Approve/Reject instructor

**Course Management**
- GET    `/courses` — All courses (filter by status)
- PUT    `/courses/:id/approve` — Approve/Reject/Archive
- PUT    `/courses/:id/feature` — Toggle featured/bestseller
- DELETE `/courses/:id` — Delete course

**Booking Management**
- GET `/bookings` — All bookings (filter: status, date range, instructor, student)
- GET `/bookings/calendar?month=3&year=2026` — Admin calendar
- GET `/bookings/:id` — Full booking detail
- PUT `/bookings/:id/cancel` — Force cancel + notify both parties
- PUT `/bookings/:id/status` — Force any status (no_show, completed, etc.)

**Other**
- GET    `/enrollments` — All enrollments
- DELETE `/enrollments/:id` — Revoke enrollment
- GET    `/reviews` — All reviews
- PUT    `/reviews/:id/approve` — Approve/Hide review
- GET    `/categories` — All categories
- PUT    `/categories/:id` — Update category
- DELETE `/categories/:id` — Delete category
- GET    `/activity` — Full platform activity log

---

## Frontend Usage

```javascript
const BASE = "https://YOUR-APP.onrender.com";
const headers = { Authorization: `Bearer ${token}` };

// User dashboard
const dash     = await fetch(`${BASE}/api/user/dashboard`, { headers });
// User bookings
const bookings = await fetch(`${BASE}/api/user/bookings`, { headers });
// Calendar
const cal      = await fetch(`${BASE}/api/user/bookings/calendar?month=3&year=2026`, { headers });
// Admin dashboard
const admin    = await fetch(`${BASE}/api/admin/dashboard`, { headers });
// Admin all bookings
const allB     = await fetch(`${BASE}/api/admin/bookings?status=pending`, { headers });
```

## Local Dev

```bash
npm install
cp .env.example .env
npm run dev         # http://localhost:5000
node scripts/seed.js
```
