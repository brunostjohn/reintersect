import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type {
  StoryThemeJudgeCluster,
  ThemeJudgeCluster,
  ThemeJudgeClusterResult,
  ThemeJudgeStory,
  ThemeJudgeUnit,
} from "#stories/themes/judgeSchemas";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Cause, ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { STORY_FRONTIER_MODEL } from "#stories/model/routes";
import { StoryTaskFailedError } from "#stories/task/errors";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { absorbDismissedTitles, judgeThemes } from "#stories/themes/judge";
import { STORY_THEME_PROMPT_VERSION } from "#stories/themes/judgePrompt";
import { ThemeJudgeSplit, ThemeJudgeVerdict } from "#stories/themes/judgeSchemas";
import { proseFeedback } from "#voice/check";

const unit = (id: string, title: string) =>
  ({
    id,
    kind: "conversation",
    title,
    line: `${title}, still open.`,
    startedAt: new Date("2026-09-01T09:00:00.000Z"),
    lastActivityAt: new Date("2026-09-21T09:00:00.000Z"),
    circleName: Option.some("Product"),
    peopleCount: 3,
  }) satisfies ThemeJudgeUnit;

const story = (id: string, title: string, dismissed: boolean) =>
  ({
    id,
    title,
    emoji: Option.some("📌"),
    now: Option.none(),
    phase: "discussing",
    recentSourceTitles: [],
    steers: [],
    dismissed,
  }) satisfies ThemeJudgeStory;

const PRICING: ThemeJudgeCluster = {
  units: [
    unit("conv:pricing-1", "Monthly pricing pilot"),
    unit("conv:pricing-2", "Pilot cohort"),
    unit("call:pricing-3", "Pricing sync"),
    unit("conv:lunch", "Team lunch"),
  ],
  entities: ["Stripe"],
  storyIds: ["story-billing"],
};

const ONBOARDING: ThemeJudgeCluster = {
  units: [
    unit("conv:onboarding-1", "Welcome email copy"),
    unit("conv:onboarding-2", "Activation checklist"),
    unit("agent:onboarding-3", "Drip schedule"),
  ],
  entities: [],
  storyIds: ["story-onboarding", "story-billing"],
};

const OFFICE: ThemeJudgeCluster = {
  units: [unit("conv:office-1", "Lease options"), unit("conv:office-2", "Desk count")],
  entities: [],
  storyIds: ["story-office"],
};

const CLUSTERS: Array.NonEmptyReadonlyArray<ThemeJudgeCluster> = [PRICING, ONBOARDING, OFFICE];

const STORIES = [
  story("story-billing", "Billing cleanup", false),
  story("story-onboarding", "Onboarding emails", false),
  story("story-office", "Office move", true),
];

const REASON = "Same work across several weeks.";

const judged = (cluster: string, verdict: StoryThemeJudgeCluster["verdict"]) => ({
  cluster,
  verdict,
  story: null,
  title: null,
  emoji: null,
  longRunning: 0.8,
  confidence: 0.9,
  outliers: [],
  splitInto: [],
  reason: REASON,
});

const GOOD = {
  clusters: [
    { ...judged("c1", "new_story"), title: "Monthly pricing pilot", emoji: "💸", outliers: ["u4"] },
    { ...judged("c2", "joins_story"), story: "s2", confidence: 0.8 },
    { ...judged("c3", "one_off"), longRunning: 0.2 },
  ],
  mergeHints: [{ keep: "s1", absorb: "s2", confidence: 0.3 }],
};

const withCluster = (handle: string, patch: Partial<StoryThemeJudgeCluster>) => ({
  ...GOOD,
  clusters: Array.map(GOOD.clusters, (entry) =>
    entry.cluster === handle ? { ...entry, ...patch } : entry,
  ),
});

const split = (title: string, units: ReadonlyArray<string>, emoji = "🧩") => ({
  title,
  emoji,
  units,
});

interface RunJudgeOptions {
  readonly reply: (request: OpenRouterRequest, index: number) => Response;
  readonly clusters?: Array.NonEmptyReadonlyArray<ThemeJudgeCluster>;
  readonly privacy?: boolean;
}

const runJudge = ({ reply, clusters = CLUSTERS, privacy = false }: RunJudgeOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(reply);

    const exit = yield* judgeThemes({
      organizationId: "org-1",
      clusters,
      stories: STORIES,
      privacy,
    }).pipe(
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
      Effect.exit,
    );
    const rows = yield* log.rows;

    return { exit, rows, requests: openRouter.requests };
  }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

const answering = (answer: unknown) => () => openRouterAnswer(answer, 0.1);

describe("judgeThemes", () => {
  it.effect("maps an accepted judgement back to real unit and story ids", () =>
    Effect.gen(function* () {
      const { exit, rows, requests } = yield* runJudge({ reply: answering(GOOD) });
      const result = yield* exit;

      expect(result.clusters).toStrictEqual([
        {
          cluster: PRICING,
          verdict: ThemeJudgeVerdict.NewStory({ title: "Monthly pricing pilot", emoji: "💸" }),
          thresholded: true,
          confidence: 0.9,
          longRunning: 0.8,
          outlierIds: ["conv:lunch"],
          splits: [],
          reason: REASON,
        },
        {
          cluster: ONBOARDING,
          verdict: ThemeJudgeVerdict.JoinsStory({ storyId: "story-onboarding" }),
          thresholded: true,
          confidence: 0.8,
          longRunning: 0.8,
          outlierIds: [],
          splits: [],
          reason: REASON,
        },
        {
          cluster: OFFICE,
          verdict: ThemeJudgeVerdict.OneOff(),
          thresholded: true,
          confidence: 0.9,
          longRunning: 0.2,
          outlierIds: [],
          splits: [],
          reason: REASON,
        },
      ]);
      expect(result.mergeHints).toStrictEqual([
        { keepStoryId: "story-billing", absorbStoryId: "story-onboarding", confidence: 0.3 },
      ]);
      expect(result).toMatchObject({
        costUsd: 0.1,
        repaired: false,
        model: STORY_FRONTIER_MODEL,
      });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        model: STORY_FRONTIER_MODEL,
        reasoning: { effort: "low" },
      });
      expect(
        Array.map(rows, ({ task, promptVersion, outcome }) => ({ task, promptVersion, outcome })),
      ).toStrictEqual([
        { task: "theme", promptVersion: STORY_THEME_PROMPT_VERSION, outcome: "accepted" },
      ]);
    }),
  );

  it.effect("maps split units back to their unit keys and keeps each split's own emoji", () =>
    Effect.gen(function* () {
      const { exit } = yield* runJudge({
        reply: answering(
          withCluster("c1", {
            outliers: [],
            splitInto: [
              split("Pilot pricing", ["u1", "u2"], "💸"),
              split("Pricing sync", ["u3", "u4"], " 📞 "),
            ],
          }),
        ),
      });
      const result = yield* exit;

      expect(result.clusters[0]?.splits).toStrictEqual([
        ThemeJudgeSplit.NewTheme({
          title: "Pilot pricing",
          emoji: "💸",
          unitIds: ["conv:pricing-1", "conv:pricing-2"],
        }),
        ThemeJudgeSplit.NewTheme({
          title: "Pricing sync",
          emoji: "📞",
          unitIds: ["call:pricing-3", "conv:lunch"],
        }),
      ]);
    }),
  );

  it.effect("accepts an umbrella cluster split into four areas", () =>
    Effect.gen(function* () {
      const umbrella: ThemeJudgeCluster = {
        units: [
          unit("conv:editor-1", "Editor loses the cursor"),
          unit("conv:editor-2", "Editor paste formatting"),
          unit("conv:mobile-1", "Mobile keyboard covers the composer"),
          unit("conv:mobile-2", "Mobile scroll jumps"),
          unit("conv:sidebar-1", "Sidebar unread counts"),
          unit("conv:sidebar-2", "Sidebar collapse state"),
          unit("conv:search-1", "Search misses titles"),
          unit("conv:search-2", "Search ranking"),
        ],
        entities: [],
        storyIds: [],
      };
      const areas = {
        clusters: [
          {
            ...judged("c1", "new_story"),
            title: "Interface usability",
            emoji: "🧭",
            splitInto: [
              split("Editor usability", ["u1", "u2"], "📝"),
              split("Mobile usability", ["u3", "u4"], "📱"),
              split("Sidebar usability", ["u5", "u6"], "📌"),
              split("Search quality", ["u7", "u8"], "🔎"),
            ],
          },
        ],
        mergeHints: [],
      };

      const { exit, requests } = yield* runJudge({
        reply: answering(areas),
        clusters: [umbrella],
      });
      const result = yield* exit;

      expect(requests).toHaveLength(1);
      expect(result.repaired).toBe(false);
      expect(
        Array.map(result.clusters[0]?.splits ?? [], (area) =>
          ThemeJudgeSplit.$is("NewTheme")(area) ? area.title : area.storyId,
        ),
      ).toStrictEqual([
        "Editor usability",
        "Mobile usability",
        "Sidebar usability",
        "Search quality",
      ]);
    }),
  );

  it.effect("maps a one-off's outliers to the units that are ongoing work", () =>
    Effect.gen(function* () {
      const { exit } = yield* runJudge({
        reply: answering(withCluster("c3", { outliers: ["u9"] })),
      });
      const result = yield* exit;

      expect(result.clusters[2]).toMatchObject({
        verdict: ThemeJudgeVerdict.OneOff(),
        outlierIds: ["conv:office-2"],
      });
    }),
  );

  it.effect.each([
    {
      case: "a story id isn't listed",
      answer: withCluster("c2", { story: "s9" }),
      problem: "c2 names story s9, which isn't one of the listed stories.",
    },
    {
      case: "a joining cluster names no story",
      answer: withCluster("c2", { story: null }),
      problem: "c2 joins a story but story is null. Give the id of the story it joins.",
    },
    {
      case: "a cluster id isn't listed",
      answer: withCluster("c3", { cluster: "c9" }),
      problem: "c9 isn't one of the clusters. Judge only the listed clusters.",
    },
    {
      case: "a cluster is missing",
      answer: { ...GOOD, clusters: GOOD.clusters.slice(0, 2) },
      problem: "c3 is missing. Judge every cluster.",
    },
    {
      case: "a cluster is judged twice",
      answer: { ...GOOD, clusters: [...GOOD.clusters, ...GOOD.clusters.slice(0, 1)] },
      problem: "c1 is judged more than once.",
    },
    {
      case: "an outlier is outside its cluster",
      answer: withCluster("c1", { outliers: ["u5"] }),
      problem: "c1 lists outlier u5, which isn't one of its units.",
    },
    {
      case: "a split unit is outside its cluster",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [split("Pilot pricing", ["u1", "u5"]), split("Pricing sync", ["u3", "u4"])],
      }),
      problem: `c1 split "Pilot pricing" lists u5, which isn't one of its units.`,
    },
    {
      case: "a split has one unit",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [split("Pilot pricing", ["u1"]), split("Pricing sync", ["u3", "u4"])],
      }),
      problem: `c1 split "Pilot pricing" needs at least 2 units.`,
    },
    {
      case: "two splits share a unit",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [split("Pilot pricing", ["u1", "u2"]), split("Pricing sync", ["u2", "u3"])],
      }),
      problem: "c1 puts u2 in more than one split.",
    },
    {
      case: "an outlier sits in a split",
      answer: withCluster("c1", {
        splitInto: [split("Pilot pricing", ["u1", "u2"]), split("Pricing sync", ["u3", "u4"])],
      }),
      problem: "c1 lists u4 as an outlier and in a split.",
    },
    {
      case: "there are more than four splits",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [
          split("Pilot pricing", ["u1", "u2"]),
          split("Pricing sync", ["u3", "u4"]),
          split("Pilot cohort", ["u1", "u3"]),
          split("Team lunch", ["u2", "u4"]),
          split("Pricing page", ["u1", "u4"]),
        ],
      }),
      problem: "c1 splits into more than 4 themes.",
    },
    {
      case: "confidence is above 1",
      answer: withCluster("c1", { confidence: 1.4 }),
      problem: "c1 confidence must be from 0 to 1.",
    },
    {
      case: "longRunning is below 0",
      answer: withCluster("c1", { longRunning: -0.2 }),
      problem: "c1 longRunning must be from 0 to 1.",
    },
    {
      case: "a merge hint confidence is above 1",
      answer: { ...GOOD, mergeHints: [{ keep: "s1", absorb: "s2", confidence: 3 }] },
      problem: "The merge hint for s1 and s2 needs a confidence from 0 to 1.",
    },
    {
      case: "a merge hint story isn't listed",
      answer: { ...GOOD, mergeHints: [{ keep: "s1", absorb: "s7", confidence: 0.5 }] },
      problem: "A merge hint absorbs s7, which isn't one of the listed stories.",
    },
    {
      case: "a merge hint names one story twice",
      answer: { ...GOOD, mergeHints: [{ keep: "s1", absorb: "s1", confidence: 0.5 }] },
      problem: "A merge hint keeps and absorbs the same story s1.",
    },
    {
      case: "the title is longer than five words",
      answer: withCluster("c1", { title: "Monthly pricing pilot for annual plans" }),
      problem: `c1 title "Monthly pricing pilot for annual plans" must have 1 to 5 words.`,
    },
    {
      case: "the title uses a dash",
      answer: withCluster("c1", { title: "Pricing pilot \u2014 March" }),
      problem: `c1 title "Pricing pilot \u2014 March": ${proseFeedback(["dash"])}`,
    },
    {
      case: "the title holds an emoji",
      answer: withCluster("c1", { title: "Pricing pilot 💸" }),
      problem: `c1 title "Pricing pilot 💸": ${proseFeedback(["emojiCap"])}`,
    },
    {
      case: "a split title is longer than five words",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [
          split("Pilot pricing for every annual plan", ["u1", "u2"]),
          split("Pricing sync", ["u3", "u4"]),
        ],
      }),
      problem: `c1 split title "Pilot pricing for every annual plan" must have 1 to 5 words.`,
    },
    {
      case: "a split has more than one emoji",
      answer: withCluster("c1", {
        outliers: [],
        splitInto: [
          split("Pilot pricing", ["u1", "u2"], "💸🚀"),
          split("Pricing sync", ["u3", "u4"]),
        ],
      }),
      problem: `c1 split "Pilot pricing" emoji must be exactly one emoji.`,
    },
    {
      case: "a one-off lists every unit as an outlier",
      answer: withCluster("c3", { outliers: ["u8", "u9"] }),
      problem:
        "c3 is one_off but lists every unit as an outlier. Leave the one_off units out of outliers.",
    },
    {
      case: "a new story has no title",
      answer: withCluster("c1", { title: null }),
      problem: "c1 is a new_story without a title.",
    },
    {
      case: "a new story has no emoji",
      answer: withCluster("c1", { emoji: null }),
      problem: "c1 is a new_story without an emoji.",
    },
    {
      case: "the emoji is more than one emoji",
      answer: withCluster("c1", { emoji: "💸🚀" }),
      problem: "c1 emoji must be exactly one emoji.",
    },
  ])("spends exactly one repair when $case", ({ answer, problem }) =>
    Effect.gen(function* () {
      const { exit, rows, requests } = yield* runJudge({
        reply: (_, index) => openRouterAnswer(index === 0 ? answer : GOOD, 0.1),
      });

      expect(Exit.map(exit, ({ repaired }) => repaired)).toStrictEqual(Exit.succeed(true));
      expect(requests).toHaveLength(2);
      expect(Array.map(rows, ({ outcome }) => outcome)).toStrictEqual(["problems", "accepted"]);
      expect(rows[0]?.problems).toContain(problem);
      expect(JSON.stringify(requests[1]?.messages[3])).toContain(
        JSON.stringify(problem).slice(1, -1),
      );
    }),
  );

  it.effect.each([
    { case: "a new story at both bars", position: 0, patch: { confidence: 0.7, longRunning: 0.6 } },
    { case: "a join at the bar", position: 1, patch: { confidence: 0.6 } },
    { case: "a one-off at any confidence", position: 2, patch: { confidence: 0.1 } },
  ])("acts on $case", ({ position, patch }) =>
    Effect.gen(function* () {
      const handle = `c${position + 1}`;
      const { exit } = yield* runJudge({ reply: answering(withCluster(handle, patch)) });
      const result = yield* exit;

      expect(result.clusters[position]?.thresholded).toBe(true);
    }),
  );

  it.effect.each([
    { case: "a new story under the confidence bar", position: 0, patch: { confidence: 0.69 } },
    { case: "a new story under the long-running bar", position: 0, patch: { longRunning: 0.59 } },
    { case: "a join under the bar", position: 1, patch: { confidence: 0.59 } },
  ])("holds back $case", ({ position, patch }) =>
    Effect.gen(function* () {
      const handle = `c${position + 1}`;
      const { exit } = yield* runJudge({ reply: answering(withCluster(handle, patch)) });
      const result = yield* exit;

      expect(result.clusters[position]?.thresholded).toBe(false);
    }),
  );

  it.effect("sinks a cluster that joins a dismissed story into that story", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({
        reply: answering(withCluster("c3", { verdict: "joins_story", story: "s3" })),
      });
      const result = yield* exit;

      expect(JSON.stringify(requests[0]?.messages)).toContain("do not recreate");
      expect(result.clusters[2]).toMatchObject({
        verdict: ThemeJudgeVerdict.Absorbed({ storyId: "story-office" }),
        thresholded: true,
      });
    }),
  );

  it.effect("never recreates a dismissed story under its own title", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({
        reply: answering(
          withCluster("c3", { verdict: "new_story", title: " office  Move", emoji: "📦" }),
        ),
      });
      const result = yield* exit;

      expect(requests).toHaveLength(1);
      expect(result.clusters[2]?.verdict).toStrictEqual(
        ThemeJudgeVerdict.Absorbed({ storyId: "story-office" }),
      );
      expect(
        Array.filter(result.clusters, ({ verdict }) => ThemeJudgeVerdict.$is("NewStory")(verdict)),
      ).toHaveLength(1);
    }),
  );

  it.effect("sinks a split titled like a dismissed story into that story", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({
        reply: answering(
          withCluster("c1", {
            outliers: [],
            splitInto: [split("Office  move ", ["u1", "u2"]), split("Pricing sync", ["u3", "u4"])],
          }),
        ),
      });
      const result = yield* exit;

      expect(requests).toHaveLength(1);
      expect(result.clusters[0]?.splits).toStrictEqual([
        ThemeJudgeSplit.Absorbed({
          storyId: "story-office",
          unitIds: ["conv:pricing-1", "conv:pricing-2"],
        }),
        ThemeJudgeSplit.NewTheme({
          title: "Pricing sync",
          emoji: "🧩",
          unitIds: ["call:pricing-3", "conv:lunch"],
        }),
      ]);
    }),
  );

  it.effect("keeps a private room's material out of the task log", () =>
    Effect.gen(function* () {
      const { exit, rows } = yield* runJudge({ reply: answering(GOOD), privacy: true });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(Array.map(rows, ({ input, output }) => ({ input, output }))).toStrictEqual([
        { input: Option.none(), output: Option.none() },
      ]);
    }),
  );

  it.effect("refuses more than eight clusters in one call without calling the model", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({
        reply: answering(GOOD),
        clusters: Array.makeBy(9, () => PRICING),
      });

      expect(Option.exists(Exit.causeOption(exit), Cause.isDie)).toBe(true);
      expect(requests).toHaveLength(0);
    }),
  );

  it.effect("fails the task when the repaired judgement still breaks a rule", () =>
    Effect.gen(function* () {
      const { exit, requests } = yield* runJudge({
        reply: answering(withCluster("c2", { story: "s9" })),
      });

      expect(Option.flatMap(Exit.causeOption(exit), Cause.failureOption)).toStrictEqual(
        Option.some(
          new StoryTaskFailedError({
            task: "theme",
            reason: "invalid",
            model: STORY_FRONTIER_MODEL,
            costUsd: 0.2,
          }),
        ),
      );
      expect(requests).toHaveLength(2);
    }),
  );
});

describe("absorbDismissedTitles", () => {
  const DISMISSED = [
    { id: "story-office", title: "Office move" },
    { id: "story-hiring", title: "Hiring loop" },
  ];

  const answer = (patch: Partial<ThemeJudgeClusterResult>) =>
    ({
      cluster: PRICING,
      verdict: ThemeJudgeVerdict.NewStory({ title: "Monthly pricing pilot", emoji: "💸" }),
      thresholded: true,
      confidence: 0.9,
      longRunning: 0.8,
      outlierIds: [],
      splits: [],
      reason: REASON,
      ...patch,
    }) satisfies ThemeJudgeClusterResult;

  it("sinks a new story titled like any dismissed story and re-checks its threshold", () => {
    const result = absorbDismissedTitles(
      answer({
        verdict: ThemeJudgeVerdict.NewStory({ title: " hiring  Loop", emoji: "🧑" }),
        thresholded: false,
        confidence: 0.65,
        longRunning: 0.3,
      }),
      DISMISSED,
    );

    expect(result.verdict).toStrictEqual(ThemeJudgeVerdict.Absorbed({ storyId: "story-hiring" }));
    expect(result.thresholded).toBe(true);
  });

  it("sinks only the split titled like a dismissed story", () => {
    const result = absorbDismissedTitles(
      answer({
        splits: [
          ThemeJudgeSplit.NewTheme({
            title: "Office Move",
            emoji: "📦",
            unitIds: ["conv:pricing-1"],
          }),
          ThemeJudgeSplit.NewTheme({
            title: "Pricing sync",
            emoji: "📞",
            unitIds: ["call:pricing-3"],
          }),
        ],
      }),
      DISMISSED,
    );

    expect(result.splits).toStrictEqual([
      ThemeJudgeSplit.Absorbed({ storyId: "story-office", unitIds: ["conv:pricing-1"] }),
      ThemeJudgeSplit.NewTheme({ title: "Pricing sync", emoji: "📞", unitIds: ["call:pricing-3"] }),
    ]);
    expect(result.verdict).toStrictEqual(
      ThemeJudgeVerdict.NewStory({ title: "Monthly pricing pilot", emoji: "💸" }),
    );
  });

  it("leaves an answer with no dismissed title untouched", () => {
    const untouched = answer({
      verdict: ThemeJudgeVerdict.JoinsStory({ storyId: "story-billing" }),
    });

    expect(absorbDismissedTitles(untouched, DISMISSED)).toStrictEqual(untouched);
    expect(absorbDismissedTitles(answer({}), DISMISSED)).toStrictEqual(answer({}));
  });
});
