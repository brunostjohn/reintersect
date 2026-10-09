import type { HttpClientResponse } from "@effect/platform";
import type { PublicLinkPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { HttpClient } from "@effect/platform";
import { PublicLinkSchema } from "@reintersect/effect/types/publicLink";
import { Duration, Effect, Schema } from "effect";
import { livePassportLink } from "$lib/publicLinks/livePassport";
import { sharedBackendUrl } from "./deployment";
import { SharedPublicLinkMissingError, SharedPublicLinkUnavailableError } from "./errors";

const PUBLIC_LINK_READ_TIMEOUT = Duration.seconds(8);

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_TOO_MANY_REQUESTS = 429;

const unavailable = (reason: SharedPublicLinkUnavailableError["reason"]) =>
  Effect.fail(new SharedPublicLinkUnavailableError({ reason }));

const publicLinkOf = (response: HttpClientResponse.HttpClientResponse) => {
  if (response.status === HTTP_OK) {
    return Effect.flatMap(response.json, Schema.decodeUnknown(PublicLinkSchema));
  }

  if (response.status === HTTP_NOT_FOUND) return Effect.fail(new SharedPublicLinkMissingError());
  if (response.status === HTTP_TOO_MANY_REQUESTS) return unavailable("rateLimited");

  return unavailable("upstream");
};

export const readSharedPublicLink = Effect.fn("shared.publicLink.read")(
  function* ({ kind, token }: PublicLinkPathOptions) {
    const client = yield* HttpClient.HttpClient;
    const backendUrl = yield* Effect.orDie(sharedBackendUrl);

    const response = yield* client.get(
      `${backendUrl.replace(/\/+$/u, "")}/public-links/${encodeURIComponent(token)}`,
    );
    const link = yield* publicLinkOf(response);

    if (link.kind !== kind) {
      return yield* Effect.fail(new SharedPublicLinkMissingError());
    }

    return link.kind === "passport" ? livePassportLink(link) : link;
  },
  Effect.timeoutFail({
    duration: PUBLIC_LINK_READ_TIMEOUT,
    onTimeout: () => new SharedPublicLinkUnavailableError({ reason: "timeout" }),
  }),
  Effect.catchTags({
    RequestError: () => unavailable("unreachable"),
    ResponseError: () => unavailable("upstream"),
    ParseError: (error) => Effect.die(error),
  }),
);
