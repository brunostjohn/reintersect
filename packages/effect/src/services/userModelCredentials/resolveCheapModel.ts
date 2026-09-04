import type { ModelDetails } from "#schema/modelDetails";
import { ModelProvider } from "@reintersect/database";
import { Array, Match, type Option, Order, pipe } from "effect";

const newestHaiku = (models: readonly ModelDetails[]) =>
  pipe(
    models,
    Array.filter((model) => model.id.includes("haiku")),
    Array.sort(
      Order.mapInput(Order.reverse(Order.string), (model: ModelDetails) => model.createdAt ?? ""),
    ),
    Array.head,
  );

const firstMiniOrNano = (models: readonly ModelDetails[]) =>
  Array.findFirst(models, (model) => model.id.includes("mini") || model.id.includes("nano"));

export const resolveCheapModel = (
  provider: ModelProvider,
  models: readonly ModelDetails[],
): Option.Option<ModelDetails> =>
  Match.value(provider).pipe(
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () => newestHaiku(models)),
    Match.when(Match.is(ModelProvider.OpenAICodex), () => firstMiniOrNano(models)),
    Match.exhaustive,
  );
