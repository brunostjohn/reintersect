import type { PendingWrite, StoryAgentOp, StoryOpResult } from "@reintersect/story-doc";
import type { InvalidView, OwnerStory } from "#collab/owner/state";
import type {
  IngressDirtyViews,
  OwnedLedger,
  OwnedStoryContext,
  RoomHandle,
  SettledWrite,
} from "#collab/owner/types";
import { createId } from "@paralleldrive/cuid2";
import {
  Array,
  type Clock,
  Effect,
  FiberSet,
  HashMap,
  HashSet,
  Match,
  MutableRef,
  Option,
  Queue,
  Ref,
} from "effect";
import { STORY_COLLAB_PASS_DEBOUNCE, STORY_COLLAB_PASS_DEBOUNCE_MAX } from "#collab/config";
import { attributePass, foldedViewsOf } from "#collab/owner/attribution";
import { trackHumanChanges } from "#collab/owner/editSessions";
import { sameTitle, titleMirrorOf } from "#collab/owner/ledger";
import { runPass } from "#collab/owner/pass";
import { quarantineView } from "#collab/owner/quarantine";
import { withSessionStep } from "#collab/owner/sessionLedger";
import { markViewDirty, unregisterView } from "#collab/owner/views";
import { forgetWrites, settleApplied } from "#collab/owner/writes";
import { LeaseClock } from "#collab/ownership/lease";

const MACHINE_TITLE_OPS = HashSet.fromIterable<StoryAgentOp["_tag"]>([
  "setTitle",
  "initStory",
  "revertWrite",
]);

interface PassOutcome {
  readonly applied: ReadonlyArray<SettledWrite>;
  readonly coreSeq: number;
  readonly quarantined: ReadonlyArray<RoomHandle>;
  readonly invalidViews: ReadonlyArray<InvalidView>;
  readonly again: boolean;
}

interface PassLedgerOptions {
  readonly ledger: OwnedLedger;
  readonly clock: Clock.Clock;
  readonly ingressDirty: IngressDirtyViews;
}

type WriteResults = ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;

const resultsOf = (results: WriteResults, write: PendingWrite) =>
  Option.getOrElse(Option.fromNullable(results.get(write.request.origin.writeId)), () => []);

const titleSourceOf = (writes: ReadonlyArray<PendingWrite>, results: WriteResults) =>
  Array.some(writes, (write) =>
    Array.some(
      resultsOf(results, write),
      (result) =>
        result._tag === "applied" &&
        Option.exists(Array.get(write.request.ops, result.opIndex), (op) =>
          HashSet.has(MACHINE_TITLE_OPS, op._tag),
        ),
    ),
  )
    ? "machine"
    : "person";

const passLedger = ({
  ledger,
  clock,
  ingressDirty,
}: PassLedgerOptions): readonly [Option.Option<PassOutcome>, OwnedLedger] => {
  if (!LeaseClock.isValid(ledger.lease, clock.unsafeCurrentTimeNanos())) {
    return [Option.none(), ledger];
  }

  const now = clock.unsafeCurrentTimeMillis();
  const marked = HashSet.reduce(MutableRef.get(ingressDirty), ledger.story, markViewDirty);
  const result = runPass({
    story: marked,
    isProtected: (blockId) =>
      Option.exists(HashMap.get(ledger.origins, blockId), ({ humanAuthored }) => humanAuthored),
    newBlockId: createId,
    now,
  });
  const attributed = attributePass({
    before: marked.core,
    after: result.story.core,
    writes: marked.writes,
    results: result.results,
    views: foldedViewsOf({ views: marked.views, reads: result.reads, folds: result.folds }),
    origins: ledger.origins,
    now,
  });
  const tracked = trackHumanChanges({
    sessions: ledger.sessions,
    changes: attributed.human,
    window: ledger.editors,
    now,
  });
  const applied = Array.filterMap(marked.writes, (write) =>
    Option.map(HashMap.get(ledger.writes.tickets, write.request.origin.writeId), (ticket) => ({
      ticket,
      results: resultsOf(result.results, write),
    })),
  );
  const changedWrites = Array.filterMap(marked.writes, (write) =>
    Option.liftPredicate(
      { writeId: write.request.origin.writeId, results: resultsOf(result.results, write) },
      ({ results }) => Array.some(results, ({ _tag }) => _tag === "applied"),
    ),
  );
  const rejectedWriteIds = Array.filterMap(marked.writes, (write) =>
    Option.liftPredicate(write.request.origin.writeId, () =>
      Array.match(resultsOf(result.results, write), {
        onEmpty: () => false,
        onNonEmpty: (results) => Array.every(results, ({ _tag }) => _tag === "rejected"),
      }),
    ),
  );
  const quarantined = Array.filterMap(result.quarantine, ({ sigHash }) =>
    Option.map(
      HashMap.findFirst(ledger.rooms, (handle) => handle.sigHash === sigHash),
      ([, handle]) => handle,
    ),
  );
  const story = Array.reduce<{ readonly sigHash: string }, OwnerStory>(
    result.quarantine,
    result.story,
    (current, { sigHash }) => unregisterView(current, sigHash),
  );
  const titleChanged = !sameTitle(titleMirrorOf(marked.core), titleMirrorOf(story.core));
  const { buffer } = ledger;

  MutableRef.set(ingressDirty, HashSet.empty<string>());

  return [
    Option.some({
      applied,
      coreSeq: ledger.story.coreSeq,
      quarantined,
      invalidViews: result.invalidViews,
      again: HashMap.some(story.views, (view) => view.dirty),
    }),
    withSessionStep(
      {
        ...ledger,
        story,
        writes: forgetWrites(ledger.writes, rejectedWriteIds),
        origins: attributed.origins,
        rooms: Array.reduce(quarantined, ledger.rooms, (rooms, { room }) =>
          HashMap.remove(rooms, room),
        ),
        buffer: {
          ...buffer,
          coreUpdates: [...buffer.coreUpdates, ...Option.toArray(result.coreUpdate)],
          appliedWrites: [...buffer.appliedWrites, ...changedWrites],
          blockOrigins: [...buffer.blockOrigins, ...attributed.patches],
          settled: [...buffer.settled, ...applied],
          titleSource: titleChanged
            ? titleSourceOf(marked.writes, result.results)
            : buffer.titleSource,
        },
      },
      tracked,
    ),
  ];
};

const detachQuarantined = (context: OwnedStoryContext, handle: RoomHandle) =>
  Effect.sync(() => handle.doc.off("update", handle.marker)).pipe(
    Effect.zipRight(Option.getOrElse(handle.release, () => Effect.void)),
    Effect.zipRight(quarantineView(context, { room: handle.room, sigHash: handle.sigHash })),
  );

const settlePass = Effect.fn("collab.pass.settle")(function* (
  context: OwnedStoryContext,
  outcome: PassOutcome,
) {
  const { storyId } = context;

  yield* settleApplied({ settled: outcome.applied, coreSeq: outcome.coreSeq });
  yield* Effect.forEach(
    outcome.invalidViews,
    ({ sigHash, reason, failures, hold }) => {
      const fields = { storyId, sigHash, reason, failures };

      return Match.value(hold).pipe(
        Match.when("retrying", () => Effect.logWarning("Couldn't read a story view", fields)),
        Match.when("held", () =>
          Effect.logError("Kept a story view's edits the owner couldn't fold", fields),
        ),
        Match.when("stillHeld", () =>
          Effect.logDebug("A held story view still couldn't fold", fields),
        ),
        Match.exhaustive,
      );
    },
    { discard: true },
  );
  yield* Effect.forEach(
    outcome.quarantined,
    (handle) => FiberSet.run(context.background, detachQuarantined(context, handle)),
    { discard: true },
  );
  yield* Queue.offer(context.wake, undefined).pipe(Effect.when(() => outcome.again));
});

export const runOwnerPass = Effect.fn("collab.pass")(function* (context: OwnedStoryContext) {
  const clock = yield* Effect.clock;

  yield* Effect.annotateCurrentSpan({ storyId: context.storyId });

  const outcome = yield* Ref.modify(context.ledger, (ledger) =>
    passLedger({ ledger, clock, ingressDirty: context.ingressDirty }),
  );

  yield* Option.match(outcome, {
    onNone: () =>
      Effect.logWarning("Skipped a story pass on an expired lease", {
        storyId: context.storyId,
      }),
    onSome: (passed) => settlePass(context, passed),
  });
}, Effect.uninterruptible);

const settleSignals = (wake: Queue.Queue<void>) =>
  Queue.take(wake).pipe(
    Effect.timeoutOption(STORY_COLLAB_PASS_DEBOUNCE),
    Effect.repeat({ while: Option.isSome }),
    Effect.timeoutOption(STORY_COLLAB_PASS_DEBOUNCE_MAX),
  );

export const passLoop = (context: OwnedStoryContext, afterSettle = Effect.void) =>
  Queue.take(context.wake).pipe(
    Effect.zipRight(settleSignals(context.wake)),
    Effect.zipRight(Queue.takeAll(context.wake)),
    Effect.zipRight(
      runOwnerPass(context).pipe(
        Effect.catchAllDefect(() =>
          Effect.logError("A story pass failed; keeping its queued work", {
            storyId: context.storyId,
          }),
        ),
      ),
    ),
    Effect.zipRight(afterSettle),
    Effect.forever,
  );

export const signalPass = (context: OwnedStoryContext) => Queue.offer(context.wake, undefined);
