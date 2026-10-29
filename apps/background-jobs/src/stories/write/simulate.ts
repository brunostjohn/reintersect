import type { StoryParagraph, StorySentence } from "#stories/write/contract";
import type {
  SimulatedStoryBlock,
  StoryBlockRegion,
  StoryBlockSentence,
  StoryBlockView,
  StoryOpAt,
} from "#stories/write/types";
import { ParsedStoryGate, parseStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { Array, HashSet, Match, Option, Order, pipe } from "effect";
import { withoutMarkers } from "#stories/write/markedText";
import { paragraphSentences } from "#stories/write/ops";
import {
  STORY_CHART_KIND,
  STORY_GATED_SENTENCE_KIND,
  STORY_HEADING_KIND,
  STORY_MESSAGE_RUN_KIND,
  STORY_PARAGRAPH_KIND,
  STORY_PRIVATE_SECTION_KIND,
  StoryPass,
} from "#stories/write/types";

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

const WRITER_PROSE_REGIONS: ReadonlyArray<StoryBlockRegion> = ["now", "history", "body"];

export const storyWords = (text: string) =>
  Array.map(Array.fromIterable(withoutMarkers(text).matchAll(WORD)), ([word]) =>
    word.toLowerCase(),
  );

export const storyWordCount = (text: string) => storyWords(text).length;

export const blockWordCount = (block: StoryBlockView) =>
  Array.reduce(block.sentences, 0, (total, { text }) => total + storyWordCount(text));

export const isWriterProse = (block: StoryBlockView) =>
  block.owner === "writer" && Array.contains(WRITER_PROSE_REGIONS, block.region);

export const writerWordCount = (blocks: ReadonlyArray<StoryBlockView>) =>
  Array.reduce(
    Array.filter(blocks, isWriterProse),
    0,
    (total, block) => total + blockWordCount(block),
  );

const leadKindRank = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Member: () => 0,
    Pair: () => 1,
    Circle: () => 2,
    AgentChat: () => 3,
  });

const leadOrder = Order.combine(
  Order.mapInput(Order.number, leadKindRank),
  Order.mapInput(Order.string, (gate: StoryGate) => gate),
);

export const readerSetLead = (gates: Array.NonEmptyReadonlyArray<StoryGate>) =>
  Array.min(gates, leadOrder);

export const storyPassGate = (pass: StoryPass) =>
  StoryPass.$match(pass, {
    Audience: () => null,
    Gate: ({ gate }) => gate,
    Readers: ({ gates }) => readerSetLead(gates),
  });

export const storyPassGates = (pass: StoryPass) =>
  StoryPass.$match(pass, {
    Audience: () => Array.empty<StoryGate>(),
    Gate: ({ gate }) => [gate],
    Readers: ({ gates }) => gates,
  });

export const replacedByRewriteNow = (block: StoryBlockView) =>
  block.region === "now" && block.gate === null && block.owner === "writer";

const blockSentences = (sentences: ReadonlyArray<StorySentence>) =>
  Array.map(sentences, ({ text, cite }) => ({ text, cites: cite }));

interface WrittenBlockOptions {
  readonly at: StoryOpAt;
  readonly slot: number;
  readonly region: StoryBlockRegion;
  readonly kind: string;
  readonly gate: StoryGate | null;
  readonly sentences: ReadonlyArray<StoryBlockSentence>;
}

const writtenBlock = ({ at, slot, region, kind, gate, sentences }: WrittenBlockOptions) => ({
  blockId: `new:${at.index}:${slot}`,
  region,
  gate,
  owner: "writer" as const,
  lastHumanEditAt: Option.none(),
  kind,
  sentences,
  writtenBy: Option.some(at.index),
});

const proseKind = (gate: StoryGate | null) =>
  gate === null ? STORY_PARAGRAPH_KIND : STORY_PRIVATE_SECTION_KIND;

interface InsertAtOptions {
  readonly blocks: ReadonlyArray<SimulatedStoryBlock>;
  readonly position: number;
  readonly inserted: ReadonlyArray<SimulatedStoryBlock>;
}

const insertAt = ({ blocks, position, inserted }: InsertAtOptions) => [
  ...Array.take(blocks, position),
  ...inserted,
  ...Array.drop(blocks, position),
];

const afterRegion = (blocks: ReadonlyArray<SimulatedStoryBlock>, region: StoryBlockRegion) =>
  pipe(
    Array.findLastIndex(blocks, (block) => block.region === region),
    Option.match({ onNone: () => blocks.length, onSome: (index) => index + 1 }),
  );

const afterBlock = (blocks: ReadonlyArray<SimulatedStoryBlock>, blockId: string) =>
  pipe(
    Array.findFirstIndex(blocks, (block) => block.blockId === blockId),
    Option.match({ onNone: () => blocks.length, onSome: (index) => index + 1 }),
  );

interface SectionBlocksOptions {
  readonly at: StoryOpAt;
  readonly gate: StoryGate | null;
  readonly heading: string | null;
  readonly paragraphs: ReadonlyArray<StoryParagraph>;
  readonly run: boolean;
}

const sectionBlocks = ({ at, gate, heading, paragraphs, run }: SectionBlocksOptions) => {
  const headingSentences = Array.map(Option.toArray(Option.fromNullable(heading)), (text) => ({
    text,
    cites: Array.empty<string>(),
  }));
  const section = (part: Pick<WrittenBlockOptions, "slot" | "kind" | "sentences">) =>
    writtenBlock({ ...part, at, region: "body", gate });

  return gate === null
    ? [
        ...Array.map(headingSentences, (sentence) =>
          section({ slot: 0, kind: STORY_HEADING_KIND, sentences: [sentence] }),
        ),
        ...Array.map(paragraphs, ({ sentences }, slot) =>
          section({
            slot: slot + 1,
            kind: STORY_PARAGRAPH_KIND,
            sentences: blockSentences(sentences),
          }),
        ),
        ...(run
          ? [section({ slot: paragraphs.length + 1, kind: STORY_MESSAGE_RUN_KIND, sentences: [] })]
          : []),
      ]
    : [
        section({
          slot: 0,
          kind: STORY_PRIVATE_SECTION_KIND,
          sentences: [...headingSentences, ...blockSentences(paragraphSentences(paragraphs))],
        }),
      ];
};

interface ApplyOpOptions {
  readonly blocks: ReadonlyArray<SimulatedStoryBlock>;
  readonly at: StoryOpAt;
  readonly gate: StoryGate | null;
}

const applyOp = ({ blocks, at, gate }: ApplyOpOptions) =>
  Match.value(at.op).pipe(
    Match.discriminatorsExhaustive("kind")({
      RewriteNow: ({ paragraphs }) => {
        const position = Option.getOrElse(Array.findFirstIndex(blocks, replacedByRewriteNow), () =>
          afterRegion(blocks, "now"),
        );
        const fresh = Array.map(paragraphs, ({ sentences }, slot) =>
          writtenBlock({
            at,
            slot,
            region: "now",
            kind: STORY_PARAGRAPH_KIND,
            gate: null,
            sentences: blockSentences(sentences),
          }),
        );

        return insertAt({
          blocks: Array.filter(blocks, (block) => !replacedByRewriteNow(block)),
          position,
          inserted: fresh,
        });
      },
      AddGatedNowSentence: ({ sentence }) =>
        insertAt({
          blocks,
          position: afterRegion(blocks, "now"),
          inserted: [
            writtenBlock({
              at,
              slot: 0,
              region: "now",
              kind: STORY_GATED_SENTENCE_KIND,
              gate,
              sentences: blockSentences([sentence]),
            }),
          ],
        }),
      AddHistory: ({ sentences }) =>
        insertAt({
          blocks,
          position: afterRegion(blocks, "history"),
          inserted: [
            writtenBlock({
              at,
              slot: 0,
              region: "history",
              kind: proseKind(gate),
              gate,
              sentences: blockSentences(sentences),
            }),
          ],
        }),
      FoldHistory: ({ blockIds, sentences }) => {
        const folded = HashSet.fromIterable(blockIds);
        const isFolded = (block: SimulatedStoryBlock) => HashSet.has(folded, block.blockId);

        return Option.match(Array.findFirstIndex(blocks, isFolded), {
          onNone: () => blocks,
          onSome: (position) =>
            insertAt({
              blocks: Array.filter(blocks, (block) => !isFolded(block)),
              position,
              inserted: [
                writtenBlock({
                  at,
                  slot: 0,
                  region: "history",
                  kind: proseKind(gate),
                  gate,
                  sentences: blockSentences(sentences),
                }),
              ],
            }),
        });
      },
      ReviseBlock: ({ blockId, paragraphs }) =>
        Array.map(blocks, (block) =>
          block.blockId === blockId
            ? {
                ...block,
                sentences: blockSentences(paragraphSentences(paragraphs)),
                writtenBy: Option.some(at.index),
              }
            : block,
        ),
      InsertSection: ({ afterBlockId, heading, paragraphs }) =>
        insertAt({
          blocks,
          position: afterBlock(blocks, afterBlockId),
          inserted: sectionBlocks({ at, gate, heading, paragraphs, run: false }),
        }),
      DeleteBlock: ({ blockId }) => Array.filter(blocks, (block) => block.blockId !== blockId),
      SetStatus: () => blocks,
      Retitle: ({ title }) =>
        Array.map(blocks, (block) =>
          block.region === "title"
            ? {
                ...block,
                sentences: [{ text: title, cites: Array.empty<string>() }],
                writtenBy: Option.some(at.index),
              }
            : block,
        ),
      InsertChart: ({ afterBlockId, title }) =>
        insertAt({
          blocks,
          position: afterBlock(blocks, afterBlockId),
          inserted: [
            writtenBlock({
              at,
              slot: 0,
              region: "body",
              kind: STORY_CHART_KIND,
              gate,
              sentences: blockSentences([title]),
            }),
          ],
        }),
      InsertMessageRun: ({ afterBlockId, heading, narration }) =>
        insertAt({
          blocks,
          position: afterBlock(blocks, afterBlockId),
          inserted: sectionBlocks({
            at,
            gate,
            heading,
            paragraphs: [{ sentences: [narration] }],
            run: true,
          }),
        }),
    }),
  );

export interface SimulateOpsOptions {
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly ops: ReadonlyArray<StoryOpAt>;
  readonly pass: StoryPass;
}

export const simulateOps = ({ blocks, ops, pass }: SimulateOpsOptions) =>
  Array.reduce<StoryOpAt, ReadonlyArray<SimulatedStoryBlock>>(
    ops,
    Array.map(blocks, (block) => ({ ...block, writtenBy: Option.none() })),
    (simulated, at) => applyOp({ blocks: simulated, at, gate: storyPassGate(pass) }),
  );
