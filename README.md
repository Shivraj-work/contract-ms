# Contract Management System (CMS)

An in-house web application for end-to-end contract lifecycle management built according to [Contract Management System - Business Requirements Document.md](./Contract%20Management%20System%20-%20Business%20Requirements%20Document.md).

## Architecture & Tech Stack
- **Frontend:** Static HTML, [Alpine.js](https://alpinejs.dev/), and [Tailwind CSS](https://tailwindcss.com/) (`public/index.html`, `public/assets/app.js`)
- **Backend:** Node.js + Express REST API (`src/app.js`, `src/server.js`)
- **Storage:** File-system storage only — no database (`src/storage/fileStorage.js`)
  - Atomic writes (`tmp/` staging + `fsync` + `rename`)
  - Per-record locking + optimistic concurrency (`recordVersion`)
  - Append-only monthly audit logs with SHA-256 hash chaining (`data/audit/`)
  - Re-buildable JSON search index (`data/index/search.json`)
- **Vercel Deployment:** Serverless entrypoint at `api/index.js` + `vercel.json` (uses `/tmp/contract-ms-data` with automatic seed data on cold start; local runs persist to `./data`).

## Running Locally

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser. Use the quick demo login buttons on the sign-in page (e.g., `admin@company.in` / `Admin@123`, `legal@company.in` / `Legal@123`, `sales@company.in` / `Sales@123`, `finance@company.in` / `Finance@123`, `cfo@company.in` / `Cfo@1234`, `auditor@company.in` / `Auditor@123`).

## Running Tests

```bash
npm test
```
