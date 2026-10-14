import type { MemoryScope } from "@reintersect/agent-memory";
import { scopeKey } from "@reintersect/agent-memory";
import { agentMemoryAccessibleBy, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { memoryEnabled } from "#memory/flag";
import { memoryDecisionsInCircle } from "#memory/memoryDecisions";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { circleFirst, retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { clip } from "#memory/transcript";
import { sharedConversationIds } from "#referenceContext/connected";
import { crossableMemoryIds } from "#services/connectedCircles";

const CONTEXT_MEMORY_CANDIDATES = 8;
const CONTEXT_MEMORY_HOPS = 1;
const CONTEXT_MEMORY_KEEP = 6;
const CONTEXT_DECISION_KEEP = 3;
const CONTEXT_MEMORY_TEXT_MAX_CHARS = 240;
const CONTEXT_MEMORY_TOTAL_MAX_CHARS = 2000;
const THREAD_HEAD_QUERY_MAX_CHARS = 400;
const ELLIPSIS = "…";

export interface ContextMemory {
  readonly id: string;
  readonly key: string;
  readonly recordedOn: string;
  readonly text: string;
}

export interface ContextDecision {
  readonly decisionId: string;
  readonly key: string;
  readonly outcome: string;
  readonly settledOn: string;
  readonly title: string;
}

export interface ContextMemoryRecord {
  readonly externalRef: string;
  readonly title: string;
  readonly url: string | null;
}

export interface GatherContextMemoryOptions {
  readonly authorMemberId: string;
  readonly connectedPeerId: Option.Option<string>;
  readonly organizationId: string;
  readonly record: ContextMemoryRecord;
  readonly teamId: string;
  readonly threadHead: string;
  readonly userId: string;
}

const EMPTY_CONTEXT = {
  decisions: Array.empty<ContextDecision>(),
  memories: Array.empty<ContextMemory>(),
};

const shorten = (text: string) =>
  text.length <= CONTEXT_MEMORY_TEXT_MAX_CHARS
    ? text
    : `${text.slice(0, CONTEXT_MEMORY_TEXT_MAX_CHARS - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const withinBudget = <A>(items: ReadonlyArray<A>, size: (item: A) => number, start: number) =>
  Array.reduce(items, { kept: Array.empty<A>(), used: start }, (state, item) =>
    state.used + size(item) > CONTEXT_MEMORY_TOTAL_MAX_CHARS
      ? state
      : { kept: Array.append(state.kept, item), used: state.used + size(item) },
  );

export const gatherContextMemory = Effect.fn("referenceContext.memory.gather")(function* ({
  authorMemberId,
  connectedPeerId,
  organizationId,
  record,
  teamId,
  threadHead,
  userId,
}: GatherContextMemoryOptions) {
  const db = yield* PrismaService;

  if (!(yield* memoryEnabled({ organizationId, userId }))) return EMPTY_CONTEXT;

  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId };
  const workspaceScope: MemoryScope = { kind: "workspace", organizationId };
  const ownScopes = Option.match(connectedPeerId, {
    onNone: () => [circleScope, workspaceScope],
    onSome: () => [circleScope],
  });
  const publicScopes = yield* publicCircleMemoryScopes({
    organizationId,
    circleId: teamId,
    connected: Option.isSome(connectedPeerId),
  });
  const publicKeys = HashSet.fromIterable(Array.map(publicScopes, scopeKey));
  const subject = { memberId: authorMemberId, orgId: organizationId, userId };
  const aboutRecord = (scopes: ReadonlyArray<MemoryScope>) =>
    Effect.if(Array.isNonEmptyReadonlyArray(scopes), {
      onTrue: () =>
        db.agentMemory.findMany({
          where: {
            organizationId,
            scopeKey: { in: Array.map(scopes, scopeKey) },
            forgottenAt: null,
            retiredAt: null,
            supersededAt: null,
            AND: [agentMemoryAccessibleBy(subject)],
            provenance: {
              some: {
                OR: [
                  { externalRef: record.externalRef },
                  ...(record.url === null ? [] : [{ externalUrl: record.url }]),
                ],
              },
            },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          take: CONTEXT_MEMORY_CANDIDATES,
          select: { id: true, text: true, createdAt: true, scopeKey: true },
        }),
      onFalse: () => Effect.succeed([]),
    });
  const provenanced = yield* Effect.all([aboutRecord(ownScopes), aboutRecord(publicScopes)], {
    concurrency: 2,
  }).pipe(Effect.map(Array.flatten));
  const retrieved = yield* retrieveCircleFirst({
    entityIndex: false,
    hops: CONTEXT_MEMORY_HOPS,
    limit: CONTEXT_MEMORY_CANDIDATES,
    query: `${clip(threadHead, THREAD_HEAD_QUERY_MAX_CHARS)} ${record.title}`,
    ownScopes,
    publicScopes,
    subject,
  });
  const found = pipe(
    [
      ...provenanced,
      ...Array.map(retrieved, ({ createdAt, id, scope, text }) => ({
        createdAt,
        id,
        scopeKey: scopeKey(scope),
        text,
      })),
    ],
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const crossableIds = yield* Effect.transposeMapOption(connectedPeerId, () =>
    crossableMemoryIds(Array.map(found, ({ id }) => id)),
  );
  const candidates = pipe(
    found,
    Array.filter(({ id }) =>
      Option.match(crossableIds, { onNone: () => true, onSome: HashSet.has(id) }),
    ),
    Array.partition((memory) => HashSet.has(publicKeys, memory.scopeKey)),
    ([own, publicFacts]) => circleFirst({ own, publicFacts, limit: CONTEXT_MEMORY_KEEP }),
    Array.map(({ createdAt, id, text }) => ({ createdAt, id, text: shorten(text) })),
  );
  const memories = withinBudget(candidates, ({ text }) => text.length, 0);
  const byMemory = yield* memoryDecisionsInCircle({
    memoryIds: memories.kept.map(({ id }) => id),
    teamId,
  });
  const linkedDecisions = Array.filterMap(memories.kept, ({ id }) => HashMap.get(byMemory, id));
  const shared = yield* Effect.transposeMapOption(connectedPeerId, (hostPeerId) =>
    sharedConversationIds({
      hostPeerId,
      postIds: Array.map(linkedDecisions, ({ postId }) => postId),
      teamId,
    }),
  );
  const visible = Option.match(shared, {
    onNone: () => linkedDecisions,
    onSome: (postIds) =>
      Array.filter(
        linkedDecisions,
        ({ crossable, postId }) => crossable && HashSet.has(postIds, postId),
      ),
  });
  const decisions = pipe(
    visible,
    Array.dedupeWith((left, right) => left.decisionId === right.decisionId),
    Array.take(CONTEXT_DECISION_KEEP),
    Array.map((decision) => ({ ...decision, outcome: shorten(decision.outcome) })),
    (settled) =>
      withinBudget(settled, ({ outcome, title }) => title.length + outcome.length, memories.used),
  );

  return {
    decisions: decisions.kept.map(
      ({ decisionId, outcome, settledAt, title }, index): ContextDecision => ({
        decisionId,
        key: `d${index + 1}`,
        outcome,
        settledOn: dayOf(settledAt),
        title,
      }),
    ),
    memories: memories.kept.map(
      ({ createdAt, id, text }, index): ContextMemory => ({
        id,
        key: `m${index + 1}`,
        recordedOn: dayOf(createdAt),
        text,
      }),
    ),
  };
});
