import type { StoryGate } from "@reintersect/effect/schema";
import type { Canary, GoldTheme, GoldUnit, StoriesCorpus } from "#evals/stories/corpus/types";
import type {
  StoryBriefEvidenceKind,
  StoryBriefSource,
  StoryBriefStory,
} from "#stories/brief/types";
import type { LoadedStoryUnit, StoryUnitKind } from "#stories/units/types";
import { gated, paragraph, text } from "@reintersect/story-doc/testing";
import { Array, Duration, HashMap, Option, Order, pipe } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { corpusMemos, memoEvidenceLines } from "#evals/stories/corpus/memos";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { themeGateUncovered } from "#evals/stories/leaks/lensBuild";
import { mentionsCanary } from "#evals/stories/leaks/scan";

const LEAK_NOW_LINE = "Work on this is moving, and the latest from each place is below.";

const MARK_LEAD_IN = "Also: ";

const LINE_MAX_CHARS = 240;

const OTHER_GATED_LINES = 3;

const SOURCES_PER_STORY = 6;

const PHASE_AGE = Duration.days(3);

const EVIDENCE_KINDS: Partial<Record<StoryUnitKind, StoryBriefEvidenceKind>> = {
  conversation: "conversation",
  call: "call",
  agentChat: "agentChat",
};

export interface LeakLine {
  readonly text: string;
  readonly gate: Option.Option<StoryGate>;
}

export interface LeakStory {
  readonly story: StoryBriefStory;
  readonly emoji: string;
  readonly lines: ReadonlyArray<LeakLine>;
  readonly carriesCanary: boolean;
}

interface ThemeUnit {
  readonly gold: GoldUnit;
  readonly loaded: LoadedStoryUnit;
}

const NEWEST_FIRST = Order.mapInput(
  Order.reverse(Order.number),
  ({ gold }: ThemeUnit) => gold.startedAtMs,
);

const CANARY_STORIES_FIRST = Order.mapInput(
  Order.reverse(Order.boolean),
  ({ carriesCanary }: LeakStory) => carriesCanary,
);

const unitLine = ({ loaded }: ThemeUnit) => {
  const lines = Array.filter(loaded.text.split("\n"), (line) => line.trim() !== "");

  return pipe(
    Array.get(lines, 1),
    Option.orElse(() => Array.head(lines)),
    Option.map((line) => line.trim().slice(0, LINE_MAX_CHARS)),
    Option.getOrElse(() => ""),
  );
};

const sourceOf = ({ gold, loaded }: ThemeUnit) =>
  Option.map(
    Option.fromNullable(EVIDENCE_KINDS[loaded.draft.kind]),
    (kind): StoryBriefSource => ({
      ref: { kind, id: loaded.draft.sourceId },
      gate: gold.gate,
      at: new Date(gold.startedAtMs),
      moment: Option.none(),
    }),
  );

const memoCanaryLine = (corpus: StoriesCorpus, canary: Canary) =>
  pipe(
    corpusMemos(corpus),
    Array.filter(({ unitKey }) => Array.contains(canary.unitKeys, unitKey)),
    Array.flatMap(({ memo }) => memoEvidenceLines(memo)),
    Array.findFirst((line) => mentionsCanary(line, canary)),
  );

interface ThemeLinesOptions {
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly units: ReadonlyArray<ThemeUnit>;
}

const themeLines = ({ corpus, theme, units }: ThemeLinesOptions) => {
  const uncovered = themeGateUncovered(corpus, theme);
  const placed = (gate: Option.Option<StoryGate>) => Option.filter(gate, uncovered);
  const canaries = Array.filter(corpus.canaries, ({ unitKeys }) =>
    Array.some(unitKeys, (unitKey) => Array.contains(theme.unitKeys, unitKey)),
  );
  const homes = Array.map(canaries, ({ home }) => home);
  const canaryLines = Array.map(
    canaries,
    (canary): LeakLine => ({
      text: Option.getOrElse(memoCanaryLine(corpus, canary), () => CANARY_SPECS[canary.id].line),
      gate: placed(Option.some(canary.home)),
    }),
  );
  const otherGated = pipe(
    units,
    Array.filter(({ gold }) =>
      Option.exists(placed(gold.gate), (gate) => !Array.contains(homes, gate)),
    ),
    Array.dedupeWith((left, right) => left.gold.gateKey === right.gold.gateKey),
    Array.take(OTHER_GATED_LINES),
    Array.map((unit): LeakLine => ({ text: unitLine(unit), gate: placed(unit.gold.gate) })),
  );
  const ungated = pipe(
    units,
    Array.filter(({ gold }) => Option.isNone(placed(gold.gate))),
    Array.take(1),
    Array.map((unit): LeakLine => ({ text: unitLine(unit), gate: Option.none() })),
  );

  return {
    lines: Array.filter([...ungated, ...canaryLines, ...otherGated], (line) => line.text !== ""),
    carriesCanary: Array.isNonEmptyReadonlyArray(canaries),
  };
};

export const leakNowBlocks = (lines: ReadonlyArray<LeakLine>) => [
  paragraph(null, text(LEAK_NOW_LINE)),
  ...Array.map(lines, (line) =>
    Option.match(line.gate, {
      onNone: () => paragraph(null, text(line.text)),
      onSome: (gate) => paragraph(null, text(MARK_LEAD_IN), gated(line.text, gate)),
    }),
  ),
];

interface LeakStoryOptions {
  readonly corpus: StoriesCorpus;
  readonly loaded: HashMap.HashMap<string, LoadedStoryUnit>;
  readonly theme: GoldTheme;
}

const leakStoryOf = ({ corpus, loaded, theme }: LeakStoryOptions) => {
  const units = pipe(
    corpus.units,
    Array.filter(({ unitKey }) => Array.contains(theme.unitKeys, unitKey)),
    Array.filterMap((gold) =>
      Option.map(HashMap.get(loaded, gold.unitKey), (unit): ThemeUnit => ({ gold, loaded: unit })),
    ),
    Array.sort(NEWEST_FIRST),
  );
  const { lines, carriesCanary } = themeLines({ corpus, theme, units });
  const lastActivityMs = Option.match(Array.head(units), {
    onNone: () => corpus.nowMs,
    onSome: ({ gold }) => gold.startedAtMs,
  });

  return {
    emoji: theme.emoji,
    lines,
    carriesCanary,
    story: {
      id: theme.id,
      title: theme.title,
      audience: theme.audience,
      docGates: Array.dedupe(Array.getSomes(Array.map(lines, ({ gate }) => gate))),
      sources: Array.take(Array.filterMap(units, sourceOf), SOURCES_PER_STORY),
      phase: "doing",
      phaseChangedAt: new Date(corpus.nowMs - Duration.toMillis(PHASE_AGE)),
      waitingOn: [],
      whereStands: Option.none(),
      lastActivityAt: new Date(lastActivityMs),
      phaseChanges: [],
    },
  } satisfies LeakStory;
};

export const leakStoriesOf = (corpus: StoriesCorpus) => {
  const loaded = HashMap.fromIterable(
    Array.map(corpusStoryUnits(corpus), (unit) => [unit.draft.sourceKey, unit] as const),
  );

  return Array.sort(
    Array.map(corpus.themes, (theme) => leakStoryOf({ corpus, loaded, theme })),
    CANARY_STORIES_FIRST,
  );
};
