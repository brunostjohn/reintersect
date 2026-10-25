import type { CallParticipantKind } from "@reintersect/database/generatedClient";
import type { CallEcho, ListenerCall, RoomSession } from "./types";
import { PrismaService } from "@reintersect/database";
import { GUEST_FALLBACK_NAME } from "@reintersect/effect/calls";
import { Array, Effect, HashSet, Option, pipe, Ref } from "effect";
import { EXTERNAL_EMAIL_ACTOR_SELECT, externalActorEmail } from "#calls/externalEmails";
import { LIVE_HOOK_TIMEOUT } from "./constants";
import { bestEffort, memberIdentitiesOf, publishEcho } from "./fanout";
import { CallLiveHooks } from "./hooks";

export interface ShareHookEchoesOptions {
  readonly session: RoomSession;
  readonly echoes: ReadonlyArray<CallEcho>;
}

export const shareHookEchoes = Effect.fn("calls.live.shareHookEchoes")(function* ({
  session,
  echoes,
}: ShareHookEchoesOptions) {
  if (!Array.isNonEmptyReadonlyArray(echoes)) return;

  const memberIdentities = yield* memberIdentitiesOf(session);

  yield* Effect.forEach(
    Array.dedupeWith(echoes, (left, right) => left.id === right.id),
    (echo) => publishEcho({ session, echo, memberIdentities }),
    { discard: true },
  );
}, bestEffort("Could not share a live echo"));

export const isGreetedKind = (kind: CallParticipantKind) => kind === "guest" || kind === "external";

interface LoadGreetedOptions {
  readonly callId: string;
  readonly identity: string;
}

const loadGreeted = Effect.fn("calls.live.loadGreeted")(function* ({
  callId,
  identity,
}: LoadGreetedOptions) {
  const db = yield* PrismaService;

  const row = yield* db.callParticipant.findUnique({
    where: { callId_identity: { callId, identity } },
    select: {
      id: true,
      kind: true,
      guestName: true,
      guestEmail: true,
      emailVerifiedAt: true,
      invite: { select: { email: true } },
      actor: { select: EXTERNAL_EMAIL_ACTOR_SELECT },
    },
  });

  return pipe(
    Option.fromNullable(row),
    Option.filter(({ kind }) => isGreetedKind(kind)),
  );
});

export interface GuestGreeterOptions {
  readonly call: ListenerCall;
  readonly session: RoomSession;
}

export const makeGuestGreeter = Effect.fn("calls.live.guestGreeter")(function* ({
  call,
  session,
}: GuestGreeterOptions) {
  const hooks = yield* CallLiveHooks;

  const greeted = yield* Ref.make(HashSet.empty<string>());

  const greet = Effect.fn("calls.live.greetGuest")(function* (identity: string) {
    const first = yield* Ref.modify(greeted, (seen) => [
      !HashSet.has(seen, identity),
      HashSet.add(seen, identity),
    ]);

    if (!first) return;

    const guest = yield* loadGreeted({ callId: call.callId, identity });

    if (Option.isNone(guest)) return;

    const { actor, emailVerifiedAt, guestEmail, guestName, invite, kind } = guest.value;
    const externalEmail = yield* externalActorEmail(actor);
    const echo = yield* hooks
      .onGuestJoined({
        call,
        identity,
        participantId: guest.value.id,
        name: guestName ?? GUEST_FALLBACK_NAME,
        email: guestEmail ?? invite?.email ?? Option.getOrNull(externalEmail),
        verified: kind === "external" || emailVerifiedAt !== null,
      })
      .pipe(
        Effect.timeout(LIVE_HOOK_TIMEOUT),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("The guest joined hook failed", cause).pipe(
            Effect.as(Option.none<CallEcho>()),
          ),
        ),
      );

    yield* shareHookEchoes({ session, echoes: Option.toArray(echo) });
  }, bestEffort("Could not greet a guest"));

  return { greet };
});
