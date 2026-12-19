# SchoolOS AI — Interview Preparation Report

> Use this to explain the project confidently. Part 1 is the story, Part 2 the features, Part 3 the technical depth, Part 4 the questions interviewers are likely to ask (with model answers). Rehearse the 30-second and 2-minute pitches out loud.

---

## PART 1 — How to introduce the project

### 30-second pitch
"SchoolOS AI is a full school management platform I built — think of it as an operating system for a school. One web app serves every person in the school: principal, teachers, reception, accountant, operations staff and parents, each with their own dashboard. On top of the usual modules like attendance, fees, timetable and report cards, it has AI features: teachers can photograph a textbook chapter and get a question bank and question papers, enter marks by photo or voice, and the principal can run the school through a voice/text assistant. It is live and used daily by a real school, FNIC, at fnicschool.com."

### 2-minute version (problem → solution → impact)
1. **Problem:** Indian K-12 schools run on paper registers, Excel sheets and WhatsApp groups. Data is scattered, principals have no live view, teachers spend hours on paperwork (attendance, marks, question papers, report cards), and most staff are 40–60 years old and not tech-comfortable.
2. **Solution:** A single multi-tenant platform where every role logs in and sees only what they need. Large fonts, simple flows and Hindi support for older users. AI removes the most time-consuming manual work.
3. **What I built:** A TypeScript monorepo — React + Vite frontend, Node.js/Express backend, MongoDB database — with 50+ backend modules, role-based access control, AI integrations (OpenAI), file storage, scheduled jobs, push notifications, and a WebView Android app.
4. **Impact:** Running in production for a real school; teachers' attendance, marks, report cards, timetable, fees and reception work go through it. I also built an internal "Ops Center" to monitor and support schools.

### My role
I designed and built it end-to-end: requirements gathering with the school, architecture, database design, backend APIs, frontend UI, AI features, deployment, testing and production support. (If you used AI coding tools, say so honestly — see Q in Part 4.)

---

## PART 2 — Complete feature list

### A. Role-based dashboards (one app, many users)
| Role | What they get |
|---|---|
| **Principal / In-charge** | Live school overview, attendance summary, staff attendance, academic plan progress, approvals (hiring, leave, purchases, mock tests), school timetable master grid, reports, AI assistant |
| **Teacher** | Daily task checklist, mark student attendance, marks entry, homework/posts, academic plan, question bank, question papers & worksheets, leave requests, staff chat |
| **Reception / Front Office** | Visitor management, enquiries & admissions, follow-ups, tasks, CV collection, interview tracking, front-office reports, attendance register printing |
| **Accountant** | Fees, salary/payroll (LWP, security money), expenses, vendors, receipts with auto-print, employee directory |
| **Operations Manager** | Purchase requests → purchase orders, inventory, facility requests |
| **Parent** | Child's academics, attendance, fees (view only), "School Life" feed (homework, news, activities), teacher feedback |
| **Admin** | User management, school settings, academic year, classes |
| **Ops Center (internal SOC)** | My own support console: all schools, health, content upload on behalf of schools, feature flags / kill switches |

### B. Academic modules
- **Student management** — profiles, classes/sections, change-request workflow, bulk import.
- **Attendance** — daily marking, edit cutoff policy (teachers view-only for past dates; principal sets same-day cutoff), 9 AM reminder, date-range register printing, staff attendance.
- **Timetable** — period setup, class/teacher timetables, whole-school master grid, clash detection.
- **Marks & exams** — marks entry (manual, **photo or voice via AI**), exam setup.
- **Report cards** — CBSE-style two-term report cards (best-of-two unit tests), per-class templates, PDF generation.
- **Academic Plan** — syllabus/chapter planning by week and month, progress tracking, holiday-aware calendar; voice/text plan editing.
- **Question Bank (AI)** — teacher photographs textbook pages → AI extracts questions directly from the image (vision model), 26 question types, topic/subtopic tree, image-based questions with cropped figures, chapter merge/split, duplicate-processing guard.
- **Question paper & worksheet generator** — choose chapters, difficulty, marks per difficulty level, answer key toggle, grade-appropriate language.
- **Mock test engine** — MCQ tests authored centrally, principal approval, scheduled by cron, anonymous/ranked modes.
- **Board paper library** — previous-year board question papers.
- **Weak-student identification**, **behaviour records**, **personality evaluation** (qualitative, Hindi, class-band surveys).

### C. Administration & front office (9-module Reception system)
Visitor management (photo/ID upload, visitor pass, appointments) · Enquiry & admission tracking · Follow-up management with escalation · Admission form tracking · CV collection · Recruitment & interview tracking · Principal hiring approval · Reception task management (auto tasks from triggers) · Front office reports.

### D. Finance & operations
Fees (structures, collection, receipts) · Payroll/salary · Expenses · Vendors · Purchase requests/orders · Inventory · Assets · Transport · Print requests · Facility requests · Leave requests.

### E. Communication
- **Staff chat** — WhatsApp-style DMs + All-Staff group, media sharing, unread badges.
- **School posts** — homework, news, activities to parents with photos.
- **Notifications** — in-app + push (Firebase), reminders via cron.
- **Communication engine / automation** — n8n workflow router for WhatsApp/SMS-style automations (WhatsApp sending gated behind template approval).

### F. AI features (the USP)
1. **Photo → questions** (vision extraction) for the Question Bank.
2. **Marks by photo/voice** — fill a marks sheet from a photo of the register or by speaking.
3. **Principal Assistant** — natural-language (voice/text, Hindi + English) commands like "show today's absent teachers" or "change class 5 plan"; server-side conversation state, intent detection, **default-deny role policy**, ask-then-confirm before any change, and a "live demo cursor" that opens the screen and shows what it's doing.
4. **AI question-paper generation** with teacher-like tone and difficulty control.
5. **Smart import engine** — upload any Excel, AI maps columns automatically, remembers mappings, detects duplicates.
6. **Companion buddy** — friendly in-app helper on each dashboard.

### G. Platform / engineering features
Multi-tenant (every record scoped by `schoolId`) · JWT auth with refresh-token rotation · passkeys (WebAuthn) support · role-based access + IDOR audit fixes · audit logs · rate limiting, Helmet, CORS · Redis · object storage (Cloudflare R2 / S3 API) and GridFS for files · PDF generation (pdfkit) · Excel import/export · cron jobs · Sentry error monitoring · chunk-load auto-reload after deploys · Android app (WebView shell + OTA updates) · public campus tour page · load testing (k6) and E2E tests (Playwright).

---

## PART 3 — Technical deep dive

### Tech stack
| Layer | Technology |
|---|---|
| Language | **TypeScript** everywhere |
| Repo | npm workspaces **monorepo**: `apps/web`, `apps/server`, `apps/mobile`, `packages/types`, `packages/ui`, `packages/utils` |
| Frontend | React 18, Vite, React Router, **TanStack React Query**, React Hook Form, Tailwind CSS |
| Backend | Node.js, **Express**, Mongoose, Zod validation, Winston logging |
| Database | **MongoDB Atlas** (+ GridFS for images) |
| Cache / misc | Redis (ioredis) |
| AI | **OpenAI API** (text + vision), with a provider abstraction layer |
| Files | Cloudflare R2 (S3-compatible SDK), Multer uploads |
| Auth | JWT access (15 min) + refresh (7 days), bcrypt, WebAuthn passkeys |
| Jobs | node-cron (reminders, escalations, scheduled tests) |
| Notifications | Firebase Cloud Messaging |
| Automation | n8n workflows via webhooks |
| Monitoring | Sentry, health routes, internal Ops Center |
| Testing | Vitest (unit/smoke), Playwright (E2E), k6 (load/chaos) |
| Deployment | Backend on **Render**, web front-end deployed on push to `main`, Android via Expo/EAS |

### Architecture (say it like this)
"It's a layered monolith, not microservices — right choice for a small team. Request flow is: **Route → auth middleware → controller → service → repository → Mongoose model**. Controllers stay thin; business logic lives in services; database access is in repositories. Every service receives an **AuthContext** (userId, schoolId, role) built from the verified JWT, so a service can never accidentally read another school's data. Shared TypeScript types live in `packages/types` so the frontend and backend agree on data shapes."

```
React (Vite)  ──HTTPS/JSON──▶  Express API  ──▶  Services  ──▶  Repositories ──▶ MongoDB Atlas
   React Query cache              │ auth, RBAC,                        │
                                  │ rate limit, Zod                    ├──▶ OpenAI (vision/text)
                                  │                                    ├──▶ R2 / GridFS (files)
                                  └── node-cron jobs                   ├──▶ Firebase push
                                                                       └──▶ n8n webhooks
```

### Key design decisions (and why)
- **Monorepo + shared types** → one change to a type is caught by the compiler on both sides.
- **MongoDB** → school data varies a lot (different report-card formats, flexible forms); document model fits; Atlas is easy to operate.
- **Multi-tenancy by `schoolId`** on every document instead of a DB per school → cheaper, simpler; enforced in the service layer via AuthContext.
- **JWT with `tokenVersion`** → logout increments a counter on the user, which invalidates all refresh tokens without needing a token blacklist.
- **React Query** → server-state caching, background refetch, fewer manual loading states.
- **AI behind a provider interface** → can swap OpenAI for another model; plus a global concurrency limiter and 429 back-off so many teachers uploading at once doesn't break.
- **Ask-then-confirm for the AI assistant** → AI never writes data without the user confirming; intents are default-deny per role (a teacher's assistant can't run principal actions).
- **Accessibility for 40–60 year-old staff** → large type scale, high contrast, simple flows, Hindi.

### Real problems I solved (great interview stories — use STAR format)
1. **Security audit (IDOR):** I audited the API and found 6 places where a user could access another class/school's records just by changing an ID (attendance, behaviour, report cards, communications, enquiries, teacher notes). Fixed by checking ownership in the service layer, not trusting IDs from the client.
2. **Timezone bug:** attendance printing showed the wrong day because dates were converted to UTC (India is UTC+5:30, so midnight local became the previous day). Fixed by handling dates as local date keys.
3. **Data drift between Teacher and Employee records:** two collections linked only by an `employeeId` string got out of sync → "Employee not found" in attendance. Built a unified Employees directory and a backfill script.
4. **AI rate limits:** many teachers uploading chapter photos at once hit OpenAI 429 errors. Added a global concurrency limiter + exponential back-off, and friendly teacher-facing errors.
5. **Stale deploys:** after a new deploy, users with an old tab got "failed to fetch dynamically imported module." Added an auto-reload-once handler on chunk-load failure.
6. **Chapter fragmentation:** the same chapter got split into 5 entries due to inconsistent AI names → required chapter name at extraction time + built a merge tool + fixed live data.
7. **Performance:** load-tested with k6, found and fixed slow endpoints (e.g., principal's academic-plan overview now loads in bulk instead of N+1 queries).

---

## PART 4 — Questions the interviewer may ask (with answers)

### General / project overview
1. **Tell me about your project.** → Use the 2-minute pitch.
2. **Why did you build this? What problem does it solve?** → Paper/Excel/WhatsApp chaos, no live visibility for principal, teachers overloaded with paperwork, staff not tech-savvy.
3. **Who are the users? Is it actually used?** → Principal, teachers, reception, accountant, operations, parents; live at a real school (FNIC) on fnicschool.com.
4. **What was your role? Did you work alone?** → Be honest about team size and what you personally owned.
5. **How long did it take?** → Give your real timeline; mention it was built in phases/modules.
6. **What makes it different from existing school ERPs?** → AI that removes real work (photo → question bank, voice marks, assistant), designed for older staff, Hindi, fast to set up via AI Excel import, one app for every role.
7. **What is the most complex feature?** → Pick one: Principal AI assistant (intent detection, conversation state, role policy, confirm-before-write) or the Question Bank (vision extraction, topic tree, image cropping).
8. **What are you most proud of?** → A feature used daily by real teachers + a bug you found and fixed.

### Architecture & design
9. **Explain the architecture.** → Layered monolith; route → middleware → controller → service → repository → model.
10. **Why monolith and not microservices?** → Small team, simpler deploy/debug, one database; modules are separated so pieces could be extracted later.
11. **Why a monorepo?** → Shared types/utils, one install, atomic changes across frontend and backend.
12. **How does multi-tenancy work?** → Every document has `schoolId`; AuthContext from JWT injects it; queries always filter by it; never trust schoolId from request body.
13. **How do you handle different roles?** → `role` on the user, role middleware on routes, ownership checks in services, role-specific dashboards and routes on the frontend.
14. **How would you scale this to 1,000 schools?** → Horizontal scaling of stateless API instances behind a load balancer, MongoDB indexes on `schoolId` + query fields, Redis caching, move AI/PDF jobs to a queue with workers, CDN for static files, sharding by `schoolId` if needed.
15. **How is the frontend organized?** → Feature folders, React Query for server state, lazy-loaded routes per role, shared UI package, Tailwind.

### Backend / Node.js
16. **Why Express?** → Mature, minimal, huge ecosystem, team familiarity.
17. **How do you validate input?** → Zod schemas on request bodies; types inferred from schemas.
18. **How do you handle errors?** → Central error-handler middleware, custom error classes with HTTP status, Winston logs, Sentry for production errors; never leak stack traces to clients.
19. **What is middleware?** → Function in the request pipeline (req, res, next) — e.g., auth, rate limit, CORS, Helmet, logging.
20. **How do scheduled jobs work?** → node-cron: attendance reminders, follow-up escalations, visitor-wait alerts, scheduled mock tests. Risk: with multiple instances a job could run twice → use a lock (Redis) or a single worker.
21. **How do you generate PDFs?** → pdfkit on the server for report cards, receipts, papers.
22. **How do you handle file uploads?** → Multer, then stored in Cloudflare R2 (S3 API) or MongoDB GridFS; validate type/size.

### Database / MongoDB
23. **Why MongoDB over SQL?** → Flexible schemas (report-card templates, forms vary by school), fast iteration, JSON end-to-end. Trade-off: fewer joins/constraints, so integrity checks are in code.
24. **What indexes did you create?** → Compound indexes like `{ schoolId, classId, date }` for attendance, unique index on `{ schoolId, admissionNo }`.
25. **SQL vs NoSQL?** → Relational: fixed schema, joins, strong ACID; document: flexible, embedded data, horizontal scaling.
26. **Embedding vs referencing?** → Embed data read together and bounded (e.g., timetable entries); reference large/shared data (students ↔ classes).
27. **What is an aggregation pipeline? Did you use it?** → Stages like `$match`, `$group`, `$lookup`; used for reports/summaries (attendance %, fee totals).
28. **How do you handle transactions?** → MongoDB multi-document transactions where needed (e.g., financial updates); otherwise atomic single-document updates.
29. **N+1 problem?** → Fetching a list and then querying once per item; fixed by bulk queries (`$in`) — I did this for the principal academic-plan overview.

### Authentication & security
30. **How does login work?** → bcrypt-hashed password check → issue short-lived access token (15 min) + refresh token (7 days) → frontend refreshes automatically on 401.
31. **Why two tokens?** → Short access token limits damage if stolen; refresh token avoids re-login.
32. **How does logout invalidate tokens?** → `tokenVersion` counter on the user; logout increments it; old refresh tokens no longer match.
33. **Where are tokens stored? Is that safe?** → Be honest: localStorage (simple, but vulnerable to XSS). Better: httpOnly secure cookies + CSRF protection — a known improvement.
34. **What is IDOR and how did you prevent it?** → Insecure Direct Object Reference; changing an ID in a URL to see someone else's data. Fixed by checking ownership + schoolId in every service.
35. **Other security measures?** → Helmet headers, CORS whitelist, rate limiting on login/AI, Zod validation, bcrypt, secrets in env vars, audit logs, production readiness audit.
36. **What is JWT made of?** → Header.Payload.Signature (base64url); signed, not encrypted — don't put secrets in the payload.
37. **Passkeys/WebAuthn?** → Public-key login using device biometrics; server stores public key only.

### AI questions
38. **How does photo → question extraction work?** → Teacher uploads photo → server sends image to OpenAI vision model with a structured prompt (grade, subject, question types) → model returns JSON → validated with schema → saved with chapter/topic tags; figures detected and cropped for picture questions.
39. **How do you make sure the AI output is correct?** → Strict JSON schema validation, required fields, teacher review before saving/printing, retries on malformed output, never auto-writing to important data without confirmation.
40. **How do you control AI cost?** → Process each chapter only once (dedupe guard), cache/reuse results, concurrency limits, smaller model where possible, tracked cost per command (I produced a per-command cost report for the assistant).
41. **What about hallucinations?** → Ground prompts in the provided content, low temperature, schema validation, human-in-the-loop confirm step.
42. **How does the Principal Assistant understand commands?** → Intent detection from natural language (Hindi/English) → maps to an allowed action for that role (default-deny) → asks follow-up questions if info is missing → shows a confirmation → then executes via normal APIs, so all security checks still apply.
43. **What if OpenAI is down or rate-limits?** → Back-off and retry, concurrency limiter, user-friendly error, and the rest of the app works without AI.
44. **Data privacy with AI?** → Send only what's needed; no unnecessary student personal data in prompts; API data isn't used for training by default.

### Frontend / React
45. **Why React Query?** → Caching, deduping, background refresh, invalidation after mutations — removes most manual state for server data.
46. **How do you handle forms?** → React Hook Form + validation.
47. **How did you optimize performance?** → Route-level code splitting (lazy loading), React Query caching, bulk APIs, memoization where needed.
48. **How did you design for older users?** → Large font scale, big touch targets, high contrast, fewer steps per task, Hindi labels, consistent design system.
49. **How does the mobile app work?** → Android WebView shell around the web app with over-the-air updates, so one codebase serves both.

### Testing, deployment, DevOps
50. **How did you test?** → Vitest smoke/unit tests, Playwright E2E, k6 load and chaos testing, plus manual verification in the browser against demo seed data.
51. **How do you deploy?** → Push to `main` → backend on Render, frontend auto-deploys; MongoDB Atlas; env-based config.
52. **How do you monitor production?** → Sentry for errors, health endpoints, my internal Ops Center dashboard.
53. **How do you avoid breaking real school data while testing?** → Separate demo school tenant with seed scripts and test logins; migration scripts are run deliberately.
54. **What would you improve in CI/CD?** → Block deploys when CI fails (currently pushes deploy even if CI is red), staging environment, more automated tests.

### Behavioural / reflection
55. **Biggest challenge?** → Pick a STAR story from Part 3 (IDOR audit or AI rate limits are strongest).
56. **A bug you're proud of fixing?** → Timezone (UTC) date-shift bug or the chunk-load reload.
57. **How did you gather requirements?** → Talked directly to principal/teachers/reception staff, wrote SRDs (e.g., 9-module reception SRD), built module by module, took feedback.
58. **What would you do differently?** → httpOnly cookies for tokens, stronger test coverage from day one, staging environment, unify Teacher/Employee data model earlier, job queue for heavy AI/PDF work.
59. **What's next for the project?** → More schools (multi-tenant ready), payment gateway for fees, WhatsApp notifications after Meta template approval, deeper analytics.
60. **Did you use AI tools to write the code?** → Answer honestly. Good framing: "Yes, I used AI coding assistants to move faster, but I made the architecture and product decisions, reviewed every change, debugged production issues, and I can explain any part of the system." Then prove it by explaining a module in detail.

### Quick concept questions they may tie to the project
- REST vs GraphQL · HTTP status codes (200, 201, 400, 401, 403, 404, 409, 429, 500) · 401 vs 403 (not logged in vs not allowed) · CORS · what `async/await` does / event loop in Node · `useEffect` and React re-renders · indexing · hashing vs encryption · what is a monorepo · what is rate limiting · what is a cron job · what is a webhook (n8n calls back our API).

---

## Cheat sheet (memorise)
- **One line:** AI-powered school operating system — one app for every role in a school.
- **Stack:** TypeScript · React + Vite + React Query + Tailwind · Node + Express · MongoDB Atlas · OpenAI · Redis · Cloudflare R2 · Firebase · Render.
- **Scale:** 50+ backend modules, 8+ user roles, live at a real school.
- **AI USPs:** photo → question bank, photo/voice marks, Principal voice assistant (Hindi/English), AI Excel import.
- **Security:** JWT + refresh rotation, RBAC, tenant isolation, IDOR audit, rate limiting, Helmet, Sentry.
- **Best stories:** IDOR audit · AI 429 limiter · UTC date bug · stale chunk reload · N+1 fix.
