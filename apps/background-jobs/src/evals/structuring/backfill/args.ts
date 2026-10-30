import type {
  BackfillRoute,
  BackfillRunOptions,
  SubscriptionBackfillRoute,
} from "#evals/structuring/backfill/types";
import type { AssignRunOptions } from "#evals/structuring/types";
import { ModelProvider } from "@reintersect/database";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Either, Option, Schema } from "effect";
import { STRUCTURE_PLACE_BATCH, STRUCTURE_STREAM_WINDOW } from "#chatImport/structure/constants";
import { SubscriptionEffortSchema } from "#evals/structuring/backfill/types";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";

const BACKFILL_BATCH_MAX = 50;

const STREAM_WINDOW_MAX = 200;

const CONCURRENCY_MAX = 8;

const SUBSCRIPTION_CONCURRENCY = 2;

export const BACKFILL_USAGE = `assign run --pipeline=frontier --backfill-batch=<1..${BACKFILL_BATCH_MAX}, production ${STRUCTURE_PLACE_BATCH}> [--stream-window=<batch..${STREAM_WINDOW_MAX}>, default ${STRUCTURE_STREAM_WINDOW} as in production] [--route=subscription:<provider>:<model>:<effort>|openrouter] [--dry-run] [--allow-paid, OpenRouter only] [--concurrency=<1..${CONCURRENCY_MAX}>] [--corpus=…] [--split=…] [--scripts=<id,id>] [--out=<dir>] [--scorer-dir=<dir>] [--parity] | assign compare --a=<run.json> --b=<run.json>`;

export const DEFAULT_BACKFILL_ROUTE: SubscriptionBackfillRoute = {
  _tag: "Subscription",
  provider: ModelProvider.OpenAICodex,
  model: "gpt-6.1-sol",
  reasoning: "low",
};

export const parseBackfillRoute = (value: string): Either.Either<BackfillRoute, string> => {
  const [kind = "", ...rest] = value.split(":");

  if (kind === "openrouter" && rest.length === 0) return Either.right({ _tag: "OpenRouter" });
  if (kind !== "subscription" || rest.length !== 3) {
    return Either.left(
      `--route takes openrouter or subscription:<provider>:<model>:<effort>, got ${value}`,
    );
  }

  const [provider = "", model = "", reasoning = ""] = rest;

  return Either.all({
    provider: Either.mapLeft(
      Schema.decodeUnknownEither(ModelProviderSchema)(provider),
      () => `unknown subscription provider ${provider}; use AnthropicClaudeCode or OpenAICodex`,
    ),
    reasoning: Either.mapLeft(
      Schema.decodeUnknownEither(SubscriptionEffortSchema)(reasoning),
      () => `unknown reasoning effort ${reasoning}; use low, medium, high or xhigh`,
    ),
  }).pipe(
    Either.flatMap(({ provider: decoded, reasoning: effort }) =>
      model === ""
        ? Either.left("--route=subscription needs a model id")
        : Either.right<BackfillRoute>({
            _tag: "Subscription",
            provider: decoded,
            model,
            reasoning: effort,
          }),
    ),
  );
};

export const BackfillFlagFields = {
  "backfill-batch": Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, BACKFILL_BATCH_MAX)),
    { as: "Option" },
  ),
  "stream-window": Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, STREAM_WINDOW_MAX)),
    { as: "Option" },
  ),
  route: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  "dry-run": Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  concurrency: Schema.optionalWith(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, CONCURRENCY_MAX)),
    { as: "Option" },
  ),
};

export interface BackfillFlags {
  readonly streamWindow: Option.Option<number>;
  readonly route: Option.Option<string>;
  readonly dryRun: boolean;
  readonly concurrency: Option.Option<number>;
}

export const hasBackfillFlags = ({ streamWindow, route, dryRun, concurrency }: BackfillFlags) =>
  Option.isSome(streamWindow) || Option.isSome(route) || dryRun || Option.isSome(concurrency);

export interface BackfillOptionsInput extends BackfillFlags {
  readonly batch: number;
  readonly run: AssignRunOptions;
}

export const backfillOptionsOf = ({
  batch,
  run,
  streamWindow,
  route,
  dryRun,
  concurrency,
}: BackfillOptionsInput): Either.Either<BackfillRunOptions, string> => {
  if (run.pipeline !== "frontier") {
    return Either.left("--backfill-batch replays the frontier pipeline; pass --pipeline=frontier");
  }

  const narrow = Option.filter(streamWindow, (window) => window < batch);

  if (Option.isSome(narrow)) {
    return Either.left(
      `--stream-window=${narrow.value} is smaller than --backfill-batch=${batch}; the stream has to hold a whole batch`,
    );
  }

  return Either.flatMap(
    Option.match(route, {
      onNone: (): Either.Either<BackfillRoute, string> => Either.right(DEFAULT_BACKFILL_ROUTE),
      onSome: parseBackfillRoute,
    }),
    (parsed): Either.Either<BackfillRunOptions, string> => {
      if (parsed._tag === "Subscription" && run.allowPaid) {
        return Either.left(
          "--allow-paid is for --route=openrouter; a subscription run costs no provider money",
        );
      }
      if (dryRun && run.allowPaid) {
        return Either.left("--dry-run makes no model call; drop --allow-paid");
      }

      return Either.right({
        corpus: run.corpus,
        split: run.split,
        batch,
        streamWindow: Option.getOrElse(streamWindow, () => STRUCTURE_STREAM_WINDOW),
        route: parsed,
        dryRun,
        allowPaid: run.allowPaid,
        concurrency: Option.getOrElse(concurrency, () =>
          parsed._tag === "Subscription" ? SUBSCRIPTION_CONCURRENCY : FRONTIER_CONCURRENCY,
        ),
        weights: run.weights,
        out: run.out,
        scorerDirectory: run.scorerDirectory,
        parity: run.parity,
        scripts: run.scripts,
      });
    },
  );
};
