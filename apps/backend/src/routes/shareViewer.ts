import { HttpApiBuilder } from "@effect/platform";
import { hashSecret } from "@reintersect/effect/calls";
import { Clock, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { AuthMiddlewareLive, CurrentSessionAndUser } from "#middleware/index";
import { readPublicLinkViewer } from "#publicLinks/viewer";
import { withCallInfrastructureErrors } from "#routes/calls/errors";
import { consumeCallRateLimit } from "#routes/calls/rateLimits";
import { readRecapViewer, readRsvpViewer } from "#routes/calls/viewerCall";

const currentViewer = Effect.gen(function* () {
  const { session, user } = yield* CurrentSessionAndUser;

  return { userId: user.id, workspaceId: Option.fromNullable(session.activeOrganizationId) };
});

export const ShareViewerApiLive = HttpApiBuilder.group(Api, "ShareViewer", (handlers) =>
  handlers
    .handle(
      "getShareViewer",
      Effect.fn("shareViewer.get")(function* () {
        const { session, user } = yield* CurrentSessionAndUser;

        return { userId: user.id, workspaceId: session.activeOrganizationId ?? null };
      }),
    )
    .handle(
      "getShareViewerRecap",
      Effect.fn("shareViewer.recap")(
        function* ({ path: { token } }) {
          const viewer = yield* currentViewer;

          yield* consumeCallRateLimit({ rule: "shareViewer", subject: hashSecret(token) });

          const nowMs = yield* Clock.currentTimeMillis;

          return yield* readRecapViewer({ ...viewer, token, nowMs });
        },
        withCallInfrastructureErrors,
        Effect.catchTag("PublicRecapQueryError", ({ operation }) =>
          Effect.fail(
            new DbError({ message: `The public recap could not be read (${operation})` }),
          ),
        ),
      ),
    )
    .handle(
      "getShareViewerRsvp",
      Effect.fn("shareViewer.rsvp")(function* ({ path: { token } }) {
        const viewer = yield* currentViewer;

        yield* consumeCallRateLimit({ rule: "shareViewer", subject: hashSecret(token) });

        return yield* readRsvpViewer({ ...viewer, token });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getShareViewerPublicLink",
      Effect.fn("shareViewer.publicLink")(function* ({ path: { token } }) {
        const viewer = yield* currentViewer;

        yield* consumeCallRateLimit({ rule: "shareViewer", subject: hashSecret(token) });

        return yield* readPublicLinkViewer({ ...viewer, token });
      }, withCallInfrastructureErrors),
    ),
).pipe(Layer.provide(AuthMiddlewareLive));
