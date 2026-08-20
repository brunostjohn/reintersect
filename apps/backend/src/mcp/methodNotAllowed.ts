import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { Effect } from "effect";

const methodNotAllowed = Effect.succeed(
  HttpServerResponse.empty({ status: 405 }).pipe(HttpServerResponse.setHeader("Allow", "POST")),
);

export const McpGetNotAllowed = HttpLayerRouter.route("GET", "/mcp", methodNotAllowed);

export const McpDeleteNotAllowed = HttpLayerRouter.route("DELETE", "/mcp", methodNotAllowed);
