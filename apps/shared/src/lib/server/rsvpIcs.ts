import { Headers, HttpClient } from "@effect/platform";
import { Array, Duration, Effect, Option } from "effect";
import { sharedBackendUrl } from "./deployment";

const RSVP_ICS_TIMEOUT = Duration.seconds(8);

const PASSED_HEADERS = ["content-type", "content-disposition"] as const;

const NO_STORE = "no-store";

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_UNAVAILABLE = 503;

const emptyResponse = (status: number) =>
  new Response(null, { status, headers: { "cache-control": NO_STORE } });

export const rsvpIcsResponse = Effect.fn("shared.rsvp.ics")(
  function* (token: string) {
    const client = yield* HttpClient.HttpClient;
    const baseUrl = yield* Effect.orDie(sharedBackendUrl);

    const response = yield* client
      .get(`${baseUrl}/call-rsvp/${encodeURIComponent(token)}/invite.ics`)
      .pipe(Effect.timeout(RSVP_ICS_TIMEOUT));

    if (response.status === HTTP_NOT_FOUND) return emptyResponse(HTTP_NOT_FOUND);
    if (response.status !== HTTP_OK) return emptyResponse(HTTP_UNAVAILABLE);

    const body = yield* response.arrayBuffer.pipe(Effect.timeout(RSVP_ICS_TIMEOUT));
    const passed = Array.getSomes(
      Array.map(PASSED_HEADERS, (name) =>
        Option.map(Headers.get(response.headers, name), (value) => [name, value] as const),
      ),
    );

    return new Response(body, {
      status: HTTP_OK,
      headers: { ...Object.fromEntries(passed), "cache-control": NO_STORE },
    });
  },
  Effect.catchTags({
    RequestError: () => Effect.succeed(emptyResponse(HTTP_UNAVAILABLE)),
    ResponseError: () => Effect.succeed(emptyResponse(HTTP_UNAVAILABLE)),
    TimeoutException: () => Effect.succeed(emptyResponse(HTTP_UNAVAILABLE)),
  }),
);
