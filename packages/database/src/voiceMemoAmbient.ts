import { PrismaService } from "@reintersect/database/effect";
import { Array, Effect } from "effect";

export interface ClaimVoiceMemosForAmbientOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly ambientAt: Date;
}

export const claimVoiceMemosForAmbient = Effect.fn("voiceMemos.claimForAmbient")(function* ({
  teamId,
  messageIds,
  ambientAt,
}: ClaimVoiceMemosForAmbientOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return 0;

  const { count } = yield* db.voiceMemo.updateMany({
    where: { teamId, commentId: { in: [...messageIds] }, ambientAt: null, status: "ready" },
    data: { ambientAt },
  });

  yield* Effect.annotateCurrentSpan({ "voice_memo.ambient_claimed": count });

  return count;
});
