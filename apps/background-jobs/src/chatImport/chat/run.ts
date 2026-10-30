import type { ThreadCursor } from "#chatImport/chat/conversations";
import type { ChatCircleTarget, ChatSliceCursor } from "#chatImport/chat/types";
import type { ChatImportRow } from "#chatImport/types";
import type { CircleScope } from "#circleChat/types";
import { Array, Effect, Option } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { fileThreadsStep, foldIntoChat, skipStaleFold } from "#chatImport/chat/conversations";
import { settleEmptyStreamHead } from "#chatImport/chat/head";
import { chatCircleTarget, materializeChatRows } from "#chatImport/chat/materialize";
import { reconcileLateRows } from "#chatImport/chat/reconcile";
import { loadChatChannels, loadChatSlice } from "#chatImport/chat/slice";

export type ChatCirclePhase = "messages" | "threads";

export type ChatCircleStep =
  | { readonly _tag: "NotChat" }
  | { readonly _tag: "Done" }
  | {
      readonly _tag: "Continue";
      readonly phase: ChatCirclePhase;
      readonly after: Option.Option<ChatSliceCursor>;
      readonly threadAfter: Option.Option<ThreadCursor>;
    };

interface MaterializeSliceOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly after: Option.Option<ChatSliceCursor>;
}

const materializeSlice = Effect.fn("chatImport.chat.materializeSlice")(function* ({
  chatImport,
  target,
  after,
}: MaterializeSliceOptions) {
  const channels = yield* loadChatChannels({
    importId: target.importId,
    teamId: target.teamId,
    windowStartAt: chatImport.windowStartAt,
  });
  const slice = yield* loadChatSlice({
    importId: target.importId,
    teamId: target.teamId,
    sourceChannelIds: Array.map(
      [...channels.open, ...channels.liveFolds],
      ({ sourceChannelId }) => sourceChannelId,
    ),
    after,
  });

  if (!Array.isNonEmptyReadonlyArray(slice.rows))
    return { written: 0, nextCursor: slice.nextCursor };

  const plan = yield* materializeChatRows({ chatImport, target, rows: slice.rows });

  yield* Effect.annotateCurrentSpan({
    "chat_import.chat.slice_rows": slice.rows.length,
    "chat_import.chat.slice_unreadable": plan.unreadableArchiveIds.length,
  });

  return { written: plan.comments.length, nextCursor: slice.nextCursor };
});

interface FileConversationsOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly threadAfter: Option.Option<ThreadCursor>;
}

const fileConversations = Effect.fn("chatImport.chat.fileConversations")(function* ({
  chatImport,
  target,
  circle,
  threadAfter,
}: FileConversationsOptions) {
  const channels = yield* loadChatChannels({
    importId: target.importId,
    teamId: target.teamId,
    windowStartAt: chatImport.windowStartAt,
  });

  yield* Effect.forEach(
    Option.isNone(threadAfter) ? channels.staleFolds : [],
    (channel) => skipStaleFold({ chatImport, channel }),
    { discard: true },
  );
  yield* Effect.forEach(
    Option.isNone(threadAfter) ? channels.liveFolds : [],
    (channel) => foldIntoChat({ chatImport, target, circle, channel }),
    { discard: true },
  );

  return yield* fileThreadsStep({ target, circle, after: threadAfter });
});

export interface RunChatCircleStepOptions {
  readonly chatImport: ChatImportRow;
  readonly teamId: string;
  readonly phase: ChatCirclePhase;
  readonly after: Option.Option<ChatSliceCursor>;
  readonly threadAfter: Option.Option<ThreadCursor>;
}

export const runChatCircleStep = Effect.fn("chatImport.chat.runCircleStep")(
  function* ({ chatImport, teamId, phase, after, threadAfter }: RunChatCircleStepOptions) {
    const circle = yield* openImportCircle(teamId);

    if (Option.isNone(circle)) return { _tag: "NotChat" } satisfies ChatCircleStep;

    const target = chatCircleTarget(chatImport, teamId);

    yield* Effect.annotateCurrentSpan({
      "chat_import.id": chatImport.id,
      "chat_import.chat.team_id": teamId,
      "chat_import.chat.phase": phase,
    });

    if (phase === "messages") {
      const { nextCursor } = yield* materializeSlice({ chatImport, target, after });
      const lastSlice = Option.isNone(nextCursor);

      yield* reconcileLateRows({ chatImport, teamId }).pipe(Effect.when(() => lastSlice));
      yield* settleEmptyStreamHead(teamId).pipe(Effect.when(() => lastSlice));

      return {
        _tag: "Continue",
        phase: Option.isSome(nextCursor) ? "messages" : "threads",
        after: nextCursor,
        threadAfter: Option.none(),
      } satisfies ChatCircleStep;
    }

    const filed = yield* fileConversations({
      chatImport,
      target,
      circle: circle.value,
      threadAfter,
    });

    return Option.match(filed.nextCursor, {
      onNone: (): ChatCircleStep => ({ _tag: "Done" }),
      onSome: (cursor): ChatCircleStep => ({
        _tag: "Continue",
        phase: "threads",
        after: Option.none(),
        threadAfter: Option.some(cursor),
      }),
    });
  },
  (effect) =>
    effect.pipe(
      Effect.catchTag("ChatCircleNotChatError", () =>
        Effect.succeed<ChatCircleStep>({ _tag: "NotChat" }),
      ),
    ),
);
