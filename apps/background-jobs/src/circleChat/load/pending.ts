import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, Schedule } from "effect";
import { captioningActive } from "#assets/caption";
import { PENDING_DERIVATION_REVISION } from "#assets/deriveAsset";

export const DESCRIPTION_WAIT = Duration.seconds(60);

const DESCRIPTION_POLL = Duration.seconds(2);

const DESCRIPTION_SCHEDULE = Schedule.spaced(DESCRIPTION_POLL).pipe(
  Schedule.jittered,
  Schedule.upTo(DESCRIPTION_WAIT),
);

const UNAWAITED_MEDIA = ["video/"];

const UNAWAITED_WITHOUT_CAPTIONS = [...UNAWAITED_MEDIA, "image/"];

const describable = ({ attachments, references }: ChatMessage) =>
  Array.isNonEmptyReadonlyArray(attachments) || Array.isNonEmptyReadonlyArray(references);

export const loadPendingDescriptions = Effect.fn("circleChat.load.pendingDescriptions")(function* (
  messages: ReadonlyArray<ChatMessage>,
) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const captioning = yield* captioningActive;
  const young = Array.filterMap(messages, (message) =>
    Option.liftPredicate(
      message.id,
      () =>
        describable(message) &&
        nowMs - Date.parse(message.createdAt) < Duration.toMillis(DESCRIPTION_WAIT),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(young)) return Array.empty<string>();

  const [uploads, contexts] = yield* Effect.all(
    [
      db.fileUpload.findMany({
        where: {
          commentId: { in: young },
          status: "Uploaded",
          NOT: Array.map(captioning ? UNAWAITED_MEDIA : UNAWAITED_WITHOUT_CAPTIONS, (prefix) => ({
            mimeType: { startsWith: prefix },
          })),
          OR: [
            { derivative: { is: null } },
            { derivative: { is: { derivationRevision: PENDING_DERIVATION_REVISION } } },
          ],
        },
        select: { commentId: true },
      }),
      db.referenceContext.findMany({
        where: {
          commentId: { in: young },
          status: "pending",
          resource: { is: { syncedAt: { not: null }, goneAt: null } },
        },
        select: { commentId: true },
      }),
    ],
    { concurrency: 2 },
  );

  return Array.dedupe(
    Array.filterMap([...uploads, ...contexts], ({ commentId }) => Option.fromNullable(commentId)),
  );
});

export const awaitDescriptions = Effect.fn("circleChat.load.awaitDescriptions")(function* (
  messages: ReadonlyArray<ChatMessage>,
) {
  const polls = yield* loadPendingDescriptions(messages).pipe(
    Effect.repeat({ schedule: DESCRIPTION_SCHEDULE, until: Array.isEmptyReadonlyArray }),
  );

  yield* Effect.annotateCurrentSpan("circle_chat.descriptions.polls", polls);

  return polls > 0;
});
