import type {
  MemoryContradiction,
  MemoryScope,
  MemorySubject,
  MemoryWorkStateFact,
  PersonMemoryFacts,
} from "@reintersect/agent-memory";
import type { ModelMessage } from "ai";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import { AgentMemory, queryEntityCandidates } from "@reintersect/agent-memory";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe } from "effect";
import { memoryExtrasOn } from "#memory/extrasFlag";

export const MEMORY_EXTRAS_PEOPLE_LIMIT = 6;

export const MEMORY_EXTRAS_FACT_FLOOR = 2;

const PERSON_MENTION = /<Mention\s+type="person"\s+id="([^"]+)"/gu;

const mentionedMemberIds = (text: string) =>
  pipe(
    [...text.matchAll(PERSON_MENTION)],
    Array.filterMap((match) => Option.fromNullable(match[1])),
    Array.dedupe,
  );

export const MEMORY_LAST_TIME_WINDOW = Duration.days(7);

const MEMORY_EXTRAS_JOB = "ai.memoryBlock";

export interface MemoryBlockExtras {
  readonly contradiction: Option.Option<MemoryContradiction>;
  readonly lastTime: Option.Option<MemoryWorkStateFact>;
  readonly people: ReadonlyArray<PersonMemoryFacts>;
}

export const NO_MEMORY_BLOCK_EXTRAS: MemoryBlockExtras = {
  contradiction: Option.none(),
  lastTime: Option.none(),
  people: Array.empty<PersonMemoryFacts>(),
};

export const memoryExtrasPeopleLines = ({ people }: MemoryBlockExtras) =>
  people.length + Array.reduce(people, 0, (total, { facts }) => total + facts.length);

export const memoryExtrasRecord = (extras: MemoryBlockExtras) => ({
  contradiction: Option.isSome(extras.contradiction),
  lastTime: Option.isSome(extras.lastTime),
  peopleCount: extras.people.length,
});

const firstTurn = (messages: ReadonlyArray<ModelMessage>) =>
  Array.filter(messages, ({ role }) => role === "user").length === 1 &&
  !Array.some(messages, ({ role }) => role === "assistant");

const memberScopeOf = (scopes: ReadonlyArray<MemoryScope>, memberId: string) =>
  Array.findFirst(scopes, (scope) => scope.kind === "member" && scope.memberId === memberId);

const touchesQuery = (fact: MemoryWorkStateFact, query: string) => {
  const asked = HashSet.fromIterable(queryEntityCandidates(query));

  return Array.some(fact.entities, (entity) => HashSet.has(asked, entity));
};

interface SurfaceContradictionOptions {
  readonly conversationId: string;
  readonly subject: MemorySubject;
}

const surfaceContradiction = Effect.fn("ai.memoryBlockExtras.contradiction")(function* ({
  conversationId,
  subject,
}: SurfaceContradictionOptions) {
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;

  const taken = yield* agentMemory.contradictions.take({ memberId: subject.memberId });

  yield* Option.match(taken, {
    onNone: () => Effect.void,
    onSome: (contradiction) =>
      analytics.forSubject(subject).capture("agent_memory_contradiction_surfaced", {
        conversation_id: conversationId,
        previous_memory_id: contradiction.previous.id,
        new_memory_id: contradiction.latest.id,
      }),
  });

  return taken;
});

interface LastTimeOptions {
  readonly query: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

const lastTimeFact = Effect.fn("ai.memoryBlockExtras.lastTime")(function* ({
  query,
  scopes,
  subject,
}: LastTimeOptions) {
  const agentMemory = yield* AgentMemory;

  const scope = memberScopeOf(scopes, subject.memberId);

  if (Option.isNone(scope)) return Option.none<MemoryWorkStateFact>();

  const nowMillis = yield* Clock.currentTimeMillis;
  const found = yield* agentMemory.latestWorkState({
    notBefore: new Date(nowMillis - Duration.toMillis(MEMORY_LAST_TIME_WINDOW)),
    scope: scope.value,
    subject,
  });

  return Option.filter(found, (fact) => touchesQuery(fact, query));
});

export interface LoadMemoryBlockExtrasOptions {
  readonly context: AgentMemoryToolContextValue;
  readonly conversationId: string;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly query: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

export const loadMemoryBlockExtras = Effect.fn("ai.memoryBlockExtras.load")(function* ({
  context,
  conversationId,
  messages,
  query,
  scopes,
  subject,
}: LoadMemoryBlockExtrasOptions) {
  const agentMemory = yield* AgentMemory;

  const extrasOn = yield* memoryExtrasOn({
    job: MEMORY_EXTRAS_JOB,
    organizationId: subject.orgId,
    userId: subject.userId,
  });

  if (!extrasOn) return NO_MEMORY_BLOCK_EXTRAS;

  if (!context.privateConversation) {
    const memberIds = pipe(
      [...context.participantMemberIds, ...mentionedMemberIds(query)],
      Array.dedupe,
      Array.take(MEMORY_EXTRAS_PEOPLE_LIMIT),
    );
    const people = yield* agentMemory.people.facts({ memberIds, scopes, subject });

    return { ...NO_MEMORY_BLOCK_EXTRAS, people };
  }

  if (Option.isNone(memberScopeOf(scopes, subject.memberId))) return NO_MEMORY_BLOCK_EXTRAS;

  const [contradiction, lastTime] = yield* Effect.all(
    [
      surfaceContradiction({ conversationId, subject }),
      firstTurn(messages)
        ? lastTimeFact({ query, scopes, subject })
        : Effect.succeed(Option.none<MemoryWorkStateFact>()),
    ],
    { concurrency: "unbounded" },
  );

  return { ...NO_MEMORY_BLOCK_EXTRAS, contradiction, lastTime };
});
