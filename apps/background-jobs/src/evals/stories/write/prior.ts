import type { GoldTheme, GoldUnit, StoriesCorpus } from "#evals/stories/corpus/types";
import type { corpusSourceIndex } from "#evals/stories/write/evidence";
import type { StoryBlockView, StoryEvidenceEntry } from "#stories/write/types";
import { Array, DateTime, Option, pipe } from "effect";
import { DAY_MS } from "#evals/stories/corpus/compose";
import { THEME_SPECS } from "#evals/stories/corpus/themes/index";
import { corpusEvidenceDrafts } from "#evals/stories/write/evidence";
import { asSentence } from "#stories/write/evidence/excerpt";
import { evidenceOrder } from "#stories/write/evidence/rank";
import { STORY_PARAGRAPH_KIND } from "#stories/write/types";

export const WRITER_CHECKPOINT_WEEKS = [4, 8, 12] as const;

const CHECKPOINT_STAGES = ["early", "middle", "late"] as const;

const WEEK_MS = 7 * DAY_MS;

const ANCHOR_KEY_PREFIX = "a";

export const PRIOR_NOW_BLOCK_ID = "prior-now";

export const checkpointAt = (corpus: StoriesCorpus, checkpoint: number) =>
  DateTime.unsafeMake(corpus.startMs + WRITER_CHECKPOINT_WEEKS[checkpoint] * WEEK_MS);

export interface PriorStateOptions {
  readonly corpus: StoriesCorpus;
  readonly index: ReturnType<typeof corpusSourceIndex>;
  readonly theme: GoldTheme;
  readonly units: ReadonlyArray<GoldUnit>;
  readonly checkpoint: number;
}

interface PriorEntry {
  readonly window: number;
  readonly text: string;
  readonly anchor: StoryEvidenceEntry;
}

const standingLine = (themeId: string, window: number) =>
  pipe(
    Array.findFirst(THEME_SPECS, ({ id }) => id === themeId),
    Option.flatMap((spec) => Array.head(spec.standing[CHECKPOINT_STAGES[window]])),
    Option.map(asSentence),
  );

const priorEntry = (options: PriorStateOptions, window: number) =>
  pipe(
    corpusEvidenceDrafts({
      index: options.index,
      units: options.units,
      since: window === 0 ? Option.none() : Option.some(checkpointAt(options.corpus, window - 1)),
      until: Option.some(checkpointAt(options.corpus, window)),
    }),
    Array.sort(evidenceOrder),
    Array.head,
    Option.flatMap((draft) =>
      Option.map(
        standingLine(options.theme.id, window),
        (text): PriorEntry => ({
          window,
          text,
          anchor: {
            key: `${ANCHOR_KEY_PREFIX}${window + 1}`,
            kind: draft.kind,
            provenance: draft.provenance,
            gate: draft.gate,
            at: draft.at,
            authorMemberId: draft.authorMemberId,
            sourceKey: draft.sourceKey,
            excerpt: draft.excerpt,
            phase: draft.phase,
            ...(draft.speakers === undefined ? {} : { speakers: draft.speakers }),
          },
        }),
      ),
    ),
  );

interface WriterBlockOptions {
  readonly blockId: string;
  readonly region: StoryBlockView["region"];
  readonly entry: PriorEntry;
}

const writerBlock = ({ blockId, region, entry }: WriterBlockOptions): StoryBlockView => ({
  blockId,
  region,
  gate: null,
  owner: "writer",
  lastHumanEditAt: Option.none(),
  kind: STORY_PARAGRAPH_KIND,
  sentences: [{ text: entry.text, cites: [entry.anchor.key] }],
});

export const priorStoryState = (options: PriorStateOptions) => {
  const entries = Array.filterMap(
    Array.filter(
      Array.range(0, WRITER_CHECKPOINT_WEEKS.length - 1),
      (window) => window < options.checkpoint,
    ),
    (window) => priorEntry(options, window),
  );

  return {
    anchors: Array.map(entries, ({ anchor }) => anchor),
    blocks: [
      ...Option.toArray(
        Option.map(Array.last(entries), (entry) =>
          writerBlock({ blockId: PRIOR_NOW_BLOCK_ID, region: "now", entry }),
        ),
      ),
      ...Array.map(entries, (entry) =>
        writerBlock({ blockId: `prior-history-${entry.window + 1}`, region: "history", entry }),
      ),
    ],
  };
};
