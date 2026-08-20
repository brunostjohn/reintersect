import { HttpLayerRouter } from "@effect/platform";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import { Layer } from "effect";
import {
  AuthProtectedResourceMetadata,
  McpProtectedResourceMetadata,
  ProtectedResourceMetadata,
} from "#mcp/meta";
import { McpDeleteNotAllowed, McpGetNotAllowed } from "#mcp/methodNotAllowed";
import { McpAnalytics, McpWorkspace } from "#mcp/services/index";
import { McpToolRegistration } from "#mcp/toolRegistration";
import { McpTransport } from "#mcp/transport";

const ToolRoutes = Layer.provide(McpToolRegistration, McpTransport);
const MetaRoutes = HttpLayerRouter.addAll([
  ProtectedResourceMetadata,
  AuthProtectedResourceMetadata,
  McpProtectedResourceMetadata,
  McpGetNotAllowed,
  McpDeleteNotAllowed,
]);

export const McpRoutes = Layer.mergeAll(ToolRoutes, MetaRoutes).pipe(
  Layer.provide(
    Layer.mergeAll(McpAnalytics.Default, McpWorkspace.Default, ReintersectSearch.Default),
  ),
);
