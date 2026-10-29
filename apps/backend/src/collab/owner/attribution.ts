import type { StoryGate } from "@reintersect/effect/schema";
import type { PendingWrite, StoryOpResult, ViewFoldStatus } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { BlockIndex, IndexedBlock } from "#collab/owner/blockIndex";
import type { AgentTouch, BlockChangeKind, BlockOrigins } from "#collab/owner/originPatches";
import type { OwnerView } from "#collab/owner/state";
import type { StoryFragmentInvalid } from "#collab/types";
import { Array, Either, HashMap, HashSet, Option, Order, pipe } from "effect";
import { changedBlocks, changedIds, indexBlocks, subtreeBlockIds } from "#collab/owner/blockIndex";
import { agentPatch, personPatch, summarizeOrigins } from "#collab/owner/originPatches";
import { FlushBlockOrigin } from "#collab/types";

export interface ViewSource {
  readonly room: string;
  readonly sigHash: string;
}

export interface FoldedView extends ViewSource {
  readonly gates: ReadonlySet<StoryGate>;
  readonly base: Node;
  readonly next: Node;
}

export interface HumanChange {
  readonly blockId: string;
  readonly kind: BlockChangeKind;
  readonly fromScratch: boolean;
  readonly before: Option.Option<IndexedBlock>;
  readonly after: Option.Option<IndexedBlock>;
  readonly sources: ReadonlyArray<ViewSource>;
}

type ChangeKinds = ReadonlyArray<readonly [string, BlockChangeKind]>;

interface CoreIndexes {
  readonly before: BlockIndex;
  readonly after: BlockIndex;
}

interface AgentTouchesOptions {
  readonly writes: ReadonlyArray<PendingWrite>;
  readonly results: ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;
  readonly indexes: CoreIndexes;
}

interface WriteBlocksOptions {
  readonly write: PendingWrite;
  readonly results: ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;
  readonly indexes: CoreIndexes;
}

interface HumanChangesOptions {
  readonly kinds: ChangeKinds;
  readonly indexes: CoreIndexes;
  readonly origins: BlockOrigins;
  readonly sourcesOf: (blockId: string) => ReadonlyArray<ViewSource>;
}

export interface FoldedViewsOptions {
  readonly views: HashMap.HashMap<string, OwnerView>;
  readonly reads: HashMap.HashMap<string, Either.Either<Node, StoryFragmentInvalid>>;
  readonly folds: ReadonlyMap<string, ViewFoldStatus>;
}

export interface AttributePassOptions {
  readonly before: Node;
  readonly after: Node;
  readonly writes: ReadonlyArray<PendingWrite>;
  readonly results: ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;
  readonly views: ReadonlyArray<FoldedView>;
  readonly origins: BlockOrigins;
  readonly now: number;
}

export interface AttributeHumanOptions {
  readonly before: Node;
  readonly after: Node;
  readonly origins: BlockOrigins;
  readonly now: number;
}

const bySigHash = Order.mapInput(Order.string, (view: OwnerView) => view.signature.sigHash);

export const foldedViewsOf = ({ views, reads, folds }: FoldedViewsOptions) =>
  Array.filterMap(Array.sort(HashMap.values(views), bySigHash), (view) =>
    Option.flatMap(
      Option.filter(
        Option.fromNullable(folds.get(view.signature.sigHash)),
        ({ _tag }) => _tag === "folded",
      ),
      () =>
        Option.map(
          Option.flatMap(HashMap.get(reads, view.signature.sigHash), Either.getRight),
          (next) => ({
            room: view.room,
            sigHash: view.signature.sigHash,
            gates: view.signature.gates,
            base: view.projection.doc,
            next,
          }),
        ),
    ),
  );

const relativesIn = (index: BlockIndex, blockId: string) =>
  Option.match(HashMap.get(index, blockId), {
    onNone: () => [],
    onSome: (block) => [...subtreeBlockIds(block.node), ...block.ancestors],
  });

const ancestorsIn = (index: BlockIndex, blockId: string) =>
  Option.match(HashMap.get(index, blockId), {
    onNone: () => [],
    onSome: ({ ancestors }) => ancestors,
  });

const touchOf = (write: PendingWrite, opIndex: number): AgentTouch => ({
  writeId: write.request.origin.writeId,
  requestedByMemberId: write.request.origin.requestedByMemberId,
  absorbedFrom: Option.flatMap(Array.get(write.request.ops, opIndex), (op) =>
    op._tag === "absorbStory" ? Option.some(op.fromStoryId) : Option.none(),
  ),
});

const isPurgeWrite = (write: PendingWrite) => write.request.origin.kind === "purge";

const writeBlocks = ({ write, results, indexes }: WriteBlocksOptions) =>
  Array.flatMap(
    Option.getOrElse(Option.fromNullable(results.get(write.request.origin.writeId)), () => []),
    (result) =>
      result._tag === "applied"
        ? Array.map(
            Array.flatMap(result.blockIds, (blockId) => [
              blockId,
              ...relativesIn(indexes.before, blockId),
              ...relativesIn(indexes.after, blockId),
            ]),
            (blockId) => [blockId, result.opIndex] as const,
          )
        : [],
  );

const agentTouches = ({ writes, results, indexes }: AgentTouchesOptions) =>
  HashMap.fromIterable(
    pipe(
      writes,
      Array.filter((write) => !isPurgeWrite(write)),
      Array.flatMap((write) =>
        Array.map(
          writeBlocks({ write, results, indexes }),
          ([blockId, opIndex]) => [blockId, touchOf(write, opIndex)] as const,
        ),
      ),
    ),
  );

const purgeTouches = ({ writes, results, indexes }: AgentTouchesOptions) =>
  HashSet.fromIterable(
    pipe(
      writes,
      Array.filter(isPurgeWrite),
      Array.flatMap((write) =>
        Array.map(writeBlocks({ write, results, indexes }), ([blockId]) => blockId),
      ),
    ),
  );

const changeKinds = (indexes: CoreIndexes) => {
  const { created, removed, updated } = changedBlocks(indexes.before, indexes.after);

  return [
    ...Array.map(created, (blockId) => [blockId, "created"] as const),
    ...Array.map(removed, (blockId) => [blockId, "removed"] as const),
    ...Array.map(updated, (blockId) => [blockId, "updated"] as const),
  ];
};

const viewChanges = (views: ReadonlyArray<FoldedView>) =>
  Array.reduce(views, HashMap.empty<string, ReadonlyArray<ViewSource>>(), (seen, view) =>
    HashSet.reduce(
      changedIds(changedBlocks(indexBlocks(view.base), indexBlocks(view.next))),
      seen,
      (inner, blockId) =>
        HashMap.modifyAt(inner, blockId, (sources) =>
          Option.some([
            ...Option.getOrElse(sources, Array.empty<ViewSource>),
            { room: view.room, sigHash: view.sigHash },
          ]),
        ),
    ),
  );

const innermostHumanChanges = ({ kinds, indexes, origins, sourcesOf }: HumanChangesOptions) => {
  const covering = HashSet.fromIterable(
    Array.flatMap(kinds, ([blockId]) => [
      ...ancestorsIn(indexes.before, blockId),
      ...ancestorsIn(indexes.after, blockId),
    ]),
  );

  return Array.map(
    Array.filter(kinds, ([blockId]) => !HashSet.has(covering, blockId)),
    ([blockId, kind]) => ({
      blockId,
      kind,
      fromScratch: kind === "created" && !HashMap.has(origins, blockId),
      before: HashMap.get(indexes.before, blockId),
      after: HashMap.get(indexes.after, blockId),
      sources: sourcesOf(blockId),
    }),
  );
};

export const attributePass = ({
  before,
  after,
  writes,
  results,
  views,
  origins,
  now,
}: AttributePassOptions) => {
  if (before === after) return { patches: [], origins, human: [] };

  const indexes = { before: indexBlocks(before), after: indexBlocks(after) };
  const touched = agentTouches({ writes, results, indexes });
  const purged = purgeTouches({ writes, results, indexes });
  const seen = viewChanges(views);
  const purgeOnly = (blockId: string) =>
    HashSet.has(purged, blockId) && !HashMap.has(touched, blockId) && !HashMap.has(seen, blockId);
  const [kinds, purgeKinds] = Array.partition(changeKinds(indexes), ([blockId]) =>
    purgeOnly(blockId),
  );
  const patchOptions = (blockId: string, kind: BlockChangeKind) => ({
    blockId,
    kind,
    known: HashMap.has(origins, blockId),
    at: now,
  });
  const agentPatches = Array.filterMap(kinds, ([blockId, kind]) =>
    Option.map(HashMap.get(touched, blockId), (touch) =>
      agentPatch(patchOptions(blockId, kind), touch),
    ),
  );
  const humanKinds = Array.filter(
    kinds,
    ([blockId, kind]) =>
      !HashMap.has(touched, blockId) || (kind === "updated" && HashMap.has(seen, blockId)),
  );
  const purgeRemovals = Array.filterMap(purgeKinds, ([blockId, kind]) =>
    Option.liftPredicate(FlushBlockOrigin.Removed({ blockId, at: now }), () => kind === "removed"),
  );
  const patches = [
    ...agentPatches,
    ...purgeRemovals,
    ...Array.map(humanKinds, ([blockId, kind]) => personPatch(patchOptions(blockId, kind))),
  ];
  const viewsSeeing = (blockId: string) => {
    const gate = Option.getOrNull(
      Option.map(
        Option.orElse(HashMap.get(indexes.after, blockId), () =>
          HashMap.get(indexes.before, blockId),
        ),
        (block) => block.gate,
      ),
    );

    return Array.filterMap(views, ({ room, sigHash, gates }) =>
      Option.liftPredicate({ room, sigHash }, () => gate === null || gates.has(gate)),
    );
  };

  return {
    patches,
    origins: summarizeOrigins(origins, patches),
    human: innermostHumanChanges({
      kinds: humanKinds,
      indexes,
      origins,
      sourcesOf: (blockId) =>
        Option.getOrElse(HashMap.get(seen, blockId), () => viewsSeeing(blockId)),
    }),
  };
};

export const attributeHumanEdits = ({ before, after, origins, now }: AttributeHumanOptions) => {
  const patches = Array.map(
    changeKinds({ before: indexBlocks(before), after: indexBlocks(after) }),
    ([blockId, kind]) =>
      personPatch({ blockId, kind, known: HashMap.has(origins, blockId), at: now }),
  );

  return { patches, origins: summarizeOrigins(origins, patches) };
};
