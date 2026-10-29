import type { Node } from "@tiptap/pm/model";
import type { Signature } from "#types";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
  type StoryRegionKind,
} from "@reintersect/effect/schema";
import {
  STORY_NODE,
  type StoryMarkJson,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, FastCheck, Option } from "effect";
import {
  BOLD,
  bulletList,
  CODE,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDocJson,
  testSignature,
  text,
} from "./builders.ts";
import { storyTestSchema } from "./schema.ts";

export interface LensGate {
  readonly gate: StoryGate;
  readonly canary: string;
}

export interface LensScenario {
  readonly core: Node;
  readonly gates: Array.NonEmptyReadonlyArray<LensGate>;
  readonly signatures: ReadonlyArray<Signature>;
}

interface BuildContext {
  readonly path: string;
  readonly gates: Array.NonEmptyReadonlyArray<LensGate>;
  readonly section: Option.Option<LensGate>;
}

type Builder = (context: BuildContext) => StoryNodeJson;

type ContentBuilder = (context: BuildContext) => ReadonlyArray<StoryNodeJson>;

type GateFlags = readonly [boolean, boolean, boolean];

export const LENS_GATES: Array.NonEmptyReadonlyArray<LensGate> = [
  { gate: circleStoryGate("team1"), canary: "X" },
  { gate: pairStoryGate("alice", "bob"), canary: "Y" },
  { gate: memberStoryGate("dana"), canary: "Z" },
];

export const LENS_TEXT_CHARACTERS: ReadonlyArray<string> = ["a", "b", "c", " ", "é", "😀"];

export const ITALIC: StoryMarkJson = { type: "italic" };

export const LINK: StoryMarkJson = { type: "link", attrs: { href: "https://example.com" } };

const schema = storyTestSchema();

export const lensTextArbitrary = FastCheck.array(FastCheck.constantFrom(...LENS_TEXT_CHARACTERS), {
  minLength: 1,
  maxLength: 4,
}).map(Array.join(""));

const gateAt = ({ gates }: BuildContext, index: number) => gates[index % gates.length];

const within = (context: BuildContext, index: number): BuildContext => ({
  ...context,
  path: `${context.path}_${index}`,
});

const blockIdOf = ({ path }: BuildContext) => `b${path}`;

const sectionText = ({ section }: BuildContext, value: string) =>
  Option.match(section, { onNone: () => value, onSome: ({ canary }) => `${value}${canary}` });

const mention = (id: string, marks: ReadonlyArray<StoryMarkJson>): StoryNodeJson => ({
  type: "mention",
  attrs: { id, text: id },
  marks,
});

const children = (builders: ReadonlyArray<Builder>, context: BuildContext) =>
  Array.map(builders, (builder, index) => builder(within(context, index)));

const inlineArbitrary = FastCheck.oneof(
  {
    arbitrary: FastCheck.tuple(lensTextArbitrary, FastCheck.subarray([BOLD, ITALIC, LINK])).map(
      ([value, marks]): Builder =>
        (context) =>
          text(sectionText(context, value), ...marks),
    ),
    weight: 5,
  },
  {
    arbitrary: FastCheck.tuple(
      FastCheck.nat(2),
      FastCheck.integer({ min: 1, max: 3 }),
      FastCheck.subarray([BOLD]),
    ).map(
      ([index, length, marks]): Builder =>
        (context) => {
          const { gate, canary } = gateAt(context, index);

          return text(canary.repeat(length), gateMark(gate), ...marks);
        },
    ),
    weight: 3,
  },
  {
    arbitrary: lensTextArbitrary.map(
      (value): Builder =>
        (context) =>
          text(sectionText(context, value), CODE),
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.tuple(FastCheck.nat(2), FastCheck.integer({ min: 1, max: 3 })).map(
      ([index, length]): Builder =>
        (context) => {
          const { gate, canary } = gateAt(context, index);

          return text(canary.repeat(length), gateMark(gate), CODE);
        },
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.nat(2).map(
      (index): Builder =>
        (context) => {
          const { gate, canary } = gateAt(context, index);

          return mention(canary.repeat(2), [gateMark(gate)]);
        },
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.constantFrom("ana", "ben").map(
      (id): Builder =>
        () =>
          mention(id, []),
    ),
    weight: 1,
  },
  { arbitrary: FastCheck.constant<Builder>(() => ({ type: "hardBreak" })), weight: 1 },
);

const inlineContentArbitrary = FastCheck.array(inlineArbitrary, { maxLength: 4 }).map(
  (items): ContentBuilder =>
    (context) =>
      children(items, context),
);

const paragraphArbitrary = inlineContentArbitrary.map(
  (content): Builder =>
    (context) =>
      paragraph(blockIdOf(context), ...content(context)),
);

const listArbitrary = FastCheck.tuple(
  FastCheck.boolean(),
  FastCheck.array(paragraphArbitrary, { minLength: 1, maxLength: 3 }),
).map(
  ([ordered, items]): Builder =>
    (context) => {
      const listItems = Array.map(items, (item, index) => {
        const itemContext = within(context, index);

        return listItem(blockIdOf(itemContext), item(within(itemContext, 0)));
      });

      return ordered
        ? { type: "orderedList", attrs: { blockId: blockIdOf(context) }, content: listItems }
        : bulletList(blockIdOf(context), ...listItems);
    },
);

const nestableBlockArbitrary = FastCheck.oneof(
  { arbitrary: paragraphArbitrary, weight: 5 },
  {
    arbitrary: FastCheck.tuple(FastCheck.constantFrom(1, 2, 3), inlineContentArbitrary).map(
      ([level, content]): Builder =>
        (context) => ({
          type: "heading",
          attrs: { blockId: blockIdOf(context), level },
          content: content(context),
        }),
    ),
    weight: 2,
  },
  {
    arbitrary: lensTextArbitrary.map(
      (value): Builder =>
        (context) => ({
          type: "codeBlock",
          attrs: { blockId: blockIdOf(context), language: "typescript" },
          content: [text(sectionText(context, value))],
        }),
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.constant<Builder>((context) => ({
      type: "horizontalRule",
      attrs: { blockId: blockIdOf(context) },
    })),
    weight: 1,
  },
  { arbitrary: listArbitrary, weight: 2 },
  {
    arbitrary: FastCheck.array(paragraphArbitrary, { minLength: 1, maxLength: 2 }).map(
      (paragraphs): Builder =>
        (context) => ({
          type: "blockquote",
          attrs: { blockId: blockIdOf(context) },
          content: children(paragraphs, context),
        }),
    ),
    weight: 1,
  },
);

const topBlockArbitrary = FastCheck.oneof(
  { arbitrary: nestableBlockArbitrary, weight: 6 },
  {
    arbitrary: FastCheck.tuple(
      FastCheck.nat(2),
      FastCheck.array(nestableBlockArbitrary, { minLength: 1, maxLength: 2 }),
    ).map(
      ([index, blocks]): Builder =>
        (context) => {
          const gate = gateAt(context, index);

          return privateSection(
            { blockId: blockIdOf(context), gate: gate.gate },
            ...children(blocks, { ...context, section: Option.some(gate) }),
          );
        },
    ),
    weight: 3,
  },
  {
    arbitrary: FastCheck.constantFrom<StoryRegionKind>("now", "history").map(
      (kind): Builder =>
        (context) => ({
          type: STORY_NODE.region,
          attrs: { blockId: blockIdOf(context), kind },
        }),
    ),
    weight: 1,
  },
);

const signatureOf = (gates: ReadonlyArray<LensGate>, flags: GateFlags) =>
  testSignature(
    ...Array.filterMap(gates, ({ gate }, index) => Option.liftPredicate(gate, () => flags[index])),
  );

const signaturesFor = (
  gates: ReadonlyArray<LensGate>,
  flags: Array.NonEmptyReadonlyArray<GateFlags>,
) => {
  const unique = Array.dedupeWith(
    Array.map(flags, (each) => signatureOf(gates, each)),
    (left, right) => left.sigHash === right.sigHash,
  );
  const [first] = flags;
  const complement: GateFlags = [!first[0], !first[1], !first[2]];

  return unique.length > 1 ? unique : [...unique, signatureOf(gates, complement)];
};

const gateFlagsArbitrary = FastCheck.tuple(
  FastCheck.boolean(),
  FastCheck.boolean(),
  FastCheck.boolean(),
);

export const lensScenarioArbitrary = FastCheck.record({
  title: lensTextArbitrary,
  blocks: FastCheck.array(topBlockArbitrary, { maxLength: 6 }),
  gateCount: FastCheck.integer({ min: 1, max: 3 }),
  firstFlags: gateFlagsArbitrary,
  moreFlags: FastCheck.array(gateFlagsArbitrary, { minLength: 1, maxLength: 3 }),
}).map(({ title, blocks, gateCount, firstFlags, moreFlags }): LensScenario => {
  const gates = Array.prepend(
    Array.take(Array.tailNonEmpty(LENS_GATES), gateCount - 1),
    Array.headNonEmpty(LENS_GATES),
  );
  const context: BuildContext = { path: "", gates, section: Option.none() };
  const core = schema.nodeFromJSON(
    storyDocJson(
      title,
      ...Array.map(blocks, (block, index) => block({ ...context, path: `${index}` })),
    ),
  );

  core.check();

  return { core, gates, signatures: signaturesFor(gates, [firstFlags, ...moreFlags]) };
});
