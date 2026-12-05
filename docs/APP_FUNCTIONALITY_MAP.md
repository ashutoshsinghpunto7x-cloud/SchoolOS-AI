# SchoolOS-AI — Complete Dashboard Tree, Functionalities, Guardrails & AI Sync Map

```mermaid
flowchart TD
  APP["SchoolOS-AI Platform"] --> AUTH["Auth & Role Guardrails (ProtectedRoute + authorize())"]
  AUTH --> PRINCIPAL["Principal / Incharge (/principal)"]
  AUTH --> ADMIN["Admin (/administration)"]
  AUTH --> RECEPTION["Reception / Front Desk (/reception)"]
  AUTH --> ACCOUNTANT["Accountant (/accountant)"]
  AUTH --> TEACHER["Teacher (/teacher)"]
  AUTH --> PARENT["Parent (/parent)"]
  AUTH --> DRIVER["Driver (/driver)"]
  AUTH --> OPS["Ops Center (/ops)"]

  AI["Modular Micro-Agent Orchestrator"] --> PRINCIPAL
  AI --> RECEPTION
  AI --> ACCOUNTANT
  AI --> TEACHER
```

---

## 1. Dashboard & Feature Tree by Position (with Guardrails)

### A. Principal / Incharge Dashboard (`/principal`)
- **Guardrail:** `admin`, `principal`, `incharge` (`authorize()` + `isIntentAllowed()` + `listActions(role)`)
- **Features:**
  - **KPIs & Daily Briefing:** Student Attendance today, Pending Leave Requests, Monthly Enquiries, Uncovered Substitutions (`SubstitutionPlan`).
  - **All Staff Attendance Today (`/staff-attendance/summary`):** Live Teaching Staff + Non-Teaching Staff (**Cleaners, Peons, Drivers, Front Desk, Support**) breakdown + link to `/admin/attendance-qr`.
  - **Proactive AI Agent Alerts (`ProactiveAgentInsightsCard`):** Unpaid fees, absent students, pending leaves, due follow-ups.
  - **Approvals Queue:** Leave approvals (`/principal/leave-approvals`), Mock Test approvals, Fee Discount approvals, Student Change Requests.
  - **Teacher Feedback (`/principal/teacher-feedback`) & Insights (`/principal/insights`).**
  - **Emergency Half-Day Leave Card** & **WhatsApp & Calling Agent Hub (`/communication/agent-hub`)**.

### B. Admin Dashboard (`/administration`)
- **Guardrail:** `admin`
- **Features:**
  - Users & Roles (`/administration/users`, `/administration/roles`), Classes (`/administration/classes`), Employees & Payroll (`/admin/employees`, `/admin/payroll`), QR Attendance (`/admin/attendance-qr`), ID Cards (`/admin/id-cards`), Academic Plan (`/administration/academic-plan`), Timetable & Teacher Grid (`/timetable`, `/timetable/teacher-builder`), Automation Workflows (`/administration/automation`), Recovery Requests (`/administration/recovery-requests`), School Settings (`/settings`).

### C. Reception / Front Desk Dashboard (`/reception`)
- **Guardrail:** `admin`, `principal`, `reception` (no payroll/salary/admin-only settings; only front-office + parent comms)
- **Features:**
  - **Proactive AI Agent Alerts:** Automatically scans unpaid/overdue fees (`"N students have unpaid fees — shall I send a WhatsApp reminder or place a voice call?"`), today's absent students, and pending follow-ups with 1-click **Send WhatsApp** / **Place Voice Call** actions.
  - **1-Click Parent Broadcast & WhatsApp/Calling Agent Hub (`/communication/agent-hub`):** Send WhatsApp or AI Voice Calls to All Parents, Absent Today, or Specific Class/Section; view **Calling Agent Credit Limit & Remaining Minutes**, connected providers (`n8n`, `Meta WhatsApp`, `ElevenLabs`, `Vapi`, `Exotel`, `Retell`), and recent broadcast job history.
  - **Front Office Ops:** Visitor Log (`/reception/visitors`), New Admission (`/students/new`), Enquiries (`/enquiries`), Today's Follow-ups (`/reception/follow-ups`), Reception Tasks (`/reception/tasks`), Print Inbox (`/reception/print-inbox`), Candidates/Resumes (`/reception/candidates`), Attendance Export (`/reception/attendance`).

### D. Accountant Dashboard (`/accountant`)
- **Guardrail:** `admin`, `principal`, `accountant` (fee/expense/salary/vendor scope; no academic grading/attendance edit)
- **Features:**
  - Fee Collection & Receipts (`/fees`, `/accountant/pending-fees`), Defaulters List, Record Payment / Create Invoice, Expenses (`/accountant/expenses`), Salary & Payroll (`/accountant/salary`), Vendors, and **Accountant AI Assistant**.

### E. Teacher Dashboard (`/teacher`)
- **Guardrail:** `teacher` (strictly scoped to own classes/subjects; blocked from school-wide fee totals, payroll, or admin settings)
- **Features:**
  - Mark Class Attendance (`/attendance/take/:cls/:section`), Timetable, Syllabus Tracker & Academic Plan, Homework, Marks & Report Cards, Personality Survey, Apply Leave, Staff Chat (`/chat` with **Acknowledge** button on Principal messages), and Teacher Companion.

### F. Parent Dashboard (`/parent`), Driver (`/driver`), & Ops Center (`/ops`)
- **Parent (`/parent`):** Child attendance, fees & Pay Dues, marks & report cards, personality report, teacher feedback, notices.
- **Driver (`/driver`):** Active bus route, Start/End Route tracking, emergency stop.
- **Ops Center (`/ops`):** Multi-school health, infrastructure, feature flags, maintenance, security, audit logs, performance testing.

---

## 2. AI Micro-Agent & Cross-Feature Sync Architecture
- **Orchestrator (`apps/server/src/features/principal-assistant/`):**
  - `agent-registry.ts` + `agent-selector.ts`: Hybrid Vector (`text-embedding-3-small`) + Hinglish/English Lexical retrieval across 7 specialized micro-agents (`attendance`, `fees`, `admissions`, `timetable`, `people`, `comms`, `navigation`).
  - `proactive-insights.service.ts`: Continuously surfaces live DB findings (unpaid fees, absent students, due follow-ups, pending leaves) scoped by user role.
  - `principal-assistant.action.service.ts`: Exposes all 20 app-wide mutating actions filtered by `hasPermission(ctx.role, action.requiredPermission)` (`SEND_STAFF_MESSAGE`, `CALL_PARENTS_BROADCAST`, `SEND_WHATSAPP_BROADCAST`, `ASSIGN_RECEPTION_TASK`, `ASSIGN_SUBSTITUTE`, `SEND_FEE_REMINDER`, `REVIEW_LEAVE_REQUEST`, etc.).
