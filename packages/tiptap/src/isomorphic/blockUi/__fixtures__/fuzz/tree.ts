import type { ContentMatch, NodeType } from "@tiptap/pm/model";
import type { Generated } from "./inline.ts";
import type { FuzzRun } from "./run.ts";
import type { FuzzAttrs, FuzzNode, Placement } from "./types.ts";
import { Array, HashSet, Option, Record } from "effect";
import { BLOCK_UI_CATALOG_VERSION } from "#isomorphic/blockUi/attrs/index.ts";
import { BLOCK_UI_AUDIENCE_SLOT, BLOCK_UI_ROOT } from "#isomorphic/blockUi/names.ts";
import { ACTION } from "./attrsShared.ts";
import {
  type CatalogEdge,
  CHILD_LIMITS,
  completionCost,
  edgesOf,
  isAudienceSlot,
  minNodes,
  nodeType,
  slotInnerTypes,
} from "./catalog.ts";
import { inlineContent } from "./inline.ts";
import { allowedAt, childPlacement } from "./placement.ts";
import { attrsFor, finishNode } from "./specs.ts";
import { type TailPlan, tailPlan, tailTypes, ZONE } from "./tails.ts";
import { edgeWeight } from "./weights.ts";

const SLOT_COST = 2;

interface Children {
  readonly content: ReadonlyArray<FuzzNode>;
  readonly nodes: number;
}

interface Walked extends Children {
  readonly match: ContentMatch;
  readonly remaining: number;
}

const typeCost = (type: NodeType) => (isAudienceSlot(type) ? SLOT_COST : minNodes(type));

const countOf = (children: ReadonlyArray<FuzzNode>, type: string) =>
  Array.length(Array.filter(children, (child) => child.type === type));

interface WalkContext {
  readonly run: FuzzRun;
  readonly parent: NodeType;
  readonly placement: Placement;
  readonly target: number;
  readonly tails: HashSet.HashSet<string>;
  readonly closing: Option.Option<NodeType>;
}

interface WalkState {
  readonly match: ContentMatch;
  readonly children: ReadonlyArray<FuzzNode>;
  readonly used: number;
  readonly remaining: number;
  readonly excluded: HashSet.HashSet<string>;
}

const pendingMinimum = (parent: NodeType, children: ReadonlyArray<FuzzNode>) =>
  Option.match(Option.fromNullable(CHILD_LIMITS[parent.name]), {
    onNone: () => 0,
    onSome: ({ child, min }) =>
      Math.max(0, min - countOf(children, child)) * minNodes(parent.schema.nodes[child]),
  });

const underLimit = (parent: NodeType, children: ReadonlyArray<FuzzNode>, type: NodeType) =>
  Option.match(Option.fromNullable(CHILD_LIMITS[parent.name]), {
    onNone: () => true,
    onSome: ({ child, max }) => child !== type.name || countOf(children, child) < max,
  });

const progressOf = (parent: NodeType, children: ReadonlyArray<FuzzNode>) =>
  Option.match(Option.fromNullable(CHILD_LIMITS[parent.name]), {
    onNone: () => children.length,
    onSome: ({ child }) => countOf(children, child),
  });

const reserveAfter = (context: WalkContext, state: WalkState, edge: CatalogEdge) =>
  completionCost(edge.next) +
  pendingMinimum(context.parent, [...state.children, { type: edge.type.name }]);

const leadsTail = (context: WalkContext, state: WalkState, type: NodeType) =>
  HashSet.has(context.tails, type.name) &&
  !(context.parent.name === ZONE && Array.isEmptyReadonlyArray(state.children));

const candidatesOf = (context: WalkContext, state: WalkState) =>
  Array.filter(
    edgesOf(state.match),
    (edge) =>
      !(HashSet.has(state.excluded, edge.type.name) || leadsTail(context, state, edge.type)) &&
      allowedAt(context.run, edge.type, context.placement) &&
      underLimit(context.parent, state.children, edge.type) &&
      typeCost(edge.type) + reserveAfter(context, state, edge) <= state.remaining,
  );

const isSatisfied = (context: WalkContext, state: WalkState) =>
  pendingMinimum(context.parent, state.children) === 0 &&
  Option.match(context.closing, {
    onNone: () => state.match.validEnd,
    onSome: (closing) =>
      Option.exists(
        Option.fromNullable(state.match.matchType(closing)),
        ({ validEnd }) => validEnd,
      ),
  });

const childAllowance = (run: FuzzRun, type: NodeType, available: number) => {
  const least = typeCost(type);

  if (type.isLeaf && !isAudienceSlot(type)) return 1;
  if (type.isTextblock)
    return Math.min(available, run.rng.int(least, least + (run.chaos ? 12 : 3)));
  if (!run.chaos) return Math.min(available, run.rng.int(least, least + 10));
  if (run.profile === "deep" || run.profile === "dense") return available;
  if (run.profile === "wide") return Math.min(available, run.rng.int(least, least + 30));

  return run.rng.int(least, Math.max(least, available));
};

const pickWeighted = (run: FuzzRun, types: ReadonlyArray<NodeType>, placement: Placement) =>
  run.rng.weighted(
    Array.map(
      types,
      (type) =>
        [
          type,
          edgeWeight({
            type,
            placement,
            chaos: run.chaos,
            profile: run.profile,
            theme: run.theme,
          }),
        ] as const,
    ),
  );

interface SlottedOptions {
  readonly run: FuzzRun;
  readonly type: NodeType;
  readonly placement: Placement;
}

const slotted = ({ run, type, placement }: SlottedOptions) => {
  const inner = { ...placement, allowance: placement.allowance - 1, audience: true };
  const slot = `slot_${run.next()}`;
  const generated = run.inSlotScope(() => generateNode(run, type, inner));

  return Option.map(generated, ({ node, nodes }) => {
    run.addSlot({
      slot,
      tree: {
        type: BLOCK_UI_ROOT,
        attrs: { catalog: BLOCK_UI_CATALOG_VERSION, summary: run.summary },
        content: [node],
      },
      visible: run.rng.chance(0.75),
    });

    return { node: { type: BLOCK_UI_AUDIENCE_SLOT, attrs: { slot } }, nodes: 1 + nodes };
  });
};

interface SlotOptions {
  readonly context: WalkContext;
  readonly state: WalkState;
  readonly allowance: number;
}

const generateSlot = ({ context, state, allowance }: SlotOptions) => {
  const { run, placement } = context;
  const inner = { ...placement, allowance: allowance - 1, audience: true };
  const types = Array.filter(
    slotInnerTypes(state.match),
    (type) =>
      !HashSet.has(context.tails, type.name) &&
      allowedAt(run, type, inner) &&
      minNodes(type) <= inner.allowance,
  );

  return Array.isNonEmptyReadonlyArray(types)
    ? slotted({
        run,
        type: pickWeighted(run, types, placement),
        placement: { ...placement, allowance },
      })
    : Option.none();
};

const walk = (context: WalkContext, state: WalkState): Option.Option<Walked> => {
  const { run, placement, target } = context;
  const candidates = candidatesOf(context, state);
  const finished =
    progressOf(context.parent, state.children) >= target ||
    candidates.length === 0 ||
    run.bytesLeft <= 0;

  if (isSatisfied(context, state) && finished) {
    return Option.some({
      content: state.children,
      nodes: state.used,
      match: state.match,
      remaining: state.remaining,
    });
  }
  if (candidates.length === 0) return Option.none();

  const type = pickWeighted(
    run,
    Array.map(candidates, (candidate) => candidate.type),
    placement,
  );
  const edge = candidates[candidates.findIndex((candidate) => candidate.type === type)];
  const allowance = childAllowance(run, type, state.remaining - reserveAfter(context, state, edge));
  const generated = isAudienceSlot(type)
    ? generateSlot({ context, state, allowance })
    : generateNode(run, type, { ...placement, allowance });

  return Option.match(generated, {
    onNone: () => walk(context, { ...state, excluded: HashSet.add(state.excluded, type.name) }),
    onSome: ({ node, nodes }) =>
      walk(context, {
        match: edge.next,
        children: [...state.children, node],
        used: state.used + nodes,
        remaining: state.remaining - nodes,
        excluded: HashSet.empty(),
      }),
  });
};

const targetChildren = (run: FuzzRun, parent: NodeType) => {
  const homogeneous = edgesOf(parent.contentMatch).length === 1;
  const limit = CHILD_LIMITS[parent.name];

  if (!run.chaos && parent.name === BLOCK_UI_ROOT) return run.rng.int(2, 6);
  if (!run.chaos && parent.name === "uiRow") return run.rng.int(0, 2);
  if (!run.chaos) return homogeneous ? run.rng.int(2, 4) : run.rng.int(1, 3);
  if (limit !== undefined && run.rng.chance(0.5)) return limit.max;
  if (run.profile === "wide") return Number.POSITIVE_INFINITY;
  if (run.profile === "deep") return run.rng.int(1, 2);
  if (run.profile === "dense") return run.rng.int(3, 12);

  return run.rng.int(1, 8);
};

const submitZone = (run: FuzzRun): Generated => {
  const attrs = { buttonType: "submit", label: run.text.label(ACTION) };

  run.spendAttrs(attrs);

  return { node: { type: ZONE, content: [{ type: "uiButton", attrs }] }, nodes: 2 };
};

interface TailOptions {
  readonly run: FuzzRun;
  readonly placement: Placement;
  readonly walked: Walked;
  readonly tail: TailPlan;
}

const appendTail = ({ run, placement, walked, tail }: TailOptions): Walked => {
  const type = nodeType(tail.type);
  const next = walked.match.matchType(tail.slotted ? nodeType(BLOCK_UI_AUDIENCE_SLOT) : type);
  const cost = minNodes(type) + (tail.slotted ? 1 : 0);

  if (next === null || walked.remaining < cost) return walked;

  const atRemaining = { ...placement, allowance: walked.remaining };
  const generated = tail.slotted
    ? slotted({ run, type, placement: atRemaining })
    : generateNode(run, type, atRemaining);

  return Option.match(generated, {
    onNone: () => walked,
    onSome: ({ node, nodes }) => ({
      content: [...walked.content, node],
      nodes: walked.nodes + nodes,
      match: next,
      remaining: walked.remaining - nodes,
    }),
  });
};

export const blockChildren = (
  run: FuzzRun,
  parent: NodeType,
  placement: Placement,
): Option.Option<Children> => {
  const { reserve, tails } = tailPlan({ run, parent: parent.name, placement });
  const form = parent.name === "uiForm";
  const walked = walk(
    {
      run,
      parent,
      placement,
      target: targetChildren(run, parent),
      tails: tailTypes(parent.name),
      closing: form ? Option.some(nodeType(ZONE)) : Option.none(),
    },
    {
      match: parent.contentMatch,
      children: [],
      used: 0,
      remaining: placement.allowance - reserve,
      excluded: HashSet.empty(),
    },
  );

  return Option.map(walked, (body) => {
    if (form) {
      const zone = submitZone(run);

      return { content: [...body.content, zone.node], nodes: body.nodes + zone.nodes };
    }

    return Array.reduce(tails, { ...body, remaining: body.remaining + reserve }, (current, tail) =>
      appendTail({ run, placement, walked: current, tail }),
    );
  });
};

const nodeOf = (type: NodeType, attrs: FuzzAttrs | undefined): FuzzNode =>
  attrs === undefined || Record.isEmptyRecord(attrs)
    ? { type: type.name }
    : { type: type.name, attrs };

interface ContentOptions {
  readonly run: FuzzRun;
  readonly type: NodeType;
  readonly placement: Placement;
  readonly attrs: FuzzAttrs | undefined;
}

const contentOf = ({
  run,
  type,
  placement,
  attrs,
}: ContentOptions): Option.Option<Children | undefined> => {
  const child = childPlacement({ run, parent: placement, type, attrs });

  if (type.isLeaf) return Option.some(undefined);
  if (type.inlineContent) {
    return inlineContent({
      run,
      type,
      placement,
      child,
      generate: (inline, at) => generateNode(run, inline, at),
    });
  }

  return blockChildren(run, type, child);
};

export const generateNode = (
  run: FuzzRun,
  type: NodeType,
  placement: Placement,
): Option.Option<Generated> => {
  const checkpoint = run.checkpoint();
  const attrs = Option.getOrUndefined(
    Option.map(attrsFor(type.name), (generate) => generate({ run, placement })),
  );

  run.spendAttrs(attrs);

  return Option.match(contentOf({ run, type, placement, attrs }), {
    onNone: () => {
      run.restore(checkpoint);

      return Option.none();
    },
    onSome: (children) =>
      Option.some({
        node: finishNode(
          children === undefined
            ? nodeOf(type, attrs)
            : { ...nodeOf(type, attrs), content: children.content },
          run,
        ),
        nodes: 1 + (children?.nodes ?? 0),
      }),
  });
};
