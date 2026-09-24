import type { HttpClient } from "@effect/platform";
import { FetchHttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Option } from "effect";
import { granolaShareTokenUrl, parseGranolaDocumentUrl } from "#schema/externalReferences/granola";
import { GRANOLA_SHARE_REDIRECT_TIMEOUT } from "#services/granola/constants";
import { GranolaUnavailableError } from "#services/granola/errors";
import { granolaStatusFailure } from "#services/granola/request";

const SHARE_ENDPOINT = "GET /t/{share_token}";

const REDIRECT_STATUS_FLOOR = 300;

const REDIRECT_STATUS_CEILING = 400;

const MANUAL_REDIRECT: RequestInit = { redirect: "manual" };

const isRedirect = (status: number) =>
  status >= REDIRECT_STATUS_FLOOR && status < REDIRECT_STATUS_CEILING;

export const granolaShare = (http: HttpClient.HttpClient) => {
  const resolveShareToken = Effect.fn("granola.client.resolveShareToken")(function* (
    shareToken: string,
  ) {
    const response = yield* http
      .execute(
        HttpClientRequest.get(granolaShareTokenUrl(shareToken)).pipe(
          HttpClientRequest.setHeader("Accept", "text/html"),
        ),
      )
      .pipe(
        Effect.provideService(FetchHttpClient.RequestInit, MANUAL_REDIRECT),
        Effect.mapError(() => new GranolaUnavailableError({ endpoint: SHARE_ENDPOINT })),
        Effect.timeoutFail({
          duration: GRANOLA_SHARE_REDIRECT_TIMEOUT,
          onTimeout: () => new GranolaUnavailableError({ endpoint: SHARE_ENDPOINT }),
        }),
      );

    return yield* isRedirect(response.status)
      ? Effect.succeed(
          Option.flatMap(Option.fromNullable(response.headers.location), parseGranolaDocumentUrl),
        )
      : Effect.fail(granolaStatusFailure(SHARE_ENDPOINT, response.status));
  });

  return { resolveShareToken } as const;
};
