# CryoMilk Admin Monitoring

The admin dashboard is a separate read-only page at `/admin.html`. It monitors registered student accounts, milestone progress, assessment attempts, certificates, and students who need follow-up.

## 1. Apply the database migration

Take a backup before running the migration. Then run `sql/001_admin_monitoring.sql` against the application database once.

The migration:

- Adds `users.role` (`student` or `admin`, default `student`).
- Adds `users.last_seen_at` for activity tracking.
- Keeps the existing unique key `uniq_user_module` on `user_progress (user_id, module_key)` that makes `INSERT IGNORE` idempotent. The migration still runs a duplicate cleanup first as a safety check; it removed 0 rows on the live database because the unique key already blocked duplicates.
- Adds an index on `assessment_attempts (user_id, taken_at)` for monitoring queries.

## 2. Promote an admin account

1. Register a normal account on the student site (or use an existing account).
2. Promote it with SQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'your-admin@example.com';
```

3. Sign out of the student site, then sign in at `/admin.html`.

Admin accounts are excluded from student counts, the student register, and attention rules. Students do not see the admin link unless their account has `role = 'admin'`.

## 3. Admin page

- `/admin.html` has its own sign-in form. Only accounts with `role = 'admin'` can sign in or call `/api/admin/*`.
- Signing in with an admin account on the student page redirects straight to `/admin.html`.
- Every admin request re-checks the role from the database, so removing the role takes effect immediately.
- The account menu on the student site still shows an "Open Admin Monitoring" link when an admin session is active there.
- The Cold Room theme toggle is stored in `localStorage` under `cryomilkAdminTheme`.

## 4. Data definitions

- **Student**: a user with `role = 'student'`.
- **Last activity**: the latest of `last_seen_at`, registration time, milestone completion time, and assessment attempt time. `last_seen_at` is updated on login and on `/api/me` at most once every 5 minutes.
- **Needs attention rules** (7 day threshold):
  - Registered 7 or more days ago with 0 milestones completed.
  - Has progress but no activity for 7 or more days and fewer than 6 milestones.
  - Has failed assessment attempts and no passing attempt.
- **Pass rate**: certified students divided by students who have attempted at least one assessment. Shown as `No attempts` when nobody has attempted.
- **CSV export**: exports the current search, filter, and sort selection (all matching rows, up to 10,000, not just the visible page).

## 5. Assessment pass mark

`api/assessment.js` now uses `PASS_PERCENTAGE = 70`, matching the 70% pass mark shown in the student UI. Existing attempts and certificates are unchanged; the change applies to new submissions.

## 6. API endpoints

All admin endpoints return `Cache-Control: no-store`. Unauthenticated requests get `401`; non-admin accounts get `403`.

| Endpoint | Purpose |
|---|---|
| `POST /api/admin/login` | Admin sign-in (requires `role = 'admin'`) |
| `GET /api/admin/me` | Current admin session |
| `GET /api/admin/overview` | Counts, milestone funnel, attention lists |
| `GET /api/admin/students` | Paginated student register. Query: `q`, `filter`, `sort`, `page`, `pageSize` |
| `GET /api/admin/students/:id` | Milestones and assessment attempts for one student |
| `GET /api/admin/export` | CSV export for the current `q`, `filter`, `sort` |

Shared helpers live in `api/_auth.js` (session, activity) and `api/_admin.js` (admin guard and student query builder).

## 7. Interface notes

- **Design read**: read-only academic monitoring dashboard for lab administrators, in a cold lab register style, dial ENERGY 1 / RHYTHM 2 / MOTION 1.
- **Palette**: cream paper and white panels keep dense records calm; sky blue is the only action accent; green and red appear only for pass/fail status; the dark attention board is the single inverse focal point and flips to a light board in Cold Room dark mode.
- **Typography**: Inter keeps dense tables readable; JetBrains Mono aligns scores, percentages, matric numbers, and timestamps in the register.
- **Layout**: metrics come first, the attention board and milestone funnel sit side by side, and the filterable register follows; desktop uses a ledger table, narrow screens switch to cards.
- **Motion and depth**: a light shadow separates panels from the page background; transitions are limited to hover, focus, theme, and progress bar changes and stop under `prefers-reduced-motion`.
- **Icons**: no icon library; milestone check and circle marks are text status symbols marked `aria-hidden`.
