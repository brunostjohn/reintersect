import type { OwnedLedger, OwnedStoryContext, RoomFailure, RoomOptions } from "#collab/owner/types";
import { Array, Clock, Deferred, Duration, Effect, HashMap, HashSet, Option, Ref } from "effect";
import { flushOwnedStory } from "#collab/owner/flushLoop";
import { holdsWork } from "#collab/owner/ledger";
import { runOwnerPass } from "#collab/owner/passLoop";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { currentRowOf, openRoom } from "#collab/owner/rooms";
import { unregisterView } from "#collab/owner/views";
import { StoryPresence } from "#collab/ownership/presence";

export const STORY_VIEW_IDLE_UNLOAD = Duration.seconds(60);

const IDLE_UNLOAD_MILLIS = Duration.toMillis(STORY_VIEW_IDLE_UNLOAD);

interface AbsenceOptions {
  readonly present: HashSet.HashSet<string>;
  readonly now: number;
}

const markAbsence = (ledger: OwnedLedger, { present, now }: AbsenceOptions) => {
  const rooms = HashMap.map(ledger.rooms, (handle) => ({
    ...handle,
    absentSince: HashSet.has(present, handle.room)
      ? Option.none()
      : Option.orElse(handle.absentSince, () => Option.some(now)),
  }));
  const expired = Array.filterMap(Array.fromIterable(HashMap.values(rooms)), (handle) =>
    Option.as(
      Option.filter(handle.absentSince, (since) => now - since >= IDLE_UNLOAD_MILLIS),
      handle.room,
    ),
  );

  return [expired, { ...ledger, rooms }] as const;
};

const markIdle = (ledger: OwnedLedger, now: number) => {
  if (holdsWork(ledger)) return [false, { ...ledger, idleSince: Option.none() }] as const;

  const since = Option.getOrElse(ledger.idleSince, () => now);

  return [now - since >= IDLE_UNLOAD_MILLIS, { ...ledger, idleSince: Option.some(since) }] as const;
};

export const detachRoom = Effect.fn("collab.owner.detachRoom")(function* (
  context: OwnedStoryContext,
  { room }: RoomOptions,
) {
  yield* runOwnerPass(context);
  yield* flushOwnedStory(context, { seal: false }).pipe(
    Effect.catchTag("StoryOwnerUnavailableError", () => Effect.void),
  );

  const handle = yield* Ref.modify(context.ledger, (ledger) =>
    Option.match(HashMap.get(ledger.rooms, room), {
      onNone: () => [Option.none(), ledger] as const,
      onSome: (found) =>
        [
          Option.some(found),
          {
            ...ledger,
            story: unregisterView(ledger.story, found.sigHash),
            rooms: HashMap.remove(ledger.rooms, room),
            flushed: {
              ...ledger.flushed,
              views: HashMap.remove(ledger.flushed.views, found.sigHash),
            },
          },
        ] as const,
    }),
  );

  yield* Option.match(handle, {
    onNone: () => Effect.void,
    onSome: (found) =>
      Effect.sync(() => found.doc.off("update", found.marker)).pipe(
        Effect.zipRight(Option.getOrElse(found.release, () => Effect.void)),
      ),
  });
});

export const discoverRooms = Effect.fn("collab.owner.discover")(function* (
  context: OwnedStoryContext,
) {
  const presence = yield* StoryPresence;

  const { storyId } = context;
  const active = yield* presence.activeRooms(storyId);
  const ledger = yield* Ref.get(context.ledger);
  const unopened = Array.filter(
    active,
    (room) =>
      !HashMap.has(ledger.rooms, room) && Option.isSome(currentRowOf(storyId, ledger, room)),
  );
  const unopenable = (error: RoomFailure) =>
    Effect.logWarning("Couldn't open a story room the owner discovered", {
      storyId,
      cause: error._tag,
    });

  yield* Effect.annotateCurrentSpan({ storyId, active: active.length, opening: unopened.length });
  yield* Effect.forEach(
    unopened,
    (room) =>
      openRoom(context, { room }).pipe(
        Effect.catchTags({
          StoryViewStaleError: unopenable,
          StoryLeakRefusedError: unopenable,
          StoryNotOwnerError: unopenable,
          StoryOwnerUnavailableError: unopenable,
        }),
      ),
    { discard: true },
  );

  return active;
});

export const collectIdle = Effect.fn("collab.owner.collectIdle")(function* (
  context: OwnedStoryContext,
  active: ReadonlyArray<string>,
) {
  const host = yield* StoryRoomHost;

  const now = yield* Clock.currentTimeMillis;
  const handles = Array.fromIterable(HashMap.values((yield* Ref.get(context.ledger)).rooms));
  const clientRooms = yield* Effect.filter(handles, ({ room }) =>
    Effect.map(host.localClients(room), (count) => count > 0),
  );
  const present = HashSet.union(
    HashSet.fromIterable(active),
    HashSet.fromIterable(Array.map(clientRooms, ({ room }) => room)),
  );
  const expired = yield* Ref.modify(context.ledger, (ledger) =>
    markAbsence(ledger, { present, now }),
  );

  yield* Effect.forEach(expired, (room) => detachRoom(context, { room }), { discard: true });

  const idle = yield* Ref.modify(context.ledger, (ledger) => markIdle(ledger, now));

  yield* Deferred.succeed(context.exit, "idle").pipe(Effect.when(() => idle));
});
