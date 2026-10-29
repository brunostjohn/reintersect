import type { StoryUnitPageOptions, StoryUnitSourceOptions } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { gateOfCodingSession } from "#stories/access/gateOf";
import { CODING_SESSION_PROMPT_SCAN, codingSessionPrompts } from "./codingPrompts.ts";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { codingSessionEligibility } from "./eligibility.ts";
import { loadUnitEntityKeys, unitKeysOf } from "./featureKeys.ts";
import { codingSessionUnitText } from "./text.ts";
import { codingSessionUnitKey } from "./types.ts";

const CODING_SESSION_UNIT_SELECT = {
  id: true,
  memberId: true,
  createdAt: true,
  lastEventAt: true,
  events: {
    where: { role: "person" },
    orderBy: { seq: "asc" },
    take: CODING_SESSION_PROMPT_SCAN,
    select: { seq: true, text: true },
  },
} satisfies Prisma.AgentCodingSessionSelect;

export const codingSessionUnits = Effect.fn("stories.units.codingSessions")(function* ({
  organizationId,
  ids,
}: StoryUnitSourceOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  const sessionIds = Array.dedupe(ids);
  const rows = yield* db.agentCodingSession.findMany({
    where: { id: { in: sessionIds }, organizationId },
    select: CODING_SESSION_UNIT_SELECT,
  });
  const turns = yield* db.agentCodingSessionEvent.groupBy({
    by: ["sessionId", "role"],
    where: { sessionId: { in: sessionIds }, role: { in: ["person", "agent"] } },
    _min: { seq: true },
    _max: { seq: true },
  });
  const entityKeys = yield* loadUnitEntityKeys({
    organizationId,
    where: { codingSessionId: { in: sessionIds } },
    sourceOf: (row) => Option.fromNullable(row.codingSessionId),
  });

  const firstPromptSeqs = HashMap.fromIterable(
    Array.filterMap(turns, ({ sessionId, role, _min }) =>
      Option.map(
        Option.filter(Option.fromNullable(_min.seq), () => role === "person"),
        (seq) => [sessionId, seq] as const,
      ),
    ),
  );
  const answeredIds = HashSet.fromIterable(
    Array.filterMap(turns, ({ sessionId, role, _max }) =>
      Option.liftPredicate(
        sessionId,
        () =>
          role === "agent" &&
          Option.exists(
            Option.all([Option.fromNullable(_max.seq), HashMap.get(firstPromptSeqs, sessionId)]),
            ([lastAnswer, firstPrompt]) => lastAnswer > firstPrompt,
          ),
      ),
    ),
  );

  return Array.map(rows, (row) => {
    const prompts = codingSessionPrompts(row.events);

    return storyUnitOf({
      organizationId,
      kind: "codingSession",
      sourceKey: codingSessionUnitKey(row.id),
      sourceId: row.id,
      gate: gateOfCodingSession({ memberId: row.memberId }),
      eligibility: codingSessionEligibility({
        prompted: Array.isNonEmptyReadonlyArray(prompts),
        answered: HashSet.has(answeredIds, row.id),
      }),
      text: codingSessionUnitText(prompts),
      startedAt: row.createdAt,
      lastActivityAt: row.lastEventAt,
      participantIds: [row.memberId],
      entityKeys: unitKeysOf(entityKeys, row.id),
      resourceKeys: [],
    });
  });
});

export const codingSessionUnitPage = Effect.fn("stories.units.codingSessionPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentCodingSession.findMany({
    where: {
      organizationId,
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ at, id }) => ({
          OR: [{ updatedAt: { gt: new Date(at) } }, { updatedAt: new Date(at), id: { gt: id } }],
        }),
      }),
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, updatedAt: true },
  });
  const units = yield* codingSessionUnits({
    organizationId,
    ids: Array.map(rows, ({ id }) => id),
  });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, updatedAt }) => feedCursor(updatedAt, id),
  });
});
