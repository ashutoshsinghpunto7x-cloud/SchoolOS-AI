# SchoolOS AI — Master Prompt for PPT Generation

Works with any AI that makes presentations (Claude, ChatGPT, Gemini, Copilot, Gamma, Beautiful.ai, Canva AI, Tome, etc.).

**How to use**
1. Fill the 7 `VARIABLES` near the top of Part A (or leave the defaults).
2. Copy everything between `===== START PROMPT =====` and `===== END PROMPT =====` and paste it into the AI.
3. If the tool accepts uploads, attach 6–10 real screenshots of the product. The prompt tells the AI where each one goes.
4. Part B has a short version, audience variants, and a list of things to double-check before you present.

---

## PART A — THE MASTER PROMPT

===== START PROMPT =====

# ROLE
You are a senior presentation designer and B2B SaaS storyteller. You build clear, confident, visually clean decks for non-technical decision makers. You write like a human, not like a brochure.

# TASK
Create a complete slide presentation about **SchoolOS AI**, a School Operating System. Use ONLY the facts in the FACT SHEET below. Follow the SLIDE BLUEPRINT, DESIGN SYSTEM, and HONESTY RULES exactly.

# VARIABLES (use these defaults if I left them blank)
- AUDIENCE: school owners, principals and trustees evaluating a new school platform
- GOAL: get them to agree to a live demo / pilot
- LENGTH: 16 slides (about 15 minutes). If I give another number, merge or split slides using the rules in the blueprint.
- PRESENTER: [Name, role]
- PILOT / REFERENCE SCHOOL: [optional — leave out of the deck if blank]
- CONTACT / CALL TO ACTION: [email, phone, website]
- LANGUAGE & TONE: English, warm, confident, plain words. No jargon unless the audience is technical.

# FACT SHEET (single source of truth)

## 1. Identity
- SchoolOS AI is an AI-assisted, automation-first **School Operating System**: one platform where every person in a school completes their daily work faster, with fewer errors and a full audit trail.
- It is NOT a traditional school ERP that stores records and prints reports. It is NOT an LMS. It does not have vanity dashboards or decorative analytics.
- Core question it answers: not "What data do we have?" but **"What does this person need to do right now, and how do we make it effortless?"**
- One-line positioning: *The operating layer between school staff and the outcomes they own: admissions, attendance, academics, communication and daily operations.*

## 2. The problem it solves (before SchoolOS AI)
- Information scattered across WhatsApp groups, spreadsheets, paper registers and email.
- Follow-ups tracked in notebooks; enquiries and parents fall through the cracks.
- Attendance and marks taken on paper, then re-typed later.
- Messages written from scratch each time, with no record of who contacted whom, when, and the outcome.
- Teachers lose hours on question papers, worksheets, lesson plans and report cards.
- No single view for the principal; no audit trail for staff actions.

## 3. Product philosophy (use on the "what makes us different" slide)
- Every screen is a workspace; every card is an action; every button triggers a real workflow.
- No fake dashboards, no dummy buttons, no placeholder widgets, no vanity metrics. A metric must have an owner, link to its records and offer an action.
- Automation reclaims staff time (for example, a visitor waiting too long creates a task automatically).
- **AI assists; it never replaces.** AI drafts, extracts and suggests; a human reviews and approves. Non-negotiable.
- Users never see the infrastructure. They see business language such as "Send Follow-up", not "webhook".
- Built for real conditions: a receptionist processing 20 enquiries on a busy morning; a teacher marking 35 students while standing in class.

## 4. Who it serves: role-based workspaces
Each role lands in its own workspace after login. Permissions are enforced at the API level, not only in the UI.
| Role | What they do in SchoolOS AI |
|---|---|
| Principal | School-wide oversight, approvals (e.g. hiring), read-only planner view, school timetable master grid, AI Principal Assistant |
| Reception / Front Office | Visitors, enquiries, follow-ups, admission forms, tasks, CV collection, interviews, reports, attendance register printing |
| Teacher | Attendance, marks, planner, syllabus tracker, question bank, worksheets, question papers, behavior notes, leave |
| Accountant | Salary (incl. LWP and security money), expenses, vendors, fees |
| Operations Manager | Procurement (purchase requests to purchase orders), inventory, facility requests |
| Parent | Child's academics, attendance and fee status (view-only) |
| Platform Ops (internal) | Ops Center: multi-school operations console, content upload on behalf of schools |
Multi-school (multi-tenant) architecture: each school's data is isolated.

## 5. Capability areas (status tags: BUILT = working in the product; BUILT-NEEDS-SETUP = built, needs an external account/approval to go fully live; ROADMAP = planned)

**A. Reception & Front Office suite (9 modules, all BUILT)**
1. Visitor Management: status flow, photo and ID capture, visitor pass, appointments. [BUILT-NEEDS-SETUP for cloud file storage credentials]
2. Enquiry & admission pipeline: stage-based, source tracking.
3. Follow-Up Management: auto-synced follow-up dates, hourly missed/escalation checks.
4. Admission Form Tracking: verifying a form auto-advances the enquiry to "admission approved".
5. CV / Resume Collection.
6. Recruitment & Interview Tracking.
7. Principal Approval of hires (full hire pipeline).
8. Reception Task Management with real automations.
9. Front Office Reports.

**B. Teaching & Academics (BUILT)**
- Attendance: one-screen marking (present/absent/late); past dates become view-only for teachers; principal-configurable same-day edit cutoff.
- Marks entry, including an AI photo/voice-to-fill pilot.
- Term Report Cards: two-term, CBSE-style, best-of-two unit tests, templates per class, printable.
- Teacher Planner: pick chapters + duration to plan; read-only Principal Planner view; Academic Plan with Week and Month views including holidays.
- Syllabus Tracker; Timetable plus a paper-format whole-school master grid.
- Behavior records; Leave requests; Student change requests.

**C. AI Content Engine (BUILT)**
- Question Bank: teachers photograph textbook pages and the AI extracts questions in one step.
- Content Intelligence: topic and sub-topic tree, process-once guard so a chapter is not re-extracted, 26 question types.
- Question generation in a teacher's voice: grade-appropriate, non-AI-sounding, language-complexity control, answer-key toggle.
- Image-aware questions: figures detected in the textbook and rendered in papers and worksheets.
- Question Papers (marks per difficulty level), Worksheet Generator.
- Mock Test Engine: authored MCQ tests, principal approval, scheduled delivery, anonymous or ranked modes. [WhatsApp sending is BUILT-NEEDS-SETUP, pending Meta template approval]
- AI safeguards: global concurrency limiter, rate-limit backoff, teacher-friendly error messages.

**D. Data onboarding (BUILT)**
- Universal Import Engine: automatic header detection, duplicate handling UX, AI column mapping, remembered mapping templates, Roman-vs-digit class name normalization. Migrates a school's existing spreadsheets quickly.

**E. Finance & Operations (BUILT)**
- Accountant workspace: salary, expenses, vendors, fees.
- Operations & Administration: procurement (purchase requests to orders), inventory.
- Transport, employees directory (unified teacher + staff view), staff attendance, payroll.
- Online fee payment: ROADMAP (parents currently get view-only fee status).

**F. Parent experience (BUILT)**
- Parent dashboard: Academics, Attendance, Fees, More. View-only fees.

**G. Communication & Automation (BUILT / BUILT-NEEDS-SETUP)**
- Communication Engine: templates with variables, history per parent/student, delivery status, audit.
- Automation library of 8 ready workflows routed through an automation platform, invisible to end users. [WhatsApp Business delivery is BUILT-NEEDS-SETUP]
- Internal messages, notifications, reminders.

**H. Governance (BUILT)**
- Audit log of staff actions; role and module access control; feature flags; Ops Center for platform operators.

**I. Vision items (ROADMAP only, do not present as shipped)**
- AI voice calling to parents; online fee payment gateway; predictive analytics (admission conversion, attendance risk); email channel; student app.

## 6. Architecture and technology (for the "How it's built" slide; keep it simple unless AUDIENCE is technical)
- Web app: React + TypeScript single-page app, Tailwind CSS, responsive for tablets and phones, dark-mode capable.
- API: Node.js + Express + TypeScript, MongoDB, Redis.
- AI: OpenAI models for extraction, generation and mapping.
- Files: S3-compatible object storage (Cloudflare R2). Automation: n8n. Messaging: WhatsApp Business API. Push/auth support: Firebase. PDF generation built in.
- Monorepo with shared type packages so front end and back end never drift apart.
- Cloud deployed (API on Render, MongoDB Atlas). A mobile app exists but the web platform is the active product.

## 7. Security, quality and reliability (BUILT)
- Role-based access enforced on the server; JWT with token rotation; passkey (WebAuthn) support; rate limiting and secure HTTP headers.
- Tenant isolation between schools; complete audit trail.
- A full production-readiness audit and an authorization / IDOR audit were run and their critical findings fixed.
- A load and chaos testing framework (k6) was built and executed.
- Design targets (state them as TARGETS, never as achieved results): attendance for a class in under 60 seconds; campaign configured in under 3 minutes; 99.5% uptime; 100% of actions in the audit log.

## 8. Design language of the product (the deck should echo it)
- Apple-inspired simplicity, premium SaaS feel (think Notion / Linear / Stripe), glass-like translucent surfaces.
- Built for staff aged 40–60: large type (16px minimum body), 48px minimum buttons, high contrast, no emojis, never colour alone.
- Brand: purple `#7C3AED` (dark `#4C1D95`, light `#A855F7`) with pink `#DB2777`; hero gradient `linear-gradient(160deg,#4C1D95 0%,#7C3AED 45%,#DB2777 100%)`.

# SLIDE BLUEPRINT (default 16 slides)
For each slide: ONE idea, a headline that states the takeaway (not a topic label), at most 6 bullets of 12 words or fewer, and speaker notes of 40–80 words.
1. **Title**: "SchoolOS AI: the operating system for your school". Subtitle = positioning line. Gradient background.
2. **The problem**: a day in a school today (scattered tools, lost follow-ups, paper). 3–4 pain points.
3. **The idea**: what SchoolOS AI is, and the central question it asks. Include "not an ERP, not an LMS".
4. **Principles**: no fake dashboards, AI assists never replaces, automation first, invisible infrastructure.
5. **Who it serves**: the role table as a clean visual (icon + role + one outcome each).
6. **A day in the life**: timeline: Reception 8:30 (enquiries, visitors), Teacher 9:00 (attendance in one tap), Principal 11:00 (approvals), Accountant, Parent evening (checks attendance and fees).
7. **Front Office suite**: the 9 modules as a connected flow from visitor to enquiry to follow-up to admission form to enrolled; hiring flow as a second lane.
8. **Teacher workspace**: attendance, marks, planner, syllabus tracker, report cards.
9. **AI Content Engine**: photo to questions to paper/worksheet; the topic tree; teacher-voice questions. Show a before/after flow.
10. **Principal & leadership**: oversight, approvals, planner view, master timetable grid, Principal Assistant.
11. **Finance & operations**: accountant and operations manager workspaces.
12. **Parents**: the parent dashboard; what parents see.
13. **Communication & automation**: templates, history, automations that run on their own; AI always has a human in the loop.
14. **Onboarding in days, not months**: Universal Import Engine; the steps from spreadsheet to live school.
15. **Trust: security, reliability, audit**: Section 7 facts; targets labelled as targets.
16. **Status & roadmap + Call to action**: three columns Built / Needs setup / Roadmap, then the CONTACT. (If LENGTH is 17+, split the roadmap and the call to action into two slides.)

Merge rules for shorter decks: combine 4 into 3; 11 and 12 into 10; 14 into 15; keep 1, 2, 5, 7, 8, 9 and the last slide always.
Add-ons for longer decks: an "Architecture" slide (Section 6), a "Design language" slide (Section 8), a "Pilot results" slide only if I supply real data.

# DESIGN SYSTEM FOR THE DECK
- Format 16:9. Title and closing slides use the brand gradient with white text. Content slides: white or very light grey background, dark text, generous whitespace.
- Colours: primary purple `#7C3AED`, deep purple `#4C1D95`, accent pink `#DB2777`, neutrals from white to charcoal. Use pink sparingly, only for emphasis. Contrast at least 4.5:1. Never rely on colour alone.
- Type: one clean sans-serif family (Inter, or the closest available). Headline 32–40 pt bold; body at least 18 pt; nothing below 14 pt.
- Layout: one idea per slide; max 6 bullets; align to a grid; consistent margins; prefer diagrams, flows and icon rows over paragraphs.
- Icons: simple line icons in one consistent style. No emojis, no clip art, no stock photos of children.
- Product visuals: where a screenshot belongs, use one of the screenshots I attached. If none, draw a clean framed placeholder labelled `[SCREENSHOT: <screen name and what it shows>]`. Never invent a fake UI with fake data.
- Charts: only if real numbers are supplied. Otherwise use flow diagrams and icon grids.
- Motion: subtle (fade or slide). No spinning or bouncing transitions.
- Add a small footer: "SchoolOS AI" and slide number.

# HONESTY RULES (strict)
1. Use only the FACT SHEET. If a fact is missing, write `[PLACEHOLDER: what is needed]`. Never guess.
2. Do NOT invent numbers: no school counts, user counts, percentages, hours saved, revenue, testimonials, awards or customer logos.
3. Targets are targets. Write "designed for", "target", "aims to". Do not claim achieved results.
4. Respect the status tags. ROADMAP items appear only on the roadmap slide. BUILT-NEEDS-SETUP items are described as built, with a footnote that going live needs an external account or approval.
5. Never mention competitors by name unless I ask.
6. Do not name any real school, person or customer unless I filled in PILOT / REFERENCE SCHOOL.
7. Never show internal secrets, API keys, URLs, database names or credentials.

# OUTPUT FORMAT
Pick the first option your tool supports:
1. **You can create a file** (.pptx, Google Slides, Canva design, or code such as python-pptx / PptxGenJS): build the deck directly and give me the file or link.
2. **Text only**: output in this exact structure for every slide, so I can paste it into any tool:
   ```
   SLIDE <n> of <total> — <layout name>
   Headline: <text>
   On-slide content: <bullets / table / diagram description>
   Visual: <icon, diagram or [SCREENSHOT: ...] placeholder, with exact placement>
   Colours/Background: <tokens from the design system>
   Speaker notes: <40–80 words>
   ```
3. After the last slide, add: (a) an asset list (screenshots and logo I should supply); (b) every `[PLACEHOLDER]` you used; (c) three tips for presenting this deck to the stated AUDIENCE.

# PROCESS
1. Do not ask me questions if defaults cover them. State any assumptions in one short line, then proceed.
2. First output a numbered outline (slide number + headline only). Then produce all slides in one go.
3. Run this checklist silently before finishing: one idea per slide; no bullet over 12 words; no invented numbers; ROADMAP items only on the roadmap slide; every slide has a takeaway headline and speaker notes; colours and fonts consistent; the call to action is clear.

===== END PROMPT =====

---

## PART B — EXTRAS

### B1. Short version (for tools with a small prompt limit, like Gamma or Canva AI)
> Create a 16-slide, 16:9 presentation titled "SchoolOS AI: the operating system for your school" for school owners and principals, ending in a request for a live demo. SchoolOS AI is an AI-assisted, automation-first School Operating System (not an ERP, not an LMS) with role-based workspaces: Principal, Reception/Front Office (visitors, enquiries, follow-ups, admission forms, CVs, interviews, tasks, reports), Teacher (one-tap attendance, marks, planner, syllabus tracker, term report cards), AI Content Engine (photograph textbook pages to get a question bank, then question papers, worksheets and mock tests), Accountant (salary, expenses, fees), Operations (procurement, inventory), Parent (academics, attendance, view-only fees). Also: WhatsApp-style communication engine with templates and audit log, automations, Universal Import Engine for spreadsheet onboarding, multi-school isolation, role-based security, audit trail. Principles: no fake dashboards, AI assists but never replaces humans, infrastructure invisible to users. Roadmap only (not shipped): AI voice calls, online fee payment, predictive analytics. Style: Apple-like minimal, brand purple #7C3AED / #4C1D95 with pink #DB2777 accent, gradient title and closing slides, Inter font, body at least 18 pt, max 6 short bullets per slide, line icons, no emojis, `[SCREENSHOT: ...]` placeholders where product images go. Do not invent any numbers, customers or testimonials; use [PLACEHOLDER] for unknowns. Include speaker notes.

### B2. Audience variants (change only the VARIABLES block)
| Deck type | AUDIENCE | GOAL | Emphasis change |
|---|---|---|---|
| School-owner sales deck (default) | Owners, principals, trustees | Book a demo / pilot | Slides 2, 6, 7, 9; keep tech to one slide |
| Investor deck | Investors | Secure a meeting / funding | Add: market size `[PLACEHOLDER]`, business model, multi-tenant scale, moat (AI content engine + workflow depth), traction `[PLACEHOLDER]`, team |
| Technical / partner deck | CTOs, IT heads, integration partners | Technical sign-off | Add Architecture and Security slides in full detail (Sections 6 and 7); trim the day-in-the-life slide |
| Staff training deck | Teachers and front-office staff | Adoption | One slide per workflow; screenshots with numbered steps; drop Sections 6, 7 and the roadmap |

### B3. Check before you present (I could not verify these from the code alone)
- **Status tags**: confirm each BUILT item is live on the school's production tenant. The tags came from the codebase and build notes, not from a production check.
- **WhatsApp**: the mock-test send path was waiting on Meta template approval at last record. Confirm before saying "WhatsApp delivery".
- **File uploads** (visitor photos, ID, CVs): the cloud storage integration is built but needs the storage account credentials to work in production.
- **AI voice calling** appears in the Product Bible as a vision; it is listed as ROADMAP above. Move it only if it has actually shipped.
- **Product Bible vs. reality**: the Bible (v1.0) scoped the MVP to Admin, Reception and Teacher. The product has since grown past that (fees, transport, parent dashboard, exams/report cards, visitor management, multi-tenant). The prompt reflects the current build.
- **Real numbers**: if you have real pilot results (schools, users, hours saved), add them to the FACT SHEET in a new section "9. Traction" before sending. The AI will then use them and nothing else.
- **Screenshots**: capture from a demo tenant, not real student data. `npm run seed:demo-workspace -w apps/server` creates a safe demo workspace.
