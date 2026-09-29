import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type { CircleAgentMemory } from "./contextTypes";
import { AgentMemory } from "@reintersect/agent-memory";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, pipe } from "effect";
import { promptMemoryText } from "#ai/prompts/index";

export const CIRCLE_AGENT_MEMORY_LIMIT = 6;

export const CIRCLE_AGENT_MEMORY_TIMEOUT = Duration.seconds(3);

const CIRCLE_AGENT_MEMORY_HOPS = 1;

const MEMORY_QUERY_MAX_CHARS = 500;

interface CircleMemoryScopesOptions {
  readonly orgId: string;
  readonly circleId: string;
}

export const circleMemoryScopes = ({ orgId, circleId }: CircleMemoryScopesOptions) =>
  [
    { kind: "circle", organizationId: orgId, teamId: circleId },
    { kind: "workspace", organizationId: orgId },
  ] satisfies ReadonlyArray<MemoryScope>;

interface PrefetchMemoriesOptions {
  readonly subject: MemorySubject;
  readonly circleId: string;
  readonly query: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const prefetchCircleAgentMemories = ({
  subject,
  circleId,
  query,
  sensitiveValues,
}: PrefetchMemoriesOptions) =>
  Effect.gen(function* () {
    const agentMemory = yield* AgentMemory;

    const memories = yield* agentMemory.retrieve({
      entityIndex: false,
      hops: CIRCLE_AGENT_MEMORY_HOPS,
      limit: CIRCLE_AGENT_MEMORY_LIMIT,
      query: query.slice(0, MEMORY_QUERY_MAX_CHARS),
      scopes: circleMemoryScopes({ orgId: subject.orgId, circleId }),
      subject,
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
