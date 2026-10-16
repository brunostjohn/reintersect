import type { AnyApp } from "#app/appTypes";
import type {
  ReintersectAsyncClient,
  ReintersectClientOptions,
  ReintersectReplyContent,
} from "#types";
import type { ReintersectAppAsyncClient } from "./clientTypes";
import type { CallBoundary } from "./core";
import type { RenderPayloadOptions } from "./documents";
import type { ReintersectAppClientOptions } from "./types";
import { FetchHttpClient } from "@effect/platform";
import { Effect, Either, Function, Option, Predicate } from "effect";
import { ReintersectAppConfigurationError } from "#app/errors";
import { createReintersectClient as createApiKeyClient } from "#promiseClient";
import { runEffectResult } from "#result";
import { ReintersectAppTransport } from "./auth";
import { makeAppClient, toPromiseClient } from "./core";
import { renderPayloadWith } from "./documents";
import { resolveAppClientContext } from "./options";

const isApp = (value: unknown): value is AnyApp => Predicate.hasProperty(value, "~spec");

const missingOptions = () =>
  new ReintersectAppConfigurationError({
    message: "Pass a token, or an installId with client credentials.",
    variable: "options",
  });

const createAppClient = (options: ReintersectAppClientOptions) => {
  const boundary: CallBoundary = Option.match(Option.fromNullable(options.fetch), {
    onNone: () => Function.identity,
    onSome: (fetch) => Effect.provideService(FetchHttpClient.Fetch, fetch),
  });
  const resolved = resolveAppClientContext({
    options,
    family: "async",
    http: ReintersectAppTransport,
  });
  const context = Either.getOrThrowWith(
    Effect.runSync(boundary(Effect.either(resolved))),
    Function.identity,
  );

  return toPromiseClient(makeAppClient(context), boundary);
};

/**
 * Creates a Promise-based Reintersect client.
 *
 * Operations return `{ data, error }`. Caller cancellation rejects with an
 * `AbortError`, while modeled API and SDK failures are returned as `error`.
 * Call {@link ReintersectAsyncClient.close | close} when the client is no
 * longer needed.
 *
 * @example
 * ```ts
 * const reintersect = createReintersectClient({ apiKey: process.env.REINTERSECT_API_KEY });
 * const { data, error } = await reintersect.circles.list();
 * ```
 */
export function createReintersectClient(options?: ReintersectClientOptions): ReintersectAsyncClient;
/**
 * Creates a Promise-based client that acts as an installed app. Pass an install `token`, or an
 * `installId` with `clientCredentials` (falling back to `REINTERSECT_APP_CLIENT_ID` and
 * `REINTERSECT_APP_CLIENT_SECRET`). Methods are typed by the app's blocks, references and scopes.
 *
 * @example
 * ```ts
 * const reintersect = createReintersectClient(app, { installId });
 * const { data, error } = await reintersect.blocks.update(GoNoGo, blockId, { state: { status: "shipped" } });
 * ```
 */
export function createReintersectClient<A extends AnyApp>(
  app: A,
  options: ReintersectAppClientOptions,
): ReintersectAppAsyncClient<A>;
export function createReintersectClient(
  first?: AnyApp | ReintersectClientOptions,
  options?: ReintersectAppClientOptions,
): unknown {
  if (!isApp(first)) return createApiKeyClient(first);
  if (options === undefined) throw missingOptions();

  return createAppClient(options);
}

const renderAsync = renderPayloadWith("async");

/**
 * Renders JSX or a structured document into the exact JSON Reintersect accepts, for any HTTP
 * client. Files and images are rejected because nothing uploads them.
 */
export const renderPayload = (content: ReintersectReplyContent, options?: RenderPayloadOptions) =>
  runEffectResult({ effect: renderAsync(content, options) });
