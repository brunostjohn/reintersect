import type { AppDeliveryApp, AppDeliveryResponse } from "./types";
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "@effect/platform";
import { Effect, Either, Option } from "effect";
import { assertPublicUrl } from "#services/linkFetch/ssrfGuard";
import { readCappedBody } from "#utils/cappedBody";
import { APP_DELIVERY_RESPONSE_MAX_BYTES } from "./constants";
import {
  AppDeliveryResponseInvalidError,
  AppDeliveryUnreachableError,
  AppEndpointBlockedError,
  AppEndpointMissingError,
} from "./errors";

const HTTPS_PROTOCOL = "https:";

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const readResponseText = (response: HttpClientResponse.HttpClientResponse) =>
  readCappedBody(response.stream, APP_DELIVERY_RESPONSE_MAX_BYTES).pipe(
    Effect.filterOrFail(
      ({ truncated }) => !truncated,
      () => new AppDeliveryResponseInvalidError({ reason: "TooLarge" }),
    ),
    Effect.map(({ bytes }) => Buffer.from(bytes).toString("utf8")),
    Effect.catchTag("ResponseError", ({ reason }) =>
      Effect.if(reason === "EmptyBody", {
        onTrue: () => Effect.succeed(""),
        onFalse: () => Effect.fail(new AppDeliveryUnreachableError()),
      }),
    ),
  );

export const resolveSelfHostedEndpoint = Effect.fn("appDelivery.resolveSelfHostedEndpoint")(
  function* (app: AppDeliveryApp) {
    const blocked = new AppEndpointBlockedError({ appId: app.id });

    const url = yield* Option.fromNullable(app.endpointUrl).pipe(
      Option.flatMap(parseUrl),
      Either.fromOption(() => new AppEndpointMissingError({ appId: app.id })),
    );

    if (url.protocol !== HTTPS_PROTOCOL || url.username !== "" || url.password !== "")
      return yield* blocked;

    const addresses = yield* assertPublicUrl(url).pipe(
      Effect.catchTags({
        LinkBlockedError: () => Effect.fail(blocked),
        LinkDnsError: () => Effect.fail(new AppDeliveryUnreachableError()),
      }),
    );

    return { url, addresses };
  },
);

interface PostAppDeliveryOptions {
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export const postAppDelivery = Effect.fn("appDelivery.post")(function* ({
  url,
  headers,
  body,
}: PostAppDeliveryOptions) {
  const client = yield* HttpClient.HttpClient;

  const unreachable = () => Effect.fail(new AppDeliveryUnreachableError());

  const response = yield* client
    .execute(
      HttpClientRequest.post(url).pipe(
        HttpClientRequest.setHeaders(headers),
        HttpClientRequest.bodyText(body, "application/json"),
      ),
    )
    .pipe(Effect.catchTags({ RequestError: unreachable, ResponseError: unreachable }));
  const text = yield* readResponseText(response);

  yield* Effect.annotateCurrentSpan({ "http.response.status_code": response.status });

  return { status: response.status, body: text } satisfies AppDeliveryResponse;
});
