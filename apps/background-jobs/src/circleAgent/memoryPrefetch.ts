import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type { CircleAgentMemory } from "./contextTypes";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashSet, pipe } from "effect";
import { promptMemoryText } from "#ai/prompts/index";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { connectedCircleScopes, crossableMemoryIds } from "#services/connectedCircles";

export const CIRCLE_AGENT_MEMORY_LIMIT = 6;

export const CIRCLE_AGENT_MEMORY_TIMEOUT = Duration.seconds(3);

const CIRCLE_AGENT_MEMORY_HOPS = 1;

const MEMORY_QUERY_MAX_CHARS = 500;

interface CircleMemoryScopesOptions {
  readonly orgId: string;
  readonly circleId: string;
  readonly connected: HashSet.HashSet<string>;
}

export const circleMemoryScopes = ({ orgId, circleId, connected }: CircleMemoryScopesOptions) => {
  const granted: ReadonlyArray<MemoryScope> = [
    { kind: "circle", organizationId: orgId, teamId: circleId },
    { kind: "workspace", organizationId: orgId },
  ];

  return HashSet.has(connected, circleId) ? connectedCircleScopes(granted, connected) : granted;
};

interface PrefetchMemoriesOptions {
  readonly subject: MemorySubject;
  readonly circleId: string;
  readonly connected: HashSet.HashSet<string>;
  readonly publicScopes: ReadonlyArray<MemoryScope>;
  readonly query: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const prefetchCircleAgentMemories = ({
  subject,
  circleId,
  connected,
  publicScopes,
  query,
  sensitiveValues,
}: PrefetchMemoriesOptions) =>
  Effect.gen(function* () {
    const retrieved = yield* retrieveCircleFirst({
      entityIndex: false,
      hops: CIRCLE_AGENT_MEMORY_HOPS,
      limit: CIRCLE_AGENT_MEMORY_LIMIT,
      query: query.slice(0, MEMORY_QUERY_MAX_CHARS),
      ownScopes: circleMemoryScopes({ orgId: subject.orgId, circleId, connected }),
      publicScopes,
      subject,
    });
    const memories = yield* Effect.if(HashSet.has(connected, circleId), {
      onTrue: () =>
        crossableMemoryIds(Array.map(retrieved, ({ id }) => id)).pipe(
          Effect.map((kept) => Array.filter(retrieved, ({ id }) => HashSet.has(kept, id))),
        ),
      onFalse: () => Effect.succeed(retrieved),
    });

    return pipe(
      Array.take(memories, CIRCLE_AGENT_MEMORY_LIMIT),
      Array.map(
        (memory): CircleAgentMemory => ({
          text: promptMemoryText(redactSecrets(memory.text, sensitiveValues)),
          date: memory.createdAt,
        }),
      ),
    );
  }).pipe(
    Effect.timeout(CIRCLE_AGENT_MEMORY_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Continuing the circle agent turn without prefetched memory", {
        cause,
        circleId,
      }).pipe(Effect.as(Array.empty<CircleAgentMemory>())),
    ),
    Effect.withSpan("circleAgent.prefetchMemories"),
  );
