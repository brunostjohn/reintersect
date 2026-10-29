import type { PendingWrite } from "@reintersect/story-doc";
import type { ReplayTail } from "#collab/owner/replay";
import type { OwnerView } from "#collab/owner/state";
import type { OwnedLedger, OwnedStoryContext } from "#collab/owner/types";
import type { StoryWalEntry } from "#collab/types";
import { createId } from "@paralleldrive/cuid2";
import { Array, type Clock, Effect, HashMap, HashSet, MutableRef, Option, Ref } from "effect";
import * as Y from "yjs";
import { STORY_COLLAB_REPLAY_TAIL_DELAY } from "#collab/config";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { attributeHumanEdits } from "#collab/owner/attribution";
import { flushOwnedStory } from "#collab/owner/flushLoop";
import { runPass } from "#collab/owner/pass";
import { signalPass } from "#collab/owner/passLoop";
import { openRoom } from "#collab/owner/rooms";
import { nextWalId, readWal, trimWal } from "#collab/owner/wal";
import { LeaseClock } from "#collab/ownership/lease";
import { encodeStoryRoom } from "#collab/room";

interface FoldTailOptions {
  readonly ledger: OwnedLedger;
  readonly view: OwnerView;
  readonly clock: Clock.Clock;
}

interface HeldTailOptions {
  readonly tail: ReplayTail;
  readonly entries: Array.NonEmptyReadonlyArray<StoryWalEntry>;
}

type TailFold = "folded" | "unfolded" | "lost";

const foldTailLedger = ({
  ledger,
  view,
  clock,
}: FoldTailOptions): readonly [TailFold, OwnedLedger] => {
  if (!LeaseClock.isValid(ledger.lease, clock.unsafeCurrentTimeNanos())) return ["lost", ledger];

  const now = clock.unsafeCurrentTimeMillis();
  const isProtected = (blockId: string) =>
    Option.exists(HashMap.get(ledger.origins, blockId), ({ humanAuthored }) => humanAuthored);
  const scratch = {
    ...ledger.story,
    views: HashMap.make([view.signature.sigHash, { ...view, dirty: true }]),
    writes: Array.empty<PendingWrite>(),
  };
  const reconciled = runPass({ story: scratch, isProtected, newBlockId: createId, now });
  const folded = runPass({ story: reconciled.story, isProtected, newBlockId: createId, now });

  if (Array.isNonEmptyReadonlyArray([...reconciled.invalidViews, ...folded.invalidViews])) {
    return ["unfolded", ledger];
  }

  const human = attributeHumanEdits({
    before: ledger.story.core,
    after: folded.story.core,
    origins: ledger.origins,
    now,
  });

  return [
    "folded",
    {
      ...ledger,
      story: {
        ...ledger.story,
        core: folded.story.core,
        gateUniverse: folded.story.gateUniverse,
      },
      origins: human.origins,
      buffer: {
        ...ledger.buffer,
        coreUpdates: [
          ...ledger.buffer.coreUpdates,
          ...Option.toArray(reconciled.coreUpdate),
          ...Option.toArray(folded.coreUpdate),
        ],
        blockOrigins: [...ledger.buffer.blockOrigins, ...human.patches],
      },
    },
  ];
};

const applyEntries = (doc: Y.Doc, entries: ReadonlyArray<StoryWalEntry>) =>
  Effect.sync(() =>
    doc.transact(
      () => Array.forEach(entries, ({ update }) => Y.applyUpdate(doc, update, LOAD_ORIGIN)),
      LOAD_ORIGIN,
    ),
  );

const keepHeldTail = Effect.fn("collab.owner.keepHeldTail")(function* (
  context: OwnedStoryContext,
  { tail, entries }: HeldTailOptions,
) {
  const { storyId } = context;
  const { sigHash } = tail.view.signature;
  const unkept = ({ _tag }: { readonly _tag: string }) =>
    Effect.logError("Couldn't move late edits of a held story view into its new room", {
      storyId,
      sigHash,
      cause: _tag,
    }).pipe(Effect.as(Option.none<string>()));
  const ledger = yield* Ref.get(context.ledger);
  const row = HashMap.get(ledger.rows, sigHash);

  if (Option.isNone(row)) return yield* unkept({ _tag: "missingRow" });

  return yield* openRoom(context, {
    room: encodeStoryRoom({ storyId, sigHash, epoch: row.value.epoch }),
  }).pipe(
    Effect.tap((doc) => applyEntries(doc, entries)),
    Effect.tap(() =>
      Effect.sync(() => MutableRef.update(context.ingressDirty, HashSet.add(sigHash))),
    ),
    Effect.tap(() => signalPass(context)),
    Effect.as(Option.some(Array.lastNonEmpty(entries).id)),
    Effect.catchTags({
      StoryViewStaleError: unkept,
      StoryLeakRefusedError: unkept,
      StoryNotOwnerError: unkept,
      StoryOwnerUnavailableError: unkept,
    }),
  );
});

const foldTail = Effect.fn("collab.owner.foldTail")(function* (
  context: OwnedStoryContext,
  tail: ReplayTail,
) {
  const clock = yield* Effect.clock;

  const { storyId } = context;
  const { sigHash } = tail.view.signature;
  const entries = yield* readWal({ room: tail.room, after: Option.getOrUndefined(tail.after) });

  yield* Effect.annotateCurrentSpan({ storyId, sigHash, entries: entries.length });

  if (!Array.isNonEmptyReadonlyArray(entries)) return tail.after;
  if (Option.isSome(tail.view.heldBase)) return yield* keepHeldTail(context, { tail, entries });

  yield* applyEntries(tail.view.ydoc, entries);

  const folded = yield* Ref.modify(context.ledger, (ledger) =>
    foldTailLedger({ ledger, view: tail.view, clock }),
  );

  if (folded !== "folded") {
    yield* Effect.logError("Couldn't fold late edits from a replaced story room; its log is kept", {
      storyId,
      sigHash,
      cause: folded,
    });

    return Option.none<string>();
  }

  yield* signalPass(context);

  return Option.some(Array.lastNonEmpty(entries).id);
}, Effect.uninterruptible);

export const foldReplayTails = Effect.fn("collab.owner.foldReplayTails")(function* (
  context: OwnedStoryContext,
  tails: ReadonlyArray<ReplayTail>,
) {
  yield* Effect.sleep(STORY_COLLAB_REPLAY_TAIL_DELAY);

  const folded = yield* Effect.forEach(tails, (tail) =>
    foldTail(context, tail).pipe(
      Effect.map((through) => ({ room: tail.room, through })),
      Effect.catchTag("RedisError", () =>
        Effect.logError("Couldn't read late edits from a replaced story room", {
          storyId: context.storyId,
          sigHash: tail.view.signature.sigHash,
        }).pipe(Effect.as({ room: tail.room, through: Option.none<string>() })),
      ),
    ),
  );

  yield* flushOwnedStory(context, { seal: false });
  yield* Effect.forEach(
    Array.filterMap(folded, ({ room, through }) =>
      Option.map(through, (id) => ({ room, minId: nextWalId(id) })),
    ),
    (trim) =>
      trimWal(trim).pipe(
        Effect.catchTag("RedisError", () =>
          Effect.logWarning("Couldn't trim a replaced story room's log", {
            storyId: context.storyId,
          }),
        ),
      ),
    { discard: true },
  );
  yield* Effect.sync(() => Array.forEach(tails, ({ view }) => view.ydoc.destroy()));
});
