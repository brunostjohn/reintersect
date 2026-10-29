import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServerRequest } from "@effect/platform-bun";
import { Effect, Option } from "effect";
import { configuredTicketSecret, STORY_COLLAB_TICKET_SECRET_MISSING } from "#collab/config";
import { CollabHost } from "#collab/host/hocuspocus";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { bridgeCollabSocket } from "#collab/socket/bridge";
import { allowedOrigin } from "#cors";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { makeOrgAndMemberCache, OrgMiddlewareImpl } from "#middleware/org/implementation";
import { BetterAuth } from "#services/betterAuth";

const PRIVATE_HEADERS = { "cache-control": "no-store" };

const rejected = (status: number) =>
  Effect.succeed(HttpServerResponse.empty({ status, headers: PRIVATE_HEADERS }));

const ticketSecretConfigured = configuredTicketSecret.pipe(
  Effect.map(Option.isSome),
  Effect.tap((configured) =>
    Effect.logWarning(STORY_COLLAB_TICKET_SECRET_MISSING).pipe(Effect.unless(() => configured)),
  ),
);

export class CollabSocketAuth extends Effect.Service<CollabSocketAuth>()(
  "@reintersect/backend/collab/CollabSocketAuth",
  {
    effect: Effect.gen(function* () {
      const auth = yield* BetterAuth;
      const orgCache = yield* makeOrgAndMemberCache;

      return {
        authenticate: OrgMiddlewareImpl(AuthMiddlewareImpl(auth), (key) => orgCache.get(key)),
      };
    }),
  },
) {}

export const CollabRoutes = [
  HttpLayerRouter.route(
    "GET",
    "/collab",
    Effect.fn("collab.route")(function* (request) {
      const host = yield* CollabHost;
      const socketAuth = yield* CollabSocketAuth;
      const registry = yield* StoryOwnerRegistry;

      const origin = Option.fromNullable(request.headers.origin).pipe(Option.filter(allowedOrigin));

      if (Option.isNone(origin)) return yield* rejected(403);
      if (!(yield* ticketSecretConfigured)) return yield* rejected(503);
      if (yield* registry.draining) return yield* rejected(503);

      return yield* socketAuth.authenticate({ headers: request.headers }).pipe(
        Effect.flatMap(({ member, org, user }) =>
          Effect.flatMap(request.upgrade, (socket) =>
            bridgeCollabSocket({
              socket,
              connect: (ws) =>
                host.connect({
                  ws,
                  request: BunHttpServerRequest.toRequest(request),
                  context: {
                    actor: { memberId: member.id, organizationId: org.id, userId: user.id },
                  },
                }),
            }),
          ),
        ),
        Effect.as(HttpServerResponse.empty()),
        Effect.scoped,
        Effect.catchTags({
          RequestError: () => rejected(400),
          UnauthorizedError: () => rejected(401),
        }),
        Effect.catchAll((error) =>
          Effect.logWarning("Collab connection unavailable").pipe(
            Effect.annotateLogs("error", error._tag),
            Effect.zipRight(rejected(503)),
          ),
        ),
      );
    }),
  ),
];
