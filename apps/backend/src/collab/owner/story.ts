import type { PrismaService } from "@reintersect/database";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { StoryWriteRequest } from "@reintersect/story-doc";
import type { StoryEditSink } from "#collab/owner/editSink";
import type { FencedView } from "#collab/owner/replay";
import type { StoryRoomHost } from "#collab/owner/roomHost";
import type { OwnedStory, OwnedStoryContext, OwnedStoryExit } from "#collab/owner/types";
import type { PreparedWrite } from "#collab/ownership/ownerRpc";
import {
  Array,
  Clock,
  Deferred,
  Effect,
  FiberSet,
  HashMap,
  HashSet,
  MutableRef,
  Option,
  Queue,
  Ref,
  Schedule,
} from "effect";
import {
  STORY_COLLAB_LEASE_RENEW_INTERVAL,
  STORY_COLLAB_PRESENCE_HEARTBEAT_INTERVAL,
} from "#collab/config";
import { mirrorAwareness } from "#collab/owner/awareness";
import { collectIdle, discoverRooms } from "#collab/owner/discovery";
import { editSessionLoop, recordStoryEditors } from "#collab/owner/editLoop";
import { recordEditSessions } from "#collab/owner/editSink";
import { flushLoop, sealOwnedStory } from "#collab/owner/flushLoop";
import { initialLedger, withAttribution } from "#collab/owner/ledger";
import { passLoop, runOwnerPass, signalPass } from "#collab/owner/passLoop";
import { readStory } from "#collab/owner/read";
import { attachRoom, loadView } from "#collab/owner/rooms";
import { StoryCollabSchema } from "#collab/owner/schema";
import { closeLedgerSessions } from "#collab/owner/sessionLedger";
import { foldReplayTails } from "#collab/owner/tail";
import { takeOver } from "#collab/owner/takeover";
import { ensureView } from "#collab/owner/viewRows";
import { seededWriteIndex } from "#collab/owner/writeMemo";
import {
  abandonWrites,
  awaitWrite,
  makeWriteTicket,
  pendingWriteOf,
  rememberWrite,
  STORY_INIT_WRITE_PREFIX,
  UNPREPARED_WRITE,
} from "#collab/owner/writes";
import { LeaseClock, StoryLease, whileHoldingLease } from "#collab/ownership/lease";
import { ReplicaIdentity } from "#collab/ownership/replica";

type OwnedStoryServices = PrismaService | RedisClientService | StoryRoomHost | StoryEditSink;

export interface MakeOwnedStoryOptions {
  readonly storyId: string;
  readonly salt: string;
  readonly token: number;
  readonly clean: boolean;
  readonly views: ReadonlyArray<FencedView>;
  readonly lease: LeaseClock;
}

interface EnqueueWriteOptions {
  readonly request: StoryWriteRequest;
  readonly prepared: PreparedWrite;
}

const enqueueWrite = Effect.fn("collab.owner.enqueueWrite")(function* (
  context: OwnedStoryContext,
  { request, prepared }: EnqueueWriteOptions,
) {
  const { writeId } = request.origin;

  const fresh = yield* makeWriteTicket;
  const ticket = yield* Ref.modify(context.ledger, (ledger) =>
    Option.match(HashMap.get(ledger.writes.tickets, writeId), {
      onSome: (existing) => [existing, ledger] as const,
      onNone: () =>
        [
          fresh,
          {
            ...ledger,
            writes: rememberWrite({
              index: ledger.writes,
              writeId,
              ticket: fresh,
              queued: HashSet.fromIterable(
                Array.map(ledger.story.writes, ({ request: queued }) => queued.origin.writeId),
              ),
            }),
            story: {
              ...ledger.story,
              writes: [
                ...ledger.story.writes,
                pendingWriteOf({ request, prepared, core: ledger.story.core }),
              ],
            },
          },
        ] as const,
    }),
  );

  yield* signalPass(context);

  return ticket;
});

const renewLease = Effect.fn("collab.owner.renewLease")(function* (context: OwnedStoryContext) {
  const lease = yield* StoryLease;
  const clock = yield* Effect.clock;

  const { storyId, replicaKey } = context;
  const renewed = yield* lease.renew({ storyId, replicaKey });

  if (Option.isNone(renewed)) {
    yield* Effect.logWarning("Lost a story lease; stepping down", { storyId });
    yield* Deferred.succeed(context.exit, "lost");

    return false;
  }

  const resumed = yield* Ref.modify(
    context.ledger,
    (ledger) =>
      [
        !LeaseClock.isValid(ledger.lease, clock.unsafeCurrentTimeNanos()),
        { ...ledger, lease: renewed.value },
      ] as const,
  );

  yield* signalPass(context).pipe(Effect.when(() => resumed));

  return true;
});

const presenceTick = (context: OwnedStoryContext) =>
  discoverRooms(context).pipe(
    Effect.flatMap((active) => collectIdle(context, active)),
    Effect.catchAll((error) =>
      Effect.logWarning("A story owner presence tick failed", {
        storyId: context.storyId,
        cause: error._tag,
      }),
    ),
  );

const seedStory = (context: OwnedStoryContext, title: { emoji: string | null; title: string }) =>
  enqueueWrite(context, {
    request: {
      origin: {
        kind: "agent",
        writeId: `${STORY_INIT_WRITE_PREFIX}${context.storyId}`,
        passGate: null,
        revisionId: null,
        steerId: null,
        requestedByMemberId: null,
      },
      ops: [{ _tag: "initStory", ...title, regions: { now: [], history: [] } }],
      durability: "applied",
    },
    prepared: UNPREPARED_WRITE,
  });

export const makeOwnedStory = Effect.fn("collab.owner.makeOwnedStory")(function* (
  options: MakeOwnedStoryOptions,
) {
  const { replicaKey } = yield* ReplicaIdentity;
  const { schema } = yield* StoryCollabSchema;
  const services = yield* Effect.context<OwnedStoryServices>();

  const { storyId, token } = options;
  const { value: taken, lease } = yield* whileHoldingLease(
    { storyId, replicaKey, lease: options.lease },
    takeOver(options),
  );
  const writes = yield* seededWriteIndex(taken.writeMemo);
  const ledger = yield* Ref.make(
    initialLedger({
      story: taken.story,
      lease,
      writes,
      rows: HashMap.fromIterable(Array.map(taken.rows, (row) => [row.sigHash, row] as const)),
      origins: taken.origins,
      gates: taken.gates,
      title: taken.title,
      citations: taken.citations,
    }),
  );
  const exit = yield* Deferred.make<OwnedStoryExit>();

  yield* Effect.addFinalizer(() =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;

      const unrecorded = yield* Ref.modify(ledger, (open) =>
        closeLedgerSessions(open, { now, all: true }),
      );
      const current = yield* Ref.get(ledger);

      yield* recordEditSessions({ storyId, sessions: unrecorded });
      yield* abandonWrites(storyId, [
        ...HashMap.values(current.writes.tickets),
        ...Array.map(current.buffer.settled, ({ ticket }) => ticket),
      ]);
      yield* Effect.forEach(
        HashMap.values(current.rooms),
        (handle) =>
          Effect.sync(() => handle.doc.off("update", handle.marker)).pipe(
            Effect.zipRight(Option.getOrElse(handle.release, () => Effect.void)),
          ),
        { discard: true },
      );
      yield* Effect.sync(() => current.story.coreDoc.destroy());
    }),
  );

  const context: OwnedStoryContext = {
    storyId,
    token,
    replicaKey,
    schema,
    ledger,
    ingressDirty: MutableRef.make(HashSet.empty<string>()),
    wake: yield* Queue.dropping<void>(1),
    exit,
    flushLock: yield* Effect.makeSemaphore(1),
    viewLock: yield* Effect.makeSemaphore(1),
    loops: yield* FiberSet.make(),
    background: yield* FiberSet.make(),
  };

  const awarenessSignals = yield* Queue.dropping<void>(1);

  yield* FiberSet.run(
    context.loops,
    Effect.interruptible(
      passLoop(context, Queue.offer(awarenessSignals, undefined).pipe(Effect.asVoid)),
    ),
  );
  yield* FiberSet.run(
    context.loops,
    Effect.interruptible(mirrorAwareness(context, awarenessSignals)),
  );
  yield* FiberSet.run(context.loops, Effect.interruptible(flushLoop(context)));
  yield* FiberSet.run(
    context.loops,
    renewLease(context).pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Couldn't renew a story lease", { storyId }).pipe(Effect.as(true)),
      ),
      Effect.repeat({
        schedule: Schedule.spaced(STORY_COLLAB_LEASE_RENEW_INTERVAL),
        while: (holding) => holding,
      }),
      Effect.interruptible,
    ),
  );
  yield* FiberSet.run(context.loops, Effect.interruptible(editSessionLoop(context)));
  yield* FiberSet.run(
    context.loops,
    presenceTick(context).pipe(
      Effect.repeat(Schedule.spaced(STORY_COLLAB_PRESENCE_HEARTBEAT_INTERVAL)),
      Effect.interruptible,
    ),
  );
  yield* FiberSet.run(
    context.background,
    foldReplayTails(context, taken.tails).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Couldn't fold late edits from replaced story rooms", {
          storyId,
          cause: error._tag,
        }),
      ),
      Effect.interruptible,
    ),
  ).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(taken.tails)));
  yield* seedStory(context, taken.title).pipe(
    Effect.zipRight(runOwnerPass(context)),
    Effect.when(() => taken.empty),
  );
  yield* Effect.annotateCurrentSpan({ storyId, clean: options.clean, empty: taken.empty });

  const owned: OwnedStory = {
    storyId,
    token,
    exit: Deferred.await(exit),
    ensureView: (request) => ensureView(context, request).pipe(Effect.provide(services)),
    loadView: (request) => loadView(context, request).pipe(Effect.provide(services)),
    attachRoom: (request) =>
      attachRoom(context, { ...request, pinned: false }).pipe(Effect.provide(services)),
    submitWrite: (request, prepared = UNPREPARED_WRITE) =>
      enqueueWrite(context, { request, prepared }).pipe(
        Effect.flatMap((ticket) => awaitWrite(ticket, request.durability)),
      ),
    read: (request) =>
      Effect.gen(function* () {
        const current = yield* Ref.get(ledger);

        return yield* readStory({ story: current.story, request, origins: current.origins });
      }),
    attribute: (attribution) =>
      Ref.update(ledger, (current) => withAttribution(current, attribution)),
    recordEditors: (message) => recordStoryEditors(context, message),
    seal: FiberSet.clear(context.loops).pipe(
      Effect.zipRight(sealOwnedStory(context)),
      Effect.provide(services),
    ),
  };

  return owned;
});
