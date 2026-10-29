import type { PendingWrite, Projection, ViewFoldStatus } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { StoryFragmentInvalid } from "#collab/types";
import { foldPass, storyDocGates } from "@reintersect/story-doc";
import { Array, Data, Either, HashMap, HashSet, Match, Option, Order } from "effect";
import * as Y from "yjs";
import {
  type InvalidView,
  type LensMutableCoreDoc,
  type OwnerStory,
  type OwnerView,
  projectView,
  STORY_VIEW_FAILURE_LIMIT,
  type ViewFailureReason,
} from "#collab/owner/state";
import { reconcileView, reprojectView } from "#collab/owner/views";
import { readFragment, writeFragment } from "#collab/owner/yjs";

interface RunPassOptions {
  readonly story: OwnerStory;
  readonly isProtected: (blockId: string) => boolean;
  readonly newBlockId: () => string;
  readonly now: number;
}

type ViewPassState = Data.TaggedEnum<{
  Clean: Record<never, never>;
  Reproject: Record<never, never>;
  Stale: { readonly next: Node };
  Failed: { readonly reason: ViewFailureReason };
}>;

const ViewPassState = Data.taggedEnum<ViewPassState>();

interface PassStateOptions {
  readonly view: OwnerView;
  readonly reads: HashMap.HashMap<string, Either.Either<Node, StoryFragmentInvalid>>;
  readonly folds: ReadonlyMap<string, ViewFoldStatus>;
}

interface SettleViewOptions {
  readonly story: OwnerStory;
  readonly core: Node;
  readonly view: OwnerView;
}

interface StaleViewOptions extends SettleViewOptions {
  readonly next: Node;
}

interface SettledView {
  readonly view: OwnerView;
  readonly written: boolean;
  readonly leaked: boolean;
  readonly invalid: Option.Option<InvalidView>;
}

const bySigHash = Order.mapInput(Order.string, (view: OwnerView) => view.signature.sigHash);

const writeCore = (doc: LensMutableCoreDoc, node: Node) => {
  const before = Y.encodeStateVector(doc);

  writeFragment({ doc, node });

  return Y.encodeStateAsUpdate(doc, before);
};

const foldStateOf = (status: Option.Option<ViewFoldStatus>, next: Node) =>
  Option.match(status, {
    onNone: () => ViewPassState.Reproject(),
    onSome: (fold) =>
      Match.valueTags(fold, {
        folded: () => ViewPassState.Reproject(),
        rejected: ({ reason }) => ViewPassState.Failed({ reason }),
        invalid: ({ reason }) => ViewPassState.Failed({ reason }),
        stale: () => ViewPassState.Stale({ next }),
      }),
  });

const passStateOf = ({ view, reads, folds }: PassStateOptions) =>
  Option.match(HashMap.get(reads, view.signature.sigHash), {
    onNone: () => ViewPassState.Clean(),
    onSome: (read) =>
      Either.match(read, {
        onLeft: ({ reason }) => ViewPassState.Failed({ reason }),
        onRight: (next) =>
          Option.isSome(view.heldBase)
            ? ViewPassState.Stale({ next })
            : foldStateOf(Option.fromNullable(folds.get(view.signature.sigHash)), next),
      }),
  });

const kept = (view: OwnerView) => ({
  view,
  written: false,
  leaked: false,
  invalid: Option.none<InvalidView>(),
});

const holdOf = (view: OwnerView, failures: number) =>
  Match.value({
    held: Option.isSome(view.heldBase),
    spent: failures >= STORY_VIEW_FAILURE_LIMIT,
  }).pipe(
    Match.when({ held: true }, () => "stillHeld" as const),
    Match.when({ spent: true }, () => "held" as const),
    Match.orElse(() => "retrying" as const),
  );

const failed = (view: OwnerView, reason: ViewFailureReason) => {
  const failures = view.failures + 1;
  const hold = holdOf(view, failures);

  return {
    view:
      hold === "retrying"
        ? { ...view, failures }
        : {
            ...view,
            failures,
            dirty: false,
            heldBase: Option.orElse(view.heldBase, () => Option.some(view.projection.doc)),
          },
    written: false,
    leaked: false,
    invalid: Option.some({ sigHash: view.signature.sigHash, reason, failures, hold }),
  };
};

const projected = (
  { story, core, view }: SettleViewOptions,
  settle: (projection: Projection) => SettledView,
) =>
  Either.match(projectView({ story, core, signature: view.signature }), {
    onLeft: () => ({ view, written: false, leaked: true, invalid: Option.none<InvalidView>() }),
    onRight: settle,
  });

const rewritten = ({ story, core, view }: SettleViewOptions, projection: Projection) => ({
  view: reprojectView({ view, projection, core, coreSeq: story.coreSeq }),
  written: true,
  leaked: false,
  invalid: Option.none<InvalidView>(),
});

const refreshed = (options: SettleViewOptions, projection: Projection) =>
  projection.doc.eq(options.view.projection.doc)
    ? kept({
        ...options.view,
        projection,
        projectedFrom: options.core,
        lastCoreSeq: options.story.coreSeq,
      })
    : rewritten(options, projection);

const reconciled = ({ story, core, view, next }: StaleViewOptions, projection: Projection) =>
  Either.match(
    reconcileView({
      view,
      projection,
      core,
      coreSeq: story.coreSeq,
      schema: story.schema,
      base: Option.getOrElse(view.heldBase, () => view.projection.doc),
      next,
    }),
    {
      onLeft: (reason) => failed(view, reason),
      onRight: (merged) => ({
        view: merged.view,
        written: true,
        leaked: false,
        invalid: Option.none<InvalidView>(),
      }),
    },
  );

const settleView = (options: SettleViewOptions, state: ViewPassState) =>
  ViewPassState.$match(state, {
    Clean: () =>
      Option.isSome(options.view.heldBase) || options.view.projectedFrom === options.core
        ? kept(options.view)
        : projected(options, (projection) => refreshed(options, projection)),
    Reproject: () => projected(options, (projection) => rewritten(options, projection)),
    Stale: ({ next }) =>
      projected(options, (projection) => reconciled({ ...options, next }, projection)),
    Failed: ({ reason }) => failed(options.view, reason),
  });

export const runPass = ({ story, isProtected, newBlockId, now }: RunPassOptions) => {
  const views = Array.sort(Array.fromIterable(HashMap.values(story.views)), bySigHash);
  const reads = HashMap.fromIterable(
    Array.map(
      Array.filter(views, (view) => view.dirty),
      (view) =>
        [view.signature.sigHash, readFragment({ doc: view.ydoc, schema: story.schema })] as const,
    ),
  );
  const fold = foldPass({
    core: story.core,
    views: Array.filterMap(
      Array.filter(views, (view) => Option.isNone(view.heldBase)),
      (view) =>
        Option.map(
          Option.flatMap(HashMap.get(reads, view.signature.sigHash), Either.getRight),
          (next) => ({
            signature: view.signature,
            base: view.projection.doc,
            next,
            projection: view.projection,
            projectedFrom: view.projectedFrom,
          }),
        ),
    ),
    writes: story.writes,
    schema: story.schema,
    isProtected,
    newBlockId,
    now,
    streams: story.streams,
  });
  const core = fold.core.eq(story.core) ? story.core : fold.core;
  const coreUpdate =
    core === story.core ? Option.none<Uint8Array>() : Option.some(writeCore(story.coreDoc, core));
  const settled = Array.map(views, (view) =>
    settleView({ story, core, view }, passStateOf({ view, reads, folds: fold.views })),
  );
  const gateUniverse = core === story.core ? story.gateUniverse : storyDocGates(core);

  return {
    story: {
      ...story,
      core,
      views: HashMap.fromIterable(
        Array.map(settled, ({ view }) => [view.signature.sigHash, view] as const),
      ),
      writes: Array.empty<PendingWrite>(),
      streams: fold.streams,
      gateUniverse,
    },
    coreUpdate,
    reads,
    written: Array.map(
      Array.filter(settled, ({ written }) => written),
      ({ view }) => view.signature.sigHash,
    ),
    results: fold.writes,
    folds: fold.views,
    invalidViews: Array.filterMap(settled, ({ invalid }) => invalid),
    quarantine: Array.map(
      Array.filter(settled, ({ leaked }) => leaked),
      ({ view }) => ({ sigHash: view.signature.sigHash }),
    ),
    gatesAdded: Array.fromIterable(HashSet.difference(gateUniverse, story.gateUniverse)),
  };
};
