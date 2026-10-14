import { CORPUS_SOURCES, CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { evaluateScorer } from "@reintersect/chat-structuring/scorer";
import { buildScript } from "@reintersect/chat-structuring/script";
import { teacherForcedExamples } from "@reintersect/chat-structuring/simulate";
import { Array, Console, Effect, Either, Option, Record, Schema } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import {
  INTERLEAVE_VERSION,
  interleaveCorpus,
  interleaveIssues,
} from "#evals/structuring/assign/interleave";
import { offlineModels } from "#evals/structuring/assign/offline";
import {
  coverageOf,
  interleaveCheck,
  metricParity,
  ruleCheck,
  stateMachineCheck,
} from "#evals/structuring/checks";
import { checkIrcCache, IRC_CACHE_DIRECTORY } from "#evals/structuring/irc/cache";

const RULE_PRECISION_WARNING = 0.8;

export class StructuringValidationError extends Schema.TaggedError<StructuringValidationError>()(
  "StructuringValidationError",
  { failures: Schema.Array(Schema.String) },
) {}

const cell = (value: number) => value.toFixed(3);

export const runStructuringValidate = Effect.gen(function* () {
  const built = Array.map(CORPUS_SOURCES, (source) =>
    Either.mapLeft(buildScript(source), (error) =>
      error._tag === "ChatScriptInvalidError"
        ? Array.map(error.issues, (issue) => `${source.id}: ${issue}`)
        : [`${source.id}: transcript line ${error.line}: ${error.reason}`],
    ),
  );
  const decodeFailures = Array.flatten(Array.getLefts(built));
  const scripts = Array.getRights(built);
  const { similarity, retrieve } = offlineModels(scripts);
  const rows = Array.map(scripts, (script) => {
    const coverage = coverageOf(script);
    const scorer = evaluateScorer({
      examples: teacherForcedExamples({ script, similarity, retrieve }),
    });

    return {
      script,
      coverage,
      scorer,
      rules: ruleCheck(script),
      machine: stateMachineCheck(script),
    };
  });
  const interleaveFailures = interleaveCheck(scripts);
  const interleaved = interleaveCorpus();
  const interleaveCorpusFailures = interleaveIssues();
  const parityFailures = metricParity();
  const irc = yield* checkIrcCache(IRC_CACHE_DIRECTORY);
  const ruleWarnings = Array.flatMap(rows, ({ script, rules }) =>
    Array.filterMap(Record.toEntries(rules), ([rule, { fires, precision }]) =>
      Option.liftPredicate(
        `${script.id} ${rule}: precision ${cell(precision)} over ${fires} fires`,
        () => precision < RULE_PRECISION_WARNING,
      ),
    ),
  );
  const failures = [
    ...decodeFailures,
    ...Array.map(interleaveFailures, (issue) => `interleave: ${issue}`),
    ...Array.map(interleaveCorpusFailures, (issue) => `interleave corpus: ${issue}`),
    ...Array.map(parityFailures, (issue) => `metric parity: ${issue}`),
    ...Array.map(irc.mismatched, (path) => `irc checksum mismatch: ${path}`),
  ];

  yield* Console.log(
    Array.join(
      [
        `structuring validate, corpus ${CORPUS_VERSION}: ${scripts.length}/${CORPUS_SOURCES.length} scripts decode`,
        ...renderColumns([
          [
            "script",
            "msgs",
            "convs",
            "small talk",
            "new topics",
            "tier-1 examples",
            "accepted P",
            "escalation",
            "top-1",
            "rules fired",
            "machine",
          ],
          ...Array.map(rows, ({ script, coverage, scorer, rules, machine }) => [
            script.id,
            String(coverage.messages),
            String(coverage.conversations),
            cell(coverage.smalltalkShare),
            String(coverage.newTopics),
            String(scorer.examples),
            cell(scorer.acceptedPrecision),
            cell(scorer.escalation),
            cell(scorer.top1Accuracy),
            String(Array.reduce(Record.values(rules), 0, (sum, { fires }) => sum + fires)),
            machine.length === 0 ? "ok" : `${machine.length} mismatches`,
          ]),
        ]),
        `interleave determinism: ${interleaveFailures.length === 0 ? "ok" : interleaveFailures.join("; ")}`,
        `interleave corpus ${INTERLEAVE_VERSION}: ${interleaved.length} circles, ${Array.reduce(interleaved, 0, (sum, script) => sum + coverageOf(script).messages)} messages, ${interleaveCorpusFailures.length === 0 ? "valid" : `${interleaveCorpusFailures.length} issues`}`,
        `metric parity with conversation-eval.py: ${parityFailures.length === 0 ? "ok" : parityFailures.join("; ")}`,
        irc.present === 0
          ? "irc cache: not imported (run `pnpm evals structuring irc import`)"
          : `irc cache: ${irc.present}/${irc.expected} files, ${irc.mismatched.length} checksum mismatches`,
        ...Array.map(ruleWarnings, (warning) => `warning: rule ${warning}`),
        ...Array.map(
          Array.flatMap(rows, ({ machine }) => machine),
          (warning) => `warning: status machine ${warning}`,
        ),
        ...Array.map(failures, (failure) => `FAIL ${failure}`),
      ],
      "\n",
    ),
  );

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new StructuringValidationError({ failures });
  }

  return { scripts: scripts.length, warnings: ruleWarnings.length };
});
