import type { RedisClientService } from "@reintersect/effect/services/redis";
import type * as Y from "yjs";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { Array, Effect, FiberSet, HashMap, HashSet, MutableRef, Option, Schedule } from "effect";
import { STORY_COLLAB_ATTRIBUTION_COALESCE } from "#collab/config";
import { connectionMemberOf } from "#collab/host/origins";
import { touchedBlockIds } from "#collab/host/touched";
import { appendWal } from "#collab/owner/wal";
import { publishStoryEditors } from "#collab/ownership/events";

export interface ObserveRoomOptions {
  readonly storyId: string;
  readonly room: string;
  readonly document: Y.Doc;
}

interface PendingEditors extends Omit<StoryEditorsMessage, "blockIds"> {
  readonly blockIds: HashSet.HashSet<string>;
}

type PendingBatch = HashMap.HashMap<string, PendingEditors>;

interface AppendOptions {
  readonly storyId: string;
  readonly room: string;
  readonly update: Uint8Array;
}

interface NotePendingOptions {
  readonly storyId: string;
  readonly room: string;
  readonly memberId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly at: number;
}

const pendingKey = (room: string, memberId: string) => `${room}\n${memberId}`;

const notePending = (batch: PendingBatch, { blockIds, ...seen }: NotePendingOptions) =>
  HashMap.modifyAt(batch, pendingKey(seen.room, seen.memberId), (existing) =>
    Option.some({
      ...seen,
      blockIds: HashSet.union(
        Option.match(existing, {
          onNone: () => HashSet.empty<string>(),
          onSome: (entry) => entry.blockIds,
        }),
        HashSet.fromIterable(blockIds),
      ),
    }),
  );

export class StoryIngress extends Effect.Service<StoryIngress>()(
  "@reintersect/backend/collab/StoryIngress",
  {
    scoped: Effect.gen(function* () {
      const clock = yield* Effect.clock;
      const run = yield* FiberSet.makeRuntime<RedisClientService>();

      const pending = MutableRef.make<PendingBatch>(HashMap.empty());

      const append = ({ storyId, room, update }: AppendOptions) =>
        appendWal({ room, update }).pipe(
          Effect.catchTag("RedisError", () =>
            Effect.logWarning("Couldn't append a story edit to the write-ahead log", { storyId }),
          ),
        );

      const publishPending = Effect.gen(function* () {
        const batch = yield* Effect.sync(() => MutableRef.getAndSet(pending, HashMap.empty()));

        yield* Effect.forEach(
          HashMap.values(batch),
          ({ blockIds, ...entry }) =>
            publishStoryEditors({ ...entry, blockIds: Array.fromIterable(blockIds) }).pipe(
              Effect.catchTag("RedisError", () =>
                Effect.logWarning("Couldn't publish who edited a story", {
                  storyId: entry.storyId,
                }),
              ),
            ),
          { discard: true },
        );
      }).pipe(Effect.withSpan("collab.ingress.publishEditors"));

      yield* publishPending.pipe(
        Effect.repeat(Schedule.spaced(STORY_COLLAB_ATTRIBUTION_COALESCE)),
        Effect.forkScoped,
      );

      const observe = Effect.fn("collab.ingress.observe")(function* ({
        storyId,
        room,
        document,
      }: ObserveRoomOptions) {
        yield* Effect.annotateCurrentSpan({ storyId });
        yield* Effect.sync(() => {
          document.on("update", (update: Uint8Array, origin: unknown) => {
            if (Option.isSome(connectionMemberOf(origin))) run(append({ storyId, room, update }));
          });
          document.getXmlFragment(STORY_FRAGMENT).observeDeep((events, transaction) => {
            const member = connectionMemberOf(transaction.origin);

            if (Option.isNone(member)) return;

            MutableRef.update(pending, (batch) =>
              notePending(batch, {
                storyId,
                room,
                memberId: member.value,
                blockIds: touchedBlockIds(events),
                at: clock.unsafeCurrentTimeMillis(),
              }),
            );
          });
        });
      });

      return { observe };
    }),
  },
) {}
