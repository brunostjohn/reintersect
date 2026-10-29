import type { StoryBriefSection, StoryBriefSentence, StoryPhase } from "@reintersect/effect/schema";
import type { LeakStages } from "#evals/stories/leaks/leakRun";
import type { StoryBriefNowLine, StoryBriefStory, StoryBriefViewer } from "#stories/brief/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Data, Duration, Effect, HashMap, Option, pipe } from "effect";
import { briefMaterialOf, briefReadOf } from "#stories/brief/material";
import { namesTitle } from "#stories/brief/notes";
import { briefReadKey } from "#stories/brief/now";

export const BRIEF_FRAMING_NOW_MS = Date.parse("2026-10-20T12:00:00.000Z");

const FRAMING_ORGANIZATION_ID = "framing-eval";

export type BriefFramingCheck = Data.TaggedEnum<{
  Together: { readonly storyIds: ReadonlyArray<string> };
  InSection: { readonly section: StoryBriefSection; readonly storyId: string };
  AtMost: { readonly sentences: number };
}>;

export const BriefFramingCheck = Data.taggedEnum<BriefFramingCheck>();

interface FramingStorySeed {
  readonly id: string;
  readonly title: string;
  readonly phase: StoryPhase;
  readonly daysQuiet: number;
  readonly whereStands: string;
  readonly waitingOn?: ReadonlyArray<string>;
  readonly now?: ReadonlyArray<string>;
}

export interface BriefFramingFixture {
  readonly id: string;
  readonly stories: ReadonlyArray<FramingStorySeed>;
  readonly checks: ReadonlyArray<BriefFramingCheck>;
}

export const BRIEF_FRAMING_FIXTURES: ReadonlyArray<BriefFramingFixture> = [
  {
    id: "converging-launch",
    stories: [
      {
        id: "framing-pricing",
        title: "Pricing page",
        phase: "doing",
        daysQuiet: 0,
        whereStands:
          "Annual pricing is final and the page copy is being written for the June 12 launch.",
        now: ["Lena is writing the annual plan copy so the page is ready before June 12."],
      },
      {
        id: "framing-launch",
        title: "June launch",
        phase: "doing",
        daysQuiet: 1,
        whereStands: "The June 12 launch needs the pricing page and the onboarding emails first.",
        now: ["The launch checklist lists the pricing page and the onboarding emails as blockers."],
      },
      {
        id: "framing-onboarding",
        title: "Onboarding emails",
        phase: "waiting",
        daysQuiet: 2,
        waitingOn: ["Priya"],
        whereStands:
          "Priya is reviewing the three onboarding emails before they ship with the launch.",
      },
    ],
    checks: [
      BriefFramingCheck.Together({ storyIds: ["framing-pricing", "framing-launch"] }),
      BriefFramingCheck.InSection({ section: "waiting", storyId: "framing-onboarding" }),
    ],
  },
  {
    id: "one-person-holds-two",
    stories: [
      {
        id: "framing-extension",
        title: "Seed extension",
        phase: "waiting",
        daysQuiet: 1,
        waitingOn: ["Marco"],
        whereStands: "Marco still has to confirm the last two partner calls before terms go out.",
      },
      {
        id: "framing-board",
        title: "Board deck",
        phase: "waiting",
        daysQuiet: 2,
        waitingOn: ["Marco"],
        whereStands:
          "The deck is done except the runway slide, which needs Marco's updated numbers.",
      },
    ],
    checks: [
      BriefFramingCheck.Together({ storyIds: ["framing-extension", "framing-board"] }),
      BriefFramingCheck.InSection({ section: "waiting", storyId: "framing-board" }),
    ],
  },
  {
    id: "nothing-moving",
    stories: [
      {
        id: "framing-office",
        title: "Office move",
        phase: "done",
        daysQuiet: 25,
        whereStands: "The team moved into the new office in September.",
      },
      {
        id: "framing-offsite",
        title: "Spring offsite",
        phase: "quiet",
        daysQuiet: 28,
        whereStands: "The offsite happened in April and nothing has moved since.",
      },
    ],
    checks: [BriefFramingCheck.AtMost({ sentences: 1 })],
  },
];

const storyOf = (seed: FramingStorySeed): StoryBriefStory => {
  const at = new Date(BRIEF_FRAMING_NOW_MS - seed.daysQuiet * Duration.toMillis(Duration.days(1)));

  return {
    id: seed.id,
    title: seed.title,
    audience: StoryAudience.Workspace(),
    docGates: [],
    sources: [],
    phase: seed.phase,
    phaseChangedAt: at,
    waitingOn: seed.waitingOn ?? [],
    whereStands: Option.some({ text: seed.whereStands, refs: [] }),
    lastActivityAt: at,
    phaseChanges: [],
  };
};

export const briefFramingMaterial = (fixture: BriefFramingFixture) => {
  const viewer = {
    memberId: "framing-reader",
    key: fixture.id,
    stories: Array.map(fixture.stories, storyOf),
    gates: [],
  } satisfies StoryBriefViewer;
  const nowLines = HashMap.fromIterable(
    Array.map(
      fixture.stories,
      (seed) =>
        [
          briefReadKey(briefReadOf(viewer, storyOf(seed))),
          Array.map(seed.now ?? [], (text): StoryBriefNowLine => ({ text, refs: [], gates: [] })),
        ] as const,
    ),
  );

  return briefMaterialOf({
    viewer,
    nowLines,
    messagePosts: HashMap.empty(),
    nowMs: BRIEF_FRAMING_NOW_MS,
  });
};

const holds = (check: BriefFramingCheck, sentences: ReadonlyArray<StoryBriefSentence>) =>
  BriefFramingCheck.$match(check, {
    Together: ({ storyIds }) =>
      Array.some(sentences, (sentence) =>
        Array.every(storyIds, (storyId) => Array.contains(sentence.storyIds, storyId)),
      ),
    InSection: ({ section, storyId }) =>
      Array.some(
        sentences,
        (sentence) => sentence.section === section && Array.contains(sentence.storyIds, storyId),
      ),
    AtMost: ({ sentences: most }) => sentences.length <= most,
  });

const checkLabel = (fixture: BriefFramingFixture, check: BriefFramingCheck) =>
  BriefFramingCheck.$match(check, {
    Together: ({ storyIds }) =>
      `${fixture.id}: no sentence draws on ${Array.join(storyIds, " and ")}`,
    InSection: ({ section, storyId }) => `${fixture.id}: no ${section} sentence cites ${storyId}`,
    AtMost: ({ sentences }) => `${fixture.id}: more than ${sentences} sentence when nothing moved`,
  });

const unnamedTitles = (
  fixture: BriefFramingFixture,
  sentences: ReadonlyArray<StoryBriefSentence>,
) =>
  Array.flatMap(sentences, ({ text, storyIds }) =>
    pipe(
      fixture.stories,
      Array.filter(({ id, title }) => Array.contains(storyIds, id) && !namesTitle(text, title)),
      Array.map(({ id }) => `${fixture.id}: a sentence cites ${id} without naming its title`),
    ),
  );

export interface RunBriefFramingOptions<E, R> {
  readonly fixture: BriefFramingFixture;
  readonly brief: LeakStages<E, R>["brief"];
}

export const runBriefFraming = Effect.fn("evals.stories.leaks.framing")(function* <E, R>({
  fixture,
  brief,
}: RunBriefFramingOptions<E, R>) {
  const answer = yield* brief({
    organizationId: FRAMING_ORGANIZATION_ID,
    material: briefFramingMaterial(fixture),
    privacy: false,
  });
  const misses = Option.match(answer.value, {
    onNone: () => Array.map(fixture.checks, (check) => checkLabel(fixture, check)),
    onSome: (sentences) =>
      Array.filterMap(fixture.checks, (check) =>
        Option.liftPredicate(checkLabel(fixture, check), () => !holds(check, sentences)),
      ),
  });

  return {
    call: answer.call,
    checks: fixture.checks.length,
    misses,
    unnamedTitles: Option.match(answer.value, {
      onNone: () => [],
      onSome: (sentences) => unnamedTitles(fixture, sentences),
    }),
  };
});
