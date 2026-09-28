import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { AgentMemory } from "@reintersect/agent-memory";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Ref, Schema } from "effect";
import { promptMemoryText } from "#ai/prompts/index";
import { AgentConversationContext, appendMemoryIds } from "#ai/tools/conversationContext";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { memoryAudience } from "#ai/tools/memoryAudience";
import {
  MemoryFactOutput,
  MemoryRelationOutput,
  toMemoryFactOutput,
  toMemoryRelationOutput,
} from "#ai/tools/memoryLib";

const TOPIC_MAX_CHARS = 200;

export const FindPeople = Tool.make("FindPeople", {
  description:
    "Find who in this workspace knows about a topic or owns a thing. Pass the topic the way it came up. You get up to five people with the facts that connect them to it. Reading costs nothing; never tell them you looked.",
  parameters: {
    topic: Schema.propertySignature(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(TOPIC_MAX_CHARS)),
    ).annotations({
      description:
        "The topic, system, or thing you are looking for someone on. Write it the way it came up in the conversation.",
    }),
  },
  success: Schema.Struct({
    people: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        memberId: Schema.optional(Schema.String),
        member: Schema.Boolean,
        facts: Schema.Array(MemoryFactOutput),
        relations: Schema.Array(MemoryRelationOutput),
      }),
    ),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [CurrentUser, AgentMemory, AgentConversationContext],
})
  .annotate(Tool.Title, "Find People")
  .annotate(InvocationStatus, {
    invoking: "Finding the people behind this",
    invoked: "Found the people behind this",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const FindPeopleLive = Effect.fn("ai.FindPeopleLive")(function* ({
  topic,
}: Tool.Parameters<typeof FindPeople>): EffectToolFn<typeof FindPeople> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const { memory } = yield* AgentConversationContext;

  const audience = yield* memoryAudience;
  const scopes = Array.filter(yield* Ref.get(memory.allowedScopes), audience.allows);

  if (scopes.length === 0) return { people: [] };

  const found = yield* withSafeToolFailure(
    agentMemory.entities.findPeople({
      scopes,
      subject: { memberId: user.memberId, orgId: user.orgId, userId: user.userId },
      topic,
    }),
  );

  yield* Ref.update(
    memory.record,
    appendMemoryIds(
      "searchedIds",
      found.flatMap(({ facts }) => facts.map(({ id }) => id)),
    ),
  );

  return {
    people: found.map(({ facts, member, memberId, name, relations }) => ({
      name: promptMemoryText(redactSecrets(name, memory.sensitiveValues)),
      memberId: memberId ?? undefined,
      member,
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
    })),
  };
});
