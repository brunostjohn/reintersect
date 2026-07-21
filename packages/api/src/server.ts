import type { ReintersectApiPrincipal } from "./types";
import { HttpApiMiddleware, HttpApiSecurity } from "@effect/platform";
import { Context } from "effect";
import { ReintersectApiMiddlewareErrorSchema } from "./serverSchemas";

export class CurrentReintersectApiPrincipal extends Context.Tag(
  "@reintersect/contract/CurrentReintersectApiPrincipal",
)<CurrentReintersectApiPrincipal, ReintersectApiPrincipal>() {}

export class ReintersectApiReadMiddleware extends HttpApiMiddleware.Tag<ReintersectApiReadMiddleware>()(
  "@reintersect/contract/ReintersectApiReadMiddleware",
  {
    failure: ReintersectApiMiddlewareErrorSchema,
    provides: CurrentReintersectApiPrincipal,
    security: { bearer: HttpApiSecurity.bearer },
  },
) {}

export type { ReintersectApiMiddlewareError, ReintersectApiPrincipal } from "./types";
export { ReintersectEmojiCharacters } from "./emojiCharacters.generated";
export {
  ReintersectApiMiddlewareErrorSchema,
  ReintersectApiPrincipalSchema,
} from "./serverSchemas";

export class ReintersectApiWriteMiddleware extends HttpApiMiddleware.Tag<ReintersectApiWriteMiddleware>()(
  "@reintersect/contract/ReintersectApiWriteMiddleware",
  {
    failure: ReintersectApiMiddlewareErrorSchema,
    provides: CurrentReintersectApiPrincipal,
    security: { bearer: HttpApiSecurity.bearer },
  },
) {}
