import type {
  EntityAliasName,
  MemoryRelation,
  MemoryScope,
  MemoryScopeRepository,
  MemorySubject,
  RetrievedMemory,
} from "@reintersect/agent-memory";
import type { ModelMessage } from "ai";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { Array, Effect, HashMap, HashSet, Option, pipe, Ref } from "effect";
import {
  MEMORY_REPOSITORY_TOPUP_LIMIT,
  MEMORY_TURN_FACT_LIMIT_PRIVATE,
  MEMORY_TURN_FACT_LIMIT_SHARED,
  MEMORY_TURN_RELATION_LIMIT,
} from "#ai/prompts/index";
import { appendMemoryIds } from "#ai/tools/conversationContext";
import { CodingWorkspace } from "#services/codingWorkspace";
import {
  loadMemoryBlockExtras,
  MEMORY_EXTRAS_FACT_FLOOR,
  memoryExtrasPeopleLines,
  memoryExtrasRecord,
  NO_MEMORY_BLOCK_EXTRAS,
} from "./memoryBlockExtras";
import { memoryExtrasSections } from "./memoryBlockExtrasRender";
import { memoryRetrievalQuery } from "./memoryBlockQuery";
import { memoryMetadataBlock } from "./memoryBlockRender";

const MEMORY_RETRIEVAL_TIMEOUT = "2 seconds";
const NO_CIRCLE_LABELS: ReadonlyMap<string, string> = new Map();

export const makeMemoryBlockState = Ref.make(Option.none<string>());

const repositoryIdsOf = (scopes: ReadonlyArray<MemoryScope>) =>
  pipe(
    scopes,
    Array.filterMap((scope) =>
      scope.kind === "repository" ? Option.some(scope.repositoryId) : Option.none(),
    ),
  );

interface TurnMemory {
  readonly facts: ReadonlyArray<RetrievedMemory>;
  readonly names: ReadonlyArray<EntityAliasName>;
  readonly relations: ReadonlyArray<MemoryRelation>;
}

const NO_TURN_MEMORY: TurnMemory = {
  facts: Array.empty<RetrievedMemory>(),
  names: Array.empty<EntityAliasName>(),
  relations: Array.empty<MemoryRelation>(),
};

const factEntityNames = (facts: ReadonlyArray<RetrievedMemory>) =>
  pipe(
    facts,
    Array.flatMap(({ entities }) => entities),
    Array.dedupe,
  );

interface RetrieveTurnMemoryOptions {
  readonly limit: number;
  readonly query: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
  readonly withRelations: boolean;
}

const retrieveTurnMemory = Effect.fn("ai.memoryBlock.retrieve")(function* ({
  limit,
  query,
  scopes,
  subject,
  withRelations,
}: RetrieveTurnMemoryOptions) {
  const agentMemory = yield* AgentMemory;
  const retrieved = yield* Ref.make(NO_TURN_MEMORY);

  yield* Effect.gen(function* () {
    const facts = yield* agentMemory.retrieve({
      entityIndex: false,
      hops: 1,
      limit,
      query,
      scopes,
      subject,
    });

    yield* Ref.set(retrieved, { ...NO_TURN_MEMORY, facts });

    const entityNames = factEntityNames(facts);

    if (!(withRelations && entityNames.length > 0)) return;

    const names = yield* agentMemory.aliases.forEntities({
      names: entityNames,
      organizationId: subject.orgId,
      scopes,
    });

    yield* Ref.set(retrieved, { facts, names, relations: NO_TURN_MEMORY.relations });

    const relations = yield* agentMemory.relations.forMemories({
      limit: MEMORY_TURN_RELATION_LIMIT,
      memoryIds: facts.map(({ id }) => id),
      subject,
    });

    yield* Ref.set(retrieved, { facts, names, relations });
  }).pipe(
    Effect.timeout(MEMORY_RETRIEVAL_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not retrieve agent memory for this step", { cause }),
    ),
  );

  return yield* Ref.get(retrieved);
});

export interface MaybeMemoryBlockOptions {
  readonly circleLabels?: ReadonlyMap<string, string>;
  readonly context: AgentMemoryToolContextValue;
  readonly conversationId: string;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly repositoryLabels: ReadonlyArray<string>;
  readonly state: Ref.Ref<Option.Option<string>>;
  readonly stepNumber: number;
  readonly subject: MemorySubject;
}

export const maybeMemoryBlock = Effect.fn("ai.memoryBlock.maybe")(function* ({
  circleLabels,
  context,
  conversationId,
  messages,
  repositoryLabels,
  state,
  stepNumber,
  subject,
}: MaybeMemoryBlockOptions) {
  const replayed = yield* Ref.get(state);

  if (Option.isSome(replayed)) return stepNumber === 0 ? replayed : Option.none<string>();
  if (stepNumber > 0) return Option.none<string>();

  const scopes = yield* Ref.get(context.allowedScopes);
  const query = memoryRetrievalQuery(messages, { repositoryLabels });

  if (scopes.length === 0 || Option.isNone(query)) return Option.none<string>();

  const extras = yield* loadMemoryBlockExtras({
    context,
    conversationId,
    messages,
    query: query.value,
    scopes,
    subject,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not load the memory extras for this turn", { cause }).pipe(
        Effect.as(NO_MEMORY_BLOCK_EXTRAS),
      ),
    ),
  );
  const sharedLimit = Math.max(
    MEMORY_EXTRAS_FACT_FLOOR,
    MEMORY_TURN_FACT_LIMIT_SHARED - memoryExtrasPeopleLines(extras),
  );
  const labels = circleLabels ?? NO_CIRCLE_LABELS;
  const { facts, names, relations } = yield* retrieveTurnMemory({
    limit: context.privateConversation ? MEMORY_TURN_FACT_LIMIT_PRIVATE : sharedLimit,
    query: query.value,
    scopes,
    subject,
    withRelations: true,
  });
  const block = memoryMetadataBlock({
    circleLabels: labels,
    extras: memoryExtrasSections({
      circleLabels: labels,
      extras,
      sensitiveValues: context.sensitiveValues,
    }),
    facts,
    names,
    relations,
    sensitiveValues: context.sensitiveValues,
    sources: context.privateConversation ? "include" : "omit",
  });

  if (Option.isNone(block)) return Option.none<string>();

  yield* Ref.update(
    context.record,
    appendMemoryIds(
      "injectedIds",
      facts.map(({ id }) => id),
    ),
  );
  yield* Ref.update(context.record, (record) => ({
    ...record,
    extras: memoryExtrasRecord(extras),
  }));
  yield* Ref.set(state, block);

  return block;
});

export interface MaybeRepositoryTopUpOptions {
  readonly context: AgentMemoryToolContextValue;
  readonly conversationId: string;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly stepNumber: number;
  readonly subject: MemorySubject;
}

export const maybeRepositoryTopUp = Effect.fn("ai.memoryBlock.repositoryTopUp")(function* ({
  context,
  conversationId,
  messages,
  stepNumber,
  subject,
}: MaybeRepositoryTopUpOptions) {
  if (stepNumber === 0 || !context.codingEnabled || context.connectedCircle) {
    return Option.none<ModelMessage>();
  }

  const codingWorkspace = yield* CodingWorkspace;
  const repositoryAccess = yield* MemoryRepositoryAccess;

  const covered = HashSet.fromIterable(repositoryIdsOf(yield* Ref.get(context.allowedScopes)));
  const touched = yield* codingWorkspace.touchedRepositoryIds(conversationId);
  const candidates = pipe(
    touched,
    Array.filter((repositoryId) => !HashSet.has(covered, repositoryId)),
  );

  if (candidates.length === 0) return Option.none<ModelMessage>();

  const { degraded, verified } = yield* repositoryAccess.accessibleRepositoryIds({
    orgId: subject.orgId,
    repositoryIds: candidates,
  });
  const labels = HashMap.fromIterable(
    context.repositories.map(({ label, repositoryId }) => [repositoryId, label] as const),
  );
  const scopes = pipe(
    candidates,
    Array.filter((repositoryId) => degraded || verified.has(repositoryId)),
    Array.map(
      (repositoryId): MemoryScopeRepository => ({
        kind: "repository",
        organizationId: subject.orgId,
        repositoryId,
        repositoryFullName: Option.getOrElse(HashMap.get(labels, repositoryId), () => null),
      }),
    ),
  );

  if (scopes.length === 0) return Option.none<ModelMessage>();

  yield* Ref.update(context.allowedScopes, (current) => [...current, ...scopes]);

  const query = memoryRetrievalQuery(messages, {
    repositoryLabels: pipe(
      scopes,
      Array.filterMap(({ repositoryFullName }) => Option.fromNullable(repositoryFullName)),
    ),
  });

  if (Option.isNone(query)) return Option.none<ModelMessage>();

  const { facts } = yield* retrieveTurnMemory({
    limit: MEMORY_REPOSITORY_TOPUP_LIMIT,
    query: query.value,
    scopes,
    subject,
    withRelations: false,
  });
  const block = memoryMetadataBlock({
    circleLabels: NO_CIRCLE_LABELS,
    facts,
    sensitiveValues: context.sensitiveValues,
    sources: context.privateConversation ? "include" : "omit",
  });

  if (Option.isNone(block)) return Option.none<ModelMessage>();

  yield* Ref.update(
    context.record,
    appendMemoryIds(
      "injectedIds",
      facts.map(({ id }) => id),
    ),
  );

  return Option.some<ModelMessage>({
    role: "user",
    content: [{ type: "text", text: block.value }],
  });
});
