import type { RoomSession } from "./types";
import { Array, Deferred, Duration, Effect, FiberHandle } from "effect";

export const ROOM_EMPTY_GRACE = Duration.seconds(30);

export const watchRoomPresence = Effect.fn("calls.listener.roomPresence")(function* (
  session: RoomSession,
) {
  const grace = yield* FiberHandle.make();
  const emptied = yield* Deferred.make<void>();

  const nobodyHere = Effect.map(session.remoteIdentities, Array.isEmptyReadonlyArray);

  const expire = Effect.sleep(ROOM_EMPTY_GRACE).pipe(
    Effect.zipRight(nobodyHere),
    Effect.flatMap((empty) => Effect.when(Deferred.succeed(emptied, undefined), () => empty)),
  );

  const recheck = Effect.if(nobodyHere, {
    onTrue: () => FiberHandle.run(grace, expire, { onlyIfMissing: true }).pipe(Effect.asVoid),
    onFalse: () => FiberHandle.clear(grace),
  });

  yield* recheck;

  return { recheck, emptied: Deferred.await(emptied) };
});
