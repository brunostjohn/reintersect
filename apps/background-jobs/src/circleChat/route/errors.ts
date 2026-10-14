import { StructuringTaskSchema } from "@reintersect/chat-structuring/contract";
import { Schema } from "effect";
import { STRUCTURING_PROVIDERS } from "./types.ts";

const ProviderSchema = Schema.Literal(...STRUCTURING_PROVIDERS);

export class ProviderNotConfiguredError extends Schema.TaggedError<ProviderNotConfiguredError>()(
  "ProviderNotConfiguredError",
  { provider: ProviderSchema, task: StructuringTaskSchema },
) {}

export class ProviderUnavailableError extends Schema.TaggedError<ProviderUnavailableError>()(
  "ProviderUnavailableError",
  {
    provider: ProviderSchema,
    task: StructuringTaskSchema,
    reason: Schema.Literal("cold_start", "overloaded"),
  },
) {}

export const RouteUnavailableSchema = Schema.Union(
  ProviderNotConfiguredError,
  ProviderUnavailableError,
);

export type RouteUnavailableError = typeof RouteUnavailableSchema.Type;

export const isRouteUnavailable = Schema.is(RouteUnavailableSchema);
