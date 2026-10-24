import type { ReasoningEffort } from "#ai";
import { Array, Console, Effect, HashMap, Option, pipe, Record, Schema } from "effect";
import { PROMISE_JEV_DEFAULT_MODEL, promiseJevModel } from "#dmExtras/promises/jevQuestions";
import { JEV_USD_PER_INPUT_TOKEN } from "#evals/chatImport/memberMatching/score";
import { catalogPrices, loadOpenRouterCatalog } from "#evals/documents/catalog";

export const CHARS_PER_TOKEN = 4;

export const REASONING_TOKENS: Readonly<Record<ReasoningEffort, number>> = {
  none: 0,
  minimal: 128,
  low: 512,
  medium: 2048,
  high: 6144,
  xhigh: 12_288,
};

export interface PlannedCall {
  readonly label: string;
  readonly model: string;
  readonly reasoning: ReasoningEffort;
  readonly prompt: string;
  readonly outputTokens: number;
}

export class PaidRunRefusedError extends Schema.TaggedError<PaidRunRefusedError>()(
  "PaidRunRefusedError",
  { message: Schema.String },
) {}

const tokensOf = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

export const estimateCalls = (
  calls: ReadonlyArray<PlannedCall>,
  prices: HashMap.HashMap<string, { readonly prompt: number; readonly completion: number }>,
) =>
  pipe(
    Array.groupBy(calls, ({ label, model }) => `${label}\u0000${model}`),
    Record.values,
    Array.filterMap((group) =>
      Option.map(Array.head(group), (first) => {
        const input = Array.reduce(group, 0, (sum, { prompt }) => sum + tokensOf(prompt));
        const output = Array.reduce(
          group,
          0,
          (sum, call) => sum + call.outputTokens + REASONING_TOKENS[call.reasoning],
        );
        const usd = Option.map(
          HashMap.get(prices, first.model),
          (price) => input * price.prompt + output * price.completion,
        );

        return { label: first.label, model: first.model, calls: group.length, input, output, usd };
      }),
    ),
  );

export type CallEstimate = ReturnType<typeof estimateCalls>[number];

const CENT = 0.01;

const dollars = (value: number) => `$${value.toFixed(value > 0 && value < CENT ? 4 : 2)}`;

const usdText = (usd: Option.Option<number>) =>
  Option.match(usd, { onNone: () => "price unknown", onSome: dollars });

export const renderEstimate = (estimates: ReadonlyArray<CallEstimate>) => {
  const known = Array.getSomes(Array.map(estimates, ({ usd }) => usd));
  const unknown = Array.some(estimates, ({ usd }) => Option.isNone(usd));

  return [
    "estimate (prompt characters / 4 for input; expected output plus reasoning allowance):",
    ...Array.map(
      estimates,
      ({ label, model, calls, input, output, usd }) =>
        `  ${label}: ${calls} calls to ${model}, about ${input} input and ${output} output tokens, ${usdText(usd)}`,
    ),
    `  total: about ${dollars(Array.reduce(known, 0, (sum, value) => sum + value))}${unknown ? " plus calls with no catalogue price" : ""}`,
  ];
};

const withoutPrices = (reason: string) =>
  Console.error(
    `OpenRouter price catalogue unavailable (${reason}); estimating without prices`,
  ).pipe(
    Effect.as(HashMap.empty<string, { readonly prompt: number; readonly completion: number }>()),
  );

export const openRouterPrices = loadOpenRouterCatalog(Option.none()).pipe(
  Effect.map(catalogPrices),
  Effect.catchTags({
    RequestError: (error) => withoutPrices(error.message),
    ResponseError: (error) => withoutPrices(error.message),
    ParseError: (error) => withoutPrices(error.message),
  }),
);

export interface PaidGateOptions {
  readonly calls: ReadonlyArray<PlannedCall>;
  readonly allowPaid: boolean;
}

const JEV_PRICE = { prompt: JEV_USD_PER_INPUT_TOKEN, completion: 0 };

const configuredJevPrices = Effect.map(promiseJevModel, (configured) =>
  HashMap.fromIterable(
    Array.map(
      Array.dedupe([PROMISE_JEV_DEFAULT_MODEL, configured]),
      (model) => [model, JEV_PRICE] as const,
    ),
  ),
);

export const gatePaidRun = Effect.fn("evals.structuring.frontier.gate")(function* ({
  calls,
  allowPaid,
}: PaidGateOptions) {
  const prices = yield* openRouterPrices;
  const jevPrices = yield* configuredJevPrices;

  const lines = renderEstimate(estimateCalls(calls, HashMap.union(prices, jevPrices)));

  yield* Console.log(Array.join(lines, "\n"));

  if (!allowPaid) {
    return yield* new PaidRunRefusedError({
      message:
        "Model mode makes paid calls. Re-run with --allow-paid once the estimate above is approved.",
    });
  }
});
