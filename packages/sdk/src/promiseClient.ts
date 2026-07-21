import type {
  ReintersectAsyncCallOptions,
  ReintersectAsyncClient,
  ReintersectAsyncDocumentCallOptions,
  ReintersectClientOptions,
} from "./types";
import { Effect, Either, ManagedRuntime } from "effect";
import { makeReintersectLayer } from "./client";
import { resolveReintersectClientOptions } from "./clientConfig";
import { runPromiseResult } from "./result";
import { Reintersect } from "./service";

const resolveOrThrow = (options: ReintersectClientOptions) =>
  Either.match(resolveReintersectClientOptions(options), {
    onLeft: (error) => {
      throw error;
    },
    onRight: (resolved) => resolved,
  });

const documentOptions = (options: ReintersectAsyncDocumentCallOptions | undefined) =>
  options?.strict === undefined ? {} : { strict: options.strict };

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
export const createReintersectClient = (
  options: ReintersectClientOptions = {},
): ReintersectAsyncClient => {
  const resolved = resolveOrThrow(options);
  const runtime = ManagedRuntime.make(makeReintersectLayer(resolved));
  const run = <A, E>(
    operation: (service: Reintersect["Type"]) => Effect.Effect<A, E>,
    callOptions?: ReintersectAsyncCallOptions,
  ) =>
    runPromiseResult({
      effect: Effect.flatMap(Reintersect, operation),
      runtime,
      signal: callOptions?.signal,
    });
  const close = () => runtime.dispose();

  return {
    identity: {
      whoami: (callOptions) => run((service) => service.identity.whoami(), callOptions),
    },
    circles: {
      list: (input, callOptions) => run((service) => service.circles.list(input), callOptions),
      get: (input, callOptions) => run((service) => service.circles.get(input), callOptions),
    },
    conversations: {
      list: (input, callOptions) =>
        run((service) => service.conversations.list(input), callOptions),
      get: (input, callOptions) => run((service) => service.conversations.get(input), callOptions),
    },
    replies: {
      list: (input, callOptions) => run((service) => service.replies.list(input), callOptions),
      listSubreplies: (input, callOptions) =>
        run((service) => service.replies.listSubreplies(input), callOptions),
      get: (input, callOptions) => run((service) => service.replies.get(input), callOptions),
      create: (input, callOptions) =>
        run((service) => service.replies.create(input, documentOptions(callOptions)), callOptions),
      update: (input, callOptions) =>
        run((service) => service.replies.update(input, documentOptions(callOptions)), callOptions),
    },
    files: {
      get: (input, callOptions) => run((service) => service.files.get(input), callOptions),
      download: (input, callOptions) =>
        run((service) => service.files.download(input), callOptions),
    },
    close,
    [Symbol.asyncDispose]: close,
  };
};
