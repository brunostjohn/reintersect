import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { SettledRow, SettledVerdict } from "#evals/structuring/settled/score";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { actOver, agreedCandidates } from "@reintersect/chat-structuring/status";
import { Array, Config, Console, Effect, Option, String } from "effect";
import { readDecisionEvalFixtures } from "#evals/decisions/extraction/fixtureBundles";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { BLIND_VERSION, blindSettledExamples } from "#evals/structuring/settled/blind/index";
import {
  corpusSettledExamples,
  decisionSettledExamples,
} from "#evals/structuring/settled/examples";
import { HELDOUT_VERSION, heldoutSettledExamples } from "#evals/structuring/settled/heldout/index";
import { renderSettledScore, scoreSettled } from "#evals/structuring/settled/score";

export const DECISION_FIXTURES_DIRECTORY = "src/evals/decisions/fixtures/extraction";

const MISSES_SHOWN = 20;

const SETTLED_SOURCES = Config.option(Config.string("STRUCTURING_EVAL_SETTLED_SOURCES"));

export const loadSettledExamples = Effect.gen(function* () {
  const fixtures = yield* readDecisionEvalFixtures(DECISION_FIXTURES_DIRECTORY);
  const sources = yield* SETTLED_SOURCES.pipe(
    Effect.map(Option.map((value) => Array.map(String.split(value, ","), String.trim))),
  );

  return Array.filter(
    [
      ...decisionSettledExamples(fixtures),
      ...corpusSettledExamples(),
      ...heldoutSettledExamples(),
      ...blindSettledExamples(),
    ],
    ({ source }) =>
      Option.match(sources, { onNone: () => true, onSome: (only) => Array.contains(only, source) }),
  );
});

export const rulesVerdict = (messages: ReadonlyArray<ChatMessage>): SettledVerdict => {
  const undisputed = Array.filter(agreedCandidates(actOver(messages)), ({ disputed }) => !disputed);

  return {
    agreed: Array.isNonEmptyReadonlyArray(undisputed),
    evidenceMessageIds: Option.getOrElse(
      Option.map(Array.last(undisputed), ({ evidenceMessageIds }) => evidenceMessageIds),
      () => [],
    ),
  };
};

export const settledRowOf = (example: SettledExample, verdict: SettledVerdict): SettledRow => ({
  example: {
    id: example.id,
    source: example.source,
    kind: example.kind,
    expected: example.expected,
    expectedEvidence: example.expectedEvidence,
  },
  verdict,
});

export interface ReportSettledOptions {
  readonly options: CardTaskRunOptions;
  readonly system: string;
  readonly rows: ReadonlyArray<SettledRow>;
  readonly identity: Readonly<Record<string, unknown>>;
}

export const reportSettled = Effect.fn("evals.structuring.settled.report")(function* ({
  options,
  system,
  rows,
  identity,
}: ReportSettledOptions) {
  const score = scoreSettled(rows);
  const misses = Array.filter(rows, ({ example, verdict }) => example.expected !== verdict.agreed);
  const name = yield* timestampedName(`settled-${system}`);
  const directory = Option.getOrElse(options.out, () => `${suiteDirectory("settled")}/${name}`);
  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-settled-run",
      identity: {
        system,
        corpus: CORPUS_VERSION,
        decisionFixtures: DECISION_FIXTURES_DIRECTORY,
        heldout: HELDOUT_VERSION,
        blind: BLIND_VERSION,
        rules: RULES_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        ...identity,
      },
      score,
      rows,
    },
  });

  yield* Console.log(
    Array.join(
      [
        renderSettledScore(`structuring settled run (${system})`, score),
        `misses (${misses.length}, first ${Math.min(MISSES_SHOWN, misses.length)}):`,
        ...Array.map(
          Array.take(misses, MISSES_SHOWN),
          ({ example, verdict }) =>
            `  ${example.id} (${example.kind}): expected ${example.expected ? "agreed" : "not agreed"}, got ${verdict.agreed ? "agreed" : "not agreed"}`,
        ),
        `artifact ${artifact}`,
      ],
      "\n",
    ),
  );

  return score;
});

export const runSettledRules = Effect.fn("evals.structuring.settled.rules")(function* (
  options: CardTaskRunOptions,
) {
  const examples = yield* loadSettledExamples;

  return yield* reportSettled({
    options,
    system: "rules",
    rows: Array.map(examples, (example) => settledRowOf(example, rulesVerdict(example.messages))),
    identity: {},
  });
});
