import type { AnchorKind } from "./types.ts";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  Fragment,
  type Node,
  type Schema as ProseMirrorSchema,
  type ResolvedPos,
  Slice,
} from "@tiptap/pm/model";
import { Array, Either, Equivalence, HashSet, Number, Option, Predicate, pipe } from "effect";
import { anchorNode, childPositions, collectAnchors, type LocatedNode } from "./anchors.ts";
import {
  type AlignmentRun,
  alignKeys,
  anchorKey,
  type InlineToken,
  isAnchorNode,
  isAnchorToken,
  tokenize,
  tokenKey,
  tokenSize,
} from "./tokens.ts";

export interface RestoreAnchorsOptions {
  readonly base: Node;
  readonly next: Node;
  readonly schema: ProseMirrorSchema;
}

interface MissingAnchor {
  readonly id: string;
  readonly kind: AnchorKind;
  readonly resolved: ResolvedPos;
}

interface RestoreAnchorOptions {
  readonly doc: Node;
  readonly missing: MissingAnchor;
  readonly schema: ProseMirrorSchema;
}

interface AlignedPosOptions {
  readonly anchor: Node;
  readonly baseHost: Node;
  readonly nextHost: LocatedNode;
}

interface StubChainOptions {
  readonly resolved: ResolvedPos;
  readonly level: number;
  readonly anchor: Node;
}

interface Insertion {
  readonly pos: number;
  readonly node: Node;
}

interface SiblingOptions {
  readonly parent: LocatedNode;
  readonly baseParent: Node;
  readonly baseIndex: number;
}

const TITLE_KEY = `t:${STORY_NODE.title}`;

const sameBlockChain = Array.getEquivalence(Equivalence.strict<string | null>());

const rootOf = (doc: Node): LocatedNode => ({ node: doc, pos: -1 });

const blockIdOf = (node: Node) =>
  Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString);

const ancestry = (resolved: ResolvedPos) =>
  Array.makeBy(resolved.depth + 1, (depth) => resolved.node(depth));

const blockChain = (resolved: ResolvedPos) =>
  Array.map(Array.drop(ancestry(resolved), 1), (node) => Option.getOrNull(blockIdOf(node)));

const identityKey = (node: Node) =>
  pipe(
    Option.liftPredicate(node, isAnchorNode),
    Option.map(anchorKey),
    Option.orElse(() => Option.liftPredicate(TITLE_KEY, () => node.type.name === STORY_NODE.title)),
    Option.orElse(() => Option.map(blockIdOf(node), (blockId) => `b:${blockId}`)),
  );

const locateBlock = (parent: LocatedNode, blockId: string): Option.Option<LocatedNode> =>
  Array.findFirst(childPositions(parent.node, parent.pos + 1), (child) =>
    child.node.attrs[STORY_BLOCK_ID_ATTR] === blockId
      ? Option.some(child)
      : locateBlock(child, blockId),
  );

const insertAt = (doc: Node, { pos, node }: Insertion) =>
  Either.getRight(Either.try(() => doc.replace(pos, pos, new Slice(Fragment.from(node), 0, 0))));

const withoutMisplacedAnchors = (base: Node, next: Node) => {
  const baseChains = new Map(
    Array.filterMap(collectAnchors(base), ({ id, kind, pos }) =>
      pipe(
        Option.all([
          Option.fromNullable(id),
          Option.liftPredicate(
            base.resolve(pos),
            (resolved) => kind === "inline" && Option.isSome(blockIdOf(resolved.parent)),
          ),
        ]),
        Option.map(([anchorId, resolved]) => [anchorId, blockChain(resolved)] as const),
      ),
    ),
  );
  const misplaced = Array.filterMap(collectAnchors(next), ({ id, pos }) =>
    pipe(
      Option.fromNullable(id),
      Option.flatMap((anchorId) => Option.fromNullable(baseChains.get(anchorId))),
      Option.filter((chain) => !sameBlockChain(chain, blockChain(next.resolve(pos)))),
      Option.as(pos),
    ),
  );

  return Array.reduceRight(misplaced, next, (doc, pos) =>
    Either.getOrElse(
      Either.try(() => doc.replace(pos, pos + 1, Slice.empty)),
      () => doc,
    ),
  );
};

const survivingAncestor = (doc: Node, resolved: ResolvedPos) =>
  pipe(
    Array.drop(ancestry(resolved), 1),
    Array.map((node, index) => ({ node, level: index + 1 })),
    Array.reverse,
    Array.findFirst(({ node, level }) =>
      pipe(
        blockIdOf(node),
        Option.flatMap((blockId) => locateBlock(rootOf(doc), blockId)),
        Option.map((parent) => ({ level, parent })),
      ),
    ),
    Option.getOrElse(() => ({ level: 0, parent: rootOf(doc) })),
  );

const mapGap = (runs: ReadonlyArray<AlignmentRun>, gap: number) =>
  pipe(
    Array.findFirst(runs, (run) =>
      run._tag === "Equal" && run.base <= gap && gap <= run.base + run.length
        ? Option.some(run.next + gap - run.base)
        : Option.none(),
    ),
    Option.orElse(() =>
      Array.findFirst(runs, (run) =>
        run._tag === "Change" && run.base <= gap && gap <= run.base + run.baseLength
          ? Option.some(run.next)
          : Option.none(),
      ),
    ),
    Option.getOrElse(() => 0),
  );

const anchorSlots = (tokens: ReadonlyArray<InlineToken>) =>
  Array.filterMap(tokens, (token, index) =>
    isAnchorToken(token) ? Option.some({ key: anchorKey(token.node), index }) : Option.none(),
  );

const visibleKeys = (tokens: ReadonlyArray<InlineToken>) =>
  Array.map(
    Array.filter(tokens, (token) => !isAnchorToken(token)),
    tokenKey,
  );

const alignedPos = ({ anchor, baseHost, nextHost }: AlignedPosOptions) => {
  const baseTokens = tokenize(baseHost.content);
  const nextTokens = tokenize(nextHost.node.content);
  const baseSlots = anchorSlots(baseTokens);
  const rankOf = (key: string) => Array.findFirstIndex(baseSlots, (slot) => slot.key === key);
  const ranked = Array.filterMap(anchorSlots(nextTokens), ({ key, index }) =>
    Option.map(rankOf(key), (rank) => ({ rank, index })),
  );
  const visible = Array.filterMap(nextTokens, (token, index) =>
    Option.liftPredicate(index, () => !isAnchorToken(token)),
  );
  const runs = alignKeys(visibleKeys(baseTokens), visibleKeys(nextTokens));

  return Option.map(rankOf(anchorKey(anchor)), (rank) => {
    const gap = mapGap(runs, baseSlots[rank].index - rank);
    const slot = Option.match(Array.get(visible, gap - 1), {
      onNone: () => 0,
      onSome: (index) => index + 1,
    });
    const lower = Array.reduce(ranked, 0, (bound, entry) =>
      entry.rank < rank ? Math.max(bound, entry.index + 1) : bound,
    );
    const upper = Array.reduce(ranked, nextTokens.length, (bound, entry) =>
      entry.rank > rank ? Math.min(bound, entry.index) : bound,
    );
    const clamped = Number.clamp(slot, { minimum: lower, maximum: upper });

    return Array.reduce(
      Array.take(nextTokens, clamped),
      nextHost.pos + 1,
      (pos, token) => pos + tokenSize(token),
    );
  });
};

const stubChain = ({ resolved, level, anchor }: StubChainOptions) =>
  Array.reduceRight(Array.drop(ancestry(resolved), level + 1), Option.some(anchor), (inner, node) =>
    Option.flatMap(inner, (child) =>
      Option.fromNullable(node.type.createAndFill(node.attrs, child, node.marks)),
    ),
  );

const afterSurvivingSibling = ({ parent, baseParent, baseIndex }: SiblingOptions) => {
  const children = childPositions(parent.node, parent.pos + 1);

  return pipe(
    Array.take(baseParent.children, baseIndex),
    Array.reverse,
    Array.findFirst((sibling) =>
      Option.flatMap(identityKey(sibling), (key) =>
        Array.findFirst(children, (child) => Option.contains(identityKey(child.node), key)),
      ),
    ),
    Option.match({
      onNone: () => parent.pos + 1,
      onSome: (child) => child.pos + child.node.nodeSize,
    }),
  );
};

const restoreAnchor = ({ doc, missing, schema }: RestoreAnchorOptions) => {
  const { resolved } = missing;
  const anchor = anchorNode(schema, missing);
  const { level, parent } = survivingAncestor(doc, resolved);
  const insertion =
    missing.kind === "inline" && level === resolved.depth
      ? Option.map(alignedPos({ anchor, baseHost: resolved.parent, nextHost: parent }), (pos) => ({
          pos,
          node: anchor,
        }))
      : Option.map(stubChain({ resolved, level, anchor }), (node) => ({
          pos: afterSurvivingSibling({
            parent,
            baseParent: resolved.node(level),
            baseIndex: resolved.index(level),
          }),
          node,
        }));

  return pipe(
    insertion,
    Option.flatMap((target) => insertAt(doc, target)),
    Option.getOrElse(() => doc),
  );
};

export const restoreAnchors = ({ base, next, schema }: RestoreAnchorsOptions) => {
  const rehomed = withoutMisplacedAnchors(base, next);
  const present = HashSet.fromIterable(
    Array.filterMap(collectAnchors(rehomed), ({ id }) => Option.fromNullable(id)),
  );

  return pipe(
    collectAnchors(base),
    Array.filterMap(({ id, kind, pos }) =>
      pipe(
        Option.fromNullable(id),
        Option.filter((anchorId) => !HashSet.has(present, anchorId)),
        Option.map((anchorId) => ({ id: anchorId, kind, resolved: base.resolve(pos) })),
      ),
    ),
    Array.reduce(rehomed, (doc, missing) => restoreAnchor({ doc, missing, schema })),
  );
};
