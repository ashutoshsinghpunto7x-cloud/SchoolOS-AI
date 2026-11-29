# Principal Assistant — context-aware engine (2026-11-28)

## Architecture before
`POST /principal-assistant/chat` (admin/principal/incharge only) -> keyword shortcuts -> LLM rewrite of
short follow-ups (last 4 text turns from the client) -> one LLM router call (navigate / action / intent) ->
intent `fetchData` (tenant-scoped Mongo queries, all maths in code) -> LLM phrases the JSON.
Actions use preview -> approve -> execute with permission check and audit log.

## Root causes of the follow-up failures
1. No entity memory: "Aarav", "class 6A", "last month" lived only in chat text.
2. Rewrite only ran for messages of 8 words or fewer, used the LLM, and had no notion of module or period.
3. Student attendance was fixed at 30 days and returned only a rounded percent plus absent count, so "in days?" had no present-day count to give.
4. Class attendance only existed for *today*, so "last month" had nothing to run against.
5. A topic switch could drag the old student into the new question.
6. Role control existed only at the route; no per-intent policy, no read auditing, blank bubbles on model failure.

## What was added (apps/server/src/features/principal-assistant)
| File | Purpose |
|---|---|
| `conversation-state.ts` | Pure: state shape, module detection, deterministic follow-up resolver ("in days?", "last month", "his fees", "open it", "detailed report"), topic-change detection, state update |
| `conversation-state.store.ts` | Mongo store keyed by (schoolId, signed-in userId), TTL 2h, never throws; holds labels only, no records |
| `date-range.ts` | Deterministic "last month / last N days / this week / yesterday" (English + Hinglish) |
| `attendance-math.ts` | Counts from records (present/late/half/leave/absent + absent dates); claim parser + consistency check |
| `attendance-period.data.ts` | New intent `CLASS_ATTENDANCE_PERIOD`: class or whole-school attendance over any period |
| `intent-access.ts` | Default-deny role policy per intent + sensitive-intent list |
| `assistant-context.test.ts` | Tests 1-4, 6, 7, 9 from the brief |

Changed: `principal-assistant.service.ts` (orchestration), `people.data.ts` (student attendance by period with real day counts),
`query-params.ts` (60 s memo so state update costs no extra model call), prompts, `audit.model.ts` (`ai_assistant.queried` / `ai_assistant.denied`),
route `POST /principal-assistant/reset`, web hook (no blank bubble).

## Pipeline per message
state load -> keyword shortcuts (permission-checked) -> typed-figure consistency check -> deterministic follow-up
resolution (LLM rewrite only as fallback) -> router (offered only intents the role may use) -> per-intent role gate
(+ audit for sensitive intents) -> fetch (failure => honest "couldn't reach that data", never invented) ->
format (model failure => plain faithful data dump) -> state saved. Reply is never empty.

## Security
- Route: `authenticate` + `authorize('admin','principal')` (incharge aliased). Unchanged.
- Second gate: `INTENT_ROLE_POLICY`; an intent missing from it is refused, and a unit test fails if one is added without an entry.
- Every data query already filters by `ctx.schoolId` (re-audited all fetchers/actions).
- Conversation state is keyed server-side by the authenticated user; the client cannot read or set another user's.
- Sensitive reads (student records, defaulters, payroll, teacher profile...) are audit-logged; denials too.
- Mutations still only through preview -> explicit approve -> execute, re-validated and audit-logged. Unchanged.

## Not done / honest gaps
- Teacher, parent and accountant assistants do not exist; the route stays leadership-only. When one is built, grant intents in `intent-access.ts` and add row-level scoping (own class / own child) inside the fetchers — the role list alone is not enough for those roles.
- Marks/fee follow-ups carry the student but not a date range (they have none).
- Streaming and tool-step indicators in the chat UI were not added; the UI keeps its loading state and Stop button.
- Test 5 (substitute for Rahul) uses the existing substitution + assign-substitute action flow; not re-tested here.
- Test 8 (tool failure) and the LLM-dependent paths are covered by code paths, not automated mocks.

## Setup
No new env vars. Run `npm test -w apps/server`. The state collection and its TTL index are created automatically on first write.
