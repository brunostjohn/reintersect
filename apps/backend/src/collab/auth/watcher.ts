import type { StoryGate } from "@reintersect/effect/schema";
import type { CollabConnectionEntry } from "#collab/host/connections";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Deferred,
  Effect,
  FiberSet,
  HashSet,
  Match,
  Option,
  Ref,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { StoryAccess } from "#collab/auth/access";
import { affectedConnections, locateStoryConnections } from "#collab/auth/affected";
import {
  STORY_ACCESS_CHANNEL,
  type StoryAccessChange,
  StoryAccessChangeJsonSchema,
} from "#collab/auth/publish";
import { StoryRoomMessageJsonSchema, type StoryRoomReason } from "#collab/clientContract";
import {
  STORY_COLLAB_ACCESS_RECHECK_INTERVAL,
  STORY_COLLAB_MOVED_CLOSE_CODE,
  STORY_COLLAB_REVOKED_CLOSE_CODE,
  STORY_COLLAB_WIDENED_MOVE_GRACE,
} from "#collab/config";
import { CollabConnections } from "#collab/host/connections";

const ACCESS_RESUBSCRIBE = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.jittered,
);

const RECHECK_CONCURRENCY = 8;

export interface RevocationActionOptions {
  readonly before: ReadonlyArray<StoryGate>;
  readonly after: Option.Option<ReadonlyArray<StoryGate>>;
}

export const revocationAction = ({ before, after }: RevocationActionOptions) => {
  if (Option.isNone(after)) return "revoke";

  const held = HashSet.fromIterable(before);
  const passing = HashSet.fromIterable(after.value);

  if (!HashSet.isSubset(held, passing)) return "moveNow";
  if (!HashSet.isSubset(passing, held)) return "moveLater";

  return "none";
};

export type RevocationAction = ReturnType<typeof revocationAction>;

type StoryConnection = ReturnType<typeof locateStoryConnections>[number];

type CollabConnection = CollabConnectionEntry["connection"];

export class CollabAccessWatcher extends Effect.Service<CollabAccessWatcher>()(
  "@reintersect/backend/collab/CollabAccessWatcher",
  {
    dependencies: [StoryAccess.Default],

    scoped: Effect.gen(function* () {
      const connections = yield* CollabConnections;
      const access = yield* StoryAccess;
      const redis = yield* RedisClientService;

      const subscribed = yield* Deferred.make<void>();
      const departures = yield* FiberSet.make();
      const moving = yield* Ref.make(HashSet.empty<CollabConnection>());

      const tell = (connection: CollabConnection, reason: StoryRoomReason) =>
        Schema.encode(StoryRoomMessageJsonSchema)({ type: "story.room", reason }).pipe(
          Effect.orDie,
          Effect.flatMap((message) => Effect.sync(() => connection.sendStateless(message))),
        );

      const close = (connection: CollabConnection, reason: StoryRoomReason) =>
        Effect.sync(() =>
          connection.close({
            code:
              reason === "revoked"
                ? STORY_COLLAB_REVOKED_CLOSE_CODE
                : STORY_COLLAB_MOVED_CLOSE_CODE,
            reason,
          }),
        ).pipe(Effect.zipRight(connections.remove(connection)));

      const depart = (connection: CollabConnection, reason: StoryRoomReason) =>
        tell(connection, reason).pipe(Effect.zipRight(close(connection, reason)));

      const moveLater = Effect.fn("collab.access.moveLater")(function* (
        connection: CollabConnection,
      ) {
        const alreadyMoving = yield* Ref.modify(
          moving,
          (current) =>
            [HashSet.has(current, connection), HashSet.add(current, connection)] as const,
        );

        if (alreadyMoving) return;

        yield* tell(connection, "moved");
        yield* close(connection, "moved").pipe(
          Effect.delay(STORY_COLLAB_WIDENED_MOVE_GRACE),
          Effect.ensuring(Ref.update(moving, HashSet.remove(connection))),
          FiberSet.run(departures),
        );
      });

      const act = (connection: CollabConnection, action: RevocationAction) =>
        Match.value(action).pipe(
          Match.when("none", () => Effect.void),
          Match.when("revoke", () => depart(connection, "revoked")),
          Match.when("moveNow", () => depart(connection, "moved")),
          Match.when("moveLater", () => moveLater(connection)),
          Match.exhaustive,
        );

      const recheck = Effect.fn("collab.access.recheck")(
        function* ({ entry: { connection, memberId, gates }, storyId }: StoryConnection) {
          const { organizationId, userId } = connection.context.actor;

          yield* Effect.annotateCurrentSpan({ storyId });

          if (!connection.document.hasConnection(connection)) return;

          const after = yield* access
            .signature({ session: { memberId, orgId: organizationId, userId }, storyId })
            .pipe(
              Effect.map((signature) => Option.some(signature.gates)),
              Effect.catchTag("StoryNotFoundError", () => Effect.succeedNone),
            );

          yield* act(connection, revocationAction({ before: gates, after }));
        },
        (effect, { storyId }) =>
          effect.pipe(
            Effect.catchTag("DbError", () =>
              Effect.logWarning("Couldn't recheck story access", { storyId }),
            ),
          ),
      );

      const recheckAll = (targets: ReadonlyArray<StoryConnection>) =>
        Effect.forEach(targets, recheck, { concurrency: RECHECK_CONCURRENCY, discard: true });

      const bypassCache = (change: StoryAccessChange) =>
        Match.valueTags(change, {
          member: ({ memberId }) => access.invalidateMember(memberId),
          story: ({ storyId }) => access.invalidateStory(storyId),
          team: () => access.invalidateAll,
          agentChat: () => access.invalidateAll,
        });

      const onChange = Effect.fn("collab.access.change")(
        function* (change: StoryAccessChange) {
          yield* bypassCache(change);

          const entries = yield* connections.allEntries;
          const targets = yield* affectedConnections({ change, entries });

          yield* Effect.annotateCurrentSpan({
            "collab.access.kind": change._tag,
            "collab.access.connections": entries.length,
            "collab.access.affected": targets.length,
          });
          yield* recheckAll(targets);
        },
        (effect, change) =>
          effect.pipe(
            Effect.catchTag("PrismaConnectionError", () =>
              Effect.logWarning("Couldn't find the stories a story access change reaches", {
                kind: change._tag,
              }),
            ),
          ),
      );

      const backstop = Effect.gen(function* () {
        const targets = locateStoryConnections(yield* connections.allEntries);

        yield* Effect.annotateCurrentSpan({ "collab.access.connections": targets.length });
        yield* recheckAll(targets);
      }).pipe(Effect.withSpan("collab.access.backstop"));

      yield* redis.subscribe(STORY_ACCESS_CHANNEL).pipe(
        Effect.flatMap((pubsub) => pubsub.subscribe),
        Effect.tap(() => Deferred.succeed(subscribed, undefined)),
        Effect.flatMap(
          Stream.runForEach((message) =>
            Option.match(Schema.decodeOption(StoryAccessChangeJsonSchema)(message), {
              onNone: () => Effect.logWarning("Dropped a malformed story access change"),
              onSome: onChange,
            }),
          ),
        ),
        Effect.scoped,
        Effect.tapError((error) =>
          Effect.logWarning("The story access subscription dropped", {
            cause: error.cause._tag,
          }),
        ),
        Effect.retry(ACCESS_RESUBSCRIBE),
        Effect.repeat(ACCESS_RESUBSCRIBE),
        Effect.forkScoped,
      );

      yield* backstop.pipe(
        Effect.repeat(Schedule.spaced(STORY_COLLAB_ACCESS_RECHECK_INTERVAL)),
        Effect.forkScoped,
      );

      return { subscribed: Deferred.await(subscribed) };
    }),
  },
) {}
