import type { ExecuteVoiceMemoWindow } from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Option } from "effect";

export const VOICE_MEMO_DO_IT_WINDOW_MAX_MS = 300_000;

const invalidWindow = (message: string) =>
  new InvalidArgumentException({ argumentName: "voiceMemo", message });

export interface RequireVoiceMemoDoItOptions {
  readonly window: ExecuteVoiceMemoWindow;
  readonly postId: string;
  readonly organizationId: string;
}

export const requireVoiceMemoDoIt = Effect.fn("ai.executePost.requireVoiceMemoDoIt")(function* ({
  window,
  postId,
  organizationId,
}: RequireVoiceMemoDoItOptions) {
  const tx = yield* TransactionService;

  yield* Effect.annotateCurrentSpan({ "voice_memo.id": window.memoId });

  if (window.toMs - window.fromMs > VOICE_MEMO_DO_IT_WINDOW_MAX_MS) {
    return yield* invalidWindow("The voice memo window can be at most 300 seconds.");
  }

  const memo = yield* tx
    .run(
      builder.voiceMemo
        .where("id", "=", window.memoId)
        .where("organizationId", "=", organizationId)
        .related("comment")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(memo) || memo.value.comment?.postId !== postId) {
    return yield* new NotAllowedException({
      message: "This voice memo isn't in this conversation.",
    });
  }

  if (memo.value.status !== "ready") {
    return yield* new NotAllowedException({
      message: "This voice memo hasn't been transcribed yet.",
    });
  }

  if (window.fromMs > memo.value.durationMs) {
    return yield* invalidWindow("The voice memo window starts after the memo ends.");
  }
});
