import type { ModelDetails } from "@reintersect/effect/schema";
import type { ModelMessage, UserContent } from "ai";
import type { ClaimedSteerRow } from "#exports/services/messageQueue";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";
import { userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { captureNativeAttachmentsIncluded, nativeAttachmentParts } from "#ai/nativeAttachments";
import { claimPendingSteers } from "#exports/services/messageQueue";

export interface ClaimSteeredInjectionOptions {
  readonly conversationId: string;
  readonly streamId: string;
  readonly attributeSenders: boolean;
  readonly codingEnabled: boolean;
  readonly modelDetails: ModelDetails;
  readonly user: { readonly memberId: string; readonly orgId: string; readonly userId: string };
}

export interface SteeredInjection {
  readonly rows: ReadonlyArray<ClaimedSteerRow>;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly attributionMemberId?: string;
}

interface InjectedSteer {
  readonly message: ModelMessage;
  readonly authorId: string;
}

interface InjectSteerOptions extends ClaimSteeredInjectionOptions {
  readonly row: ClaimedSteerRow;
}

const injectSteer = Effect.fn("ai.injectSteer")(function* ({
  row,
  conversationId,
  attributeSenders,
  codingEnabled,
  modelDetails,
  user,
}: InjectSteerOptions) {
  const attachments = row.event?.userMessage?.attachments ?? [];
  const text = userMessageToMarkdown({
    row: { ...row, attachments },
    attributeSenders,
    codingEnabled,
  });
  const { selected, parts, video } = yield* nativeAttachmentParts({
    orgId: user.orgId,
    candidates: attachments,
    modelDetails,
    codingEnabled,
  }).pipe(
    Effect.catchTag("S3Error", (error) =>
      Effect.logWarning("Steer attachments could not be read", {
        error,
        conversationId,
        steerId: row.id,
      }).pipe(
        Effect.as({ selected: [], parts: [], video: { transcriptCount: 0, pendingCount: 0 } }),
      ),
    ),
  );
  const textParts = text.length === 0 ? [] : [{ type: "text" as const, text }];
  const content: UserContent = parts.length === 0 ? text : [...textParts, ...parts];

  yield* Effect.transposeMapOption(Option.fromNullable(row.event?.userMessage), ({ id }) =>
    captureNativeAttachmentsIncluded({
      user,
      conversationId,
      userMessageId: id,
      modelProvider: modelDetails.provider,
      modelId: modelDetails.id,
      candidates: attachments,
      attached: selected,
      selectionAfterCompaction: false,
      video,
    }).pipe(Effect.when(() => attachments.length > 0)),
  );

  return content.length === 0
    ? Option.none<InjectedSteer>()
    : Option.some<InjectedSteer>({ message: { role: "user", content }, authorId: row.authorId });
});

export const claimSteeredInjection = Effect.fn("ai.claimSteeredInjection")(function* (
  options: ClaimSteeredInjectionOptions,
) {
  const observability = yield* AiObservability;

  const { conversationId, streamId } = options;
  const startedAt = yield* Clock.currentTimeMillis;
  const rows = yield* claimPendingSteers(conversationId, streamId);
  const injected = yield* Effect.forEach(rows, (row) => injectSteer({ ...options, row })).pipe(
    Effect.map(Array.getSomes),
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
