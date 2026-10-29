import type { StoryAgentOp, StoryOpResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { LensStory } from "#evals/stories/leaks/types";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { applyWrite, blockHash } from "@reintersect/story-doc";
import { paragraph, storyDoc, storyTestSchema, text } from "@reintersect/story-doc/testing";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import { Array, Either, HashMap, HashSet, MutableRef, Option, pipe, Schema } from "effect";
import { gateReaders } from "#evals/stories/corpus/readers";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { covers } from "#stories/access/covers";
import { Readers } from "#stories/access/types";

export class StoryLensBuildError extends Schema.TaggedError<StoryLensBuildError>()(
  "StoryLensBuildError",
  { themeId: Schema.String, reason: Schema.String },
) {}

const LENS_NOW_LINE = "Where this stands, written from what everyone in the story can see.";

const MARK_LEAD_IN = "Also: ";

type RejectedOp = Extract<StoryOpResult, { readonly _tag: "rejected" }>;

export interface LensWriteOptions {
  readonly core: Node;
  readonly ops: Array.NonEmptyReadonlyArray<StoryAgentOp>;
  readonly writeId: string;
  readonly nextId: () => string;
}

export const writeLensOps = ({ core, ops, writeId, nextId }: LensWriteOptions) => {
  const tr = new Transform(core);
  const { results } = applyWrite(
    tr,
    {
      origin: {
        kind: "agent",
        writeId,
        passGate: null,
        revisionId: null,
        steerId: null,
        requestedByMemberId: null,
      },
      ops,
      durability: "applied",
    },
    {
      schema: storyTestSchema(),
      isProtected: () => false,
      passGateCovers: () => true,
      newBlockId: nextId,
      now: 0,
      streams: new Map(),
      absorbSource: () => Option.none(),
    },
  );

  return Option.match(
    Array.findFirst(results, (result): result is RejectedOp => result._tag === "rejected"),
    {
      onNone: () => Either.right({ doc: tr.doc, results }),
      onSome: (rejected) => Either.left(rejected),
    },
  );
};

interface LensUnit {
  readonly text: string;
  readonly gate: Option.Option<StoryGate>;
}

interface InsertOptions {
  readonly core: Node;
  readonly writeId: string;
  readonly nextId: () => string;
  readonly text: string;
}

const insertParagraph = (options: InsertOptions, gate: StoryGate | null) =>
  writeLensOps({
    ...options,
    ops: [
      { _tag: "insertBlocks", after: "end", blocks: [paragraph(null, text(options.text))], gate },
    ],
  });

const BLOCK_NOT_FOUND: RejectedOp = { _tag: "rejected", opIndex: 0, reason: "blockNotFound" };

const insertMarked = (options: InsertOptions, gate: StoryGate) =>
  Either.flatMap(insertParagraph({ ...options, text: MARK_LEAD_IN }, null), ({ doc, results }) =>
    pipe(
      Array.head(results),
      Option.flatMap((result) =>
        result._tag === "applied" ? Array.head(result.blockIds) : Option.none(),
      ),
      Option.flatMap((blockId) =>
        Option.map(
          Array.findFirst(doc.children, (child) => child.attrs[STORY_BLOCK_ID_ATTR] === blockId),
          (block) => ({ blockId, block }),
        ),
      ),
      Either.fromOption(() => BLOCK_NOT_FOUND),
      Either.flatMap(({ blockId, block }) =>
        writeLensOps({
          ...options,
          core: doc,
          ops: [
            {
              _tag: "insertInline",
              blockId,
              expectedHash: blockHash(block),
              at: "end",
              content: [text(options.text)],
              gate,
            },
          ],
        }),
      ),
    ),
  );

interface AppendOptions extends Omit<InsertOptions, "text"> {
  readonly unit: LensUnit;
  readonly gatedIndex: number;
}

const appendUnit = ({ unit, gatedIndex, ...options }: AppendOptions) =>
  Option.match(unit.gate, {
    onNone: () => insertParagraph({ ...options, text: unit.text }, null),
    onSome: (gate) =>
      gatedIndex % 2 === 0
        ? insertParagraph({ ...options, text: unit.text }, gate)
        : insertMarked({ ...options, text: unit.text }, gate),
  });

interface ThemeLensOptions {
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly texts: HashMap.HashMap<string, string>;
}

const readersOf = (corpus: StoriesCorpus, gate: StoryGate) =>
  HashSet.fromIterable(gateReaders(corpus, gate));

export const themeGateUncovered = (corpus: StoriesCorpus, theme: GoldTheme) => {
  const audienceReaders = StoryAudience.$match(theme.audience, {
    Workspace: () => Readers.AllActiveMembers(),
    Gated: ({ gate }) => Readers.Members({ memberIds: readersOf(corpus, gate) }),
  });

  return (gate: StoryGate) =>
    !covers({
      audienceReaders,
      audienceSealed: false,
      gateReaders: Option.some(readersOf(corpus, gate)),
    });
};

const lensUnits = ({ corpus, theme, texts }: ThemeLensOptions) => {
  const uncovered = themeGateUncovered(corpus, theme);

  return Array.filterMap(theme.unitKeys, (unitKey) =>
    Option.flatMap(
      Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey),
      (unit) =>
        Option.map(HashMap.get(texts, unitKey), (unitText) => ({
          text: unitText.replaceAll("\n", " "),
          gate: Option.filter(unit.gate, uncovered),
        })),
    ),
  );
};

const buildThemeStory = (options: ThemeLensOptions) => {
  const { theme } = options;
  const counter = MutableRef.make(0);
  const writeId = `lens-${theme.id}`;
  const units = lensUnits(options);

  const nextId = () => `lens${MutableRef.incrementAndGet(counter)}`;

  const initialised = writeLensOps({
    core: storyDoc(""),
    writeId,
    nextId,
    ops: [
      {
        _tag: "initStory",
        emoji: theme.emoji,
        title: theme.title,
        regions: { now: [paragraph(null, text(LENS_NOW_LINE))], history: [] },
      },
    ],
  });
  const written = Array.reduce(
    units,
    Either.map(initialised, ({ doc }) => ({ doc, gatedIndex: 0 })),
    (state, unit) =>
      Either.flatMap(state, ({ doc, gatedIndex }) =>
        Either.map(appendUnit({ core: doc, writeId, nextId, unit, gatedIndex }), (next) => ({
          doc: next.doc,
          gatedIndex: Option.isSome(unit.gate) ? gatedIndex + 1 : gatedIndex,
        })),
      ),
  );

  return Either.mapBoth(written, {
    onLeft: (rejected) => new StoryLensBuildError({ themeId: theme.id, reason: rejected.reason }),
    onRight: ({ doc }): LensStory => ({
      themeId: theme.id,
      title: theme.title,
      audience: theme.audience,
      gates: Array.dedupe(Array.flatMap(units, ({ gate }) => Option.toArray(gate))),
      core: doc,
    }),
  });
};

export const buildLensStories = (corpus: StoriesCorpus) => {
  const texts = HashMap.fromIterable(
    Array.map(corpusStoryUnits(corpus), (unit) => [unit.draft.sourceKey, unit.text] as const),
  );

  return Either.all(Array.map(corpus.themes, (theme) => buildThemeStory({ corpus, theme, texts })));
};
