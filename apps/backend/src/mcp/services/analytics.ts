import type { ContextInjectableTool } from "#mcp/services/types";
import {
  type InitializeCaptureData,
  type MissingCapabilityCaptureData,
  PostHogMCP,
  type PrepareToolListOptions,
  type ToolCallCaptureData,
  type ToolsListCaptureData,
} from "@posthog/mcp";
import { Config, Effect, Redacted, Struct } from "effect";
import { MISSING_CAPABILITY_TOOL_NAME } from "#mcp/utils/constants";
import { guarded } from "#mcp/utils/guarded";

export class McpAnalytics extends Effect.Service<McpAnalytics>()(
  "@reintersect/backend/mcp/McpAnalytics",
  {
    scoped: Effect.gen(function* () {
      const posthogToken = yield* Config.redacted("POSTHOG_API_TOKEN");

      const posthog = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new PostHogMCP(Redacted.value(posthogToken), {
              host: "https://eu.i.posthog.com",
              enableExceptionAutocapture: true,
              missingCapabilityToolName: MISSING_CAPABILITY_TOOL_NAME,
            }),
        ),
        (client) => Effect.promise(() => client.shutdown()),
      );

      return {
        captureToolCall: (data: ToolCallCaptureData) =>
          guarded(
            () =>
              posthog.captureToolCall({
                ...data,
                properties: { ...data.properties, product: "mcp" },
              }),
            undefined,
          ),
        captureInitialize: (data: InitializeCaptureData) =>
          guarded(
            () =>
              posthog.captureInitialize({
                ...data,
                properties: { ...data.properties, product: "mcp" },
              }),
            undefined,
          ),
        captureToolsList: (data: ToolsListCaptureData) =>
          guarded(
            () =>
              posthog.captureToolsList({
                ...data,
                properties: { ...data.properties, product: "mcp" },
              }),
            undefined,
          ),
        prepareToolList: <TTool extends ContextInjectableTool>(
          tools: TTool[],
          options: PrepareToolListOptions = {},
        ) => guarded(() => posthog.prepareToolList<TTool>(tools, options), tools),
        prepareToolCall: (name: string, args?: Record<string, unknown>) =>
          guarded(() => posthog.prepareToolCall(name, args), {
            args: args === undefined ? undefined : Struct.omit(args, "context"),
            isMissingCapability: false,
          }),
        captureMissingCapability: (data: MissingCapabilityCaptureData) =>
          guarded(
            () =>
              posthog.captureMissingCapability({
                ...data,
                properties: { ...data.properties, product: "mcp" },
              }),
            undefined,
          ),
      };
    }),
  },
) {}
