import type { Node } from "@tiptap/pm/model";
import type { LensGate, ViewEdit } from "#testing/arbitraries";
import type { FoldResult, FoldViewInput, Projection, Signature, ViewFoldStatus } from "./types.ts";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashSet, Match, Option, Predicate, Record } from "effect";
import { applyViewEdits } from "#testing/arbitraries";
import { testSignature } from "#testing/index";
import { anchorKindOf } from "./anchors.ts";
import { blockIds, docJson, foldOptions, projected, schema, viewInput } from "./fold.fixtures.ts";
import { foldPass } from "./fold.ts";
import { passesGate } from "./leak.ts";
import { normalizeView } from "./normalize.ts";

export interface EditViewOptions {
  readonly core: Node;
  readonly signature: Signature;
  readonly signatures: ReadonlyArray<Signature>;
  readonly edits: ReadonlyArray<ViewEdit>;
  readonly idPrefix: string;
  readonly clientRules?: boolean;
}

export interface FoldViewsOptions {
  readonly core: Node;
  readonly views: ReadonlyArray<FoldViewInput>;
  readonly newBlockId?: () => string;
}

export interface CanaryScanOptions {
  readonly doc: Node;
  readonly signature: Signature;
  readonly gates: ReadonlyArray<LensGate>;
}

interface BlockContextOptions {
  readonly parent: Node;
  readonly parentKey: string;
  readonly projection: Pick<Projection, "anchors">;
}

type Entry<A> = readonly [string, A];

export const LENS_PROPERTY_OPTIONS = { timeout: 120_000, fastCheck: { numRuns: 300 } };

const FOLD_ID_PREFIX = "new";

export const reparse = (doc: Node) => schema.nodeFromJSON(doc.toJSON());

const blockIdOf = (node: Node) =>
  Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString);

const keyIdOf = (node: Node) => Option.getOrElse(blockIdOf(node), () => "");

const idCarriers = (parent: Node): ReadonlyArray<Node> =>
  Array.flatMap(parent.children, (node) => [
    ...(Predicate.hasProperty(node.attrs, STORY_BLOCK_ID_ATTR) ? [node] : []),
    ...idCarriers(node),
  ]);

const blockIdsIn = (doc: Node) => Array.getSomes(Array.map(idCarriers(doc), blockIdOf));

export const editView = ({
  core,
  signature,
  signatures,
  edits,
  idPrefix,
  clientRules = false,
}: EditViewOptions) => {
  const view = projected(core, signature).doc;
  const visible = HashSet.fromIterable(blockIdsIn(view));
  const foreignAnchorIds = Array.flatMap(
    Array.filter(signatures, (each) => each.sigHash !== signature.sigHash),
    (each: Signature) => Array.fromIterable(projected(core, each).anchors.keys()),
  );
  const next = applyViewEdits({
    doc: view,
    edits,
    idPrefix,
    foreignAnchorIds,
    hiddenBlockIds: Array.filter(blockIdsIn(core), (blockId) => !HashSet.has(visible, blockId)),
    clientRules,
  });

  return viewInput({ core, signature, next: reparse(next) });
};

export const withoutFoldIds = (json: StoryNodeJson): StoryNodeJson => {
  const blockId = json.attrs?.[STORY_BLOCK_ID_ATTR];
  const foldAssigned = Predicate.isString(blockId) && blockId.startsWith(FOLD_ID_PREFIX);

  return {
    ...json,
    ...(foldAssigned ? { attrs: { ...json.attrs, [STORY_BLOCK_ID_ATTR]: null } } : {}),
    ...(json.content === undefined ? {} : { content: Array.map(json.content, withoutFoldIds) }),
  };
};

export const foldViews = ({ core, views, newBlockId = blockIds() }: FoldViewsOptions) =>
  foldPass(foldOptions({ core, views, newBlockId }));

export const statusOf = (result: FoldResult, signature: Signature) =>
  Option.fromNullable(result.views.get(signature.sigHash));

export const isCleanFold = (status: Option.Option<ViewFoldStatus>) =>
  Option.exists(status, (each) => each._tag === "folded" && each.dropped === 0 && each.exact);

export const normalizedView = (view: FoldViewInput) =>
  Either.getRight(
    normalizeView({ base: view.base, next: view.next, projection: view.projection, schema }),
  );

const failsGate = (signature: Signature) => (node: Node) =>
  Array.some(
    node.marks,
    (mark) => mark.type.name === STORY_GATE_MARK && !passesGate(signature, mark.attrs.gate),
  );

const hiddenTokens = (node: Node) =>
  node.isText
    ? Array.map(
        Array.fromIterable(node.textContent),
        (character) => `${character}${JSON.stringify(node.marks)}`,
      )
    : [JSON.stringify(node.toJSON())];

const hiddenEntries = (
  parent: Node,
  signature: Signature,
): ReadonlyArray<Entry<ReadonlyArray<string>>> =>
  Array.flatMap(parent.children, (node): ReadonlyArray<Entry<ReadonlyArray<string>>> => {
    if (node.type.name === STORY_NODE.privateSection && !passesGate(signature, node.attrs.gate)) {
      return [[`section:${keyIdOf(node)}`, [JSON.stringify(docJson(node))]]];
    }

    if (!node.isTextblock) return hiddenEntries(node, signature);

    const tokens = Array.flatMap(Array.filter(node.children, failsGate(signature)), hiddenTokens);

    return Array.isNonEmptyReadonlyArray(tokens) ? [[`block:${keyIdOf(node)}`, tokens]] : [];
  });

export const hiddenContent = (core: Node, signature: Signature) =>
  Record.fromEntries(hiddenEntries(core, signature));

const sectionGates = (parent: Node, inherited: unknown): ReadonlyArray<Entry<unknown>> =>
  Array.flatMap(parent.children, (node) => {
    const gate = node.type.name === STORY_NODE.privateSection ? node.attrs.gate : inherited;
    const own = Option.map(blockIdOf(node), (blockId) => [blockId, gate] as const);

    return [
      ...Option.toArray(own),
      ...(node.isTextblock || node.isLeaf ? [] : sectionGates(node, gate)),
    ];
  });

export const widenedBlocks = (before: Node, after: Node) => {
  const earlier = new Map(sectionGates(before, null));

  return Array.filterMap(sectionGates(after, null), ([blockId, gate]) =>
    Option.liftPredicate(blockId, () =>
      Option.exists(Option.fromNullable(earlier.get(blockId)), (previous) => previous !== gate),
    ),
  );
};

export const visibleCanaries = ({ doc, signature, gates }: CanaryScanOptions) => {
  const json = JSON.stringify(doc.toJSON());

  return Array.filterMap(gates, ({ gate, canary }) =>
    Option.liftPredicate(canary, () => !signature.gates.has(gate) && json.includes(canary)),
  );
};

export const leakedCanaries = (core: Node, gates: ReadonlyArray<LensGate>) =>
  Array.flatMap(gates, ({ gate }) => {
    const signature = testSignature(
      ...Array.filterMap(gates, (each) =>
        Option.liftPredicate(each.gate, () => each.gate !== gate),
      ),
    );

    return visibleCanaries({ doc: projected(core, signature).doc, signature, gates });
  });

export const blockIdProblems = (doc: Node) => {
  const carriers = idCarriers(doc);
  const present = blockIdsIn(doc);

  return [
    ...Array.filterMap(carriers, (node) =>
      Option.liftPredicate(`null:${node.type.name}`, () => Option.isNone(blockIdOf(node))),
    ),
    ...Array.filterMap(Array.dedupe(present), (blockId) =>
      Option.liftPredicate(
        `duplicate:${blockId}`,
        () => Array.filter(present, (each) => each === blockId).length > 1,
      ),
    ),
  ];
};

const blockKeyOf = (node: Node, projection: Pick<Projection, "anchors">) =>
  Match.value(node).pipe(
    Match.when(
      (each: Node) => each.type.name === STORY_NODE.title,
      () => "title",
    ),
    Match.when(
      (each: Node) => Option.isSome(anchorKindOf(each)),
      (each) =>
        Option.match(
          Option.fromNullable(projection.anchors.get(each.attrs[STORY_ANCHOR_ID_ATTR])),
          {
            onNone: () => `a:${each.attrs[STORY_ANCHOR_ID_ATTR]}`,
            onSome: ({ regionKey }) => regionKey,
          },
        ),
    ),
    Match.orElse((each) =>
      Option.match(blockIdOf(each), {
        onNone: () => `t:${each.type.name}`,
        onSome: (blockId) => `b:${blockId}`,
      }),
    ),
  );

const blockContexts = ({
  parent,
  parentKey,
  projection,
}: BlockContextOptions): ReadonlyArray<Entry<string>> => {
  if (parent.inlineContent || parent.isLeaf) return [];

  const keys = Array.map(parent.children, (child) => blockKeyOf(child, projection));

  return Array.flatMap(parent.children, (child, index) => [
    [
      keys[index],
      JSON.stringify({
        node: docJson(child),
        parent: parentKey,
        before: keys[index - 1] ?? null,
        after: keys[index + 1] ?? null,
      }),
    ] as const,
    ...blockContexts({ parent: child, parentKey: keys[index], projection }),
  ]);
};

export const touchedBlocks = (view: FoldViewInput) =>
  Option.match(normalizedView(view), {
    onNone: () => HashSet.empty<string>(),
    onSome: (next) => {
      const before = blockContexts({
        parent: view.base,
        parentKey: "doc",
        projection: view.projection,
      });
      const after = new Map(
        blockContexts({ parent: next, parentKey: "doc", projection: view.projection }),
      );

      return HashSet.fromIterable(
        Array.filterMap(before, ([key, context]) =>
          Option.liftPredicate(key, () => after.get(key) !== context),
        ),
      );
    },
  });
