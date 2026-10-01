import type { MemoryScope } from "@reintersect/agent-memory";
import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { DECISION_MEMORY_CONTEXT_MAX_LENGTH } from "@reintersect/decisions";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { logMemoryExtrasOff, memoryExtrasEnabled } from "#memory/extrasFlag";
import { logMemoryOff, memoryEnabled } from "#memory/flag";

const DECISION_MEMORY_JOB = "gather-post-decision";

const BACKGROUND_HEADING = "Background from memory:";

const ENTITY_PAGE_LIMIT = 3;

const MENTIONED_PEOPLE_LIMIT = 5;

const mentionedMemberId = (segment: ProjectedSegment) =>
  segment.type === "mention" && segment.attrs.itemType === "person"
    ? Option.some(segment.attrs.id)
    : Option.none();

interface BackgroundLine {
  readonly entity: string;
  readonly text: string;
}

const withinBudget = (lines: ReadonlyArray<BackgroundLine>) =>
  Array.reduce(
    lines,
    { kept: Array.empty<string>(), length: BACKGROUND_HEADING.length },
    (budget, { entity, text }) => {
      const line = `- ${entity}: ${text}`;

      return budget.length + line.length + 1 > DECISION_MEMORY_CONTEXT_MAX_LENGTH
        ? budget
        : { kept: [...budget.kept, line], length: budget.length + line.length + 1 };
    },
  ).kept;

export interface GatherRelatedMemoriesOptions {
  readonly organizationId: string;
  readonly projectedSegments: readonly ProjectedSegment[];
  readonly requestedBy: string;
  readonly teamId: string;
}

export const gatherRelatedMemories = Effect.fn("decision.gatherRelatedMemories")(
  function* ({
    organizationId,
    projectedSegments,
    requestedBy,
    teamId,
  }: GatherRelatedMemoriesOptions) {
    const db = yield* PrismaService;
    const agentMemory = yield* AgentMemory;

    const memoryOn = yield* memoryEnabled({ organizationId });

    if (!memoryOn) {
      return yield* logMemoryOff({ job: DECISION_MEMORY_JOB, organizationId }).pipe(
        Effect.as(Option.none<string>()),
      );
    }

    const extrasOn = yield* memoryExtrasEnabled({ organizationId });

    if (!extrasOn) {
      return yield* logMemoryExtrasOff({ job: DECISION_MEMORY_JOB, organizationId }).pipe(
        Effect.as(Option.none<string>()),
      );
    }

    const mentionedMemberIds = pipe(
      projectedSegments,
      Array.filterMap(mentionedMemberId),
      Array.dedupe,
      Array.take(MENTIONED_PEOPLE_LIMIT),
    );
    const [members, circle] = yield* Effect.all([
      db.member.findMany({
        where: { id: { in: [requestedBy, ...mentionedMemberIds] }, organizationId },
        include: { user: true },
      }),
      db.team.findFirst({ where: { id: teamId, orgId: organizationId }, select: { name: true } }),
    ]);
    const resolver = Array.findFirst(members, (member) => member.id === requestedBy);

    if (Option.isNone(resolver)) return Option.none<string>();

    const scopes: ReadonlyArray<MemoryScope> = [
      { kind: "circle", organizationId, teamId },
      { kind: "workspace", organizationId },
    ];
    const subject = {
      memberId: requestedBy,
      orgId: organizationId,
      userId: resolver.value.userId,
    };
    const entities = pipe(
      members,
      Array.filter((member) => Array.contains(mentionedMemberIds, member.id)),
      Array.map((member) => userDisplayName(member.user)),
      Array.appendAll(Array.map(Array.fromNullable(circle), ({ name }) => name)),
      Array.dedupe,
    );
    const pages = yield* Effect.forEach(
      entities,
      (entity) => agentMemory.entities.page({ entity, limit: ENTITY_PAGE_LIMIT, scopes, subject }),
      { concurrency: "unbounded" },
    );
    const lines = withinBudget(
      Array.flatMap(pages, (page) =>
        Array.map(page.facts, (fact): BackgroundLine => ({ entity: page.entity, text: fact.text })),
      ),
    );

    if (!Array.isNonEmptyReadonlyArray(lines)) return Option.none<string>();

    yield* Effect.annotateCurrentSpan({
      "decision.memory.entities": entities.length,
      "decision.memory.lines": lines.length,
    });

    return Option.some(`${BACKGROUND_HEADING}\n${lines.join("\n")}`);
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not read the memory background for a decision", { cause }).pipe(
      Effect.as(Option.none<string>()),
    ),
  ),
);
