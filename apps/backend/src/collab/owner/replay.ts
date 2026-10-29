import type { Node } from "@tiptap/pm/model";
import type { BlockOrigins } from "#collab/owner/originPatches";
import type { OwnerStory, OwnerView } from "#collab/owner/state";
import { createId } from "@paralleldrive/cuid2";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { LENS_VERSION } from "@reintersect/story-doc";
import { Array, Clock, Effect, Either, HashMap, Option, Schema } from "effect";
import * as Y from "yjs";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { attributeHumanEdits } from "#collab/owner/attribution";
import { runPass } from "#collab/owner/pass";
import { flush } from "#collab/owner/persistence";
import { projectView, RegisterViewResult, STORY_VIEW_FAILURE_LIMIT } from "#collab/owner/state";
import { registerView } from "#collab/owner/views";
import { readWal } from "#collab/owner/wal";
import { decodeUpdate, writeFragment } from "#collab/owner/yjs";
import { encodeStoryRoom } from "#collab/room";

const REPLAY_PASS_LIMIT = STORY_VIEW_FAILURE_LIMIT + 1;

export interface FencedView {
  readonly signatureHash: string;
  readonly gates: ReadonlyArray<string>;
  readonly epoch: number;
  readonly stateBase64: string | null;
  readonly base: unknown;
  readonly lensVersion: number;
  readonly lastActiveAt: Date;
}

export interface ReplayTail {
  readonly room: string;
  readonly after: Option.Option<string>;
  readonly view: OwnerView;
}

interface ReplayOptions {
  readonly story: OwnerStory;
  readonly token: number;
  readonly views: ReadonlyArray<FencedView>;
  readonly origins: BlockOrigins;
}

interface ReplaySource {
  readonly view: FencedView;
  readonly room: string;
  readonly doc: Y.Doc;
  readonly base: Node;
  readonly after: Option.Option<string>;
}

interface Replayed {
  readonly story: OwnerStory;
  readonly refused: ReadonlyArray<string>;
}

interface FoldState {
  readonly story: OwnerStory;
  readonly coreUpdates: ReadonlyArray<Uint8Array>;
}

interface FoldReplayedOptions {
  readonly isProtected: (blockId: string) => boolean;
  readonly now: number;
}

const signatureOf = (view: FencedView) => ({
  gates: new Set(Schema.decodeUnknownSync(Schema.Array(StoryGateSchema))(view.gates)),
  sigHash: view.signatureHash,
});

const persistedStart = (story: OwnerStory, view: FencedView) =>
  Option.flatMap(Option.fromNullable(view.stateBase64), (stateBase64) =>
    Option.flatMap(Option.fromNullable(view.base), (json) =>
      Either.getRight(
        Either.try(() => ({
          state: Either.getOrThrow(decodeUpdate(stateBase64)),
          base: story.schema.nodeFromJSON(json),
        })),
      ),
    ),
  );

const projectedStart = (story: OwnerStory, view: FencedView) =>
  Either.map(
    projectView({ story, core: story.core, signature: signatureOf(view) }),
    ({ doc: base }) => {
      const seed = new Y.Doc();

      writeFragment({ doc: seed, node: base });

      const state = Y.encodeStateAsUpdate(seed);

      seed.destroy();

      return { state, base };
    },
  );

const replaySource = Effect.fn("collab.owner.replaySource")(function* (
  story: OwnerStory,
  view: FencedView,
) {
  const { storyId } = story;
  const sigHash = view.signatureHash;

  if (view.lensVersion !== LENS_VERSION) {
    yield* Effect.logWarning("Skipped replaying a story view written by another lens version", {
      storyId,
      sigHash,
    });

    return Option.none<ReplaySource>();
  }

  const room = encodeStoryRoom({ storyId, sigHash, epoch: view.epoch });
  const entries = yield* readWal({ room });
  const persisted = persistedStart(story, view);

  yield* Effect.annotateCurrentSpan({ storyId, sigHash, entries: entries.length });
  yield* Effect.logWarning("Replaying a story view that never flushed its state", {
    storyId,
    sigHash,
    entries: entries.length,
  }).pipe(Effect.when(() => Option.isNone(persisted)));

  const start = Option.match(persisted, {
    onSome: Either.right,
    onNone: () => projectedStart(story, view),
  });

  if (Either.isLeft(start)) {
    yield* Effect.logError("Skipped replaying a story view whose projection would leak", {
      storyId,
      sigHash,
    });

    return Option.none<ReplaySource>();
  }

  const doc = new Y.Doc();

  yield* Effect.sync(() =>
    doc.transact(() => {
      Y.applyUpdate(doc, start.right.state, LOAD_ORIGIN);
      Array.forEach(entries, ({ update }) => Y.applyUpdate(doc, update, LOAD_ORIGIN));
    }, LOAD_ORIGIN),
  );

  return Option.some<ReplaySource>({
    view,
    room,
    doc,
    base: start.right.base,
    after: Option.map(Array.last(entries), ({ id }) => id),
  });
});

const registerReplayed = (replayed: Replayed, { view, room, doc, base }: ReplaySource) =>
  RegisterViewResult.$match(
    registerView({
      story: replayed.story,
      room,
      epoch: view.epoch,
      signature: signatureOf(view),
      ydoc: doc,
      persisted: Option.some({ base, lensVersion: LENS_VERSION }),
    }),
    {
      Registered: ({ story }) => ({ ...replayed, story }),
      NeedsNewEpoch: () => ({ ...replayed, refused: [...replayed.refused, view.signatureHash] }),
      LeakRefused: () => ({ ...replayed, refused: [...replayed.refused, view.signatureHash] }),
    },
  );

const foldOnce = (state: FoldState, { isProtected, now }: FoldReplayedOptions) => {
  if (!HashMap.some(state.story.views, ({ dirty }) => dirty)) return state;

  const result = runPass({ story: state.story, isProtected, newBlockId: createId, now });

  return {
    story: result.story,
    coreUpdates: [...state.coreUpdates, ...Option.toArray(result.coreUpdate)],
  };
};

const flushViewOf = (view: OwnerView, lastActiveAt: Date) => ({
  signatureHash: view.signature.sigHash,
  gates: Array.fromIterable(view.signature.gates),
  epoch: view.epoch,
  state: Y.encodeStateAsUpdate(view.ydoc),
  base: Option.getOrElse(view.heldBase, () => view.projection.doc),
  lensVersion: LENS_VERSION,
  lastActiveAt,
});

export const replayUnclean = Effect.fn("collab.owner.replayUnclean")(function* ({
  story,
  token,
  views,
  origins,
}: ReplayOptions) {
  const now = yield* Clock.currentTimeMillis;

  const { storyId } = story;
  const isProtected = (blockId: string) =>
    Option.exists(HashMap.get(origins, blockId), ({ humanAuthored }) => humanAuthored);
  const sources = Array.getSomes(yield* Effect.forEach(views, (view) => replaySource(story, view)));
  const registered = Array.reduce(
    sources,
    { story, refused: Array.empty<string>() },
    registerReplayed,
  );
  const folded = Array.reduce<number, FoldState>(
    Array.range(1, REPLAY_PASS_LIMIT),
    { story: registered.story, coreUpdates: Array.empty<Uint8Array>() },
    (state) => foldOnce(state, { isProtected, now }),
  );
  const human = attributeHumanEdits({
    before: story.core,
    after: folded.story.core,
    origins,
    now,
  });
  const replayedViews = Array.filterMap(sources, (source) =>
    Option.map(HashMap.get(folded.story.views, source.view.signatureHash), (view) => ({
      source,
      view,
    })),
  );

  yield* Effect.forEach(
    registered.refused,
    (sigHash) =>
      Effect.logError("Skipped replaying a story view the lens refused", { storyId, sigHash }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.filter(replayedViews, ({ view }) => Option.isSome(view.heldBase)),
    ({ view }) =>
      Effect.logError("Kept a replayed story view's edits the owner couldn't fold", {
        storyId,
        sigHash: view.signature.sigHash,
      }),
    { discard: true },
  );
  yield* Effect.sync(() =>
    Array.forEach(
      Array.filter(sources, ({ view }) => !HashMap.has(folded.story.views, view.signatureHash)),
      ({ doc }) => doc.destroy(),
    ),
  );

  const { updateSeq } = yield* flush({
    storyId,
    token,
    coreUpdates: folded.coreUpdates,
    memberIds: [],
    appliedWrites: [],
    views: Array.map(replayedViews, ({ source, view }) =>
      flushViewOf(view, source.view.lastActiveAt),
    ),
    gates: Option.some(Array.fromIterable(folded.story.gateUniverse)),
    blockOrigins: human.patches,
    citations: [],
    title: Option.none(),
    lastMemberEdit: Option.none(),
    seal: false,
  });

  yield* Effect.annotateCurrentSpan({ storyId, views: views.length, seq: updateSeq });

  return {
    story: { ...folded.story, views: HashMap.empty<string, OwnerView>(), coreSeq: updateSeq },
    origins: human.origins,
    tails: Array.map(replayedViews, ({ source, view }) => ({
      room: source.room,
      after: source.after,
      view,
    })),
  };
});
