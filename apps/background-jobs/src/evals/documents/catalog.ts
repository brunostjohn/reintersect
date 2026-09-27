import { FileSystem, HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { writeDocumentsJson } from "#evals/documents/artifact";

const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

const MIN_CONTEXT_TOKENS = 32_000;

const TOKENS_PER_MILLION = 1_000_000;

export const ESTIMATED_INPUT_TOKENS_PER_DOCUMENT = 3600;

export const ESTIMATED_OUTPUT_TOKENS_PER_DOCUMENT = 300;

const OpenRouterModelSchema = Schema.Struct({
  id: Schema.String,
  context_length: Schema.optional(Schema.NullOr(Schema.Number)),
  pricing: Schema.Struct({ prompt: Schema.NumberFromString, completion: Schema.NumberFromString }),
  supported_parameters: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
  architecture: Schema.optional(
    Schema.Struct({
      input_modalities: Schema.optional(Schema.Array(Schema.String)),
      output_modalities: Schema.optional(Schema.Array(Schema.String)),
    }),
  ),
});

const OpenRouterCatalogResponseSchema = Schema.Struct({
  data: Schema.Array(Schema.Unknown),
});

export type OpenRouterModel = typeof OpenRouterModelSchema.Type;

export interface OpenRouterCatalog {
  readonly data: ReadonlyArray<OpenRouterModel>;
  readonly undecodedModels: number;
}

export const decodeOpenRouterCatalog = (response: typeof OpenRouterCatalogResponseSchema.Type) => {
  const data = Array.filterMap(response.data, (entry) =>
    Schema.decodeUnknownOption(OpenRouterModelSchema)(entry),
  );

  return {
    data,
    undecodedModels: response.data.length - data.length,
  } satisfies OpenRouterCatalog;
};

const fetchCatalog = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;

  const response = yield* client
    .get(OPENROUTER_MODELS_URL)
    .pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));

  return yield* Schema.decodeUnknown(OpenRouterCatalogResponseSchema)(yield* response.json);
});

export const loadOpenRouterCatalog = Effect.fn("evals.documents.loadCatalog")(function* (
  cachePath: Option.Option<string>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const cached = yield* Option.match(cachePath, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (path) =>
      fileSystem
        .exists(path)
        .pipe(Effect.map((exists) => (exists ? Option.some(path) : Option.none()))),
  });
  if (Option.isSome(cached)) {
    return decodeOpenRouterCatalog(
      yield* readJsonFixture(cached.value, OpenRouterCatalogResponseSchema),
    );
  }

  const response = yield* fetchCatalog;
  yield* Option.match(cachePath, {
    onNone: () => Effect.void,
    onSome: (path) => writeDocumentsJson(path, response),
  });

  return decodeOpenRouterCatalog(response);
});

export const catalogPrices = (catalog: OpenRouterCatalog) =>
  HashMap.fromIterable(Array.map(catalog.data, (model) => [model.id, model.pricing] as const));

export const perDocumentCostUsd = (
  pricing: OpenRouterModel["pricing"],
  tokens: { readonly input: number; readonly output: number },
) => tokens.input * pricing.prompt + tokens.output * pricing.completion;

const producesText = (model: OpenRouterModel) =>
  pipe(
    Option.fromNullable(model.architecture?.output_modalities),
    Option.match({ onNone: () => true, onSome: Array.contains("text") }),
  );

const supportsStructuredOutput = (model: OpenRouterModel) =>
  pipe(
    Option.fromNullable(model.supported_parameters),
    Option.match({
      onNone: () => true,
      onSome: Array.contains("structured_outputs"),
    }),
  );

const isPaid = (model: OpenRouterModel) =>
  !model.id.endsWith(":free") &&
  model.pricing.prompt >= 0 &&
  model.pricing.completion >= 0 &&
  model.pricing.prompt + model.pricing.completion > 0;

export const documentsSummaryCandidates = (catalog: OpenRouterCatalog) =>
  pipe(
    catalog.data,
    Array.filter(
      (model) =>
        isPaid(model) &&
        producesText(model) &&
        supportsStructuredOutput(model) &&
        (model.context_length ?? 0) >= MIN_CONTEXT_TOKENS,
    ),
    Array.map((model) => ({
      id: model.id,
      contextLength: model.context_length ?? 0,
      promptUsdPerMillion: model.pricing.prompt * TOKENS_PER_MILLION,
      completionUsdPerMillion: model.pricing.completion * TOKENS_PER_MILLION,
      structuredOutputs: Array.contains(model.supported_parameters ?? [], "structured_outputs"),
      estimatedUsdPer1000Documents:
        1000 *
        perDocumentCostUsd(model.pricing, {
          input: ESTIMATED_INPUT_TOKENS_PER_DOCUMENT,
          output: ESTIMATED_OUTPUT_TOKENS_PER_DOCUMENT,
        }),
    })),
    Array.sort(
      Order.mapInput(
        Order.number,
        (candidate: { readonly estimatedUsdPer1000Documents: number }) =>
          candidate.estimatedUsdPer1000Documents,
      ),
    ),
  );
