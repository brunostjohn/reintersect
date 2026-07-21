import type { Schema } from "effect";
import type {
  ReintersectApiMiddlewareErrorSchema,
  ReintersectApiPrincipalSchema,
} from "./serverSchemas";

export type ReintersectApiPrincipal = Schema.Schema.Type<typeof ReintersectApiPrincipalSchema>;

export type ReintersectApiMiddlewareError = Schema.Schema.Type<
  typeof ReintersectApiMiddlewareErrorSchema
>;
