# SkillSwap Testing & QA Documentation

## Automated Integration Test Suite (`server/tests/skillswap.test.js`)
Run `npm test` after `npm run db:setup` to verify:
1. API health check (`/api/health`).
2. `UC-01 AF1`: Non-university email rejection (`400`).
3. `UC-02`: Student and Admin authentication & HttpOnly cookie issuance.
4. `SEC-6`: Student attempting `/api/admin/overview` receives `403 Forbidden`.
5. `SR-1`: Admin ledger reconciliation verifies `SUM(credit_transactions.amount) == users.credit_balance`.
6. `UC-09 -> UC-07 -> UC-08 -> UC-12`: End-to-end listing creation, request (0 held), owner accept (10 held), handover (Borrowed), return (Returned), owner confirmation (Complete + 10 released), and post-test ledger reconciliation.

## Manual QA Verification Checklist
- **Auth & Security:** Register with `@northbridge.edu`, open dev verification link, confirm +120 welcome bonus; test 5 failed logins (15-min lockout); test forgot/reset password; test logout invalidates JWT immediately.
- **Marketplace:** Browse All/Assets/Skills, search `"Arduino"`, filter by Category/Availability/Subject, sort by Relevance/Credits, inspect Listing Detail (verify owner email is hidden per `SEC-8`).
- **Exchanges & Messaging:** Send request (verify balance unchanged), log in as owner to Accept (credits held) or Decline (no credits held), test Cancel on Accepted (credits refunded), send messages, submit Issue Report (verify `confirm-return` is blocked with `409` while issue is open).
- **Admin Dashboard:** Log in as `admin@northbridge.edu`, open Admin Dashboard, test all 7 sections (Overview, Users suspend/role, Listings hide/remove/restore, Exchanges flag, Issues resolve with credit release/refund, Credit Ledger reconciliation & adjustment, Audit Logs & Settings domain update).
- **Responsive Design:** Verify desktop (1440px), tablet (768px), and mobile (375px) layouts.
