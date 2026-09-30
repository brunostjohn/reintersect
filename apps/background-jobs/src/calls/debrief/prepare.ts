import type {
  CallDebriefCandidate,
  CallDebriefCandidateGroup,
  CallDebriefCarried,
  CallSummary,
} from "@reintersect/calls";
import type { DebriefContext, DebriefMemory } from "./types";
import { buildCallDebriefPrompt, CALL_DEBRIEF_LIMITS } from "@reintersect/calls";
import { Array, DateTime, Option, Order, pipe } from "effect";
import { debriefContentTokens, tokenOverlap } from "./tokens";

const MEMORY_ID = /^[A-Za-z0-9]+$/;

const MEMORY_ALIAS_PREFIX = "mem_";

const RESTATED_MIN_OVERLAP = 0.6;

const OWNER_PREFIX = /^[^:\n]{1,60}:\s+/u;

const UTC = "UTC";

const GROUP_RANK = {
  fact: 0,
  promise: 1,
  commitment: 2,
  continuity: 3,
  consistency: 4,
} as const satisfies Record<CallDebriefCandidateGroup, number>;

const ELLIPSIS = "…";

const zonedDay = (date: Date, timeZone: string) =>
  pipe(
    DateTime.makeZoned(date, { timeZone }),
    Option.orElse(() => DateTime.makeZoned(date, { timeZone: UTC })),
    Option.map(DateTime.formatIsoDate),
    Option.getOrElse(() => DateTime.formatIsoDateUtc(DateTime.unsafeMake(date))),
  );

const dueDay = (dueAt: Date) => DateTime.formatIsoDateUtc(DateTime.unsafeMake(dueAt));

const isOverdue = (dueAt: Date | null, today: string) => dueAt !== null && dueDay(dueAt) < today;

const BY_GROUP_THEN_NEWEST = Order.combine(
  Order.mapInput(Order.number, (memory: DebriefMemory) => GROUP_RANK[memory.group]),
  Order.reverse(Order.mapInput(Order.Date, (memory: DebriefMemory) => memory.source.observedAt)),
);

const OVERDUE_THEN_DUE_THEN_NEWEST = Order.combineAll([
  Order.mapInput(Order.reverse(Order.boolean), (item: CallDebriefCarried) => item.overdue),
  Order.mapInput(Order.boolean, (item: CallDebriefCarried) => item.due === null),
  Order.mapInput(Order.string, (item: CallDebriefCarried) => item.due ?? ""),
  Order.reverse(Order.mapInput(Order.Date, (item: CallDebriefCarried) => item.source.at)),
]);

type DebriefClock = Pick<DebriefContext, "now" | "timeZone">;

const usableMemories = (memories: readonly DebriefMemory[]) =>
  pipe(
    memories,
    Array.filter(({ id }) => MEMORY_ID.test(id)),
    Array.sort(BY_GROUP_THEN_NEWEST),
    Array.dedupeWith((left, right) => left.id === right.id),
  );

interface DebriefCandidatesOptions extends DebriefClock {
  readonly memories: readonly DebriefMemory[];
  readonly consistencyEnabled: boolean;
}

const debriefCandidates = ({
  memories,
  consistencyEnabled,
  now,
  timeZone,
}: DebriefCandidatesOptions) => {
  const today = zonedDay(now, timeZone);

  return pipe(
    usableMemories(memories),
    Array.filter(({ group }) => consistencyEnabled || group !== "consistency"),
    Array.map(
      (memory, index): CallDebriefCandidate => ({
        alias: `${MEMORY_ALIAS_PREFIX}${index + 1}`,
        memoryId: memory.id,
        group: memory.group,
        text: memory.text,
        sourceLabel: memory.source.label,
        observedOn: zonedDay(memory.source.observedAt, timeZone),
        dueOn: memory.dueAt === null ? null : dueDay(memory.dueAt),
        overdue: isOverdue(memory.dueAt, today),
        replacedBy: memory.replacedBy,
        company: memory.company,
      }),
    ),
  );
};

const restatedOnCall = (text: string, summary: CallSummary) => {
  const tokens = debriefContentTokens(text.replace(OWNER_PREFIX, ""));

  return Array.some(
    summary.nextSteps,
    (step) => tokenOverlap(tokens, debriefContentTokens(step.text)) >= RESTATED_MIN_OVERLAP,
  );
};

const clipCarriedText = (text: string) => {
  const trimmed = text.trim();

  if (trimmed.length <= CALL_DEBRIEF_LIMITS.carriedText) return trimmed;

  return `${trimmed.slice(0, CALL_DEBRIEF_LIMITS.carriedText - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
};

interface CarriedLedgerOptions extends DebriefClock {
  readonly memories: readonly DebriefMemory[];
  readonly summary: CallSummary;
}

const carriedLedger = ({ memories, summary, now, timeZone }: CarriedLedgerOptions) => {
  const today = zonedDay(now, timeZone);

  return pipe(
    usableMemories(memories),
    Array.filter(({ group }) => group === "promise" || group === "commitment"),
    Array.filter(({ text }) => !restatedOnCall(text, summary)),
    Array.map(
      (memory): CallDebriefCarried => ({
        memoryId: memory.id,
        side: memory.group === "promise" ? "them" : "us",
        text: clipCarriedText(memory.text),
        due: memory.dueAt === null ? null : dueDay(memory.dueAt),
        overdue: isOverdue(memory.dueAt, today),
        source: { callId: memory.source.callId, at: memory.source.observedAt },
      }),
    ),
    Array.sort(OVERDUE_THEN_DUE_THEN_NEWEST),
    Array.take(CALL_DEBRIEF_LIMITS.carried),
  );
};

export const prepareCallDebrief = (context: DebriefContext) => {
  const candidates = debriefCandidates(context);
  const carried = carriedLedger(context);
  const prompt = buildCallDebriefPrompt({
    circleName: context.circleName,
    callTitle: context.callTitle,
    callDate: zonedDay(context.heldAt, context.timeZone),
    today: zonedDay(context.now, context.timeZone),
    conversation: context.conversation,
    participants: context.participants,
    counterparts: context.counterparts,
    summary: context.summary,
    segments: context.segments,
    candidates,
    consistencyEnabled: context.consistencyEnabled,
  });

  return { candidates, carried, prompt };
};
