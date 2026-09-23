import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { Effect, Schema } from "effect";
import { TerminalRelay } from "#terminal/relay";

const PRIVATE_HEADERS = { "cache-control": "no-store" };
const TerminalPathSchema = Schema.Struct({ id: Schema.String, tabId: Schema.String });

const rejected = (status: number) =>
  Effect.succeed(HttpServerResponse.empty({ status, headers: PRIVATE_HEADERS }));

export const TerminalRoutes = [
  HttpLayerRouter.route(
    "GET",
    "/chat/:id/terminal/:tabId",
    Effect.fn("terminal.route")(function* (request) {
      const relay = yield* TerminalRelay;

      return yield* HttpLayerRouter.schemaPathParams(TerminalPathSchema).pipe(
        Effect.flatMap(({ id, tabId }) => relay.connect(request, { conversationId: id, tabId })),
        Effect.catchTags({
          ParseError: () => rejected(400),
          RequestError: () => rejected(400),
          UnauthorizedError: () => rejected(401),
          UnpaidError: () => rejected(402),
          TerminalOriginRejectedError: () => rejected(403),
        }),
        Effect.catchAll((error) =>
          Effect.logWarning("Terminal connection unavailable", { error: error._tag }).pipe(
            Effect.zipRight(rejected(503)),
          ),
        ),
      );
    }),
  ),
];
