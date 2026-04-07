import { HttpApiMiddleware } from "@effect/platform";
import { Context } from "effect";
import { UnauthorizedError } from "@/errors";

export class CurrentPlaywrightGuard extends Context.Tag(
  "@reintersect/backend/middleware/playwright/CurrentPlaywrightGuard",
)<CurrentPlaywrightGuard, void>() {}

export class PlaywrightMiddleware extends HttpApiMiddleware.Tag<PlaywrightMiddleware>()(
  "@reintersect/middleware/playwright",
  {
    failure: UnauthorizedError,
    provides: CurrentPlaywrightGuard,
  },
) {}
