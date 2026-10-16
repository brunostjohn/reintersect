import type { ExecuteItemContext } from "./executeTypes";
import {
  ConnectedToolExecuteCatalog,
  isMcpSlug,
  toolGoneMessage,
} from "@reintersect/effect/services";
import { Effect, Match, Stream } from "effect";
import { composioItemStream } from "./executeComposio";
import { failedResponse, queuedItem, settledItem } from "./executeEnvelope";
import { mcpItemStream } from "./executeMcp";

const ITEM_UNAVAILABLE_MESSAGE =
  "Couldn't run this tool because a Reintersect service didn't answer. Retrying may help.";

const MCP_CONNECTORS_OFF_MESSAGE = "This tool isn't available in this workspace.";

export const connectedToolItemStream = (context: ExecuteItemContext) => {
  const queued = queuedItem(context.index, context.input.tool_slug);

  return Stream.unwrap(
    Effect.gen(function* () {
      const catalog = yield* ConnectedToolExecuteCatalog;

      if (context.run.options.mcpConnectors === false && isMcpSlug(context.input.tool_slug)) {
        return Stream.make(
          settledItem({
            item: queued,
            status: "failed",
            response: failedResponse(MCP_CONNECTORS_OFF_MESSAGE),
          }),
        );
      }

      return yield* catalog.resolve(context.input.tool_slug, context.run.catalogActor).pipe(
        Effect.map((ref) =>
          Match.value(ref).pipe(
            Match.when({ source: "composio" }, (composio) => composioItemStream(context, composio)),
            Match.when({ source: "mcp" }, (mcp) => mcpItemStream(context, mcp)),
            Match.exhaustive,
          ),
        ),
        Effect.catchTag("ConnectedToolNotFoundError", ({ didYouMean }) =>
          Effect.succeed(
            Stream.make(
              settledItem({
                item: queued,
                status: "failed",
                response: failedResponse(toolGoneMessage(didYouMean), { did_you_mean: didYouMean }),
              }),
            ),
          ),
        ),
      );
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
