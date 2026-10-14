import type { ImportedCircleKind } from "@reintersect/chat-import/channelKind";
import type { ChannelKindModel } from "#chatImport/channelKind/propose";
import type { CorpusChannel } from "#evals/chatImport/channelKind/corpus";
import type {
  ChannelKindArtifact,
  ChannelKindRun,
  ChannelKindRunFlags,
  ChannelResult,
} from "#evals/chatImport/channelKind/types";
import { FileSystem, Path } from "@effect/platform";
import {
  CHANNEL_KIND_PROMPT_VERSION,
  resolveChannelKind,
} from "@reintersect/chat-import/channelKind";
import { Array, Clock, Console, DateTime, Effect, HashMap, Option, Record, Schema } from "effect";
import { askChannelKinds } from "#chatImport/channelKind/propose";
import { chatImportGroupingConfig } from "#chatImport/grouping/config";
import {
  CHANNEL_KIND_CORPUS_VERSION,
  corpusChannels,
  corpusProblems,
  questionFor,
} from "#evals/chatImport/channelKind/corpus";
import {
  bySource,
  gated,
  pooled,
  ruleGateFailures,
  runGateFailures,
  scoreChannels,
  totalCostUsd,
  unanswered,
} from "#evals/chatImport/channelKind/metrics";
import { makeEvalProgress } from "#evals/progress";

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/chat-import-channel-kind";

export class ChannelKindGateFailedError extends Schema.TaggedError<ChannelKindGateFailedError>()(
  "ChannelKindGateFailedError",
  { message: Schema.String },
) {}

const resultOf =
  (answers: HashMap.HashMap<string, ImportedCircleKind>) =>
  ({ id, fixture, verdict }: CorpusChannel): ChannelResult => {
    const answer = HashMap.get(answers, id);
    const decision = resolveChannelKind(verdict, answer);

    return {
      id,
      expected: fixture.expected,
      hard: fixture.hard,
      asked: verdict._tag === "Undecided",
      answered: verdict._tag === "Undecided" && Option.isSome(answer),
      kind: decision.kind,
      source: decision.source,
    };
  };

const summaryOf = (channels: ReadonlyArray<ChannelResult>) => ({
  all: scoreChannels(channels),
  gated: scoreChannels(gated(channels)),
  hard: scoreChannels(Array.filter(channels, ({ hard }) => hard)),
  asked: scoreChannels(Array.filter(channels, ({ asked }) => asked)),
  bySource: bySource(channels),
});

export const validateChannelKindCorpus = Effect.gen(function* () {
  const corpus = corpusChannels();
  const channels = Array.map(corpus, resultOf(HashMap.empty()));
  const failures = [...corpusProblems(corpus), ...ruleGateFailures(channels)];

  yield* Console.log(
    JSON.stringify(
      {
        corpusVersion: CHANNEL_KIND_CORPUS_VERSION,
        promptVersion: CHANNEL_KIND_PROMPT_VERSION,
        modelCalls: 0,
        channels: corpus.length,
        asksTheModel: Array.map(
          Array.filter(channels, ({ asked }) => asked),
          ({ id }) => id,
        ),
        withoutTheModel: summaryOf(channels),
        failures,
      },
      null,
      2,
    ),
  );

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new ChannelKindGateFailedError({
      message: `The channel kind corpus failed ${failures.length} checks:\n${Array.join(failures, "\n")}`,
    });
  }
});

interface AskRunOptions {
  readonly run: number;
  readonly corpus: ReadonlyArray<CorpusChannel>;
  readonly model: ChannelKindModel;
}

const askRun = Effect.fn("evals.chatImport.channelKind.askRun")(function* ({
  run,
  corpus,
  model,
}: AskRunOptions) {
  const undecided = Array.filter(corpus, ({ verdict }) => verdict._tag === "Undecided");
  const asked = yield* Effect.forEach(
    Record.values(Array.groupBy(undecided, ({ workspace }) => workspace.id)),
    (group) =>
      askChannelKinds({
        ...model,
        providerLabel: Array.headNonEmpty(group).workspace.providerLabel,
        questions: Array.map(group, questionFor),
      }),
  );
  const answers = Array.reduce(
    asked,
    HashMap.empty<string, ImportedCircleKind>(),
    (all, { answers: batch }) => HashMap.union(all, batch),
  );
  const costs = Array.getSomes(Array.map(asked, ({ costUsd }) => costUsd));

  return {
    run,
    costUsd: Array.isNonEmptyReadonlyArray(costs)
      ? Array.reduce(costs, 0, (total, cost) => total + cost)
      : null,
    channels: Array.map(corpus, resultOf(answers)),
  } satisfies ChannelKindRun;
});

const renderRun = (artifact: ChannelKindArtifact) => {
  const channels = pooled(artifact.results);
  const wrong = Array.filter(channels, ({ kind, expected }) => kind !== expected);

  return JSON.stringify(
    {
      identity: artifact.identity,
      integrity: {
        runs: artifact.results.length,
        channelAnswers: channels.length,
        asked: Array.filter(channels, ({ asked }) => asked).length,
        unanswered: unanswered(artifact.results),
        costUsd: totalCostUsd(artifact.results),
      },
      scores: summaryOf(channels),
      wrong: Array.map(wrong, ({ id, expected, kind, source, hard }) => ({
        id,
        expected,
        kind,
        source,
        hard,
      })),
    },
    null,
    2,
  );
};

export const runChannelKindEval = Effect.fn("evals.chatImport.channelKind.run")(function* (
  flags: ChannelKindRunFlags,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const config = yield* Effect.orDie(chatImportGroupingConfig);
  const corpus = corpusChannels();
  const problems = corpusProblems(corpus);

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new ChannelKindGateFailedError({
      message: `The channel kind corpus is not valid:\n${Array.join(problems, "\n")}`,
    });
  }

  const model: ChannelKindModel = {
    model: flags.model ?? config.escalationModel,
    providerOrder: Option.getOrUndefined(config.escalationProviderOrder),
    allowFallbacks: config.allowProviderFallbacks,
    reasoningEffort: config.escalationReasoningEffort,
  };
  const startedAtMs = yield* Clock.currentTimeMillis;
  const progress = yield* makeEvalProgress("channel kind", flags.runs);
  const results = yield* Effect.forEach(Array.range(1, flags.runs), (run) =>
    askRun({ run, corpus, model }).pipe(Effect.tap(() => progress.step(`run ${run}`))),
  );
  const createdAt = yield* DateTime.now;
  const artifact: ChannelKindArtifact = {
    mode: "chat-import-channel-kind-run",
    createdAt: DateTime.formatIso(createdAt),
    identity: {
      corpusVersion: CHANNEL_KIND_CORPUS_VERSION,
      promptVersion: CHANNEL_KIND_PROMPT_VERSION,
      model: model.model,
      reasoning: config.escalationReasoningEffort,
      runs: flags.runs,
      channels: corpus.length,
    },
    results,
  };
  const artifactPath =
    flags.out ?? path.join(DEFAULT_ARTIFACT_DIRECTORY, `run-${startedAtMs}.json`);

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(`${renderRun(artifact)}\n\nartifact ${artifactPath}`);

  const failures = runGateFailures(results);

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new ChannelKindGateFailedError({
      message: `The channel kind run failed ${failures.length} gates:\n${Array.join(failures, "\n")}`,
    });
  }

  return artifactPath;
});
