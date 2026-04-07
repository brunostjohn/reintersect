import { Effect, Layer } from "effect";
import { UnauthorizedError } from "@/errors";
import { PlaywrightMiddleware } from "@/middleware/playwright/definition";

export const PlaywrightMiddlewareLive = Layer.succeed(
  PlaywrightMiddleware,
  !process.env.IN_PLAYWRIGHT
    ? Effect.fail(new UnauthorizedError({ message: "Test API is only available inside E2E tests" }))
    : Effect.void,
);
