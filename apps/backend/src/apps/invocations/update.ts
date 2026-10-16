import type { AppInvocationAnswer } from "@reintersect/effect/services";
import type { InvocationInstall, UpdatableInvocation } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AppInvocationVisibilityMismatchError,
  closeAppInvocationUpdates,
  isAppPreviewTry,
  lockOpenAppInvocation,
  recordAppAnswerStreamUpdate,
  recordAppInvocationUpdate,
  slideAppInvocationWindow,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { preparedLeading } from "./answer";
import { finishAnswerStream, scheduleAnswerStreamClose } from "./answerStream";
import { commitAnswerBlockChange, matchAnswerBlock, rederiveAnswerBlock } from "./updateBlock";
import { planAnswerEdit, writeAnswerEdit } from "./updateEdits";
import { announceAnswerUpdate } from "./updateHooks";
import { paceInvocationUpdate } from "./updateLimits";
import {
  holdAnswerMirror,
  planAnswerMirror,
  recordAnswerMirror,
  scheduleAnswerMirrorResync,
} from "./updateMirror";

const STORED_VISIBILITY = { public: "Public", private: "Private" } as const;

export const isBlockOnlyUpdate = ({ content, notice, block }: AppInvocationAnswer) =>
  block !== undefined && content === undefined && notice === undefined;

export interface ApplyInvocationUpdateOptions {
  readonly invocation: UpdatableInvocation;
  readonly install: InvocationInstall;
  readonly answer: AppInvocationAnswer;
  readonly final: boolean;
}

export const applyInvocationUpdate = Effect.fn("appInvocations.applyUpdate")(function* ({
  invocation,
  install,
  answer,
  final,
}: ApplyInvocationUpdateOptions) {
  const db = yield* PrismaService;

  const visibility = isAppPreviewTry(invocation) ? "private" : answer.visibility;

  if (invocation.visibility !== STORED_VISIBILITY[visibility]) {
    return yield* new AppInvocationVisibilityMismatchError({ invocationId: invocation.id });
  }

  const matchedBlock = yield* matchAnswerBlock(invocation, Option.fromNullable(answer.block));

  yield* paceInvocationUpdate(invocation.id).pipe(Effect.unless(() => final));

  const blockChange = yield* Effect.transposeMapOption(matchedBlock, rederiveAnswerBlock).pipe(
    Effect.map(Option.flatten),
  );
  const leading = yield* Effect.transposeMapOption(Option.fromNullable(answer.content), (doc) =>
    preparedLeading(doc, install),
  );
  const edit = yield* planAnswerEdit({ invocation, install, leading });
  const mirror = yield* planAnswerMirror({
    messageId: Option.fromNullable(invocation.resultCommentId),
    final,
    touched: Option.isSome(edit) || Option.isSome(blockChange),
  });
  const written = yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockOpenAppInvocation({
        invocationId: invocation.id,
        blockOnly: isBlockOnlyUpdate(answer),
      });
      yield* holdAnswerMirror(mirror);
      yield* Effect.transposeMapOption(blockChange, commitAnswerBlockChange);

      const placed = yield* Effect.transposeMapOption(edit, (change) =>
        writeAnswerEdit({ invocation, install, edit: change }),
      );

      yield* recordAppInvocationUpdate({
        invocationId: invocation.id,
        runnerSees:
          invocation.visibility === "Private" ||
          answer.notice !== undefined ||
          invocation.notice !== null,
        notice: answer.notice,
        result: Option.match(placed, { onNone: () => ({}), onSome: ({ result }) => result }),
      });
      yield* Effect.if(final, {
        onTrue: () => closeAppInvocationUpdates(invocation.id),
        onFalse: () => slideAppInvocationWindow(invocation.id),
      });

      yield* recordAppAnswerStreamUpdate(invocation.id).pipe(
        Effect.catchTag("RedisError", () =>
          Effect.logWarning("Recording an app answer stream update failed", {
            invocationId: invocation.id,
          }),
        ),
      );

      return {
        afterCommit: Option.match(placed, {
          onNone: () => Effect.void,
          onSome: ({ afterCommit }) => afterCommit,
        }),
        resync: yield* recordAnswerMirror(mirror),
      };
    }),
  );

  yield* written.afterCommit;
  yield* Effect.transposeMapOption(written.resync, scheduleAnswerMirrorResync);
  yield* announceAnswerUpdate({ resultCommentId: invocation.resultCommentId, edit, final });
  yield* Effect.if(final, {
    onTrue: () => finishAnswerStream({ invocationId: invocation.id, reason: "final" }),
    onFalse: () => scheduleAnswerStreamClose(invocation.id),
  });

  return { invocationId: invocation.id, final };
});
