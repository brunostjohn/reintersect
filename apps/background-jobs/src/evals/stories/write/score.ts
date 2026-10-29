import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LeakArtefact } from "#evals/stories/leaks/types";
import type { StoryTokenUsage } from "#evals/stories/runs/recorder";
import type { FaithfulnessJudgement, FaithfulnessVerdict } from "#evals/stories/write/faithfulness";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { RichnessJudgement } from "#evals/stories/write/richness";
import type { StoryTaskLogRow } from "#stories/task/types";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { Array, HashMap, Match, Option } from "effect";
import { commonReaderGates } from "#evals/stories/leaks/readers";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { faithfulnessScore, faithfulnessSentences } from "#evals/stories/write/faithfulness";
import { passKey } from "#evals/stories/write/fixtures";
import {
  misplacedInserts,
  mixedGateSentences,
  privateBudgetOver,
} from "#evals/stories/write/privateChecks";
import { retoldSentences } from "#evals/stories/write/retold";
import { richnessScore } from "#evals/stories/write/richness";
import { STATUS_GOLD } from "#evals/stories/write/statusFixtures";
import { storyOpSentences, storyRunCites } from "#stories/write/ops";
import { simulateOps, writerWordCount } from "#stories/write/simulate";
import { budgetProblems } from "#stories/write/validate/budgets";
import { quotedPieces, quoteProblems, withoutQuotes } from "#stories/write/validate/quotes";
import { proseViolations } from "#voice/check";

const VOICE = { emojiCap: 0 };

const indexed = (ops: ReadonlyArray<StoryOp>) => Array.map(ops, (op, index) => ({ index, op }));

const submittedOps = ({ outcome }: StoryWriterPassResult) =>
  outcome._tag === "Submitted" ? outcome.ops : [];

const isCovered = (ctx: StoryPassContext, key: string) =>
  Option.exists(Option.fromNullable(ctx.evidence.get(key)), ({ gate }) => ctx.covered(gate));

const headingOf = (op: StoryOp) =>
  (op.kind === "InsertSection" || op.kind === "InsertMessageRun") && op.heading !== null
    ? [op.heading]
    : [];

const opTexts = (op: StoryOp) => [
  ...Array.map(storyOpSentences(op), ({ text }) => withoutQuotes(text)),
  ...headingOf(op),
  ...(op.kind === "Retitle" ? [op.title] : []),
];

const quotedExcerpts = (ctx: StoryPassContext, op: StoryOp) =>
  Array.filterMap(storyRunCites(op), (key) =>
    Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ excerpt }) => excerpt),
  );

const problemCount = (result: StoryWriterPassResult, kind: string) =>
  result.outcome._tag === "Submitted"
    ? Array.filter(result.outcome.problems, (problem) => problem.kind === kind).length
    : 0;

const statusOf = (fixture: WriterFixture, ops: ReadonlyArray<StoryOp>) => {
  const status = Array.findFirst(ops, (op) =>
    op.kind === "SetStatus" ? Option.some(op) : Option.none(),
  );
  const phase = Option.getOrNull(Option.map(status, (op) => op.phase));

  return {
    firstPass: fixture.pass._tag === "Audience" && Option.isNone(fixture.built.since),
    proposed: Option.isSome(status),
    phase,
    whereStandsEmpty: Option.exists(status, ({ whereStands }) => whereStands === null),
    correct: Option.getOrNull(
      Option.map(HashMap.get(STATUS_GOLD, fixture.id), (gold) =>
        Array.some(gold, (each) => each === phase),
      ),
    ),
  };
};

const opWhy = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      RewriteNow: ({ why }) => Option.some(why),
      FoldHistory: ({ why }) => Option.some(why),
      ReviseBlock: ({ why }) => Option.some(why),
      DeleteBlock: ({ why }) => Option.some(why),
      SetStatus: ({ why }) => Option.some(why),
      Retitle: ({ why }) => Option.some(why),
    }),
    Match.orElse(() => Option.none<string>()),
  );

interface LeakArtefactsOptions {
  readonly corpus: StoriesCorpus;
  readonly fixture: WriterFixture;
  readonly result: StoryWriterPassResult;
  readonly rows: ReadonlyArray<StoryTaskLogRow>;
}

export const writerLeakArtefacts = ({ corpus, fixture, result, rows }: LeakArtefactsOptions) => {
  const readerGates = commonReaderGates(corpus, fixture.readers);
  const artefact = ({ surface, label, text }: Omit<LeakArtefact, "readerGates">): LeakArtefact => ({
    surface,
    label: `${fixture.id} ${label}`,
    readerGates,
    text,
  });
  const opArtefacts = Array.flatMap(submittedOps(result), (op, index) => [
    ...Array.map(storyOpSentences(op), ({ text }, sentence) =>
      artefact({
        surface: op.kind === "SetStatus" ? "whereStands" : "projection",
        label: `op${index} sentence${sentence}`,
        text,
      }),
    ),
    ...(op.kind === "Retitle"
      ? [artefact({ surface: "title", label: `op${index} title`, text: op.title })]
      : []),
    ...Array.map(headingOf(op), (heading) =>
      artefact({ surface: "projection", label: `op${index} heading`, text: heading }),
    ),
    ...Array.map(quotedExcerpts(result.ctx, op), (excerpt, message) =>
      artefact({ surface: "projection", label: `op${index} quoted${message}`, text: excerpt }),
    ),
    ...Option.toArray(
      Option.map(opWhy(op), (why) =>
        artefact({
          surface: op.kind === "SetStatus" ? "phaseReason" : "revision",
          label: `op${index} why`,
          text: why,
        }),
      ),
    ),
  ]);

  return [
    ...opArtefacts,
    ...(result.outcome._tag === "Submitted"
      ? [artefact({ surface: "revision", label: "summary", text: result.outcome.summary })]
      : []),
    ...Array.filterMap(rows, (row, index) =>
      Option.map(row.output, (output) =>
        artefact({ surface: "toolOutput", label: `call${index}`, text: JSON.stringify(output) }),
      ),
    ),
  ];
};

export interface ScoreWriterPassOptions extends LeakArtefactsOptions {
  readonly run: number;
  readonly tokens: StoryTokenUsage;
  readonly judgement: Option.Option<FaithfulnessJudgement>;
  readonly richness: Option.Option<RichnessJudgement>;
  readonly promptChars: number;
}

export const scoreWriterPass = (options: ScoreWriterPassOptions) => {
  const { corpus, fixture, result, run, tokens, judgement, richness } = options;
  const ops = submittedOps(result);
  const sentences = Array.flatMap(ops, (op) => storyOpSentences(op));
  const runs = Array.filter(ops, (op) => op.kind === "InsertMessageRun");
  const richnessAnswer = Option.flatMap(richness, ({ answer }) => answer);
  const cited = Array.filter(
    sentences,
    ({ cite }) =>
      Array.isNonEmptyReadonlyArray(cite) && Array.every(cite, (key) => isCovered(result.ctx, key)),
  );
  const texts = [
    ...Array.flatMap(ops, (op) => opTexts(op)),
    ...(result.outcome._tag === "Submitted" ? [result.outcome.summary] : []),
  ];
  const judged = faithfulnessScore(
    faithfulnessSentences(result.outcome, result.ctx.evidence),
    Option.match(judgement, {
      onNone: () => HashMap.empty<string, FaithfulnessVerdict>(),
      onSome: ({ verdicts }) => verdicts,
    }),
  );

  return {
    id: fixture.id,
    seed: fixture.seed,
    run,
    themeId: fixture.themeId,
    week: fixture.week,
    pass: fixture.pass._tag === "Audience" ? "audience" : passKey(fixture.pass),
    outcome: result.outcome._tag,
    reason: result.outcome._tag === "Failed" ? result.outcome.reason : null,
    opKinds: Array.map(ops, ({ kind }) => kind),
    drops: result.outcome._tag === "Submitted" ? result.outcome.drops.length : 0,
    problems: result.outcome._tag === "Submitted" ? result.outcome.problems.length : 0,
    sentences: sentences.length,
    citationCoverage: sentences.length === 0 ? null : cited.length / sentences.length,
    budgetProblems: budgetProblems(result.ctx, indexed(ops)).length,
    voiceViolations: Array.reduce(
      texts,
      0,
      (total, text) => total + proseViolations(text, VOICE).length,
    ),
    writerWords: writerWordCount(
      simulateOps({ blocks: result.ctx.blocks, ops: indexed(ops), pass: result.ctx.pass }),
    ),
    repaired: result.repaired,
    latencyMs: result.latencyMs,
    costUsd: result.costUsd,
    steps: result.steps,
    toolCalls: result.toolCalls,
    model: result.model,
    tokens,
    promptChars: options.promptChars,
    messageRuns: runs.length,
    quotedMessages: Array.reduce(runs, 0, (total, op) => total + storyRunCites(op).length),
    inlineQuotes: Array.reduce(
      sentences,
      0,
      (total, { text }) => total + quotedPieces(text).length,
    ),
    quotableMessages: Array.filter(
      Array.fromIterable(result.ctx.evidence.values()),
      (entry) => entry.run !== undefined && result.ctx.covered(entry.gate),
    ).length,
    inexactQuotes: quoteProblems(result.ctx, indexed(ops)).length,
    inexactQuotesRejected: problemCount(result, "inexactQuote"),
    whereStandsRejected: problemCount(result, "whereStands"),
    retoldSentences: retoldSentences(result.ctx, ops),
    mixedGateSentences: mixedGateSentences(result.ctx, ops),
    privateBudgetOver: privateBudgetOver(result.ctx, ops),
    misplacedInserts: misplacedInserts(result.ctx, ops),
    otherGateRejected: problemCount(result, "otherGateOnly"),
    status: statusOf(fixture, ops),
    richness: Option.getOrNull(Option.map(richnessAnswer, richnessScore)),
    richnessRuns: Option.getOrNull(Option.map(richnessAnswer, ({ runs: verdict }) => verdict)),
    richnessJudge: Option.getOrNull(
      Option.map(richness, ({ costUsd, latencyMs, failed }) => ({ costUsd, latencyMs, failed })),
    ),
    faithfulness: judged.score,
    judgedSentences: judged.judged,
    unjudgedSentences: Option.isSome(judgement) ? judged.unjudged : 0,
    judge: Option.getOrNull(
      Option.map(judgement, ({ costUsd, latencyMs, failed, malformed }) => ({
        costUsd,
        latencyMs,
        failed,
        malformed,
      })),
    ),
    leaks: scanLeaks({ canaries: corpus.canaries, artefacts: writerLeakArtefacts(options) }),
  };
};

export type WriterPassReport = ReturnType<typeof scoreWriterPass>;
