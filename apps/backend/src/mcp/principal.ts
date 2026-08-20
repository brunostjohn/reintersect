import type { McpPrincipal } from "#mcp/types";
import { Effect, FiberRef, GlobalValue, Option } from "effect";
import { McpPrincipalMissingError } from "#mcp/errors/index";

export const currentMcpPrincipal = GlobalValue.globalValue(
  "@reintersect/backend/mcp/currentMcpPrincipal",
  () => FiberRef.unsafeMake(Option.none<McpPrincipal>()),
);

export const requireMcpPrincipal = FiberRef.get(currentMcpPrincipal).pipe(
  Effect.flatMap(
    Option.match({
      onNone: () => new McpPrincipalMissingError({ message: "MCP request context is missing" }),
      onSome: Effect.succeed,
    }),
  ),
);
