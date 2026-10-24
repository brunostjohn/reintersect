import type {
  ConnectorExecuteItem,
  ConnectorExecuteResponse,
} from "@reintersect/database/agentTranscript";
import type { ConnectedToolRef } from "@reintersect/effect/services";
import type { ExecuteItemContext } from "./executeTypes";
import {
  ConnectedToolExecuteCatalog,
  isMcpSlug,
  isWriteItem,
  toolGoneMessage,
} from "@reintersect/effect/services";
import { Effect, Match, Stream } from "effect";
import { composioItemStream } from "./executeComposio";
import { READ_ONLY_REFUSAL_MESSAGE } from "./executeConstants";
import { failedResponse, queuedItem, settledItem } from "./executeEnvelope";
import { mcpItemStream } from "./executeMcp";

const ITEM_UNAVAILABLE_MESSAGE =
  "Couldn't run this tool because a Reintersect service didn't answer. Retrying may help.";

const MCP_CONNECTORS_OFF_MESSAGE = "This tool isn't available in this workspace.";

const failedItem = (item: ConnectorExecuteItem, response: ConnectorExecuteResponse) =>
  Stream.make(settledItem({ item, status: "failed", response }));

const refItemStream = (context: ExecuteItemContext, ref: ConnectedToolRef) =>
  Match.value(ref).pipe(
    Match.when({ source: "composio" }, (composio) => composioItemStream(context, composio)),
    Match.when({ source: "mcp" }, (mcp) => mcpItemStream(context, mcp)),
    Match.exhaustive,
  );

export const connectedToolItemStream = (context: ExecuteItemContext) => {
  const queued = queuedItem(context.index, context.input.tool_slug);
  const readOnlyRefusal = failedItem(queued, failedResponse(READ_ONLY_REFUSAL_MESSAGE));

  return Stream.unwrap(
    Effect.gen(function* () {
      const catalog = yield* ConnectedToolExecuteCatalog;

      if (context.run.options.mcpConnectors === false && isMcpSlug(context.input.tool_slug)) {
        return failedItem(queued, failedResponse(MCP_CONNECTORS_OFF_MESSAGE));
      }

      const resolved = catalog.resolve(context.input.tool_slug, context.run.catalogActor);

      return yield* Effect.if(context.run.catalogActor.readOnly === true, {
        onTrue: () =>
          resolved.pipe(
            Effect.map((ref) => (isWriteItem(ref) ? readOnlyRefusal : refItemStream(context, ref))),
            Effect.catchTags({
              ConnectedToolNotFoundError: () => Effect.succeed(readOnlyRefusal),
              ConnectedToolCatalogUnavailableError: () => Effect.succeed(readOnlyRefusal),
            }),
          ),
        onFalse: () =>
          resolved.pipe(
            Effect.map((ref) => refItemStream(context, ref)),
            Effect.catchTag("ConnectedToolNotFoundError", ({ didYouMean }) =>
              Effect.succeed(
                failedItem(
                  queued,
                  failedResponse(toolGoneMessage(didYouMean), { did_you_mean: didYouMean }),
                ),
              ),
            ),
          ),
      });
    }),
  ).pipe(
    Stream.catchAll((cause) =>
      Stream.fromEffect(
        Effect.logWarning("A connected tool item failed before it settled", { cause }).pipe(
          Effect.as(
            settledItem({
              item: queued,
              status: "failed",
              response: failedResponse(ITEM_UNAVAILABLE_MESSAGE),
            }),
          ),
        ),
      ),
    ),
    Stream.withSpan("ai.connectedTools.executeItem", {
      attributes: {
        "connected_tools.slug": context.input.tool_slug,
        "connected_tools.index": context.index,
      },
    }),
  );
};
