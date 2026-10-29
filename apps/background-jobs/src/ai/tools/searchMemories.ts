import type { MemoryRelation, MemoryScope } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import { Tool } from "@effect/ai";
import { AgentMemory, dedupeScopes, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser, currentUserSubject } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { RepositoryId } from "#ai/tools/coding/schemas";
import { AgentConversationContext, appendMemoryIds } from "#ai/tools/conversationContext";
import {
  optionalArgument,
  presentArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { memoryAudience } from "#ai/tools/memoryAudience";
import {
  grantResolvedScope,
  MemoryFactOutput,
  MemoryRelationOutput,
  MemoryScopeArgument,
  type ResolveScopeOptions,
  resolveScope,
  toMemoryFactOutput,
  toMemoryRelationOutput,
} from "#ai/tools/memoryLib";
import {
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
  resolveRepositoryArgument,
} from "#ai/tools/memoryRepository";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { GithubCoding } from "#services/githubCoding";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const DEFAULT_DEPTH = 1;
const QUERY_MAX_CHARS = 400;

const QUERY_DESCRIPTION =
  "What you are trying to remember, written as a sentence rather than keywords.";
const ENTITY_MAX_CHARS = 80;

export const SearchMemories = Tool.make("SearchMemories", {
  description:
    "Look up what you already know about the people here and the work, when it wasn't handed to you at the start of the turn. Use it when someone refers to something settled earlier that isn't in front of you, when a task is about to produce something and their preferences would change how you do it, or when a name, system, repository, or piece of shorthand turns up that you can't place. Write the query the way you would describe what you are trying to remember, not as keywords. Every fact comes back with when it was written and, where there is one, the Conversation it was learned in. Alongside the facts you get the connections between the names in them, like who owns what and what runs on what. Reading costs nothing, so use it freely; never tell them you looked.",
  parameters: {
    query: Schema.Trim.pipe(
      Schema.nonEmptyString(),
      Schema.maxLength(QUERY_MAX_CHARS),
      Schema.annotations({
        description: QUERY_DESCRIPTION,
        jsonSchema: { type: "string", description: QUERY_DESCRIPTION },
      }),
    ),
    entity: optionalArgument(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(ENTITY_MAX_CHARS)),
      "Only return facts that mention this name: a person, a product, a repository, a service. Write it the way it's written in the conversation; a first name or a short form works, and it's matched to the full name the fact carries. Leave it out to search on the query alone.",
    ),
    scope: Schema.optional(
      MemoryScopeArgument.pipe(
        Schema.annotations({
          description:
            "Narrow the search to one memory. Omit to search everything you can see here.",
        }),
      ),
    ),
    circleId: optionalArgument(Schema.String, "The Circle to search, with scope circle."),
    repositoryId: optionalArgument(
      RepositoryId,
      "The repository to search, with scope repository.",
    ),
    repository: optionalArgument(
      RepositoryFullName,
      `${REPOSITORY_FULL_NAME_DESCRIPTION} Without scope, its facts are searched alongside everything else you can see.`,
    ),
    limit: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, MAX_LIMIT),
        Schema.annotations({
          description: `How many facts to return, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
        }),
      ),
    ),
    depth: Schema.optional(
      Schema.Literal(0, 1).pipe(
        Schema.annotations({
          description:
            "1 also follows the names in the first results one step through what they connect to, so a question that joins two facts often lands both in one call. 0 returns only direct matches. Defaults to 1.",
        }),
      ),
    ),
  },
  success: Schema.Struct({
    facts: Schema.Array(MemoryFactOutput),
    relations: Schema.Array(MemoryRelationOutput),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    AgentMemory,
    AgentConversationContext,
    MemoryRepositoryAccess,
    GithubCoding,
  ],
})
  .annotate(Tool.Title, "Search Memories")
  .annotate(InvocationStatus, { invoking: "Searching memories", invoked: "Searched memories" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface RepositoryDefaultOptions {
  readonly context: AgentMemoryToolContextValue;
  readonly granted: ReadonlyArray<MemoryScope>;
  readonly repositoryId: string | undefined;
}

const withRepositoryDefault = ({ context, granted, repositoryId }: RepositoryDefaultOptions) =>
  Option.match(Option.fromNullable(repositoryId), {
    onNone: () => Effect.succeed(granted),
    onSome: (id) =>
      resolveScope({
        scope: "repository",
        repositoryId: id,
        context,
        verify: "cached",
        purpose: "read",
      }).pipe(
        Effect.tap((resolved) => grantResolvedScope(context, resolved)),
        Effect.map((resolved) => dedupeScopes([...granted, resolved])),
        Effect.catchTag("ToolExecutionFailedError", () => Effect.succeed(granted)),
      ),
  });

export const SearchMemoriesLive = Effect.fn("ai.SearchMemoriesLive")(function* ({
  query,
  entity,
  scope,
  circleId,
  repositoryId,
  repository,
  limit,
  depth,
}: Omit<Tool.Parameters<typeof SearchMemories>, "scope"> &
  Partial<Pick<ResolveScopeOptions, "scope">>): EffectToolFn<typeof SearchMemories> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const { memory } = yield* AgentConversationContext;

  const audience = yield* memoryAudience;
  const granted = yield* Ref.get(memory.allowedScopes);
  const resolvedRepositoryId = yield* resolveRepositoryArgument({ repository, repositoryId });

  const publicCircle = Option.filter(
    audience.publicCircle(presentArgument(circleId)),
    () => scope === "circle",
  );
  const requested: ReadonlyArray<MemoryScope> = yield* Option.match(Option.fromNullable(scope), {
    onNone: () =>
      withRepositoryDefault({
        context: memory,
        granted: audience.readable(granted),
        repositoryId: resolvedRepositoryId,
      }),
    onSome: (named) =>
      Option.match(publicCircle, {
        onSome: (readable) => Effect.succeed([readable]),
        onNone: () =>
          resolveScope({
            scope: named,
            circleId: presentArgument(circleId),
            repositoryId: resolvedRepositoryId,
            context: memory,
            verify: "cached",
            purpose: "read",
          }).pipe(
            Effect.tap((resolved) => grantResolvedScope(memory, resolved)),
            Effect.map((resolved) => [resolved]),
          ),
      }),
  });
  const scopes = Array.filter(requested, audience.allows);

  if (scopes.length === 0) return { facts: [], relations: [] };

  const [ownScopes, publicScopes] = Array.partition(
    scopes,
    (candidate) =>
      candidate.kind === "circle" && Option.isSome(audience.publicCircle(candidate.teamId)),
  );
  const subject = currentUserSubject(user);
  const retrieved = yield* withSafeToolFailure(
    retrieveCircleFirst({
      entity: presentArgument(entity),
      hops: depth ?? DEFAULT_DEPTH,
      limit: limit ?? DEFAULT_LIMIT,
      query,
      ownScopes,
      publicScopes,
      subject,
    }),
  );
  const facts = Array.filter(retrieved, (fact) => audience.allows(fact.scope));
  const relations = yield* agentMemory.relations
    .forMemories({ memoryIds: facts.map(({ id }) => id), subject, scopes })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the relations on the facts a search returned", {
          cause,
        }).pipe(Effect.as(Array.empty<MemoryRelation>())),
      ),
    );

  yield* Ref.update(
    memory.record,
    appendMemoryIds(
      "searchedIds",
      facts.map(({ id }) => id),
    ),
  );

  return {
    facts: facts.map((fact) =>
      toMemoryFactOutput({
        fact,
        sensitiveValues: memory.sensitiveValues,
        sources: audience.sources,
      }),
    ),
    relations: relations.map((relation) =>
      toMemoryRelationOutput(relation, memory.sensitiveValues),
    ),
  };
});
