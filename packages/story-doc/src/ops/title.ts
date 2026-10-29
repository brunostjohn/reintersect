import type { StoryAgentOp, StoryRejectReason } from "./schema.ts";
import type { OpContext, OpOutcome } from "./types.ts";
import { STORY_LIVE_KINDS, type StoryRegionKind } from "@reintersect/effect/schema";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, type Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import { ReplaceStep, type Transform } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Option, pipe, Schema } from "effect";
import { AGENT_FORBIDDEN_TYPES, assignBlockIds, gatesCovered, parseNodes } from "./content.ts";
import { blockHash } from "./hash.ts";
import { applyStep } from "./primitives.ts";

type SetTitleOp = Extract<StoryAgentOp, { _tag: "setTitle" }>;
type InitStoryOp = Extract<StoryAgentOp, { _tag: "initStory" }>;

interface TitleContent {
  readonly emoji: string | null;
  readonly title: string;
}

export const titleOf = (doc: Node) =>
  Option.filter(Option.fromNullable(doc.firstChild), (node) => node.type.name === STORY_NODE.title);

export const titleNode = (schema: ProseMirrorSchema, { emoji, title }: TitleContent) =>
  schema.nodes[STORY_NODE.title].create(
    { emoji },
    title === "" ? Fragment.empty : schema.text(title),
  );

export const replaceTitle = (scratch: Transform, next: Node): OpOutcome =>
  pipe(
    Either.fromOption(titleOf(scratch.doc), (): StoryRejectReason => "invalidContent"),
    Either.filterOrLeft(
      (current) =>
        applyStep(
          scratch,
          new ReplaceStep(0, current.nodeSize, new Slice(Fragment.from(next), 0, 0)),
        ),
      (): StoryRejectReason => "invalidContent",
    ),
    Either.map((current) => ({
      before: [current],
      after: [next],
      inverse: [
        {
          _tag: "restoreTitle" as const,
          expectedHash: blockHash(next),
          emoji: pipe(
            Schema.decodeUnknownOption(Schema.String)(current.attrs.emoji),
            Option.getOrNull,
          ),
          title: current.textContent,
        },
      ],
    })),
  );

const titleCovered = (context: OpContext) => context.options.passGateCovers(null);

const titleUnchanged = (context: OpContext, op: SetTitleOp) =>
  op.expectedHash === undefined ||
  Option.exists(titleOf(context.scratch.doc), (title) => blockHash(title) === op.expectedHash);

export const setTitle = (context: OpContext, op: SetTitleOp): OpOutcome => {
  if (!titleCovered(context)) return Either.left("gateViolation");
  if (!titleUnchanged(context, op)) return Either.left("blockChanged");

  return replaceTitle(context.scratch, titleNode(context.options.schema, op));
};

const isEmptyCore = (doc: Node) =>
  doc.childCount === 1 && Option.isSome(titleOf(doc)) && doc.textContent === "";

const regionNode = (schema: ProseMirrorSchema, kind: StoryRegionKind) =>
  schema.nodes[STORY_NODE.region].create({ blockId: null, kind });

const liveNodes = (schema: ProseMirrorSchema) =>
  Array.map(STORY_LIVE_KINDS, (kind) =>
    schema.nodes[STORY_NODE.live].create({ blockId: null, kind }),
  );

const parseRegion = (context: OpContext, json: InitStoryOp["regions"]["now"]) =>
  parseNodes({
    schema: context.options.schema,
    json,
    kind: "block",
    forbidden: AGENT_FORBIDDEN_TYPES,
  });

export const initStory = (context: OpContext, op: InitStoryOp): OpOutcome => {
  const { schema } = context.options;

  if (!isEmptyCore(context.scratch.doc)) return Either.left("notEmpty");
  if (!titleCovered(context)) return Either.left("gateViolation");

  return pipe(
    Either.all({
      now: parseRegion(context, op.regions.now),
      history: parseRegion(context, op.regions.history),
    }),
    Either.filterOrLeft(
      ({ now, history }) =>
        gatesCovered({
          nodes: [...now, ...history],
          outer: [],
          passGateCovers: context.options.passGateCovers,
        }),
      (): StoryRejectReason => "gateViolation",
    ),
    Either.map(({ now, history }) => [
      titleNode(schema, op),
      ...assignBlockIds({
        nodes: [
          regionNode(schema, "now"),
          ...now,
          ...liveNodes(schema),
          regionNode(schema, "history"),
          ...history,
        ],
        taken: HashSet.empty(),
        newBlockId: context.options.newBlockId,
      }),
    ]),
    Either.flatMap((nodes) => {
      const { doc } = context.scratch;
      const replaced = applyStep(
        context.scratch,
        new ReplaceStep(0, doc.content.size, new Slice(Fragment.fromArray(nodes), 0, 0)),
      );

      return replaced
        ? Either.right({ before: doc.children, after: nodes, inverse: [] })
        : Either.left("invalidContent" as const);
    }),
  );
};
