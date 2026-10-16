import { HttpApp, HttpServerResponse } from "@effect/platform";
import { Duration, Effect } from "effect";
import { consumeTokenBudget } from "#public/rateLimit";

export interface TokenIssueBudgetOptions {
  readonly key: string;
  readonly limit: number;
}

const TOKEN_RESPONSE_HEADERS = { "cache-control": "no-store", pragma: "no-cache" } as const;

const TOKEN_BUDGET_WINDOW = Duration.minutes(1);

export const OAUTH_CODE_EXCHANGES_PER_CLIENT = 60;

export const INSTALL_TOKENS_PER_CLIENT = 600;

export const DEPLOY_TOKENS_PER_REPOSITORY = 30;

export const preventTokenCaching = HttpApp.appendPreResponseHandler((_request, response) =>
  Effect.succeed(HttpServerResponse.setHeaders(response, TOKEN_RESPONSE_HEADERS)),
);

export const consumeTokenIssueBudget = ({ key, limit }: TokenIssueBudgetOptions) =>
  consumeTokenBudget({
    key: `apps:tokens:${key}`,
    limit,
    window: TOKEN_BUDGET_WINDOW,
    message: "Too many token requests. Try again in a minute.",
    unavailableMessage: "Token issuing is temporarily unavailable.",
  });
