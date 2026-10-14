import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import { scopeKey } from "@reintersect/agent-memory";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { DECISION_MEMORY_CONTEXT_MAX_LENGTH } from "@reintersect/decisions";
import { externalReferenceText } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { logMemoryExtrasOff, memoryExtrasEnabled } from "#memory/extrasFlag";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { circleFirst, retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { CONNECT_CROSSABLE_MEMORY_PROVENANCE_WHERE } from "#services/connectedCircles";

const DECISION_MEMORY_JOB = "gather-post-decision";

const BACKGROUND_HEADING = "Background from memory:";

const MEMORY_QUERY_TIMEOUT = "3 seconds";

const MEMORY_CONTEXT_FACT_LIMIT = 8;

const MEMORY_RETRIEVAL_CANDIDATE_LIMIT = MEMORY_CONTEXT_FACT_LIMIT * 4;

const TITLE_QUERY_LIMIT = 200;

const BODY_QUERY_LIMIT = 600;

const CLOSEOUT_QUERY_LIMIT = 400;

const segmentText = (segment: ProjectedSegment) => {
  if (segment.type === "text") return segment.text;
  if (segment.type === "mention") return segment.attrs.text ?? "";
  return externalReferenceText(segment.attrs);
};

const normalizeSegments = (segments: readonly ProjectedSegment[]) =>
  pipe(segments, Array.map(segmentText), Array.join(""), (text) =>
    text.replace(/\s+/gu, " ").trim(),
  );

const bounded = (text: string, maxLength: number) => text.slice(0, maxLength).trimEnd();

interface EligibleProvenanceOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly connectedCircle: boolean;
  readonly referenceTime: Date;
}

const eligibleProvenanceWhere = ({
  circleIds,
  connectedCircle,
  referenceTime,
}: EligibleProvenanceOptions): Prisma.AgentMemoryProvenanceWhereInput => ({
  conversationId: null,
  observedAt: { lte: referenceTime },
  ...(connectedCircle ? CONNECT_CROSSABLE_MEMORY_PROVENANCE_WHERE : {}),
  AND: [
    { OR: [{ postId: null }, { post: { teamId: { in: [...circleIds] } } }] },
    { OR: [{ callId: null }, { call: { teamId: { in: [...circleIds] } } }] },
  ],
});

interface MemoryLine {
  readonly id: string;
  readonly kind: string;
  readonly observedAt: Date;
  readonly sourceKind: string;
  readonly text: string;
}

const renderMemoryLine = ({ id, kind, observedAt, sourceKind, text }: MemoryLine) =>
  `- [id=${id}; kind=${kind}; observedAt=${observedAt.toISOString()}; sourceKind=${sourceKind}] ${text}`;

const withinBudget = (facts: ReadonlyArray<MemoryLine>) =>
  Array.reduce(
    facts,
    { kept: Array.empty<string>(), length: BACKGROUND_HEADING.length },
    (budget, fact) => {
      const line = renderMemoryLine(fact);

      return budget.length + line.length + 1 > DECISION_MEMORY_CONTEXT_MAX_LENGTH
        ? budget
        : { kept: [...budget.kept, line], length: budget.length + line.length + 1 };
    },
  ).kept;

export interface GatherRelatedMemoriesOptions {
  readonly connectedCircle: boolean;
  readonly organizationId: string;
  readonly postId: string;
  readonly requestedBy: string;
  readonly teamId: string;
  readonly referenceTime: string;
  readonly title: readonly ProjectedSegment[];
  readonly body: readonly ProjectedSegment[];
  readonly closeout: readonly ProjectedSegment[];
}

export const gatherRelatedMemories = Effect.fn("decision.gatherRelatedMemories")(function* ({
  body,
  closeout,
  connectedCircle,
  organizationId,
  postId,
  referenceTime,
  requestedBy,
  teamId,
  title,
}: GatherRelatedMemoriesOptions) {
  const db = yield* PrismaService;

  return yield* Effect.gen(function* () {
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

    const resolver = yield* db.member.findFirst({
      where: { id: requestedBy, organizationId },
      select: { id: true, userId: true },
    });

    if (resolver === null) return Option.none<string>();

    const circleScope: MemoryScope = { kind: "circle", organizationId, teamId };
    const ownScopes: ReadonlyArray<MemoryScope> = connectedCircle
      ? [circleScope]
      : [circleScope, { kind: "workspace", organizationId }];
    const publicScopes = yield* publicCircleMemoryScopes({
      organizationId,
      circleId: teamId,
      connected: connectedCircle,
    });
    const scopes = [...ownScopes, ...publicScopes];
    const publicKeys = HashSet.fromIterable(Array.map(publicScopes, scopeKey));
    const subject = { memberId: resolver.id, orgId: organizationId, userId: resolver.userId };
    const query = [
      `Title: ${bounded(normalizeSegments(title), TITLE_QUERY_LIMIT)}`,
      `Body: ${bounded(normalizeSegments(body), BODY_QUERY_LIMIT)}`,
      `Closeout: ${bounded(normalizeSegments(closeout), CLOSEOUT_QUERY_LIMIT)}`,
    ].join("\n");
    const retrieved = yield* retrieveCircleFirst({
      entityIndex: false,
      hops: 0,
      limit: MEMORY_RETRIEVAL_CANDIDATE_LIMIT,
      query,
      ownScopes,
      publicScopes,
      subject,
    });

    if (retrieved.length === 0) return Option.none<string>();

    const now = new Date(yield* Clock.currentTimeMillis);
    const eligibleProvenance = eligibleProvenanceWhere({
      circleIds: [teamId, ...Array.map(publicScopes, ({ teamId: circleId }) => circleId)],
      connectedCircle,
      referenceTime: new Date(referenceTime),
    });
    const rows = yield* db.agentMemory.findMany({
      where: {
        id: { in: retrieved.map(({ id }) => id) },
        ...AGENT_MEMORY_CURRENT_WHERE,
        ...agentMemoryAccessibleBy(subject),
        scopeKey: { in: scopes.map(scopeKey) },
        AND: [
          { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
          { provenance: { none: { postId } } },
          { provenance: { some: eligibleProvenance } },
        ],
      },
      select: {
        id: true,
        kind: true,
        text: true,
        scopeKey: true,
        provenance: {
          where: eligibleProvenance,
          orderBy: [{ observedAt: "desc" }, { sourceKind: "asc" }, { id: "asc" }],
          take: 1,
          select: { observedAt: true, sourceKind: true },
        },
      },
    });
    const rowsById = HashMap.fromIterable(rows.map((row) => [row.id, row] as const));
    const facts = pipe(
      retrieved,
      Array.filterMap(({ id }) =>
        pipe(
          HashMap.get(rowsById, id),
          Option.flatMap((row) =>
            pipe(
              Array.head(row.provenance),
              Option.map((provenance) => ({
                id: row.id,
                kind: row.kind,
                observedAt: provenance.observedAt,
                sourceKind: provenance.sourceKind,
                text: row.text,
                fromPublicCircle: HashSet.has(publicKeys, row.scopeKey),
              })),
            ),
          ),
        ),
      ),
      Array.partition(({ fromPublicCircle }) => fromPublicCircle),
      ([own, publicFacts]) => circleFirst({ own, publicFacts, limit: MEMORY_CONTEXT_FACT_LIMIT }),
    );
    const lines = withinBudget(facts);

    if (!Array.isNonEmptyReadonlyArray(lines)) return Option.none<string>();

    yield* Effect.annotateCurrentSpan({
      "decision.memory.circle_only": connectedCircle,
      "decision.memory.lines": lines.length,
    });

    return Option.some(`${BACKGROUND_HEADING}\n${lines.join("\n")}`);
  }).pipe(
    Effect.timeoutOption(MEMORY_QUERY_TIMEOUT),
    Effect.map(Option.flatten),
    Effect.catchAll(() =>
      Effect.logWarning("Could not read the memory background for a decision").pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );
});
