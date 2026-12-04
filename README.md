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
