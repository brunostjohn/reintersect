import type { DmPairStart } from "#stories/units/dm";
import { type Prisma, PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { storiesJobsEnabled } from "#stories/config";
import { conversationUnits } from "#stories/units/conversation";
import { dmWindowUnits } from "#stories/units/dm";
import { feedCursor } from "#stories/units/draft";
import { commitStoryUnits } from "./commit.ts";
import { horizonCursor } from "./cursors.ts";
import { dropDmWindowUnits } from "./dmWindows.ts";

const MEMO_HOST_SELECT = {
  organizationId: true,
  status: true,
  comment: { select: { postId: true, uploadStaged: true } },
  memberChatMessage: {
    select: {
      id: true,
      kind: true,
      fromMemberId: true,
      toMemberId: true,
      uploadStaged: true,
      createdAt: true,
    },
  },
} satisfies Prisma.VoiceMemoSelect;

type MemoHostRow = Prisma.VoiceMemoGetPayload<{ select: typeof MEMO_HOST_SELECT }>;

const conversationIdsOf = ({ comment }: MemoHostRow) =>
  pipe(
    Option.fromNullable(comment),
    Option.filter(({ uploadStaged }) => !uploadStaged),
    Option.flatMap(({ postId }) => Option.fromNullable(postId)),
    Option.toArray,
  );

const pairsOf = ({ memberChatMessage }: MemoHostRow) =>
  pipe(
    Option.fromNullable(memberChatMessage),
    Option.filter(({ kind, uploadStaged }) => kind === "message" && !uploadStaged),
    Option.map(
      ({ id, fromMemberId, toMemberId, createdAt }): DmPairStart => ({
        memberAId: fromMemberId,
        memberBId: toMemberId,
        from: feedCursor(createdAt, id),
      }),
    ),
    Option.toArray,
  );

export const refreshMemoStoryUnits = Effect.fn("stories.sweep.memoUnits")(
  function* (memoId: string) {
    const db = yield* PrismaService;

    if (!(yield* storiesJobsEnabled)) return;

    const memo = yield* db.voiceMemo
      .findUnique({ where: { id: memoId }, select: MEMO_HOST_SELECT })
      .pipe(
        Effect.map((row) =>
          Option.filter(Option.fromNullable(row), ({ status }) => status === "ready"),
        ),
      );

    if (Option.isNone(memo)) return;

    const { organizationId } = memo.value;
    const nowMs = yield* Clock.currentTimeMillis;

    const [conversations, windows] = yield* Effect.all([
      conversationUnits({ organizationId, ids: conversationIdsOf(memo.value) }),
      dmWindowUnits({
        organizationId,
        pairs: pairsOf(memo.value),
        through: horizonCursor(nowMs),
      }),
    ]);

    yield* dropDmWindowUnits({ organizationId, sourceKeys: windows.superseded });

    const changed = yield* commitStoryUnits({
      organizationId,
      units: Array.appendAll(conversations, windows.units),
    });

    yield* Effect.annotateCurrentSpan({
      "voice_memo.id": memoId,
      "stories.sweep.memo_units_changed": changed,
    });
  },
  logAndIgnoreFailure({ label: "Couldn't refresh the story units holding a voice memo" }),
);
