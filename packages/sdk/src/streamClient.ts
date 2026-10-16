import type { ReintersectAsyncStream, ReintersectStreamOptions } from "./types";
import { Either } from "effect";
import { runEffectResult } from "./result";
import { makeReintersectStream } from "./streams";

/**
 * Creates a Promise-based client for one app stream URL. No API key is needed: the URL is the
 * credential. Invalid configuration throws immediately.
 *
 * `post` returns `{ data, error }` and makes exactly one request attempt. Files, images, and
 * mentions are rejected locally because a stream cannot upload or resolve them.
 *
 * @example
 * ```ts
 * const stream = createReintersectStream({ url: streamUrl });
 * const { data, error } = await stream.post({ markdown: "Deploy finished.", threadKey: "deploy:web" });
 * ```
 */
export const createReintersectStream = (
  options: ReintersectStreamOptions,
): ReintersectAsyncStream => {
  const stream = Either.getOrThrowWith(makeReintersectStream(options, "async"), (error) => error);
  return {
    post: (input, callOptions) =>
      runEffectResult({ effect: stream.post(input), signal: callOptions?.signal }),
  };
};
