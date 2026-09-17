import { HttpLayerRouter } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import {
  MemoryRepositoryAccessLive,
  MemorySchedulerLive,
  SearchSyncSchedulerLive,
} from "@reintersect/background-jobs/services";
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
    Layer.mergeAll(
      McpAnalytics.Default,
      McpWorkspace.Default,
      ReintersectSearch.Default,
      AgentMemory.Default,
      MemoryRepositoryAccessLive,
      MemorySchedulerLive,
      SearchSyncSchedulerLive,
    ),
  ),
);
