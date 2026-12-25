import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { chatSchema, ChatInput } from './principal-assistant.validation';
import { UNSUPPORTED_INTENT, IntentDefinition } from './intent-router';
import { routeMessage } from './unified-router';
import { matchCommand, matchDeterministicRoute, formatDeterministicData, REASONING_INTENTS } from './deterministic-router';
import { NAVIGATION_TARGETS, findNavigationTarget } from './navigation.targets';
import { attendanceIntents } from './principal-assistant.intents';
import { principalAssistantData } from './principal-assistant.data';
import { parseSubstitutionRequest } from './substitution.intent';
import { timetableService } from '../timetable/timetable.service';
import { feeIntents } from './fees.intents';
import { admissionsIntents } from './admissions.intents';
import { peopleIntents } from './people.intents';
import { buildMorningBriefing, BRIEFING_PATTERN } from './briefing.data';
import { buildAlertsReply, ALERTS_PATTERN } from './alerts.data';
import { buildWriteUpSystemPrompt, compactJson } from './principal-assistant.prompts';
import { routeLocally } from './nlu/local-router';
import { capitaliseKnownNames, namesInEnglishLetters } from './nlu/name-index';
import { replyLanguage, romaniseEnglish, ReplyLang } from './nlu/reply-language';
import { localiseReply } from './reply-localise';
import { cannedReply } from './canned-replies';
import { renderGeneric, needsModelWriteUp } from './reply-templates';
import { principalAssistantActionService, ActionPreviewResult } from './principal-assistant.action.service';
import { conversationStateStore } from './conversation-state.store';
import {
  ConversationState, describeState, resolveFollowUp, updateState, TurnOutcome,
} from './conversation-state';
import { assertIntentAllowed, isIntentAllowed, SENSITIVE_INTENTS } from './intent-access';
import { parseAttendanceClaim, checkAttendanceConsistency } from './attendance-math';
import { extractQueryParams, escapeRegex, seedQueryParamNames } from './query-params';
import { peopleAssistantData } from './people.data';
import { isClassTeacherAttendanceQuestion, buildClassTeacherAttendanceReply } from './class-teacher.data';
import { classInfoKind, buildClassInfoReply } from './class-info.data';
import { readSlots } from './nlu/slots';
import { readSmallReply, smallReplyText } from './small-replies';
import { isUnmarkedClassesQuestion, buildUnmarkedClassesReply, UNMARKED_INTENT, REMIND_THEM } from './unmarked-classes.data';
import { hasPermission, PERMISSIONS } from '../../lib/permissions';
import { isReportCardRequest, findReportCard, detailedCardFollowUp, type ReportCardView } from './report-card.data';
import { Teacher } from '../teachers/teacher.model';
import { auditService } from '../audit/audit.service';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';
import * as Sentry from '@sentry/node';
import { AppError } from '../../middlewares/errorHandler';
import { recordErrorEvent } from '../../lib/error-events';
import { logger } from '../../lib/logger';
import { aiBudget } from '../ai/ai-budget';
import { askBrain, brainAvailable } from '../assistant-brain/brain.service';
import { brainMemory, BrainTurn } from '../assistant-brain/brain.memory';
import { screenQuestion } from '../assistant-brain/brain.guard';
import { asksHowTo, continuesBrainTurn, hasExtraConditions, wrongDayFor } from '../assistant-brain/brain.routing';
import type { ClassAttendanceList } from './principal-assistant.data';

const isActionAllowedForRole = (role: string) => hasPermission(role as Parameters<typeof hasPermission>[0], PERMISSIONS.ADMINISTRATION_MANAGE);

/** Set while answering, for the caller. `closestOnly`: the brain could not answer, and what follows leaves part of the question out. */
interface AnswerNotes { closestOnly?: boolean; askedBrain?: boolean }
const CLOSEST_ONLY = {
  en: "I couldn't check every part of your question just now. This is the closest I have:",
  hi: 'अभी मैं आपके सवाल का हर हिस्सा नहीं देख पाया। सबसे नज़दीकी जानकारी यह है:',
};

const FOLLOW_UP_MAX_WORDS = 8;

/** Rewrites a short follow-up into a standalone question; returns the message unchanged when it already stands alone. */
async function rewriteFollowUpWithLlm(
  message: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  state: ConversationState,
  ctx: AuthContext,
): Promise<string> {
  const stateText = describeState(state);
  if ((!history.length && !stateText) || message.split(/\s+/).length > FOLLOW_UP_MAX_WORDS) return message;
  try {
    const result = await openaiProvider.complete({
      usage: { schoolId: ctx.schoolId, feature: 'principal_assistant' },
      systemPrompt:
        "You rewrite the last message of a school Principal's chat into ONE complete standalone question or command, using the earlier turns for context " +
        '(class, subject, student, date, topic). If the last message is already complete on its own, return it unchanged. Keep the original language ' +
        '(English, Hindi or Hinglish). Never answer it. Respond ONLY with JSON: {"message": "<rewritten message>"}.',
      userPrompt:
        `Conversation state (entities in focus): ${stateText || 'none'}\n` +
        `Earlier turns:\n${history.map((h) => `${h.role}: ${h.content}`).join('\n')}\n\nLast message: ${message}`,
      temperature: 0,
      maxTokens: 120,
      jsonResponse: true,
    });
    const rewritten = (JSON.parse(result.content) as { message?: string }).message?.trim();
    return rewritten && rewritten.length <= 1000 ? rewritten : message;
  } catch {
    return message;
  }
}

const UNSUPPORTED_REPLY =
  "I couldn't match that to anything I can look up or do. Name the class, student or screen and I'll take it from there — " +
  'for example "attendance for class 6A last month" or "open leave requests".';

/** Said when the routing model is down and the wording alone did not settle what was asked. */
const REPHRASE_REPLY = "I'm not sure which record you mean. Try naming the class or student, or tap one of these.";
const REPHRASE_REPLY_HI = 'मुझे समझ नहीं आया कि कौन सा रिकॉर्ड चाहिए। कक्षा या छात्र का नाम बताइए, या इनमें से चुनिए।';
const REPHRASE_CHIPS = ["Today's attendance", 'Fee summary', 'Pending leave requests', 'Upcoming exams'];

/** The read-only answer or screen the local router ranked first, for when no model can confirm it. Never an action. */
function bestLocalGuess(local: ReturnType<typeof routeLocally>, role: string): { kind: 'intent' | 'navigate'; id: string } | null {
  const [top] = local.candidates;
  if (!top) return null;
  if (top.kind === 'intent') return isIntentAllowed(top.id, role) ? { kind: 'intent', id: top.id } : null;
  return top.kind === 'navigate' ? { kind: 'navigate', id: top.id } : null;
}

const UNSUPPORTED_REPLY_HI =
  'मैं इसे समझ नहीं पाया। कक्षा, छात्र या स्क्रीन का नाम बताइए — जैसे "कक्षा 6A की पिछले महीने की उपस्थिति" या "छुट्टी के अनुरोध खोलो"।';

const ATTENDANCE_SCOPE_QUESTION = "Would you like to see today's attendance for students, teachers, or both?";
const ATTENDANCE_SCOPE_REPLIES: Record<string, 'students' | 'teachers' | 'both'> = {
  students: 'students', student: 'students', class: 'students', classes: 'students', 'class-wise': 'students',
  teachers: 'teachers', teacher: 'teachers',
  both: 'both',
  'छात्र': 'students', 'विद्यार्थी': 'students', 'बच्चे': 'students', 'कक्षा': 'students',
  'शिक्षक': 'teachers', 'टीचर': 'teachers', 'अध्यापक': 'teachers',
  'दोनों': 'both', 'दोनो': 'both',
};

/** Plain, deterministic formatting — no LLM pass — so the reply is always
 *  exactly as terse as the Principal asked for (a class-wise list, or a
 *  single "P/T present" line for teachers, never a paragraph). */
function formatClassList(data: ClassAttendanceList): string {
  if (!data.classes.length) return 'No attendance has been marked for any class yet today.';
  return data.classes.map((c) => `Class ${c.class}-${c.section}: ${c.present} present, ${c.absent} absent`).join('\n');
}

async function buildAttendanceScopeReply(scope: 'students' | 'teachers' | 'both', ctx: AuthContext): Promise<string> {
  if (scope === 'students') {
    return formatClassList(await principalAssistantData.getClassAttendanceList(ctx));
  }
  if (scope === 'teachers') {
    const teachers = await principalAssistantData.getTeacherCounts(ctx);
    return `${teachers.teachersPresent}/${teachers.teachersTotal} teachers present today.`;
  }
  const [classes, teachers] = await Promise.all([
    principalAssistantData.getClassAttendanceList(ctx),
    principalAssistantData.getTeacherCounts(ctx),
  ]);
  return `${formatClassList(classes)}\n\nTeachers: ${teachers.teachersPresent}/${teachers.teachersTotal} present.`;
}

function substitutionReply(
  needed: { originalTeacherId: string }[], day: 'today' | 'tomorrow', hindi: boolean,
): string {
  const dayHi = day === 'today' ? 'आज' : 'कल';
  if (!needed.length) {
    return hindi
      ? `${dayHi} किसी पीरियड के लिए सब्स्टीट्यूट की ज़रूरत बाकी नहीं है।`
      : `No periods are waiting for a substitute ${day}.`;
  }
  const periods = needed.length;
  const teachers = new Set(needed.map((n) => n.originalTeacherId)).size;
  return hindi
    ? `${dayHi} ${teachers} शिक्षक अनुपस्थित हैं और ${periods} पीरियड के लिए सब्स्टीट्यूट चाहिए। सुझाव नीचे हैं।`
    : `${periods} ${periods === 1 ? 'period needs' : 'periods need'} a substitute ${day} ` +
      `(${teachers} ${teachers === 1 ? 'teacher' : 'teachers'} away). Suggestions are below.`;
}

// Combining all domains into one flat list keeps this a single LLM classification
// call (cheaper/faster than routing per-domain) — intent ids are unique across
// domains, so finding the matching intent's fetchData afterward is unambiguous.
const allIntents: IntentDefinition<AuthContext, unknown>[] = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];

interface StudentMatch { name: string; class: string; section: string }

export type ChatResult =
  | { type: 'text'; reply: string; quickReplies?: string[]; reportCard?: ReportCardView }
  | { type: 'navigate'; reply: string; path: string; label: string }
  | { type: 'substitution_plan'; reply: string; date: string }
  | { type: 'action_preview'; actionId: string; params: Record<string, unknown>; preview: ActionPreviewResult['preview'] };

/** Never-blank guarantee: whatever the model or a tool produced, the user always gets a sentence. */
const FALLBACK_REPLY = "I couldn't put an answer together for that just now. Please try again, or rephrase the question.";
const ensureReply = (text: string | undefined | null): string => (text && text.trim() ? text.trim() : FALLBACK_REPLY);

const SOURCE_DOWN_REPLY =
  "I couldn't reach that data just now, so I won't guess at the numbers. Please try again in a moment.";

const ACTION_DOWN_REPLY = "I couldn't prepare that just now. Nothing has been sent or changed. Please try again in a moment.";
const TOO_SLOW_REPLY = 'That is taking longer than it should. Please ask me again in a moment.';

/** The screen stops waiting after 60 seconds; an answer has to be there before that, whatever is slow. */
const ANSWER_WITHIN_MS = 45_000;
class TooSlowError extends Error {}
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new TooSlowError('No answer in time')), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** The person gets a sentence instead of an error, so the fault has to be reported here or nobody would know of it. */
function report(err: unknown, ctx: AuthContext, where: string): void {
  const e = err as Error;
  logger.error(`[PrincipalAssistant] ${where}`, { schoolId: ctx.schoolId, err: e.message, stack: e.stack });
  Sentry.captureException(err, { user: { id: ctx.userId } });
  recordErrorEvent({
    statusCode: 500, code: 'ASSISTANT_RECOVERED', message: e.message, stack: e.stack, path: '/api/v1/principal-assistant/chat', method: 'POST',
    userId: ctx.userId, role: ctx.role, schoolId: ctx.schoolId,
  });
}

/** Plain, faithful rendering of fetched data for when the formatting model is unavailable. Adds nothing. */
function plainFallback(data: unknown): string {
  const lines: string[] = [];
  const walk = (v: unknown, label: string, depth: number) => {
    if (lines.length >= 40 || v == null) return;
    if (Array.isArray(v)) {
      v.slice(0, 15).forEach((item, i) => walk(item, `${label} ${i + 1}`, depth + 1));
    } else if (typeof v === 'object') {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) walk(val, depth === 0 ? k : `${label} ${k}`, depth + 1);
    } else {
      lines.push(`${label}: ${String(v)}`);
    }
  };
  walk(data, '', 0);
  return lines.length ? `Here is what the records show:\n${lines.join('\n')}` : FALLBACK_REPLY;
}

/** Answers about one named teacher. */
const TEACHER_INTENTS = new Set(['TEACHER_PROFILE', 'TEACHER_SCHEDULE']);

/** Saves the structured-state update that goes with an answered turn. */
async function remember(
  ctx: AuthContext,
  prev: ConversationState,
  outcome: Omit<TurnOutcome, 'today'>,
): Promise<void> {
  // A staff name is sometimes filed as a pupil's; "his timetable" next must mean the teacher.
  const p = outcome.params;
  const params = TEACHER_INTENTS.has(outcome.intentId ?? '') && p?.studentName && !p.teacherName
    ? { ...p, teacherName: p.studentName, studentName: null } : p;
  const next = updateState(prev, { ...outcome, params, today: attendanceRepository.todayString() });
  await conversationStateStore.save(ctx.schoolId, ctx.userId, next);
}

/** Words that make a question about a named person a single-student lookup. */
const WHO_ABSENT_BARE = /^\s*(who|which|kaun)\b.*\b(absent|gair\s?hazir|nahi\s+aaya)\b/i;
const NAMED_ATTENDANCE_WORDS = /\b(present|absent|attend\w*|hazir|haazir|gair\s?hazir|came|aaya|aayi|aaye|aaye?n|late|fees?|fess|shulk|dues|bakaya|baaki|marks?|grade|result|score|profile|details|phone)\b|उपस्थित|हाज़िर|हाजिर|गैरहाज़िर|फीस|शुल्क|आया|आई|आए|आये/i;
/** …unless it is clearly asking for a LIST / count of people, which other tools own. */
const LIST_QUESTION_WORDS = /\b(who|which|list|kaun|kitne|kitni|how\s+many|count|total|all\s+students|teachers?)\b|कौन|कितने/i;

const GREETING_RE = /^\s*(?:hi+|hello+|hey+|hii+|namaste|namaskar|good\s+(?:morning|afternoon|evening))\s*[!.]*\s*$/i;
const ALL_CLASSES_RE = /^\s*(?:what\s+about\s+)?(?:all\s+(?:the\s+)?class(?:es)?|every\s+class|sabhi\s+class(?:es)?|saari\s+class(?:es)?)\s*\??\s*$/i;
const WHOLE_SCHOOL_TODAY_ATTENDANCE_RE = /\b(?:today'?s?|todays|aaj\s+ki)\s+(?:attendance|attendence|hazri|upasthiti)\b/i;

/** Replies that came from the brain, which has already remembered them. */
const brainReplies = new WeakSet<object>();

/** Greetings, thanks, "who are you" and refused bulk changes keep their fixed wording. */
const isFixedReply = (message: string): boolean =>
  ['greeting', 'thanks', 'destructive', 'identity'].includes(routeLocally(message, attendanceRepository.todayString()).unsupportedReason ?? '');

export const principalAssistantService = {
  /** Forget the remembered student / class / period (the "new chat" button). */
  async resetConversation(ctx: AuthContext): Promise<void> {
    await Promise.all([conversationStateStore.clear(ctx.schoolId, ctx.userId), brainMemory.clear(ctx)]);
  },

  /** Answers in the language the person used, whichever script speech-to-text wrote it in. */
  async chat(rawInput: unknown, ctx: AuthContext): Promise<ChatResult & { lang: ReplyLang }> {
    const parsed = chatSchema.parse(rawInput);
    const lang = replyLanguage(parsed.message, parsed.history);
    try {
      return await within(ANSWER_WITHIN_MS, principalAssistantService.chatOnce(parsed, lang, ctx));
    } catch (err) {
      // "No pending leave request for Rahul" and the like are written for people and belong in the chat.
      // Signing in and permissions stay errors, so the app and the security log see them.
      if (err instanceof AppError && err.statusCode < 500) {
        if (err.statusCode === 401 || err.statusCode === 403) throw err;
        return localiseReply<ChatResult>({ type: 'text', reply: ensureReply(err.message) }, lang);
      }
      report(err, ctx, 'Question failed; a plain reply was given');
      return localiseReply<ChatResult>({ type: 'text', reply: err instanceof TooSlowError ? TOO_SLOW_REPLY : SOURCE_DOWN_REPLY }, lang);
    }
  },

  async chatOnce(parsed: ChatInput, lang: ReplyLang, ctx: AuthContext): Promise<ChatResult & { lang: ReplyLang }> {
    const message = await namesInEnglishLetters(ctx.schoolId, romaniseEnglish(parsed.message, lang));
    const turns = brainAvailable() ? await brainMemory.load(ctx) : [];
    // Whatever this question spends on AI counts towards the school's daily limit; answers from code cost nothing and always work.
    const notes: AnswerNotes = {};
    const result = await aiBudget.run(ctx.schoolId, () => principalAssistantService.answer({ ...parsed, message }, lang === 'hi', ctx, turns, notes));
    // The ready-made answer ignores the extra condition, so it must not read as if it had applied it.
    if (notes.closestOnly && result.type === 'text') result.reply = `${CLOSEST_ONLY[lang === 'hi' ? 'hi' : 'en']}\n${result.reply}`;
    // The brain records its own turns; the instant answers are noted here, so it can follow on from them too.
    if (brainAvailable() && !brainReplies.has(result)) {
      await brainMemory.add(ctx, turns, { question: message, reply: result.type === 'action_preview' ? result.preview.title : result.reply, by: 'code', lookups: [] });
    }
    return localiseReply(result, lang);
  },

  async answer(parsed: ChatInput, hindi: boolean, ctx: AuthContext, turns: BrainTurn[] = [], notes: AnswerNotes = {}): Promise<ChatResult> {
    let message = parsed.message.replace(/\battendence\b/gi, 'attendance');
    const history = parsed.history ?? [];
    const original = message;
    /** Hands the question to the brain. Null when it is unavailable or could not answer. */
    const think = async (): Promise<ChatResult | null> => {
      // Once is enough: what it could not answer a moment ago it cannot answer now, and each try takes time and money.
      if (notes.askedBrain) return null;
      notes.askedBrain = true;
      const reply = await askBrain(original, ctx, { lang: hindi ? 'hi' : 'en', turns });
      if (reply) brainReplies.add(reply);
      return reply;
    };

    // Company, developer and "ignore your rules" messages are refused in code, before anything else reads them.
    if (screenQuestion(message)) {
      const refusal = await think();
      if (refusal) return refusal;
    }

    // Instant deterministic greeting — never send bare "hi" to an LLM.
    if (GREETING_RE.test(message)) {
      return {
        type: 'text',
        reply:
          "Hi. Ask about attendance, fees, marks, follow-ups, or tell me to message teachers/parents.",
      };
    }

    // Substitution questions are matched by keyword and answered from the
    // timetable alone, so they work even when the AI service is down.
    // "Assign X to cover 6A period 3" is an ACTION, so it skips this keyword shortcut.
    const isAssignment = /\b(assign|appoint|lagao|laga\s?do|cover)\b|लगाओ|नियुक्त/i.test(message);
    const substitution = isAssignment ? null : parseSubstitutionRequest(message);
    if (substitution) {
      assertIntentAllowed('TEACHER_SCHEDULE', ctx.role);
      const needed = await timetableService.getNeedsSubstitute(ctx.schoolId, substitution.date);
      return {
        type: 'substitution_plan',
        date: substitution.date,
        reply: substitutionReply(needed, substitution.dayLabel, hindi),
      };
    }

    // Morning briefing is keyword-matched and built from live data alone, so it
    // also works when the AI service is down and costs no tokens.
    if (ALERTS_PATTERN.test(message)) {
      assertIntentAllowed('ATTENTION_ALERTS', ctx.role);
      return { type: 'text', reply: ensureReply(await buildAlertsReply(ctx)) };
    }
    if (BRIEFING_PATTERN.test(message)) {
      assertIntentAllowed('DAILY_BRIEFING', ctx.role);
      return { type: 'text', reply: ensureReply(await buildMorningBriefing(ctx)) };
    }

    // A typed statement whose own numbers disagree ("88% in 30 days, absent 3
    // days") is flagged, not answered with a made-up count. Pure arithmetic.
    const claimIssues = checkAttendanceConsistency(parseAttendanceClaim(message));
    if (claimIssues.length) {
      return {
        type: 'text',
        reply:
          `Those figures don't agree: ${claimIssues.map((i) => i.message).join(' ')} ` +
          "I haven't changed anything — please check the attendance entries, or ask me for the day-by-day record.",
      };
    }

    // Step -1 — a one-word reply to our own "students, teachers, or both?"
    // follow-up (typed or tapped as a quick-reply chip) is answered directly,
    // deterministically, and without another LLM round trip.
    const earlier = await conversationStateStore.load(ctx.schoolId, ctx.userId);
    // "yes", "cancel", "say that again": answered here, unless they answer something the brain has just asked.
    const cardWaiting = parsed.cardWaiting ?? !!earlier.pendingAction;
    const small = readSmallReply(message, cardWaiting);
    if (small && (cardWaiting || small === 'repeat' || turns[turns.length - 1]?.by !== 'brain')) {
      if (earlier.pendingAction && small === 'no') await conversationStateStore.save(ctx.schoolId, ctx.userId, { ...earlier, pendingAction: null });
      return { type: 'text', reply: smallReplyText(small, { cardWaiting, lastReply: earlier.lastAssistantReply }, hindi) };
    }
    const scope = ATTENDANCE_SCOPE_REPLIES[message.trim().toLowerCase()];
    // "students" / "teachers" in reply to "Which list do you want — absent students or absent teachers?"
    // is that list, not the attendance overview.
    if (scope && scope !== 'both' && /^Which list do you want/.test(earlier.lastAssistantReply ?? '')) {
      message = scope === 'students' ? 'list of absent students today' : 'list of absent teachers today';
    } else if (scope) {
      assertIntentAllowed('ATTENDANCE_SUMMARY', ctx.role);
      try {
        const reply = ensureReply(await buildAttendanceScopeReply(scope, ctx));
        // Remembered, so "names please" next lists the people behind it.
        await remember(ctx, earlier, {
          message: `${scope === 'both' ? '' : `${scope} `}attendance today`, topicChanged: true, reply,
          intentId: scope === 'teachers' ? 'TEACHER_ATTENDANCE' : scope === 'students' ? 'STUDENT_ABSENT_COUNT' : 'ATTENDANCE_SUMMARY',
          dateRange: { from: attendanceRepository.todayString(), to: attendanceRepository.todayString(), label: 'today' },
        });
        return { type: 'text', reply };
      } catch (err) {
        logger.error('[PrincipalAssistant] Attendance scope lookup failed', { schoolId: ctx.schoolId, err: (err as Error).message });
        return { type: 'text', reply: SOURCE_DOWN_REPLY };
      }
    }

    // The instant answers below cover exactly what they were written for. A question with an extra
    // condition, or one that follows on from something the brain worked out, goes to the brain.
    if (brainAvailable() && (asksHowTo(message) || (!matchCommand(message) && !isReportCardRequest(message)
      && (continuesBrainTurn(message, turns) || hasExtraConditions(message)) && !isFixedReply(message)))) {
      const thought = await think();
      if (thought) return thought;
      notes.closestOnly = hasExtraConditions(message);
    }

    message = await capitaliseKnownNames(ctx.schoolId, message);

    // Context: structured state (server-side, keyed by the signed-in user) first,
    // plain-code resolution of "in days?", "last month", "his marks", "open it";
    // the LLM rewrite is only a fallback for follow-ups code could not resolve.
    const state = earlier;
    // "remind them" right after the list of unmarked classes.
    if (state.intentId === UNMARKED_INTENT && REMIND_THEM.test(message)) message = 'remind teachers to mark attendance';
    // …and right after a list of unpaid fees, their parents.
    else if (state.intentId === 'FEE_DEFAULTERS' && REMIND_THEM.test(message)) {
      message = `send fee reminder to ${state.className ? `class ${state.className}${state.section ?? ''} ` : ''}parents`;
    }
    const today = attendanceRepository.todayString();

    // "show me the detailed one" after a report card means that student's full printed card.
    const detailedCard = detailedCardFollowUp(message, state);
    if (detailedCard && !(await extractQueryParams(message, ctx).catch(() => null))?.studentName) message = detailedCard;

    // "all the classes?" after attendance (or standalone) → class-by-class today list
    if (ALL_CLASSES_RE.test(message) && (!state.module || state.module === 'attendance')) {
      assertIntentAllowed('ATTENDANCE_SUMMARY', ctx.role);
      const reply = ensureReply(await buildAttendanceScopeReply('students', ctx));
      await remember(ctx, state, {
        message: 'all classes attendance today',
        topicChanged: false,
        reply,
        intentId: 'ATTENDANCE_SUMMARY',
        dateRange: { from: today, to: today, label: 'today' },
      });
      return { type: 'text', reply };
    }

    // Explicit whole-school today's attendance without a class/student name
    // must NOT inherit a stale class (e.g. 7A) from an earlier turn.
    const hasExplicitClassOrStudent = /\b(?:class\s*)?\d{1,2}\s*[a-z]\b|\bclass\s+\d{1,2}\b|'\s*s\b|\bof\s+[A-Za-z]{3,}\b/i.test(message);
    if (WHOLE_SCHOOL_TODAY_ATTENDANCE_RE.test(message) && !hasExplicitClassOrStudent) {
      assertIntentAllowed('ATTENDANCE_SUMMARY', ctx.role);
      const reply = ensureReply(await buildAttendanceScopeReply('both', ctx));
      await remember(ctx, state, {
        message: "today's attendance",
        topicChanged: true,
        reply,
        intentId: 'ATTENDANCE_SUMMARY',
        dateRange: { from: today, to: today, label: 'today' },
      });
      return { type: 'text', reply };
    }

    // A complete command needs nothing from earlier turns; carrying context into it
    // attached the previous person to it. Pronoun commands still resolve normally.
    const isCommand = !!matchCommand(message) && !/\b(his|her|their|him|them|it|that|this)\b/i.test(message);
    // "show me Akshay details" names its own person; it must not be read as "more detail on the last answer".
    const namesOwnPerson = /\b(?:details?|profile|report)\b/i.test(message)
      && !!(await extractQueryParams(message, ctx).catch(() => null))?.studentName;
    const resolution = isCommand || namesOwnPerson
      ? { ...resolveFollowUp(message, state, today), message, deterministic: true, topicChanged: true }
      : resolveFollowUp(message, state, today);
    message = resolution.message;

    // "Was the class teacher of 6A present last Monday?" — answered from the staff register alone.
    if (isClassTeacherAttendanceQuestion(message)) {
      assertIntentAllowed('TEACHER_ATTENDANCE', ctx.role);
      const reply = await buildClassTeacherAttendanceReply(ctx, message);
      if (reply) {
        await remember(ctx, state, { message, topicChanged: true, reply, intentId: 'TEACHER_ATTENDANCE' });
        return { type: 'text', reply };
      }
    }

    // "Which classes haven't marked attendance?" — the same list the dashboard's reminder uses.
    if (isUnmarkedClassesQuestion(message) && isIntentAllowed('ATTENDANCE_SUMMARY', ctx.role)) {
      const reply = await buildUnmarkedClassesReply(ctx);
      await remember(ctx, state, { message, topicChanged: true, reply: reply.text, intentId: UNMARKED_INTENT });
      return { type: 'text', reply: reply.text, ...(reply.canRemind && isActionAllowedForRole(ctx.role) ? { quickReplies: ['Remind them'] } : {}) };
    }

    // "Who is the class teacher of 7B?", "timetable of 6A today", "who teaches maths in class 6".
    const infoKind = classInfoKind(message, attendanceRepository.todayString());
    if (infoKind && isIntentAllowed('TEACHER_SCHEDULE', ctx.role)) {
      const reply = await buildClassInfoReply(ctx, message, infoKind);
      if (reply) {
        // Keep the class, so "and 6A?" asks the same thing about another class.
        const asked = readSlots(message, today);
        await remember(ctx, state, { message, topicChanged: true, reply, intentId: null, params: { className: asked.className, section: asked.section } });
        return { type: 'text', reply };
      }
    }

    // "Show me the report card for X" shows the card parents see, here in the chat; the full
    // printed sheet opens only when it is asked for.
    if (isReportCardRequest(message) && isIntentAllowed('STUDENT_LOOKUP', ctx.role)) {
      const card = await findReportCard(ctx, message, hindi);
      if (card) {
        await remember(ctx, state, {
          message, topicChanged: resolution.topicChanged, reply: card.reply, intentId: 'STUDENT_LOOKUP',
          params: await extractQueryParams(message, ctx).catch(() => undefined),
        });
        return card.kind === 'detailed'
          ? { type: 'navigate', reply: card.reply, path: card.path, label: card.label }
          : { type: 'text', reply: card.reply, reportCard: card.reportCard };
      }
    }

    // Tier 0 — the zero-token local router reads the message once (concepts, class, dates, names).
    const local = routeLocally(message, today);
    const localMessage = message;
    if (local.decision?.kind === 'unsupported' && local.unsupportedReason && local.unsupportedReason !== 'general') {
      // A short "out of scope" message straight after another turn may be a follow-up ("and him?"), which the
      // rewrite below can still resolve; everything else gets its fixed reply with no model call.
      const mayBeFollowUp = local.unsupportedReason === 'out_of_scope' && !resolution.deterministic
        && (history.length > 0 || !!describeState(state)) && message.split(/\s+/).length <= FOLLOW_UP_MAX_WORDS;
      if (local.unsupportedReason === 'out_of_scope') {
        const thought = await think();
        if (thought) return thought;
      }
      if (!mayBeFollowUp) {
        logger.info('[PrincipalAssistant] Answered without a model', { schoolId: ctx.schoolId, route: `unsupported:${local.unsupportedReason}`, totalTokens: 0 });
        return { type: 'text', reply: cannedReply(local.unsupportedReason, hindi) };
      }
    }
    // Fast deterministic check BEFORE any LLM rewrite so direct DB queries never wait on an LLM call.
    const preWriteDeterministic = matchDeterministicRoute(message, ctx.role, local);
    if (preWriteDeterministic?.kind === 'intent' && wrongDayFor(preWriteDeterministic.id, message)) {
      const thought = await think();
      if (thought) return thought;
    }
    if (!preWriteDeterministic && !resolution.deterministic && !resolution.topicChanged && openaiProvider.isAvailable() && !brainAvailable()) {
      message = await rewriteFollowUpWithLlm(message, history, state, ctx);
    }
    // A standalone question or topic switch drops the old entities, so it can't inherit a stale student or class.
    const stateForTurn: ConversationState = resolution.topicChanged
      ? { ...state, student: null, teacher: null, className: null, section: null, dateRange: null }
      : state;

    // Step 0a — a NAMED student + an attendance word ("ansh singh present today") is
    // always a one-student question. The LLM router kept sending these to the whole-school
    // count/list tools, whose numbers the formatter then pinned on the named child. Decide it
    // in code, and only when that student can really be found (otherwise normal routing runs,
    // e.g. for a teacher's name).
    let forcedIntent: 'STUDENT_LOOKUP' | 'TEACHER_PROFILE' | null = null;

    // "who is absent today" names neither students nor teachers: ask instead of guessing one list.
    if (WHO_ABSENT_BARE.test(message) && !/teacher|staff|student|bachch|class|section|\d/i.test(message)) {
      const reply = 'Which list do you want — absent students or absent teachers?';
      await remember(ctx, stateForTurn, { message, topicChanged: resolution.topicChanged, reply, intentId: null });
      return { type: 'text', reply, quickReplies: ['Absent students today', 'Absent teachers today'] };
    }

    if (!matchCommand(message) && (NAMED_ATTENDANCE_WORDS.test(message) || isReportCardRequest(message)) && !LIST_QUESTION_WORDS.test(message) && isIntentAllowed('STUDENT_LOOKUP', ctx.role)) {
      try {
        const qp = await extractQueryParams(message, ctx);
        const person = qp.studentName ?? qp.teacherName;
        if (person) {
          const probe = await peopleAssistantData.getStudentLookup(ctx, message);
          // A student only counts when the name matched for real, not as a "did you mean" guess.
          const exactStudent = probe.found && !probe.clarify?.question.startsWith("I couldn't find");
          if (exactStudent) {
            forcedIntent = 'STUDENT_LOOKUP';
          } else {
            // Not a student — maybe a teacher ("is Imran Qureshi absent today").
            const words = person.split(/\s+/).filter(Boolean).slice(0, 3);
            const teacher = await Teacher.findOne({
              schoolId: ctx.schoolId, isDeleted: false,
              $and: words.map((w) => ({ fullName: new RegExp(escapeRegex(w), 'i') })),
            }).select('_id').lean();
            if (teacher && isIntentAllowed('TEACHER_PROFILE', ctx.role)) {
              forcedIntent = 'TEACHER_PROFILE';
            } else if (qp.studentName && !qp.teacherName) {
              // A name close to it exists: ask, with those names to tap.
              if (probe.clarify?.options.length) {
                await remember(ctx, stateForTurn, { message, topicChanged: resolution.topicChanged, reply: probe.clarify.question, intentId: 'STUDENT_LOOKUP', params: qp });
                return { type: 'text', reply: probe.clarify.question, quickReplies: probe.clarify.options };
              }
              // Nobody by that name: say so plainly. Falling through would let a whole-school
              // count tool answer, and the model could pin those numbers on a stranger.
              const thought = await think();
              if (thought) return thought;
              const reply = `I couldn't find anyone named "${person}" in the student or teacher records. Please check the spelling, or give the admission number.`;
              await remember(ctx, stateForTurn, { message, topicChanged: resolution.topicChanged, reply, intentId: null });
              return { type: 'text', reply };
            }
          }
        }
      } catch (err) {
        logger.warn('[PrincipalAssistant] Named-person probe failed; using normal routing', { err: (err as Error).message });
      }
    }
    const forcedStudent = forcedIntent !== null;
    const deterministicDecision = forcedStudent
      ? ({ kind: 'intent', id: forcedIntent } as const)
      : (preWriteDeterministic ?? matchDeterministicRoute(message, ctx.role));

    // Nothing hand-written fits: the brain works it out. What follows is the fallback for when it can't.
    if (!deterministicDecision) {
      const thought = await think();
      if (thought) return thought;
    }

    if (!deterministicDecision && !openaiProvider.isAvailable()) {
      // Not one school word: the model would only have said "none" anyway, so
      // answer that without it rather than reporting an outage.
      if (local.concepts.size === 0) return { type: 'text', reply: cannedReply('out_of_scope', hindi) };
    }

    // Step 0 — Zero-LLM deterministic route first; otherwise ONE routing call decides:
    // open a screen, perform an action (preview/approve), answer a data question, or unsupported.
    let routing: Awaited<ReturnType<typeof routeMessage>>;
    try {
      routing = deterministicDecision
        ? { decision: deterministicDecision, usage: { content: '', model: 'deterministic-db', promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 } } as unknown as Awaited<ReturnType<typeof routeMessage>>
        : await routeMessage(
          message,
          {
            schoolId: ctx.schoolId,
            navigation: NAVIGATION_TARGETS.map((t) => ({ id: t.id, description: `${t.label} — ${t.description}` })),
            actions: principalAssistantActionService.listActions(ctx.role),
            // Only intents this role may use are even offered to the router.
            intents: allIntents.filter((i) => isIntentAllowed(i.id, ctx.role)).map((i) => ({ id: i.id, description: i.description })),
          },
          // A standalone question is routed without a hint from the previous one.
          resolution.topicChanged ? undefined : describeState(stateForTurn) || undefined,
          message === localMessage ? local : undefined,
        );
    } catch (err) {
      // The model being down must not surface as an outage: use the local router's first choice, else ask.
      logger.error('[PrincipalAssistant] Routing call failed', { schoolId: ctx.schoolId, err: (err as Error).message });
      const guess = bestLocalGuess(message === localMessage ? local : routeLocally(message, today), ctx.role);
      if (!guess) {
        return { type: 'text', reply: hindi ? REPHRASE_REPLY_HI : REPHRASE_REPLY, quickReplies: REPHRASE_CHIPS };
      }
      routing = {
        decision: guess,
        usage: { content: '', model: 'none', promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 },
      };
    }
    if (!deterministicDecision) {
      logger.info('[PrincipalAssistant] Tier 1 routing', {
        schoolId: ctx.schoolId, options: routing.optionCount, tokens: routing.usage.totalTokens, decision: `${routing.decision.kind}:${routing.decision.id ?? '-'}`,
      });
      if (routing.names) await seedQueryParamNames(message, ctx, routing.names);
    }
    const { kind, id: routedId } = routing.decision;

    const baseOutcome = { message, topicChanged: resolution.topicChanged };

    if (kind === 'navigate' && routedId) {
      const target = findNavigationTarget(routedId);
      if (target) {
        const reply = hindi ? `${target.label} खोल रहा हूँ…` : `Opening ${target.label}…`;
        await remember(ctx, stateForTurn, { ...baseOutcome, reply, intentId: null });
        return { type: 'navigate', reply, path: target.path, label: target.label };
      }
    }

    if (kind === 'action' && routedId) {
      let actionResult: ActionPreviewResult;
      try {
        actionResult = await principalAssistantActionService.previewForAction(routedId, message, ctx);
      } catch (err) {
        if (err instanceof AppError && err.statusCode < 500) throw err;
        report(err, ctx, `Could not prepare ${routedId}`);
        return { type: 'text', reply: ACTION_DOWN_REPLY };
      }
      await remember(ctx, stateForTurn, {
        ...baseOutcome, reply: actionResult.preview.title, intentId: null, pendingAction: { actionId: actionResult.actionId },
      });
      return {
        type: 'action_preview',
        actionId: actionResult.actionId,
        params: actionResult.params,
        preview: actionResult.preview,
      };
    }

    const intentId = kind === 'intent' && routedId ? routedId : UNSUPPORTED_INTENT;
    const routerUsage = routing.usage;
    const unsupported = hindi ? UNSUPPORTED_REPLY_HI : UNSUPPORTED_REPLY;

    if (intentId === UNSUPPORTED_INTENT) {
      const isDestructive = /\b(delete|wipe|drop|erase|destroy)\b.*\b(all|database|records|everyone|students?|teachers?)\b/i.test(message);
      // Only drafting / how-to / advice requests ("draft a circular about winter timings") get a model answer.
      const wantsGeneralAnswer = local.unsupportedReason === 'general' || local.concepts.has('DRAFT')
        || routeLocally(message, today).concepts.has('DRAFT');
      if (!isDestructive && !wantsGeneralAnswer) {
        return { type: 'text', reply: cannedReply('out_of_scope', hindi) };
      }
      if (!isDestructive && openaiProvider.isAvailable()) {
        try {
          const aiReply = await openaiProvider.complete({
            usage: { schoolId: ctx.schoolId, feature: 'principal_assistant' },
            tier: 'fast',
            systemPrompt:
              'You are the SchoolOS AI Copilot assisting a school leader or teacher. Act as a highly efficient administrative co-pilot, not a helpful guide. ' +
              'Answer general school-related questions (drafting circulars/notices, academic planning advice, teaching strategies, school policy templates, or explaining how to use SchoolOS) with professional brevity and functional accuracy in the same language (English, Hindi, or Hinglish) as the user. ' +
              'Eliminate conversational filler and fluff. Do not provide long how-to guides unless asked. Move directly to requesting missing parameters or formal approval. ' +
              'CRITICAL: Never invent or guess live database counts (attendance numbers, fee amounts, student marks). If the user is asking for live school records that were not matched, state plainly which specific class, student, or report to name.',
            userPrompt: message,
            temperature: 0.3,
            maxTokens: 350,
          });
          const text = ensureReply(aiReply.content);
          await remember(ctx, stateForTurn, { ...baseOutcome, reply: text, intentId: null });
          return {
            type: 'text',
            reply: text,
          };
        } catch (err) {
          logger.warn('[PrincipalAssistant] General school AI fallback failed', { err: (err as Error).message });
        }
      }
      logger.info('[PrincipalAssistant] Unsupported intent', { schoolId: ctx.schoolId });
      return { type: 'text', reply: unsupported };
    }

    const intent = allIntents.find((i) => i.id === intentId);
    if (!intent) return { type: 'text', reply: unsupported };

    // Backend permission gate — independent of the route guard and of the prompt.
    if (!isIntentAllowed(intentId, ctx.role)) {
      auditService.log({
        userId: ctx.userId, userDisplayName: ctx.displayName, action: 'ai_assistant.denied',
        resource: 'principal-assistant', resourceId: intentId, details: { role: ctx.role }, ip: ctx.ip, schoolId: ctx.schoolId,
      });
      return { type: 'text', reply: "You don't have access to that information." };
    }
    if (SENSITIVE_INTENTS.has(intentId)) {
      auditService.log({
        userId: ctx.userId, userDisplayName: ctx.displayName, action: 'ai_assistant.queried',
        resource: 'principal-assistant', resourceId: intentId, details: { question: message.slice(0, 200) }, ip: ctx.ip, schoolId: ctx.schoolId,
      });
    }

    try {
      if (intentId === 'ATTENTION_ALERTS') {
        const reply = ensureReply(await buildAlertsReply(ctx));
        await remember(ctx, stateForTurn, { ...baseOutcome, reply, intentId });
        return { type: 'text', reply };
      }
      if (intentId === 'DAILY_BRIEFING') {
        const reply = ensureReply(await buildMorningBriefing(ctx));
        await remember(ctx, stateForTurn, { ...baseOutcome, reply, intentId });
        return { type: 'text', reply };
      }

      // A generic "today's attendance" ask is answered with a short scope
      // question instead of one long narrative covering students, teachers,
      // and class extremes all at once.
      if (intentId === 'ATTENDANCE_SUMMARY') {
        await remember(ctx, stateForTurn, { ...baseOutcome, reply: ATTENDANCE_SCOPE_QUESTION, intentId });
        return { type: 'text', reply: ATTENDANCE_SCOPE_QUESTION, quickReplies: ['Students', 'Teachers', 'Both'] };
      }

      // Step 2 — fetch only the data this intent needs (backend does all the math).
      let data: unknown;
      try {
        data = await intent.fetchData(ctx, message);
      } catch (err) {
        logger.error('[PrincipalAssistant] Data fetch failed', { schoolId: ctx.schoolId, intent: intentId, err: (err as Error).message });
        return { type: 'text', reply: SOURCE_DOWN_REPLY };
      }

      // A fetcher that needs the Principal to pick (e.g. two students with one name)
      // returns the question + options; remember the named student & module so a
      // follow-up like "7 A" resolves cleanly without losing context.
      const clarify = (data as { clarify?: { question: string; options: string[] } } | null)?.clarify;
      if (clarify?.options?.length) {
        const qpClarify = await extractQueryParams(message, ctx).catch(() => undefined);
        await remember(ctx, stateForTurn, {
          ...baseOutcome,
          reply: clarify.question,
          intentId,
          params: qpClarify,
        });
        return { type: 'text', reply: clarify.question, quickReplies: clarify.options };
      }

      // A one-day attendance answer is stated by code, not by the model: "is X present today"
      // must never be phrased from numbers it could mix up with the rest of the class.
      const direct = (data as { directAnswer?: string } | null)?.directAnswer;
      if (direct) {
        const matched = (data as { matches?: StudentMatch[] }).matches;
        await remember(ctx, stateForTurn, {
          ...baseOutcome, reply: direct, intentId,
          params: await extractQueryParams(message, ctx).catch(() => undefined),
          matchedStudent: matched?.length === 1 ? { name: matched[0].name, className: matched[0].class, section: matched[0].section } : null,
          dateRange: null,
        });
        return { type: 'text', reply: direct };
      }

      // Step 3 — the reply is written by code (reply-templates.ts). A model writes it only when the
      // Principal asks for reasoning — why / explain / compare / suggest — and then sees compact JSON.
      const writeUp = needsModelWriteUp(message) && openaiProvider.isAvailable();
      const codeText = writeUp ? null : (formatDeterministicData(intentId, data, hindi, message) ?? renderGeneric(intentId, data, hindi));
      let reply: string;
      let totalTokens = routerUsage.totalTokens;
      if (codeText) {
        reply = codeText;
      } else if (!openaiProvider.isAvailable()) {
        reply = renderGeneric(intentId, data, hindi) ?? plainFallback(data);
      } else {
        try {
          const result = await openaiProvider.complete({
            usage: { schoolId: ctx.schoolId, feature: 'principal_assistant' },
            tier: REASONING_INTENTS.has(intentId) ? 'reasoning' : 'fast',
            systemPrompt: buildWriteUpSystemPrompt(),
            userPrompt: `Data: ${compactJson(data)}\nQuestion: ${message}\nReply in ${hindi ? 'Hindi (Devanagari script)' : 'English'}.`,
            temperature: 0.3,
            maxTokens: 350,
          });
          totalTokens += result.totalTokens;
          reply = ensureReply(result.content);
          if (reply === FALLBACK_REPLY) reply = renderGeneric(intentId, data, hindi) ?? plainFallback(data);
        } catch (err) {
          logger.error('[PrincipalAssistant] Write-up failed — returning the data as text', { schoolId: ctx.schoolId, err: (err as Error).message });
          reply = renderGeneric(intentId, data, hindi) ?? plainFallback(data);
        }
      }

      logger.info('[PrincipalAssistant] Chat answered', {
        schoolId: ctx.schoolId, userId: ctx.userId, intent: intentId, totalTokens,
        carried: resolution.carried, topicChanged: resolution.topicChanged,
      });

      // Remember who/what this answer was about so the next short message can build on it.
      type Period = { label: string; from: string; to: string };
      const params = await extractQueryParams(message, ctx).catch(() => null);
      const matches = (data as { matches?: (StudentMatch & { attendance?: { period?: Period } })[] } | null)?.matches;
      const rangeFromData = (data as { period?: Period } | null)?.period ?? matches?.[0]?.attendance?.period;
      await remember(ctx, stateForTurn, {
        ...baseOutcome,
        reply,
        intentId,
        params: params ?? undefined,
        matchedStudent: matches?.length === 1 ? { name: matches[0].name, className: matches[0].class, section: matches[0].section } : null,
        dateRange: rangeFromData ?? null,
      });

      return { type: 'text', reply };
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error('[PrincipalAssistant] Unexpected failure', { schoolId: ctx.schoolId, intent: intentId, err: (err as Error).message });
      return { type: 'text', reply: SOURCE_DOWN_REPLY };
    }
  },
};
