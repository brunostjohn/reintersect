import type { Node } from "@tiptap/pm/model";
import type { Awareness } from "y-protocols/awareness";
import type { AwarenessEntry, MirrorRoom, MirrorSlots } from "#collab/owner/awarenessTypes";
import type { OwnerView } from "#collab/owner/state";
import type { OwnedLedger, OwnedStoryContext } from "#collab/owner/types";
import { Array, Clock, Duration, Effect, HashMap, HashSet, Option, Queue, Ref } from "effect";
import { applyAwarenessUpdate } from "y-protocols/awareness";
import { STORY_COLLAB_AWARENESS_REFRESH_INTERVAL } from "#collab/config";
import { MIRROR_ORIGIN } from "#collab/host/origins";
import { encodeAwarenessEntries } from "#collab/owner/awarenessCodec";
import { roomPositions } from "#collab/owner/awarenessCursor";
import { planAwareness } from "#collab/owner/awarenessMap";
import { relayAwareness } from "#collab/owner/awarenessRelay";
import { diffSlots } from "#collab/owner/awarenessSlots";
import { roomAwarenessOf } from "#collab/owner/roomHost";

export const STORY_AWARENESS_MIRROR_DEBOUNCE = Duration.millis(50);

const RELAY_TIMEOUT = Duration.seconds(1);

type AwarenessListener = (change: unknown, origin: unknown) => void;

interface WatchedRoom {
  readonly awareness: Awareness;
  readonly listener: AwarenessListener;
  readonly slots: MirrorSlots;
}

interface MirrorState {
  readonly rooms: HashMap.HashMap<string, WatchedRoom>;
  readonly capped: HashSet.HashSet<string>;
}

interface LiveRoom {
  readonly room: string;
  readonly view: OwnerView;
  readonly awareness: Awareness;
}

interface Outgoing {
  readonly room: string;
  readonly awareness: Awareness;
  readonly update: Uint8Array;
}

interface OutgoingOptions {
  readonly room: string;
  readonly awareness: Awareness;
  readonly entries: ReadonlyArray<AwarenessEntry>;
}

interface MirrorOptions {
  readonly state: Ref.Ref<MirrorState>;
  readonly signals: Queue.Queue<void>;
}

const liveRoomsOf = (ledger: OwnedLedger) =>
  Array.filterMap(Array.fromIterable(HashMap.values(ledger.rooms)), (handle) =>
    Option.map(
      Option.all({
        view: Option.filter(
          HashMap.get(ledger.story.views, handle.sigHash),
          ({ ydoc }) => ydoc === handle.doc,
        ),
        awareness: roomAwarenessOf(handle.doc),
      }),
      ({ view, awareness }): LiveRoom => ({ room: handle.room, view, awareness }),
    ),
  );

const mirrorRoomOf = (core: Node, { room, view, awareness }: LiveRoom): MirrorRoom => ({
  room,
  projection: view.projection,
  positions: Option.flatMap(
    Option.liftPredicate(
      view,
      ({ projectedFrom, heldBase }) => projectedFrom === core && Option.isNone(heldBase),
    ),
    ({ ydoc, projection }) => roomPositions(ydoc, projection.doc),
  ),
  ownClientId: awareness.clientID,
  states: awareness.getStates(),
});

const seenClockOf = (awareness: Awareness) => (clientId: number) =>
  Option.map(Option.fromNullable(awareness.meta.get(clientId)), ({ clock }) => clock);

const watchRoom = (awareness: Awareness, signals: Queue.Queue<void>): WatchedRoom => {
  const listener: AwarenessListener = (_change, origin) => {
    if (origin !== MIRROR_ORIGIN) Queue.unsafeOffer(signals, undefined);
  };

  awareness.on("change", listener);

  return { awareness, listener, slots: HashMap.empty() };
};

const outgoingOf = ({ room, awareness, entries }: OutgoingOptions) =>
  Array.match(entries, {
    onEmpty: () => Option.none<Outgoing>(),
    onNonEmpty: (nonEmpty) =>
      Option.some<Outgoing>({ room, awareness, update: encodeAwarenessEntries(nonEmpty) }),
  });

const removalsOf = ([room, { awareness, slots }]: readonly [string, WatchedRoom], now: number) =>
  outgoingOf({
    room,
    awareness,
    entries: diffSlots({
      slots,
      desired: HashMap.empty(),
      seenClock: seenClockOf(awareness),
      now,
    }).entries,
  });

const unwatch = (rooms: ReadonlyArray<readonly [string, WatchedRoom]>) =>
  Effect.sync(() =>
    Array.forEach(rooms, ([, { awareness, listener }]) => awareness.off("change", listener)),
  );

const applyLocally = (outgoing: ReadonlyArray<Outgoing>) =>
  Effect.sync(() =>
    Array.forEach(outgoing, ({ awareness, update }) =>
      applyAwarenessUpdate(awareness, update, MIRROR_ORIGIN),
    ),
  );

const relayAll = Effect.fn("collab.awareness.relayAll")(function* (
  context: OwnedStoryContext,
  outgoing: ReadonlyArray<Outgoing>,
) {
  const { storyId } = context;

  yield* Effect.annotateCurrentSpan({ storyId, rooms: outgoing.length });
  yield* Effect.forEach(
    outgoing,
    ({ room, update }) =>
      relayAwareness({ room, update }).pipe(
        Effect.timeout(RELAY_TIMEOUT),
        Effect.catchTags({
          RedisError: () =>
            Effect.logWarning("Couldn't relay story carets to other replicas", { storyId }),
          TimeoutException: () =>
            Effect.logWarning("Relaying story carets to other replicas timed out", { storyId }),
        }),
      ),
    { discard: true },
  );
});

const mirrorOnce = Effect.fn("collab.awareness.mirror")(function* (
  context: OwnedStoryContext,
  { state, signals }: MirrorOptions,
) {
  const now = yield* Clock.currentTimeMillis;

  const ledger = yield* Ref.get(context.ledger);
  const current = yield* Ref.get(state);

  const live = HashMap.fromIterable(
    Array.map(liveRoomsOf(ledger), (each) => [each.room, each] as const),
  );
  const [gone, kept] = Array.partition(Array.fromIterable(current.rooms), ([room, watched]) =>
    Option.exists(HashMap.get(live, room), ({ awareness }) => awareness === watched.awareness),
  );

  yield* unwatch(gone);

  const keptRooms = HashMap.fromIterable(kept);
  const watching = yield* Effect.sync(() =>
    HashMap.map(live, ({ room, awareness }) =>
      Option.getOrElse(HashMap.get(keptRooms, room), () => watchRoom(awareness, signals)),
    ),
  );

  yield* Ref.update(state, (mirror) => ({ ...mirror, rooms: watching }));

  const plans = yield* Effect.sync(() =>
    planAwareness({
      rooms: Array.map(Array.fromIterable(HashMap.values(live)), (each) =>
        mirrorRoomOf(ledger.story.core, each),
      ),
      streams: ledger.story.streams,
      now,
    }),
  );
  const diffs = Array.filterMap(plans, ({ room, desired }) =>
    Option.map(HashMap.get(watching, room), (target) => ({
      room,
      target,
      diff: diffSlots({
        slots: target.slots,
        desired,
        seenClock: seenClockOf(target.awareness),
        now,
      }),
    })),
  );
  const outgoing = [
    ...Array.filterMap(gone, (entry) => removalsOf(entry, now)),
    ...Array.filterMap(diffs, ({ room, target, diff }) =>
      outgoingOf({ room, awareness: target.awareness, entries: diff.entries }),
    ),
  ];
  const capped = Array.filter(
    plans,
    ({ room, overflow }) => overflow > 0 && !HashSet.has(current.capped, room),
  );

  yield* applyLocally(outgoing);
  yield* Ref.set(state, {
    rooms: HashMap.union(
      watching,
      HashMap.fromIterable(
        Array.map(
          diffs,
          ({ room, target, diff }) => [room, { ...target, slots: diff.slots }] as const,
        ),
      ),
    ),
    capped: HashSet.union(
      current.capped,
      HashSet.fromIterable(Array.map(capped, ({ room }) => room)),
    ),
  });
  yield* Effect.forEach(
    capped,
    ({ overflow }) =>
      Effect.logWarning("Capped the carets mirrored into a story room", {
        storyId: context.storyId,
        dropped: overflow,
      }),
    { discard: true },
  );
  yield* relayAll(context, outgoing);
});

const releaseAll = Effect.fn("collab.awareness.releaseAll")(function* (
  context: OwnedStoryContext,
  state: Ref.Ref<MirrorState>,
) {
  const now = yield* Clock.currentTimeMillis;

  const { rooms } = yield* Ref.get(state);

  const watched = Array.fromIterable(rooms);
  const outgoing = Array.filterMap(watched, (entry) => removalsOf(entry, now));

  yield* unwatch(watched);
  yield* applyLocally(outgoing);
  yield* Ref.set(state, { rooms: HashMap.empty(), capped: HashSet.empty() });
  yield* relayAll(context, outgoing);
});

export const mirrorAwareness = (context: OwnedStoryContext, signals: Queue.Queue<void>) =>
  Effect.gen(function* () {
    const state = yield* Ref.make<MirrorState>({
      rooms: HashMap.empty(),
      capped: HashSet.empty(),
    });

    return yield* Queue.take(signals).pipe(
      Effect.timeoutOption(STORY_COLLAB_AWARENESS_REFRESH_INTERVAL),
      Effect.zipRight(Effect.sleep(STORY_AWARENESS_MIRROR_DEBOUNCE)),
      Effect.zipRight(Queue.takeAll(signals)),
      Effect.zipRight(
        Effect.uninterruptible(mirrorOnce(context, { state, signals })).pipe(
          Effect.catchAllDefect(() =>
            Effect.logError("Couldn't mirror carets across story views", {
              storyId: context.storyId,
            }),
          ),
        ),
      ),
      Effect.forever,
      Effect.ensuring(releaseAll(context, state)),
    );
  });
