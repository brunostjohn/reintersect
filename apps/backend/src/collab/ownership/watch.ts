import type { StoryOwnerEvent } from "#collab/ownership/events";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  FiberSet,
  HashSet,
  Match,
  Option,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { locateStoryConnections } from "#collab/auth/affected";
import { STORY_ROOM_CLOSE_CODES, StoryRoomMessageJsonSchema } from "#collab/clientContract";
import { STORY_COLLAB_ROOMS_STALE_CLOSE_DELAY } from "#collab/config";
import { CollabConnections } from "#collab/host/connections";
import { storyOwnerEvents } from "#collab/ownership/events";
import { StoryLease } from "#collab/ownership/lease";
import { StoryOwnerRegistry } from "#collab/ownership/registry";

export const STORY_OWNER_PRESENCE_CHECK_INTERVAL = Duration.seconds(5);

const OWNER_CHECK_CONCURRENCY = 4;

type StaleRooms = Extract<StoryOwnerEvent, { readonly _tag: "RoomsStale" }>;

const OWNER_EVENTS_RESUBSCRIBE = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.jittered,
);

export class StoryOwnerWatch extends Effect.Service<StoryOwnerWatch>()(
  "@reintersect/backend/collab/StoryOwnerWatch",
  {
    scoped: Effect.gen(function* () {
      const connections = yield* CollabConnections;
      const registry = yield* StoryOwnerRegistry;
      const lease = yield* StoryLease;

      const subscribed = yield* Deferred.make<void>();
      const departures = yield* FiberSet.make();

      const localConnections = Effect.map(connections.allEntries, locateStoryConnections);

      const roomsStale = Effect.fn("collab.owner.roomsStale")(function* ({
        storyId,
        rooms,
      }: StaleRooms) {
        const named = Option.map(Option.fromNullable(rooms), HashSet.fromIterable);
        const stale = Array.filter(
          yield* localConnections,
          ({ entry, storyId: located }) =>
            located === storyId &&
            Option.match(named, {
              onNone: () => true,
              onSome: (only) => HashSet.has(only, entry.connection.document.name),
            }),
        );
        const message = yield* Schema.encode(StoryRoomMessageJsonSchema)({
          type: "story.room",
          reason: "epoch",
        }).pipe(Effect.orDie);

        yield* Effect.annotateCurrentSpan({ storyId, connections: stale.length });
        yield* Effect.forEach(
          stale,
          ({ entry }) => Effect.sync(() => entry.connection.sendStateless(message)),
          { discard: true },
        );
        yield* Effect.forEach(
          stale,
          ({ entry }) =>
            Effect.sync(() =>
              entry.connection.close({ code: STORY_ROOM_CLOSE_CODES.epoch, reason: "epoch" }),
            ).pipe(Effect.zipRight(connections.remove(entry.connection))),
          { discard: true },
        ).pipe(Effect.delay(STORY_COLLAB_ROOMS_STALE_CLOSE_DELAY), FiberSet.run(departures));
      });

      const ensureOwner = Effect.fn("collab.owner.ensureOwner")(
        function* (storyId: string) {
          const holder = yield* lease.holder(storyId);

          if (Option.isSome(holder)) return;

          yield* registry.acquire(storyId);
        },
        (effect, storyId) =>
          effect.pipe(
            Effect.catchAll((error) =>
              Effect.logDebug("Couldn't take over a story without an owner", {
                storyId,
                cause: error._tag,
              }),
            ),
            Effect.catchAllCause(() =>
              Effect.logError("A story takeover failed unexpectedly", { storyId }),
            ),
          ),
      );

      const ensureOwnerPresent = Effect.gen(function* () {
        const storyIds = Array.dedupe(Array.map(yield* localConnections, ({ storyId }) => storyId));

        yield* Effect.forEach(storyIds, ensureOwner, {
          concurrency: OWNER_CHECK_CONCURRENCY,
          discard: true,
        });
      }).pipe(
        Effect.catchAllCause(() => Effect.logError("A story owner presence check failed")),
        Effect.withSpan("collab.owner.ensureOwnerPresent"),
      );

      const onEvent = (event: StoryOwnerEvent) =>
        Effect.catchAllCause(
          Match.valueTags(event, {
            RoomsStale: (stale) => roomsStale(stale),
            OwnerReleased: ({ storyId }) =>
              Effect.flatMap(localConnections, (located) =>
                ensureOwner(storyId).pipe(
                  Effect.when(() => Array.some(located, (each) => each.storyId === storyId)),
                ),
              ),
          }),
          () =>
            Effect.logError("Couldn't handle a story owner event", {
              storyId: event.storyId,
              kind: event._tag,
            }),
        );

      yield* storyOwnerEvents.pipe(
        Effect.tap(() => Deferred.succeed(subscribed, undefined)),
        Effect.flatMap(Stream.runForEach(onEvent)),
        Effect.scoped,
        Effect.tapError((error) =>
          Effect.logWarning("The story owner event subscription dropped", {
            cause: error.cause._tag,
          }),
        ),
        Effect.retry(OWNER_EVENTS_RESUBSCRIBE),
        Effect.repeat(OWNER_EVENTS_RESUBSCRIBE),
        Effect.forkScoped,
      );

      yield* ensureOwnerPresent.pipe(
        Effect.repeat(Schedule.spaced(STORY_OWNER_PRESENCE_CHECK_INTERVAL)),
        Effect.forkScoped,
      );

      return { subscribed: Deferred.await(subscribed) };
    }),
  },
) {}
