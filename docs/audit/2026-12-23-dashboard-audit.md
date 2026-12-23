# SchoolOS audit: principal dashboard first, then the other dashboards

Date: 23 Dec 2026 · Branch: `feat/assistant-zero-token-routing` (nothing committed)

Each finding was traced through the web screen, the API, the server service and the database model. "Confirmed" means it was read in the code or reproduced by a script or test. "Likely" means the code points to it but it hasn't been run against real data, because no database is connected yet.

---

## 0. What was built in this round

### 0.1 Assistant: no AI for plain lookups (Tier 0 / Tier 1)

| | Before | Now |
|---|---|---|
| Common questions answered with **zero** AI calls | 25% (59 of 240) | **239 of 240** in the main set, 222 of 226 in the stress set, 91 of 91 in a new holdout set; **0 wrong** |
| AI calls for "How many students are present today?" | 3 calls, ~4,279 tokens | 0 |
| A question the router can't settle | ~5,350-token menu (36 screens, 20 actions, 64 questions) plus an embedding call | One call over a shortlist of 12 or fewer options, `maxTokens` 40, no embedding |
| Writing the reply | A model call every time (~1,000-token prompt plus pretty-printed JSON) | Written by code, in English and Hindi, for all 64 questions. A model writes it only when asked *why / explain / suggest*, and then gets compact JSON with `maxTokens` 350. |
| Out-of-scope / general questions | gpt-4o | Fixed reply, or gpt-4o-mini with `maxTokens` 350 |

- On the holdout set, written after the router was built, the first honest run answered 87 of 91 locally with 3 wrong (3.4%). Those cases were then fixed.
- Tests: the full server suite passes (571). New tests cover:
  - every reply template in English and Hindi (no "undefined", "NaN" or "[object Object]");
  - a pipeline test showing zero model calls for 14 common English, Hinglish and Hindi questions;
  - one compact call for a reasoning question;
  - a small shortlist for an unclear one;
  - correct answers with the model switched off.
- **Still to do once you give me a key and a database:** run `eval/routing-eval.ts` live, then check real token costs.

### 0.2 Location-based staff attendance (principal included)

A geofence check-in was already in `main` (cc13b5c). It worked, but it never asked anyone and it could be bypassed. Changes:

| Problem | Fix |
|---|---|
| The browser's location prompt fired the moment the app opened, with no explanation; one "Block" and the feature died silently. | A card now explains why and asks ("Turn on location" / "Not now"). If location is blocked, it says how to allow it or to use the gate QR instead. Either card can be dismissed for the day. (`GeoAutoCheckIn.tsx`) |
| Teachers' **Check In** button checked them in with no location, from anywhere, which defeated the geofence. | While the geofence is on, the button sends the phone's position and the server accepts it only on campus. It also records the location on **Check Out**. (`staff-attendance.service.ts` `selfPunch`) |
| A rough fix (±150 m) taken 140 m out counted as "inside", though the phone could be ~290 m away. | A new rule, shared by server and app: at least half the uncertainty circle must fit inside the radius (`isInsideFence`). |

- New server tests: 7 (rule edges; button with the fence on or off, from home, from campus).
- **Not yet clicked through in a browser**, because that needs a signed-in staff account and a database.
- The geofence is still **off** until someone stands at the school gate, taps "Use my current location" in Settings and switches it on.
- The principal must have an **Employee** record, or there is nothing to check in to and the card stays hidden.

---

## 1. Principal dashboard, element by element

### 1.1 Top icon deck (18 icons, drag to reorder)

| Icon | Goes to | Status |
|---|---|---|
| Attendance, Leave (badge = pending leave count), Staff QR, Messages, Calendar, Timetable, Teachers, Enquiries, Exams, Marks, News, Transport, Academic Plan, Hiring, Insights, Parent Feedback, AI Hub | Real pages | All 18 links resolve. A script checked every link in the app against the route table. |
| Half Day | Opens the emergency half-day dialog in place | Works. Calls `POST /attendance/half-day`; the server limits reception to today only. |
| Order | Saved per user, on this device only | Minor: the phone and laptop orders differ. |
| **Missing** | — | No **Report Cards** or **Fees** icon. The Marks tooltip says "marks entry and report cards", but it opens the marks hub. |

### 1.2 Phone layout

| Element | Data source | Finding |
|---|---|---|
| "Attendance today" card | `/principal/dashboard` → `attendance.today` | "412 present · 31 absent" counts only `present`; late and half-day students disappear from both numbers, while the % includes them. **The laptop shows a different %** (see 1.4). |
| "Leave requests" card | `/leave-requests/pending` | OK |
| "New enquiries this month" | dashboard `admissions` | OK |
| "Alerts" | dashboard `alerts` | OK. Uses the fee summary, see 3.1. |
| "To do today" | Live items + own tasks | Own tasks sync through the server. **Ticks on live items are device-only.** Admission follow-ups open `/enquiries`, not the follow-up list (`/reception/follow-ups`). Multi-day events (an exam week) are skipped after their first day. |
| Staff presence | `/attendance-qr/presence`, every **15 s, even in a hidden tab** | ~240 calls an hour from one idle laptop |
| Substitutes needed | `/timetable/needs-substitute`, every 15 s | OK |
| "Lowest attendance today" | Analytics, cached 5 min, **never refreshes** | Goes stale while the % card above it updates every 30 s |
| "Waiting for you" (4 rows) | Leave, tests, discounts, record edits | Links OK |

### 1.3 Laptop layout

| Element | Finding |
|---|---|
| Teacher faces, "Teachers / All staff" toggle, search, "+N more", person popup → "Staff attendance →" | Works. Leave shows grey, not red. |
| "Find cover" button | Opens `/timetable/substitutes`. OK. |
| Calendar card | OK |
| Class tiles plus popup | Unmarked classes show orange. **On Sundays and holidays every class shows "not marked"**: the 9 AM job skips holidays, but this card and its button don't. The popup's "absent" is roster − present, so students on approved leave count as absent. |
| **"Remind all N"** button | Sends an in-app urgent chat that pops up until the teacher acknowledges it. It has a 10-minute cooldown and opens the class register directly. Problems: (a) it shows a **WhatsApp logo**, but no WhatsApp is sent; (b) it **works on holidays**; (c) a teacher whose Teacher record has no email, or a different email from their login, is reported as "no class teacher"; (d) the cooldown is per teacher, not per class, so reminding one class blocks reminding that teacher's other class for 10 minutes. |
| "Message parents" card (WhatsApp / call) | Uses the bulk endpoints and has a confirm step. OK. |
| To-do card | Same as phone |

### 1.4 The same number differs by screen

| Figure | Phone | Laptop | Assistant |
|---|---|---|---|
| Attendance % today | (present + late + half) ÷ **records saved** (approved leave counts against the %) | (present + late + half) ÷ **roster** of marked classes | records-based, same as phone |
| Overdue fees | stored status = `overdue` (stale, see 3.1) | — | stored status |
| Overdue fees (accountant home) | `dueDate < today` (correct) | | |

**Fix:** one server function per figure, `attendanceToday()` and `overdueFees()`, used by every screen and by the assistant.

### 1.5 Load and waste

- `/principal/dashboard` runs **8 aggregations every 30 s** (students, teachers, attendance today plus 7 days, whole-school fee summary across **all years**, admissions, timetable, events). The page uses only `attendance.today`, `admissions` and `alerts`.
- Counting every widget, the principal home makes ~7 polling requests. Across the app there are ~40 polling queries and no push.
- **Fix:**
  - trim the endpoint to what's shown;
  - stop polling hidden tabs;
  - move "attendance marked", "leave requested" and "chat" to server push (SSE), so screens update instantly and idle tabs cost nothing.
- **About 1,900 lines of principal components are never rendered:** StaffManagementCard (629), SchoolHealthCard, DailyBriefingCard, PriorityCenter, AiHeroSection, LiveActivityCard, RemindersStrip, AdmissionAssistantCard, AttendanceInsightsCard, DashboardQuickActions, DiscountApprovalsWidget, KPICard. The AI endpoint `/principal/briefing-summary` is used only by the dead DailyBriefingCard.

---

## 2. Attendance (deep dive)

What works well:
- teachers can mark only **today**, before the principal's cutoff, and only their own class or a class they're covering;
- every write is audited;
- the 9 AM reminder skips Sundays and holidays.

| # | Finding | Impact | Fix |
|---|---|---|---|
| A1 | The parent "absent" WhatsApp is sent **once per class per day** (a second run is refused). | A teacher saves at 8:05 and corrects at 8:20. Newly absent children's parents get nothing, and a child wrongly marked absent keeps the wrong alert. | Send per **student**, not per class. Remember which students' parents were told, and after any save send the new absentees plus a short "sorry, marked present" to corrected ones. |
| A2 | Single edits (`PATCH /attendance/:id`, `markSingle`, half-day) never notify parents. | Corrections by the principal are silent. | Same per-student sender as A1, called from every write path. |
| A3 | Class tiles and **Remind all** ignore holidays and Sundays. | Teachers get pinged on a holiday. | Reuse `isNonSchoolDay()` in `getClassOverview` (return `nonSchoolDay: true`) and in `remindUnmarkedAttendance`; the card says "Holiday today". |
| A4 | Teacher ↔ login is matched **by email** everywhere (marking permission, reminders, presence). | A teacher without an email can't mark attendance or be reminded. | Store `userId` on Teacher and Employee when the login is created (the field exists on Employee); fall back to email only for old records. |
| A5 | Phone and laptop % differ (1.4). | The principal sees two numbers. | One shared function |
| A6 | "Working days" on report cards = the number of records for that student, not the school's working days. | A child marked on 180 of 200 days shows "180 working days, 100%" if never marked absent. | Working days = days the class was marked; unmarked days for that child are flagged. |

---

## 3. Report cards (deep dive)

There are **two systems**: per-exam cards (`/teacher/report-cards`) and term cards (`/term-report-cards`). **Parents only ever see term cards.**

| # | Finding | Impact | Fix |
|---|---|---|---|
| R1 | Per-exam cards: **Publish** shows only for admin or principal, but the page sits inside the **teacher-only** section. | **No one can publish a per-exam card.** The assistant's FAQ still sends teachers there. | Remove the per-exam system (term cards replace it), or open its routes to the principal. Recommended: remove it, to end the confusion. |
| R2 | Term cards are generated **one student at a time** ("Pick a student to generate"). There is no "generate class" or "publish class". | 40 students means 160+ clicks per class. | Add `POST /term-report-cards/generate-class` and `publish-class`, plus a roster bar: "Generate all · 3 have warnings · Publish 37 clean cards". |
| R3 | Each generate recomputes **the whole class's** marks for rank. | One class ≈ 40 × 240 ≈ **9,600 queries**; slow and expensive. | Class generate loads the class's marks once (`findByClassExam` already exists), then computes every card in memory. |
| R4 | Ranks are frozen at generation; regenerating or correcting one card never updates classmates. Class stats ignore hand corrections. | Two students can show the same rank, or rank order can contradict marks. | Generate and rank per class (R2/R3); the rank comes from the stored cards. |
| R5 | Cards read **all marks, including draft or unapproved**; the parent results page shows only **published** marks. | The report card and the results page can disagree. | Use only `approved/published/locked` marks, or warn: "Science main exam is still a draft". |
| R6 | Changing marks sets `isStale`, but **the term card screens never show it**. | A card built from old marks gets published without anyone knowing. | Badge "Marks changed since this card was made — Regenerate" on the roster and preview; block publishing a stale card. |
| R7 | Publish doesn't check warnings or staleness; there's no unpublish; editing or regenerating after publish **silently changes what parents see**. | No control after publishing | Publish needs zero warnings, or an explicit "publish anyway (reason)". A published card is locked; changes need "Reopen" (audited), and parents see "updated on …". |
| R8 | **Parents are not told** when a card is published. | Low reach | One notification per parent on publish (in-app, plus WhatsApp template when approved). |
| R9 | Promotion = grand average ≥ **33%, hard-coded**; no per-subject pass rule. | A child failing two subjects can be "Promoted". | Put the pass mark and the per-subject rule in the template (CBSE: 33% in each subject). |
| R10 | The principal home has no Report Cards entry. | Hard to find | Add the icon; show "Report cards: 3 of 12 classes generated, 1 published" on the dashboard in result season. |

---

## 4. Fees (deep dive)

The principal has **read-only** fee access (the accountant collects), which is the right split. Online parent payment is solid: signature checked, amount matched, settled through the normal payment path, so receipts and WhatsApp stay in sync.

| # | Finding | Impact | Fix |
|---|---|---|---|
| F1 | **Approving a discount writes it onto every unpaid record of every fee type**, though it's a monthly *tuition* discount (future months apply it to tuition only). | A ₹500/month concession also takes ₹500 off the annual, exam and transport fees. If the balance reaches 0, the record is marked **"paid" with no payment.** | Re-discount only `feeHead: 'tuition'` records; a discount that clears the balance sets `waived`, not `paid`; run the update in a transaction. |
| F2 | On `/fees` the principal sees **Assign Fee**, **Record** (every row), **Record payment** and **Edit notes**; the server refuses all of them for the principal. | Fills a form, then gets an error | Hide write actions unless the role can write (`admin/accountant/reception`). |
| F3 | Every fee row has two permanently disabled buttons ("Calling isn't set up yet", "Email reminders aren't set up yet"), although **WhatsApp fee reminders exist** (`POST /communication/fees/send`, principal allowed). | Clutter; the useful action is missing | Replace them with "Remind on WhatsApp" for the row and "Remind all overdue" for the filtered list. |
| F4 | The principal dashboard's fee summary skips the hourly overdue sweep and covers **all academic years**. | Overdue counts are stale; totals mix years. | Use the fee service (runs the sweep) with the current academic year. |
| F5 | **No fee figure on the principal home at all.** | The principal can't see collection health. | Add a fee card: "This month ₹9.1 L collected (+₹72k vs Nov) · ₹12.8 L outstanding · 64 overdue · lowest 10-B". The data already exists (the assistant uses it). |
| F6 | No Razorpay webhook. | A parent who pays and closes the app stays "unpaid" until they open it again. | Add a `payment.captured` webhook that calls the existing `settle()`. |

---

## 5. Other principal screens

| Screen / button | Finding |
|---|---|
| Leave approvals: Approve / Reject | Works. Approval notifies the teacher and feeds both the substitute planner and the presence board. The approve call has no status condition, so two quick approvals can both succeed. Minor: add `status: 'pending'` to the update filter. |
| Discount approvals: Approve / Reject | Logic bug F1. **Approve** is one tap with no confirm, for money. Add a confirm that shows the amount and which fees change. |
| Event page: **Delete** | Shown to the principal, but the server allows only admin to delete; the principal gets an error. Allow the principal on the server (they can create and edit), or hide the button. |
| Student profile: **Edit Student** | Shown to every role; the server lets only admin, reception and accountant save. A principal or teacher fills the form, then gets refused. Hide it for those roles, or route their edit to the existing change-request flow. |
| Settings: school location | The panel hard-codes the FNIC label and map search, which is fine while FNIC is the only school; it must come from settings before a second school joins. |

---

## 6. Other dashboards

| Dashboard | Findings |
|---|---|
| **Teacher** | **Dead link:** "Mark attendance for today" (home quest), the assistant's "open attendance" and the help page all go to `/teacher/attendance`, which doesn't exist, so teachers see Not Found. The same applies to `/teacher/behavior`. Point them to the teacher's own class register, or `/teacher/classes` when they have several. The Check In button now uses location (0.2). Per-exam report cards: see R1. |
| **Accountant** | Overdue uses the due date (correct) and so disagrees with the principal's number (F4). Strong home; the fixes are F1 and F3. |
| **Parent** | Real data (the routes file comment saying "mock-data-backed" is out of date). Sees published marks but unpublished-mark report cards (R5). No "report card published" alert (R8). Payment recovery (F6). |
| **Reception** | Polls visitors every 15 s and tasks every 30 s; reuses the principal dashboard query only for admins. OK. |
| **Admin** | All 18 links resolve. OK. |
| **Driver / Operations / Coordinator** | Small and wired to real APIs; nothing broken found in this pass. |
| **App-wide** | ~40 polling queries, no push (1.5); teacher ↔ login linked by email (A4); ~1,900 dead lines on the principal side. |

---

## 7. Fix order (recommended)

**P0: wrong data or money**
1. F1 discount writes onto every fee type and marks records "paid".
2. A1/A2 parent absence alerts per student, sent on corrections too.
3. R1 + R6 + R7 report-card publishing: decide on one system, show staleness, lock after publish.
4. Teacher dead link `/teacher/attendance`.

**P1: daily friction**
5. R2/R3/R4 class-wide generate and publish (also fixes ranks and the 9,600-query load).
6. F2 + Edit Student + Event Delete: hide actions the role can't do.
7. A3 holidays on class tiles and Remind all; drop the WhatsApp logo on Remind all.
8. 1.4 one number per figure (attendance %, overdue).
9. F5 fee card on the principal home; Report Cards icon.

**P2: cost and polish**
10. Trim `/principal/dashboard`; stop hidden-tab polling; SSE push.
11. Delete the dead components and the dead `/principal/briefing-summary` AI endpoint.
12. A4 link teacher ↔ login by id.
13. F6 Razorpay webhook; F3 WhatsApp reminder buttons.
14. R5, R8, R9 report-card correctness details.

Each item is small to medium (½–2 days). P0 is roughly 3–4 days of work.

---

## 8. Status after the fix round (23 Dec 2026)

Nothing below is committed. Server tests pass (40 files, 614 tests) and both web and server type-check, **but nothing has been run against a real database or clicked in a browser yet.**

### 8.1 New: financial reports (principal + accountant)

`/principal/financial-reports` and `/accountant/financial-reports` (launcher item "Financial Reports & Balance Sheet", accountant sidebar, accountant quick link, principal "Finance" icon, the principal fee card). Three tabs: **Monthly report**, **Revenue & Expenditure** (any period ≤ 400 days, cash/bank split, groups → heads), and **Balance sheet** (as on a date; assets: cash, bank, fees receivable, vendor advances, stock, fixed assets; liabilities: vendor bills, salaries payable, staff security deposits, fees received in advance). Print and CSV on every tab. The accountant or admin sets the opening cash and bank once; without it, balances count from the first record. Server: `GET /finance-reports/{monthly,income-expenditure,balance-sheet,opening-balance}`, `PUT /finance-reports/opening-balance` (admin/accountant).

Rules used: income = fee payments + office receipts; expenditure = paid salaries (net of LWP) + payroll paid outside the salary register + approved expenses + vendor payments + cash vouchers. Every non-cash mode counts as bank.

### 8.2 Findings

| # | Status | What changed |
|---|---|---|
| A1, A2 | Fixed | Parents are told per student; any later save (bulk, single, edit) tells newly absent parents and sends a correction to wrongly-marked ones. |
| A3 | Fixed | Sundays and holidays: no reminders, and the class card says so. |
| A4 | Fixed, differently | Teacher has no `userId` field. The link now uses the login address (`loginEmail`) first and the contact email second, in one helper (`teachers/teacher-user-link.ts`), used by Remind all, teacher notifications and academic plans. Before, teachers whose login was a school address were missed. |
| A5 / 1.4 | Fixed | One attendance % (present ÷ records) and one overdue rule (`dueDate` before today, balance > 0) everywhere. |
| A6 | Fixed | Working days = days the class register was taken; a child with fewer entries gets a warning on their card. |
| R1 | Partly | The per-exam page now points to term report cards; teacher help and assistant answers point there too. The per-exam system is not removed. |
| R2, R3, R4 | Fixed | "Generate all" and "Publish N ready cards" per class; one marks read per exam for the whole class. |
| R5 | Fixed | A warning when any mark used is not approved yet. |
| R6, R7 | Fixed | "Marks changed" badge; stale cards can't be published; warnings need a reason; published cards are locked until **Reopen** (audited). |
| R8 | Fixed | Parents get an in-app notice when a card is published. |
| R9 | Fixed | Template → Grading Key tab → "Promotion rule": overall pass mark (blank = 33 %) and an optional per-subject minimum. |
| R10 | Partly | Report Cards icon on the principal home; no result-season summary card. |
| F1 | Fixed | Discounts apply to unpaid tuition only, in a transaction; a fully discounted fee is "waived", not "paid"; approval asks for a second tap showing the amount. |
| F2, Edit Student, Event Delete | Fixed | Write buttons hidden for roles that can't write; the principal can delete events. |
| F3 | Fixed | "Remind on WhatsApp" per overdue row and "Remind overdue" for the list replace the two dead buttons. |
| F4 | Fixed | The principal's fee figures run the overdue sweep and cover this academic year only. |
| F5 | Fixed | Fee card on the principal home (phone and laptop). |
| F6 | Fixed | `POST /api/v1/payment-webhooks/razorpay/<schoolId>` (events `payment.captured`, `order.paid`), checked against the **Webhook Secret** saved under Integrations → Razorpay. Uses the same `settle()` as the app, so a payment is never entered twice. **To switch on:** add the webhook in the Razorpay dashboard and save its secret in Integrations. |
| Leave approve / reject | Fixed | A request can be decided only once. |
| Teacher dead links | Fixed | `/teacher/attendance` and `/teacher/behavior` open the teacher's own class (or the class list). |
| 1.5 Dashboard load | Fixed, differently | The payload was not trimmed: the Insights page uses every field. Instead the server builds it at most once per school every 10 s (all tabs share it), and the staff presence board stops polling in hidden tabs. |
| 1.5 Dead code | Fixed | The 12 unused principal components and the `/principal/briefing-summary` AI endpoint are deleted. |
| SSE push | Not done | Optional; polling now costs less. |
| Settings: hard-coded FNIC location | Not done | Needed before a second school joins. |

### 8.3 Still to verify with a database and a browser

- The financial report figures against a real month's books, especially the balance sheet with an opening balance.
- Location check-in on a phone inside and outside the school radius.
- The class report-card bar (generate, publish, reopen) end to end.
- One real Razorpay test payment through the webhook (test keys, non-production).

---

## 9. Live-data analysis (24 Dec 2026)

Run against the database in the root `.env` (Atlas, db `schoolos`, school `school_001` = FNIC). **Read-only:** the scripts blocked every write and index build at the driver, and none were attempted. Each figure below was counted directly in the database.

### 9.1 What's in the database

| | |
|---|---|
| Students | 697 active, **967 deleted** (roster replacements) |
| Classes | 20 sections; 3 active children still in "Montessori", a class no longer in the class list ("Mont" replaced it) |
| Teachers | 42 teacher records, but **139 teacher logins**: 101 are `@schoolos.ai` placeholders created in July 2026, of which only 1 was ever used |
| Parent logins | **None** for FNIC, so in-app parent notices (report card published, etc.) reach no one; only WhatsApp reaches parents |
| Parent phone | 519 of 697 active children have one; **178 cannot get absence alerts** (absence jobs skipped 894 sends) |
| Attendance | 117 school days, but on a typical day only **3–7 of 20 sections** mark it. IX, X, XI, XII, VII-A and VIII-A have **never** marked. 2 Sundays have entries. |
| Staff attendance | 13 records ever, last on 13 Dec. Campus location **not set**, so location check-in stays off until a principal sets it in Settings. |
| Fees | 632 fee entries. Payments only in Jul–Aug 2026 (₹1,47,100, all cash). Nothing collected since August is in the system. |
| Marks | 88 submitted, 20 draft, 7 reopened, **0 approved**. The approve step is never used. |
| Report cards | 24 drafts, none published. 14 of 16 templates have no term dates. |
| AI usage | FNIC lifetime 661 calls, 4.6 M tokens, **≈ $0.77** (gpt-4o-mini). The average prompt fell from 12.7 k tokens (Aug) to 1.2 k (Dec). |

### 9.2 Problems found and what was done

| Finding | Effect | Done |
|---|---|---|
| **All ₹10,05,100 "outstanding" belongs to 37 deleted students** (558 unpaid and 2 part-paid entries; ₹9,97,900 of it under "Montessori-A"). Active students owe ₹0. | Every outstanding, overdue and collection-rate figure (principal, accountant, assistant, balance sheet) shows dues of children no longer in the school. | Deleting a student now closes their open dues: unpaid entries are cancelled, and part-paid ones keep the money and waive the rest, tagged `student_removed` so it can be reversed. A new script `scripts/close-removed-student-dues.ts` fixes the existing data; its **dry run** matches exactly. **Not applied: needs your go-ahead** (`--school school_001 --apply`). The balance sheet notes the amount, and an Ops Center check alerts while any remain. |
| Bank shows **−₹1,11,000** | Salaries go out by bank transfer, all fees come in as cash, and no cash deposit into the bank is ever entered. | The balance sheet explains this and shows cash + bank together (−₹83,900). Proper fix: enter the opening balance and record bank deposits. |
| Report-card warnings: about 44 per card, one per missing mark per subject | "Warnings" meant nothing, and "Publish ready cards" would always be 0. | Missing marks are grouped into one line per term ("no Unit Test score yet for 18 subjects — …"). |
| No mark ever "approved" | Under the earlier rule, every card warned. | Submitted marks count as final; only draft or reopened marks warn. |
| Templates without term dates warned twice on every card | Noise | Shown once, as a notice on the class roster. |
| Working-days check (A6) would have flagged 325 of 697 children | Re-imported rosters gave whole classes new ids mid-year. | Counted from each child's first register entry. Re-run on the live data: **4** genuine gaps. |
| 3 active children in "Montessori" | They drop out of class-wise screens. | Ops Center check added. Move them to "Mont" (data fix, not done). |
| OpenAI key in `.env` | Rejected by OpenAI (HTTP 401) | Nothing can be done in code. A working key is needed for the assistant and the routing eval. |

### 9.3 Needs a decision or data entry (no code change)

1. Approve running the dues cleanup on `school_001`.
2. Deactivate the 100 unused `@schoolos.ai` teacher logins.
3. Set the campus location (Settings) so location check-in can start.
4. Collect parent phones for the 178 children without one; create parent logins if in-app notices are wanted.
5. Get attendance marked for IX–XII, VII-A and VIII-A, which have never marked.
6. Set term dates on the 14 report-card templates.
7. Enter the opening cash and bank balances, and fee collections after August, if they happened.

---

## 10. AI, token use, teacher attendance, local run (24 Dec 2026)

**AI tests.** The OpenAI key in `.env` is still rejected (HTTP 401), so these checks ran without the model.
- Routing test set: **554 of 557** messages answered locally with zero tokens, **0 wrong**. The 3 sent to the model are genuinely ambiguous, and the right answer is in the shortlist each time.
- New answer: "who needs a substitute / who is covering 8B" (`SUBSTITUTIONS_TODAY`). It was the one question type with no answer at all. Checked on the live timetable (read-only).

**Token use.**
- Every model call can now record its own tokens and cost, tagged with a `feature` (new field on AiUsage). Before, report-card remarks, parent summaries and both translation calls recorded nothing.
- Name and label transliteration moved from gpt-4o to gpt-4o-mini (about 1/16 the price; results are cached for good).
- Report-card remark prompt switched to compact JSON (about 30% smaller).
- A message with no school word in it no longer sends all 121 options (about 2,400 tokens) to the model; it gets the out-of-scope reply for free. Without an AI key it used to fail with "AI not configured".
- A typical model call (Tier 1) is about 400 tokens in and 40 out.

**Teacher attendance (live data).**
- Only **1 of 41** teachers could use Check In: the staff record was looked up only by a `userId` link that 1 record had. It now falls back to the login email (on the staff record, or the teacher's login/contact email), and saves the link once found. Simulated on the live logins: **36 teachers can check in** (from 1).
- The principal and office staff had no staff record and the Check In endpoint allowed teachers only. The endpoint now allows every staff role, and an office login gets a staff record on its first tap (not on page load). The principal's phone home now has the My Attendance card.

**Local run.** The server and web app ran against a private local database seeded with the demo school, with WhatsApp, n8n, ElevenLabs and OpenAI blanked, and the web app pointed at the local API (its `.env` points at production).
- Checked end to end: every role logs in; the dashboard; financial reports (teachers refused); principal and teacher check in and check out; the presence board; assistant answers with no AI key.
- In the browser, the principal home (fee card, My Attendance card) and the Financial Reports page render with no console errors.

## 11. WhatsApp templates, voice-call report, teacher attendance (24 Dec)

All checks on the live database were read-only. Nothing was written to it.

**What was wrong**
- The broadcast card's "Send WhatsApp" sent nothing. It went to the automation webhook, and with n8n not set up that is a mock provider; the card still said "sent". No bulk WhatsApp ever reached a parent. Only the teacher's absent alert (approved `student_absent_alert`, 613 sent) worked.
- Voice calls were faked: the mock wrote made-up "Connected with parent…" summaries. One call ever, and it was fake. Bulk calls kept no per-parent record, so no report was possible.
- `feeReminderAutoNotify` was a dead setting, and there was no screen for the auto-send settings.
- The "one log per source" index on notification logs was `sparse`. On a compound index with `schoolId` that indexes every log, so the second broadcast log without a source ID collided (E11000) and every send after the first failed. The index is not on live yet; it would have broken broadcasts once built.
- "Absent today" on the card used the UTC date (yesterday until 05:30 IST).
- Default notification templates were seeded once per parallel send (live has 5 copies of the absent default).
- **Teacher attendance:** Teacher records default to `employmentStatus: 'applicant'`, and 35 of FNIC's 42 teachers (bulk-imported 17 Jul) still have it. These include 8 class teachers and 18 with timetables. The HR back-fill turned them into inactive employees, so only 5 of 41 staff appear on the presence board, and they can check in but their punches are hidden. There was also no monthly staff register.

**What changed**
- The card sends through the WhatsApp engine (Meta Cloud API, per-parent logs, hours and daily limit, test allowlist). The topic picks the template:
  - Absent, unedited: the approved absent template with each child's details, never twice to one parent a day (shared with the teacher's button).
  - Fees, unedited: each child's amount and due date (template not approved yet, so it goes as plain text).
  - Typed text: inside an approved template if one takes free text, otherwise plain text.
  - The card shows how the message will go out before sending, and live sent / failed / skipped counts after.
- Settings → "Automatic Parent WhatsApp": absent alerts on save, monthly fee reminder (day of month, 10:30 IST, once per school per day, real schools only), working hours, daily limit, and each template's Meta approval status.
- Voice calls:
  - One call record per parent.
  - n8n reports results per call (`/communications/webhook`) or in `result.calls` on the job.
  - Nothing faked: production refuses calls when no calling service is set up; the dev mock is labelled "Test".
  - Agent Hub → "Voice Call Report": answered / not reached / waiting per parent, duration, summary, transcript, CSV.
- Staff attendance register (`/principal/staff-register`, linked from the presence card):
  - One mark per day (present, late, half day, absent, leave), totals, attendance %, average check-in time, CSV.
  - Sundays, holidays and approved leave are never counted as absent.
  - Days before the school's first staff check-in, or before someone joined, are "not tracked".
- Teachers count as staff unless resigned, retired, suspended or inactive. New and imported teachers default to active, and changing a teacher's status updates their HR record.

**Needs your approval (live data):** `npx tsx src/scripts/activate-working-teachers.ts --school school_001 --apply` would set 35 teachers to active and 36 HR records to active. The dry run is above; it was tested with `--apply` on the local copy only.

**Facts to know**
- The Meta number is healthy (quality GREEN) but limited to 250 new parent conversations a day.
- Only `student_absent_alert` and `fee_payment_receipt` are approved. Typed broadcasts reach only parents who wrote in the last 24 hours until a notice template (`fnic_general_notice`) is approved.
- Staff check-in on live: 13 records ever (last 13 Dec), so the register will show most days as absent until staff actually check in, and the geofence is still not set.

## 12. Attendance cover and the geofence fallback (2026-12-24)

**Who may mark a class's attendance** (`attendance/attendance-access.ts`), checked on every save:
1. its class teacher;
2. the teacher covering its **first period** today: the period marked as the attendance slot, otherwise the first teaching period of that day (breaks and lunch skipped);
3. a teacher the principal **appointed** for that class for a day or a date range (`AttendanceMarker`; `GET/POST/DELETE /attendance/markers`, admin/principal/incharge).

A substitute for any other period no longer gets access. Before this change, any substitution that day did.

**Notifications**
- The first-period substitute gets a high-priority "Mark attendance: Class X-Y" alert linking to the register, and the substitution message says so. A substitution handed to another teacher now alerts the new teacher as well (before, only the old one was told).
- An appointed teacher is notified when appointed and when removed.
- The 9 AM reminder and the principal's Remind button reach everyone due to mark the class, not only the class teacher. If a school has no class list, reminders fall back to classes that have a class teacher or a duty.

**Teacher dashboard:** `GET /teacher-workspace/me` now returns `attendanceDuties`, and a new "Attendance to mark today" card shows the cover and appointed classes. Two bugs fixed along the way:
- The teacher was found only by contact email, so logins issued on a separate `loginEmail` failed. It now uses `loginEmail` first.
- "Today" came from the server clock, which on a UTC host is yesterday until 05:30 IST. It now uses the IST date.

**Principal:** the class popup has "Appoint someone to mark", with a list of who else is marking and a Remove button.

**Geofence fallback:** the principal can mark any staff member Present, Late, Half day or Absent from the staff card on phone (staff list) or PC (tap a face). She can enter the real arrival and leaving times (IST, never in the future) and a reason; working minutes are calculated. Marking someone absent clears earlier punches. A location or QR check-in is kept unless the time is changed. When check-in fails on a teacher's phone, the card offers "Ask the principal to mark you", which sends a high-priority message.

Tested on the local DB only (no live writes): permission denied, then allowed, then denied again; notifications; reminders; manual marks; browser checks on phone and PC.
