import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { linkExternalPersonByEmail, linkPersonByEmail } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";

export interface LinkGuestPersonOptions {
  readonly call: Pick<Call, "id" | "organizationId">;
  readonly participant: Pick<
    CallParticipant,
    "id" | "guestName" | "guestEmail" | "personId" | "emailVerifiedAt"
  >;
}

export const linkGuestPerson = Effect.fn("calls.guest.linkPerson")(
  function* ({ call, participant }: LinkGuestPersonOptions) {
    const db = yield* PrismaService;

    const email = pipe(
      Option.fromNullable(participant.guestEmail),
      Option.filter(() => participant.personId === null),
    );

    if (Option.isNone(email)) return;

    const link = {
      organizationId: call.organizationId,
      email: email.value,
      name: participant.guestName ?? email.value,
    };
    const person = yield* Effect.if(participant.emailVerifiedAt !== null, {
      onTrue: () => linkPersonByEmail(link),
      onFalse: () => linkExternalPersonByEmail(link),
    });

    yield* Effect.transposeMapOption(person, ({ id }) =>
      db.callParticipant.updateMany({
        where: { id: participant.id, personId: null },
        data: { personId: id, enrollsVoice: true },
      }),
    );
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't link a call guest to a person", {
          callId: call.id,
          error: error._tag,
        }),
      ),
    ),
);
