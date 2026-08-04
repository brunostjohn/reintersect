import { ModelProvider } from "@reintersect/database/browser";
import { Schema } from "effect";

export const ModelProviderSchema = Schema.Union(
  ...Object.values(ModelProvider).map((v) => Schema.Literal(v)),
);
