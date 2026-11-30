<div align="center">

<img src="docs/logo.svg" alt="CrisisGrid logo" width="96" height="96" />

# CrisisGrid

### Human-approved disaster response, and the team workspace around it

**AI does the analysis. People make the call.**<br/>
Drill-based response planning for district control rooms in **Pakistan** and **India**, with live air quality, team tasks, chat and an AI email agent.

Live demo : https://crisisgrid-agents.vercel.app/login


Walkthrough : https://youtu.be/rI9UG0BxZUQ

<br/>

![Next.js](https://img.shields.io/badge/Next.js_15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
<br/>
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?style=for-the-badge&logo=langchain&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Gemini_2.5-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![OR-Tools](https://img.shields.io/badge/OR--Tools-4285F4?style=for-the-badge&logo=google&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-F59F0A?style=for-the-badge)

<br/>

[**Features**](#-features) · [**Screenshots**](#-screenshots) · [**Quick start**](#-quick-start) · [**Architecture**](#-architecture) · [**Responsible AI**](#-responsible-ai) · [**Security**](#-security-enforced-by-the-api)

<br/>

<img src="docs/screenshots/04-response.png" alt="CrisisGrid response screen: Karachi heatwave drill with assessment, map and live air quality" width="100%" />

</div>

> [!IMPORTANT]
> **This is a drill system.** Every incident is simulated, and facility names, statuses and capacities are synthetic.
> District names, provinces/states and populations are real (see [Data](#-data-sources)). In a real emergency call **Rescue 1122 / 115** (Pakistan) or **112** (India).

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🚨 Five-step response workflow
1. **Assess**: which districts are in the hazard area, which have no shelter or cooling centre, which resource records can be trusted.
2. **Plan**: an OR-Tools optimiser matches verified resources to the neediest districts. A coordinator approves, trims or rejects.
3. **Field work**: teams accept missions on a phone and close them with an on-site check-in (code + GPS + notes).
4. **Report**: a situation report built from records: verified, flagged, still uncovered.
5. **Public advisory**: hazard-specific advice in English, Urdu, Hindi and regional languages, held until a coordinator releases it.

</td>
<td width="50%" valign="top">

### 🤝 Team workspace
- **Dashboard**: your tasks, deadlines, to-dos, unread messages and team activity, live.
- **Tasks**: assign real work with priority and deadline: *Pending → In progress → Under review → Completed*.
- **To-do**: a private checklist per user.
- **Chat**: direct messages with unread counts and read receipts.
- **People**: directory with roles and live online status.
- **AI Email agent**: brief it, get a professional draft to edit, copy and save.
- **Notifications**, **tooltips** and a **welcome tour** for first-time users.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🌫️ Live air quality
Air pollution is a daily emergency across North India and Pakistani Punjab. CrisisGrid shows live readings for 17 major cities and every district in an incident area, on the dashboard and on the map, with plain-language health advice. Readings come from the nearest real monitoring station, and old or distant readings are labelled.

</td>
<td width="50%" valign="top">

### ⚡ Real-time by design
Changes reach every signed-in user instantly over **Server-Sent Events**: a new task, a progress update, a chat message or a role change appears without a refresh. Presence ("online now") is derived from open connections, never guessed.

</td>
</tr>
</table>

---

## 📸 Screenshots

<table>
<tr>
<td width="50%"><img src="docs/screenshots/01-sign-in.png" alt="Sign in" /><p align="center"><b>Sign in</b>: branded, with demo accounts for judges</p></td>
<td width="50%"><img src="docs/screenshots/02-sign-up.png" alt="Sign up" /><p align="center"><b>Sign up</b>: validation and password strength</p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/03-dashboard.png" alt="Dashboard" /><p align="center"><b>Dashboard</b>: tasks, to-dos, messages and live activity</p></td>
<td width="50%"><img src="docs/screenshots/04-response.png" alt="Response screen" /><p align="center"><b>Response</b>: assess, plan, field work, report, advisory</p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/05-tasks.png" alt="Tasks" /><p align="center"><b>Tasks</b>: search, filters and progress</p></td>
<td width="50%"><img src="docs/screenshots/06-task-detail.png" alt="Task detail" /><p align="center"><b>Task detail</b>: progress, review and full history</p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/07-chat.png" alt="Chat" /><p align="center"><b>Chat</b>: real-time direct messages</p></td>
<td width="50%"><img src="docs/screenshots/08-people.png" alt="People directory" /><p align="center"><b>People</b>: roles, contact and who is online</p></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/09-ai-email.png" alt="AI Email agent" /><p align="center"><b>AI Email agent</b>: a live Gemini draft from a short brief, labelled and editable</p></td>
</tr>
</table>

<div align="center">
<table>
<tr>
<td align="center"><img src="docs/screenshots/10-mobile-dashboard.png" alt="Mobile dashboard" width="260" /><br/><b>Mobile dashboard</b></td>
<td align="center"><img src="docs/screenshots/11-mobile-missions.png" alt="Mobile field missions" width="260" /><br/><b>Field missions on a phone</b></td>
</tr>
</table>
</div>

---

## 🚀 Quick start

> [!TIP]
> **On Windows, the easy way:** double-click `start-all.bat`. It installs what is missing, loads fresh demo data, starts all three services and opens the website. `run-tests.bat` runs every test.

**Needs** Node.js 22.5+, pnpm 9+ and Python 3.11+.

```bash
# 1. Install
pnpm install
python -m venv services/agents/.venv
services/agents/.venv/Scripts/pip install -r services/agents/requirements.txt   # Windows
# services/agents/.venv/bin/pip install -r services/agents/requirements.txt     # macOS/Linux

# 2. Configure: copy .env.example to .env, then add your Gemini key and aqicn.org token
# 3. Fresh demo database (do this before each demo; facility data goes stale after 24 h)
pnpm db:reset

# 4. Run each in its own terminal
pnpm dev:api      # http://127.0.0.1:4100
pnpm dev:agents   # http://127.0.0.1:8000
pnpm dev:web      # http://localhost:3005
```

`pnpm dev:agents` and `pnpm test:agents` find the Python environment on Windows, macOS and Linux.

### Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `gemini` (default), `ollama` or `none` |
| `GEMINI_API_KEY` | Free key from Google AI Studio. Needed for AI summaries, translations and the AI Email agent |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Run an open-weight model locally instead (e.g. `qwen2.5:7b`) |
| `AQI_TOKEN` | Free token from [aqicn.org](https://aqicn.org/data-platform/token/) for live air quality |
| `DEMO_PASSWORD` | Changes the demo accounts' password (set before `pnpm db:reset`) |
| `AGENTS_SHARED_SECRET` | Optional: locks the agent service so only the API can call it |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Hosted database for Vercel (see [Deploy](#-deploy-to-vercel)). Used locally only with `DB_PROVIDER=turso` |

Secrets stay on the server: the browser never sees the Gemini key or the AQI token.

### Demo accounts

| Username | Role | What they can do |
|---|---|---|
| `coordinator` | Coordinator | Runs the response, approves plans and advisories, assigns tasks |
| `field` | Field responder | Accepts missions and checks in on site (best on a phone) |
| `founder` | Founder | Founder Studio, assigns tasks, manages roles and accounts |
| `auditor` | Auditor | Read-only: reports, every task and the activity log |

Password for all four: `crisisgrid-demo` (shown on the sign-in page while it is the default).

Anyone can also **create an account** at `/signup`. New accounts start as **Team member**: dashboard, tasks, to-do, chat, people and the AI email agent, but no incident or mission data until the founder grants a response role.

### A two-minute demo

1. Sign in as **coordinator**, open **Response** and pick *Karachi heatwave*. Click **Run assessment**: 3 of 7 districts have no verified cooling centre.
2. Click **Propose plan**, untick anything you do not want, then **Approve**.
3. In another browser, sign in as **field**. Open a mission: **Accept → On my way → Arrived**, enter the check-in code shown to the coordinator, tap **Use my location** and send.
4. As **founder**, open **People → Assign task** for a teammate, then watch it appear on their dashboard instantly. Try **Chat** and **AI Email** too.

---

## ☁️ Deploy to Vercel

`vercel.json` deploys the repo as one Vercel project with three services on one domain:

| Service | Folder | Public path |
|---|---|---|
| `web` (Next.js) | `apps/web` | `/` |
| `api` (Express) | `apps/api` | `/api/*` |
| `agents` (FastAPI) | `services/agents` | internal only; the API reaches it through the `AGENTS_URL` service binding |

Serverless functions have no lasting disk, so data lives in **[Turso](https://turso.tech)** (hosted SQLite):

1. Create a Turso database and an auth token.
2. Put `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in your local `.env`, then load the schema and demo data once:
   ```bash
   pnpm --filter api db:turso
   ```
3. In Vercel → **Settings → Environment Variables**, add `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`, `AQI_TOKEN` and `LLM_PROVIDER=gemini`. Do not set `AGENTS_URL`: Vercel injects it.
4. Push to GitHub; Vercel builds and deploys. `GET /api/health` reports `"storage": "turso"`.

The `api` service installs its packages with npm inside `apps/api` (`installCommand` in `vercel.json`): with the pnpm workspace layout its packages would be links into the repo root, which Vercel does not ship with the service ("Cannot find module 'express'").

On Vercel the API reads through a synced local replica of Turso (fast reads, writes go straight to Turso), the agents read Turso over HTTPS, and pages poll for updates every 5 seconds instead of using the live event stream. If the Turso variables are missing, the API still starts but reports `"storage": "temporary"` and data does not persist.

After editing anything in `db/` or `config/hazards.json`, run `pnpm --filter api embed` and copy `config/hazards.json` to `services/agents/app/data/`; tests fail if the bundled copies drift.

---

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph Browser
      W["Next.js 15 web app<br/>dashboard · response · field app<br/>tasks · chat · AI email"]
    end
    subgraph Server
      A["Express API<br/>sessions · roles · approval gate<br/>evidence checks · audit log"]
      E(("SSE<br/>/api/events"))
      D[("SQLite<br/>node:sqlite")]
      G["FastAPI agent service<br/>LangGraph · OR-Tools"]
    end
    L["Gemini 2.5 Flash<br/>or Ollama"]
    Q["aqicn.org<br/>Open-Meteo"]

    W -- "REST + bearer token" --> A
    A -- "live events" --> E --> W
    A -- "read/write" --> D
    A -- "assess · plan · report · email" --> G
    G -- "read-only" --> D
    G --> L
    A --> Q
```

```
apps/web          Next.js app: sign-in/up, dashboard, response screen, field app (offline-capable),
                  Founder Studio, tasks, to-do, chat, people, AI email, footer pages
apps/api          Express + SQLite: sessions, roles, approval gate, evidence checks, tasks, chat,
                  notifications, real-time events, audit log
services/agents   FastAPI + LangGraph + OR-Tools + Gemini/Ollama: assessment, planning, reports,
                  advisories, founder research, email drafting
config/hazards.json  Shared rules (coverage distances, dispatch limits, stale threshold)
db/               Schema migrations and demo seed
```

The web app only talks to the API. The API calls the agent service, which reads the database **read-only**; all writes go through the API.

---

## 🧠 Responsible AI

| Step | How it works |
|---|---|
| Hazard, GIS coverage, resource freshness | Rules and distance maths |
| Allocation | Google OR-Tools (CBC) optimiser |
| Mission planning, agency handoffs | Rules |
| Assessment and SitRep summaries | Gemini/Ollama writes 2–3 sentences from computed facts. **Rejected if it adds numbers we did not supply.** |
| Advisories | English, Urdu and Hindi are fixed safety templates. Regional languages (Sindhi, Odia, …) are AI translations, **rejected if they drop the emergency numbers.** |
| Founder outreach email | AI draft, checked for claims about funding, endorsement or guarantees |
| **AI Email agent** | **Live AI only.** The model is told not to invent facts or sources; missing details become `[placeholders]`. If no model is configured, the user gets a setup error, **never a template dressed up as AI.** |

Wherever a rule-based fallback is used, the screen says so ("Rules (AI not used)"). AI output is always labelled and always editable, and nothing reaches field teams or the public without a person approving it.

---

## 🔒 Security (enforced by the API)

- **Roles come from the server session**, never from request headers or body fields.
- **Approval gate**: missions exist only after a coordinator approves an allocation; advisories are released only by approval; each item can be decided once, and rejecting needs a reason.
- **Completion needs evidence**: matching check-in code, device GPS within 1.5 km (fixed sites) or 5 km (mobile units), and real notes; anything else goes to a coordinator. Check-in codes are never sent to field phones.
- **Distance limits and no double-booking**; resources not verified in 24 hours are never allocated.
- **Workspace permissions**: only coordinators and the founder create, reassign or delete tasks; assignees cannot mark their own work completed; the auditor sees all and changes nothing. To-dos and saved drafts are private, and a conversation is visible only to its two people.
- **Accounts**: salted scrypt password hashes, hashed session tokens, rate-limited sign-in and sign-up, case-insensitive unique usernames and emails. Only the founder changes roles (never their own) or deactivates accounts, which signs the user out everywhere at once.
- **Append-only audit log**: database triggers block edits and deletes.
- **Other protections**: CORS is limited to `WEB_ORIGIN`, the API listens on 127.0.0.1 by default, bodies are size-limited, and map popups render text, never HTML.

---

## 📊 Data sources

| | Source |
|---|---|
| Pakistan districts and populations | Pakistan Bureau of Statistics, Census 2023 |
| India districts and populations | Census of India 2011 (2011 boundaries) |
| District coordinates | Approximate district headquarters |
| Vulnerability index (0–10) | **Synthetic**, for ranking in the demo |
| Facilities, statuses, capacities | **Synthetic** stand-ins, not real institutions |
| Incidents | **Simulated** drills modelled on the 2015 Karachi heatwave, 2022 Sindh floods and Cyclone Fani (2019) |
| Weather | Live from Open-Meteo, for reference |
| Air quality | **Live** from the [World Air Quality Index Project](https://aqicn.org), US EPA AQI scale, nearest reporting station |

---

## ✅ Tests

```bash
pnpm test:api      # 60 tests: auth, sign-up, roles, approval gate, evidence rules, tasks, to-dos, chat,
                   #           real-time stream, polling fallback, email agent, audit log, air quality, bundled assets
pnpm test:web      # 51 tests: response steps, approval UI, offline queue, sign-in/up, to-do,
                   #           AI email states, footer links, air quality
pnpm test:agents   # 30 tests: allocation limits, coverage, AI-output validation, SitRep, advisories,
                   #           email agent (never falls back), Turso reader
pnpm test:e2e      # 29 browser tests (Playwright + your installed Chrome) against the running app:
                   #           every page for every role on desktop and phone (no console errors, no
                   #           sideways scrolling, role redirects), and full journeys: sign-up, tasks
                   #           across two users, to-do, chat, profile, people, AI email, response workflow
```

`pnpm test:e2e` needs the three services running and creates uniquely named test accounts (deactivated at the end), so run it against a local database, not production. `E2E_AI=1 pnpm test:e2e` also spends one real AI call.

## 🗄 Database

- The API creates and migrates `db/crisisgrid.db` on start (`db/migrations`).
- `pnpm db:reset` moves the current database to `db/backups/` and loads fresh demo data. Stop the API first.

## ⚠️ Known limits

- **Not production software**: no single sign-on, email verification, password reset or HTTPS; tokens live in browser storage.
- **No outgoing email**: the AI agent drafts; you send from your own mail app.
- **Sign-in limits count per server instance** on serverless hosting, so they are weaker there than on one server.
- **No linter is configured**; type checking and tests are the automated checks.
- **Real-time runs in one API process**; several API servers would need a shared message bus. On Vercel, pages poll every 5 seconds instead.
- **Demo resources go stale after 24 hours** on a long-lived database, as the drill rules intend. Coordinators re-verify them under **Resources**.
- **Check-in codes are typed in**; QR scanning is not built yet.
- **Offline use is limited to the field app** (service worker in production builds).
- **Advisory translations need a native speaker's check** before any real use.
- `docker-compose.yml` (PostgreSQL/PostGIS, Redis) is an unused upgrade path; the app runs on SQLite.

---

<div align="center">

Made for district control rooms in Pakistan and India · [MIT License](LICENSE)<br/>
**Questions or a demo?** 📞 [+92 310 1022778](tel:+923101022778) · ✉️ [hassanshaikh9717@gmail.com](mailto:hassanshaikh9717@gmail.com)

</div>
