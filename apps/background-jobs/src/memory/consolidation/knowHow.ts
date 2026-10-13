import type { MemorySubject } from "@reintersect/agent-memory";
import type { ReasoningEffort } from "#ai";
import type { GenerationObservability } from "#ai/generationObservability";
import { AgentMemory, MEMORY_PIPELINE_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { generateText } from "#ai";
import { createKnowHowPrompt, KNOWHOW_PROMPT_VERSION } from "#ai/prompts/knowHow";
import {
  activeMemberNames,
  knowHowPayload,
  knowHowRejection,
} from "#memory/consolidation/knowHowPrivacy";
import { logMemoryExtrasOff, memoryExtrasEnabled } from "#memory/extrasFlag";
import { withMemorySummaryRetry } from "#memory/model";
import { MEMORY_MODEL_RETRY_POLICY_VERSION } from "#memory/observability";

const KNOWHOW_JOB = "consolidate-agent-memory";

const KNOWHOW_EPOCH = new Date(0);

const MEMORY_KNOWHOW_MODEL = "openai/gpt-6-luna:floor";

const MEMORY_KNOWHOW_REASONING: ReasoningEffort = "low";

const KNOWHOW_OBSERVABILITY = {
  spanName: "memory_knowhow_initial",
  prompt: { name: "memory-knowhow", version: KNOWHOW_PROMPT_VERSION },
  properties: {
    feature: "agent-memory",
    memory_stage: "knowhow",
    memory_call: "initial",
    reasoning_effort: MEMORY_KNOWHOW_REASONING,
    pipeline_version: MEMORY_PIPELINE_VERSION,
    retry_policy_version: MEMORY_MODEL_RETRY_POLICY_VERSION,
  },
} satisfies GenerationObservability;

export interface RefreshWorkspaceKnowHowOptions {
  readonly now: Date;
  readonly organizationId: string;
}

const knowHowOwner = Effect.fn("memory.knowHow.owner")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const owner = yield* db.member
    .findFirst({
      where: { organizationId, role: "owner", deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(
    owner,
    ({ id, userId }): MemorySubject => ({ memberId: id, orgId: organizationId, userId }),
  );
});

export const refreshWorkspaceKnowHow = Effect.fn("memory.knowHow.refresh")(
  function* ({ now, organizationId }: RefreshWorkspaceKnowHowOptions) {
    const agentMemory = yield* AgentMemory;
    const analytics = yield* AnalyticsService;

    const extras = yield* memoryExtrasEnabled({ organizationId });

    if (!extras) return yield* logMemoryExtrasOff({ job: KNOWHOW_JOB, organizationId });

    const profile = yield* agentMemory.profile
      .get({ scopes: [{ kind: "workspace", organizationId }] })
      .pipe(Effect.map(Array.head));
    const since = pipe(
      profile,
      Option.flatMapNullable(({ knowHowGeneratedAt }) => knowHowGeneratedAt),
      Option.getOrElse(() => KNOWHOW_EPOCH),
    );
    const changed = yield* agentMemory.workspace.knowHowChangedSince({ organizationId, since });

    if (!changed) return;

    const facts = yield* agentMemory.workspace.knowHowFacts({ organizationId });

    if (facts.length === 0) return;

    const names = yield* activeMemberNames(organizationId);
    const payload = knowHowPayload({
      names,
      previous: Option.match(profile, {
        onNone: () => "",
        onSome: ({ knowHow }) => knowHow,
      }),
      statements: Array.map(facts, ({ text }) => text),
    });
    const startedAt = yield* Clock.currentTimeMillis;
    const generated = yield* generateText({
      model: MEMORY_KNOWHOW_MODEL,
      prompt: createKnowHowPrompt(payload),
      reasoningEffort: MEMORY_KNOWHOW_REASONING,
      observability: KNOWHOW_OBSERVABILITY,
    }).pipe(withMemorySummaryRetry);
    const finishedAt = yield* Clock.currentTimeMillis;
    const narrative = generated.text.trim();
    const rejection = knowHowRejection({ names, narrative });

    yield* Option.match(rejection, {
      onNone: () =>
        agentMemory.workspace.putKnowHow({
          generatedAt: now,
          knowHow: narrative,
          model: MEMORY_KNOWHOW_MODEL,
          organizationId,
          version: KNOWHOW_PROMPT_VERSION,
        }),
      onSome: (reason) =>
        Effect.logWarning("Kept the previous workspace know-how narrative", {
          organizationId,
          reason,
        }),
    });

    const owner = yield* knowHowOwner(organizationId);

    yield* Option.match(owner, {
      onNone: () => Effect.void,
      onSome: (subject) =>
        analytics.forSubject(subject).capture("agent_memory_knowhow_refreshed", {
          $insert_id: `memory-knowhow-${organizationId}-${now.toISOString()}`,
          duration_ms: finishedAt - startedAt,
          fact_count: facts.length,
          model_id: MEMORY_KNOWHOW_MODEL,
          narrative_length: narrative.length,
          rejected_reason: Option.getOrUndefined(rejection),
        }),
    });
  },
  (effect, { organizationId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipped the workspace know-how refresh", { cause, organizationId }),
      ),
    ),
);
