import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember } from "@reintersect/effect/calls";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Option, pipe, Schema } from "effect";

export const STORED_CLIP_PREFIX = "voice/clips/";

const MEMO_CLIP_KEY = /^memo:(?<fileUploadId>[^#]+)#(?<startMs>\d+)-(?<endMs>\d+)$/u;

const ClipMillisecondsSchema = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const MemoClipKeyGroupsSchema = Schema.Struct({
  fileUploadId: Schema.NonEmptyString,
  startMs: ClipMillisecondsSchema,
  endMs: ClipMillisecondsSchema,
});

export const memoClipRange = (clipKey: string) =>
  pipe(
    Option.fromNullable(MEMO_CLIP_KEY.exec(clipKey)?.groups),
    Option.flatMap(Schema.decodeUnknownOption(MemoClipKeyGroupsSchema)),
  );

const clipNotFound = () => new NotFoundError({ message: "Voice clip not found" });

export const memoReadableBy = (memberId: string) =>
  ({
    OR: [
      {
        commentId: { not: null },
        team: { teamMembers: { some: { memberId, disabled: false } } },
      },
      { memberChatMessage: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] } },
    ],
  }) satisfies Prisma.VoiceMemoWhereInput;

export interface LoadReadableClipOptions {
  readonly clipId: string;
  readonly memberId: string;
  readonly organizationId: string;
}

export const loadReadableClip = Effect.fn("voice.loadReadableClip")(function* ({
  clipId,
  memberId,
  organizationId,
}: LoadReadableClipOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "voice.clip_id": clipId, "member.id": memberId });

  const clip = yield* db.voiceSpeakerClip
    .findFirst({
      where: {
        id: clipId,
        organizationId,
        OR: [
          { callParticipantId: { not: null } },
          { memoSpeaker: { memo: memoReadableBy(memberId) } },
        ],
      },
      select: { clipKey: true, callParticipant: { select: { callId: true } } },
    })
    .pipe(
      Effect.flatMap((found) => Option.fromNullable(found).pipe(Effect.orElseFail(clipNotFound))),
    );

  yield* Effect.transposeMapOption(Option.fromNullable(clip.callParticipant), ({ callId }) =>
    loadCallForMember({ callId, memberId, organizationId }).pipe(
      Effect.catchTags({
        CallNotFoundError: () => Effect.fail(clipNotFound()),
        CallAccessDeniedError: () => Effect.fail(clipNotFound()),
      }),
    ),
  );

  return clip.clipKey;
});
