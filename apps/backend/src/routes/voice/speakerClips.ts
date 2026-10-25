import type { VoiceSpeakerClipOwnerSchema } from "#api";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember } from "@reintersect/effect/calls";
import { NotFoundError } from "@reintersect/effect/errors";
import { Array, Effect, Match, Option } from "effect";
import { VOICE_SPEAKER_CLIPS_MAX } from "#api";
import { memoReadableBy } from "./clipAccess";

type SpeakerClipsOwner = typeof VoiceSpeakerClipOwnerSchema.Type;

const speakerNotFound = () => new NotFoundError({ message: "Voice not found" });

export interface ReadableSpeakerOptions {
  readonly owner: SpeakerClipsOwner;
  readonly memberId: string;
  readonly organizationId: string;
}

const ownerWhere = Match.typeTags<SpeakerClipsOwner>()({
  callParticipant: ({ callParticipantId }) => ({ callParticipantId }),
  memoSpeaker: ({ memoSpeakerId }) => ({ memoSpeakerId }),
});

const requireReadableSpeaker = Effect.fn("voice.requireReadableSpeaker")(function* ({
  owner,
  memberId,
  organizationId,
}: ReadableSpeakerOptions) {
  const db = yield* PrismaService;

  yield* Match.valueTags(owner, {
    memoSpeaker: ({ memoSpeakerId }) =>
      db.voiceMemoSpeaker
        .findFirst({
          where: { id: memoSpeakerId, memo: { organizationId, ...memoReadableBy(memberId) } },
          select: { id: true },
        })
        .pipe(
          Effect.flatMap((found) =>
            Option.fromNullable(found).pipe(Effect.orElseFail(speakerNotFound)),
          ),
          Effect.asVoid,
        ),
    callParticipant: ({ callParticipantId }) =>
      db.callParticipant
        .findFirst({
          where: { id: callParticipantId, kind: "voice", call: { organizationId } },
          select: { callId: true },
        })
        .pipe(
          Effect.flatMap((found) =>
            Option.fromNullable(found).pipe(Effect.orElseFail(speakerNotFound)),
          ),
          Effect.flatMap((participant) =>
            loadCallForMember({ callId: participant.callId, memberId, organizationId }).pipe(
              Effect.catchTags({
                CallNotFoundError: () => Effect.fail(speakerNotFound()),
                CallAccessDeniedError: () => Effect.fail(speakerNotFound()),
              }),
            ),
          ),
          Effect.asVoid,
        ),
  });
});

export const listReadableSpeakerClips = Effect.fn("voice.listReadableSpeakerClips")(function* (
  options: ReadableSpeakerOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "member.id": options.memberId });
  yield* requireReadableSpeaker(options);

  const clips = yield* db.voiceSpeakerClip.findMany({
    where: { organizationId: options.organizationId, ...ownerWhere(options.owner) },
    orderBy: [{ speechMs: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: VOICE_SPEAKER_CLIPS_MAX,
    select: { id: true, startMs: true, endMs: true, speechMs: true },
  });

  return Array.map(clips, ({ id, ...span }) => ({ clipId: id, ...span }));
});
