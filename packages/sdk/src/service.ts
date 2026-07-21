import type { ReintersectService } from "./types";
import { Context } from "effect";

/**
 * Effect service for authenticated Reintersect operations.
 *
 * @example
 * ```ts
 * const program = Effect.gen(function* () {
 *   const reintersect = yield* Reintersect;
 *
 *   return yield* reintersect.circles.list();
 * });
 * ```
 */
export class Reintersect extends Context.Tag("@reintersect/sdk/Reintersect")<
  Reintersect,
  ReintersectService
>() {}

export type { ReintersectService } from "./types";
