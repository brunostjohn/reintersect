import type { ViewerSurface } from "$lib/workspaceBanner/viewerCallWire";
import { Effect, Match, Option, Schema } from "effect";
import { NOT_A_MEMBER, ViewerCallWire } from "$lib/workspaceBanner/viewerCallWire";
import { viewerSessionCookie } from "./sessionCookie";
import { shareViewerClient, VIEWER_REQUEST_TIMEOUT } from "./viewerApi";

const settle = <A, E, R>(request: Effect.Effect<A, E, R>) =>
  request.pipe(
    Effect.timeout(VIEWER_REQUEST_TIMEOUT),
    Effect.flatMap(Schema.validate(ViewerCallWire)),
  );

export interface ReadViewerCallOptions {
  readonly surface: ViewerSurface;
  readonly token: string;
  readonly cookieHeader: string | null;
}

export const readViewerCall = Effect.fn("shared.viewer.call")(
  function* ({ surface, token, cookieHeader }: ReadViewerCallOptions) {
    const sessionCookie = yield* viewerSessionCookie(cookieHeader);

    if (Option.isNone(sessionCookie)) return NOT_A_MEMBER;

    yield* Effect.annotateCurrentSpan({ surface });

    const client = yield* shareViewerClient(sessionCookie.value);
    const request = { path: { token } };

    return yield* Match.value(surface).pipe(
      Match.when("recap", () => settle(client.getShareViewerRecap(request))),
      Match.when("rsvp", () => settle(client.getShareViewerRsvp(request))),
      Match.when("link", () => settle(client.getShareViewerPublicLink(request))),
      Match.exhaustive,
    );
  },
  Effect.catchAll((error) =>
    Effect.logDebug("The share viewer's call membership could not be read", {
      tag: error._tag,
    }).pipe(Effect.as(NOT_A_MEMBER)),
  ),
);
