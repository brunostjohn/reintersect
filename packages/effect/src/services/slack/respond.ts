import type { SlackRespondOptions } from "./types";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Option } from "effect";
import {
  SlackApiError,
  type SlackApiErrorCause,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRequestCause,
} from "#errors/slack";
import { parseUrl } from "./calls";

const isSlackResponseHost = (url: URL) =>
  url.protocol === "https:" && url.hostname === "hooks.slack.com";

const respondFailure = (cause: SlackApiErrorCause) =>
  new SlackApiError({ operation: "responseUrl", cause });

export const makeResponder = Effect.fn("slack.makeResponder")(function* (
  fakeSlackOrigin: Option.Option<string>,
) {
  const httpClient = yield* HttpClient.HttpClient;

  const allowed = (url: string) =>
    parseUrl(url).pipe(
      Option.exists(
        (parsed) => isSlackResponseHost(parsed) || Option.contains(fakeSlackOrigin, parsed.origin),
      ),
    );

  return Effect.fn("slack.respond")(function* ({ responseUrl, message }: SlackRespondOptions) {
    if (!allowed(responseUrl)) {
      return yield* respondFailure(new SlackPlatformCause({ code: "forbidden" }));
    }

    const request = HttpClientRequest.post(responseUrl).pipe(
      HttpClientRequest.bodyUnsafeJson({
        response_type: "ephemeral",
        replace_original: message.replaceOriginal,
        text: message.text,
        blocks: message.blocks,
      }),
    );
    const response = yield* httpClient
      .execute(request)
      .pipe(
        Effect.mapError((error) =>
          respondFailure(
            new SlackRequestCause({ message: `Slack response request failed: ${error._tag}` }),
          ),
        ),
      );

    if (response.status < 200 || response.status >= 300) {
      return yield* respondFailure(new SlackHttpStatusCause({ status: response.status }));
    }
  }, Effect.asVoid);
});
