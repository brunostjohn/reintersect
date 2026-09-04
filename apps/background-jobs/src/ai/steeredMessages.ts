import type { ModelMessage } from "ai";
import type { ClaimedSteerRow } from "#exports/services/messageQueue";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { claimPendingSteers } from "#exports/services/messageQueue";

export interface ClaimSteeredInjectionOptions {
  readonly conversationId: string;
  readonly streamId: string;
  readonly attributeSenders: boolean;
}

export interface SteeredInjection {
  readonly rows: ReadonlyArray<ClaimedSteerRow>;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly attributionMemberId?: string;
}

export const claimSteeredInjection = Effect.fn("ai.claimSteeredInjection")(function* ({
  conversationId,
  streamId,
  attributeSenders,
}: ClaimSteeredInjectionOptions) {
  const observability = yield* AiObservability;

  const startedAt = yield* Clock.currentTimeMillis;
  const rows = yield* claimPendingSteers(conversationId, streamId);
  const injected = pipe(
    rows,
    Array.filterMap((row) => {
      const text = userMessageToMarkdown({ row, attributeSenders });

      return text.length === 0
        ? Option.none<{ message: ModelMessage; authorId: string }>()
        : Option.some<{ message: ModelMessage; authorId: string }>({
            message: { role: "user", content: text },
            authorId: row.authorId,
          });
    }),
  );
  const messages = injected.map(({ message }) => message);
  const attributionMemberId = injected.at(-1)?.authorId;
  const endedAt = yield* Clock.currentTimeMillis;

  yield* observability
    .captureSpan({
      name: "steer_injected",
      input: { conversation_id: conversationId, stream_id: streamId, steers: rows.length },
      output: {
        messages: messages.length,
        authors: Array.dedupe(Array.map(rows, ({ authorId }) => authorId)).length,
      },
      latencyMs: endedAt - startedAt,
      startedAt,
      properties: { feature: "agent", conversation_id: conversationId },
    })
    .pipe(Effect.when(() => rows.length > 0));

  return { rows, messages, attributionMemberId } satisfies SteeredInjection;
});
