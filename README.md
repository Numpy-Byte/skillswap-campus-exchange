# SkillSwap: Campus Exchange (High-Fidelity Full-Stack Edition)

A complete, GitHub-ready and cloud-deployable full-stack web application built with **Node.js, Express.js, PostgreSQL, and Vanilla HTML5/CSS3/JS**, styled directly from the 10-screen **SkillSwap High-Fidelity Design** (Academic Navy, Cobalt Blue & Campus Emerald palette) with a matching 7-section **Campus Administration Dashboard**.

---

## Quick Start (Local with Neon / Supabase / Local Postgres)

```bash
cd skillswap-campus-exchange
cp .env.example .env        # Windows: copy .env.example .env
```

Paste your PostgreSQL connection string into `.env` (`DATABASE_URL=...`). SSL is auto-detected for Neon and Supabase.

```bash
npm install
npm run db:setup
npm start
```

Open **`http://localhost:3000`** in your browser.

### Demo Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| Student | `amina.rahman@northbridge.edu` | `Campus2026!` |
| Student | `daniel.kim@northbridge.edu` | `Campus2026!` |
| Admin | `admin@northbridge.edu` | `Campus2026!` |

---

## Push to GitHub & Deploy Live

```bash
git init
git add .
git commit -m "Initial commit: SkillSwap High-Fidelity Full-Stack App"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

* **Render One-Click Blueprint:** Connect your GitHub repo on [Render](https://dashboard.render.com/) -> **New +** -> **Blueprint**. `render.yaml` provisions PostgreSQL + Node automatically.
* **Docker / Railway / Fly.io:** Use the included `Dockerfile`.
* **GitHub Actions CI:** `.github/workflows/ci.yml` runs migrations, seeds, and Jest integration tests on every push.

---

## Earn Credits Feature

SkillSwap now includes an administrator-managed **Earn Credits** system integrated directly with the existing `users.credit_balance` and `credit_transactions` ledger:

- **Database Migration:** `database/migrations/002_earn_credits.sql` adds `earn_activities`, `activity_submissions`, and extends `credit_transactions` with the `'Earned'` transaction type and `earn_submission_id` foreign key + unique index. Run `npm run migrate` (or `npm run db:setup` on a fresh DB).
- **For Students (`#earn`):**
  1. Click **Earn Credits** in the top navigation bar (or Quick Actions on Home).
  2. Browse, search, and filter available activities by category or participation type (**One-Time** vs **Repeatable**).
  3. View instructions, deadlines, and remaining eligible attempts.
  4. Click **Participate & Submit** (or **Mark as In Progress**), upload supporting proof (JPG, PNG, or PDF up to 10 MB) and a summary.
  5. Track submission status (`Not Started`, `In Progress`, `Pending Review`, `Approved`, `Rejected`, `Completed`) and view approved rewards in **Profile -> Credit History**.
- **For Administrators (`#admin/earn`):**
  1. Open **Admin -> 7. Earn Credits**.
  2. Create, edit, publish, deactivate, or archive activities with configurable credit rewards, one-time/repeatable rules, max completions, daily/weekly/monthly limits, cooldown hours, and deadlines.
  3. Review student evidence in the **Submissions Queue** and **Approve** (atomically awards credits & notifies student) or **Reject** (with a mandatory reason).

### Updating Your Existing GitHub Repository

Extract the updated project over your local repository folder, then run:

```bash
git status
git add .
git commit -m "Add Earn Credits feature"
git push origin main
```

*(If your default branch is named differently, e.g., `master`, check with `git branch` and push with `git push origin <your-branch-name>`.)*
