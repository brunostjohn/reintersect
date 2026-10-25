import type { OpenExternalItem } from "#people/openExternalItems";
import type { OnLiveSegmentOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { resolveExternalItems } from "#people/externalResolution";
import { loadOpenExternalItems } from "#people/openExternalItems";
import { detectCounterpartKept, hasCounterpartKeptPhrase } from "./kept";

export interface DetectExternalKeptOptions {
  readonly items: ReadonlyArray<OpenExternalItem>;
  readonly text: string;
}

export const detectExternalKept = ({ items, text }: DetectExternalKeptOptions) =>
  pipe(
    detectCounterpartKept({
      commitments: Array.map(items, (item) => ({ id: item.id, text: item.text })),
      text,
    }),
    Option.flatMap(({ id }) => Array.findFirst(items, (item) => item.id === id)),
  );

const speakerPerson = Effect.fn("calls.live.externalKept.speaker")(function* (
  participantId: string,
) {
  const db = yield* PrismaService;

  const speaker = yield* db.callParticipant.findUnique({
    where: { id: participantId },
    select: { memberId: true, person: { select: { id: true, kind: true, mergedIntoId: true } } },
  });

  return pipe(
    Option.fromNullable(speaker),
    Option.filter(({ memberId }) => memberId === null),
    Option.flatMap(({ person }) => Option.fromNullable(person)),
    Option.filter(({ kind }) => kind === "external"),
    Option.map(({ id, mergedIntoId }) => mergedIntoId ?? id),
  );
});

export const keepExternalItems = Effect.fn("calls.live.externalKept")(
  function* (event: OnLiveSegmentOptions) {
    if (!hasCounterpartKeptPhrase(event.segment.text)) return;

    const person = yield* speakerPerson(event.segment.participantId);

    if (Option.isNone(person)) return;

    const items = yield* loadOpenExternalItems({
      organizationId: event.organizationId,
      personIds: [person.value],
      scope: { _tag: "circle", teamId: event.teamId },
    });
    const kept = detectExternalKept({ items, text: event.segment.text });

    yield* Effect.transposeMapOption(kept, ({ target, id }) =>
      resolveExternalItems({
        resolutions: [{ target, id, ref: `${event.callId}:${event.segment.seq}` }],
        mechanism: "auto",
        subject: {
          memberId: event.createdByMemberId,
          userId: event.createdByUserId,
          orgId: event.organizationId,
          circleId: event.teamId,
        },
      }),
    );
  },
  (effect, event) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not close an outside person's wait or promise heard on a call", {
          callId: event.callId,
          cause,
        }),
      ),
    ),
);
