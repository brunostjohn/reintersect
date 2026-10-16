import type {
  ConnectorExecuteItem,
  ConnectorExecuteResponse,
} from "@reintersect/database/agentTranscript";
import type { ComposioToolCallStatus, ComposioToolRef } from "@reintersect/effect/services";
import type { ExecuteItemContext } from "./executeTypes";
import {
  internalToolkitSlug,
  isWebSearchToolkit,
  publicToolkitSlug,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  executeComposioItem,
  GITHUB_MUTATION_REJECTION,
  isGuardedGithubMutation,
  readToolkitMetadata,
} from "@reintersect/effect/services";
import { Effect, Option, Stream } from "effect";
import { EXECUTE_ITEM_TIMEOUT } from "./executeConstants";
import { failedResponse, settledItem, timedOutResponse } from "./executeEnvelope";

const WEB_SEARCH_TOOLKIT_NAME = "Web search";

const toolkitNameOf = (ref: ComposioToolRef) =>
  Effect.if(isWebSearchToolkit({ slug: ref.toolkit, name: "" }), {
    onTrue: () => Effect.succeed(WEB_SEARCH_TOOLKIT_NAME),
    onFalse: () =>
      readToolkitMetadata(internalToolkitSlug(ref.toolkit)).pipe(
        Effect.map(({ name }) => name),
        Effect.catchAll((cause) =>
          Effect.logWarning("Could not read a toolkit name for a connected tool", {
            cause,
          }).pipe(Effect.as(publicToolkitSlug(ref.toolkit))),
        ),
      ),
  });

interface SettledComposioItemOptions {
  readonly context: ExecuteItemContext;
  readonly ref: ComposioToolRef;
  readonly item: ConnectorExecuteItem;
  readonly status: ComposioToolCallStatus;
  readonly response: ConnectorExecuteResponse;
  readonly blocked: boolean;
}

const captureComposioToolCall = Effect.fn("ai.connectedTools.captureComposioToolCall")(
  function* ({ context, ref, item, status, blocked }: SettledComposioItemOptions) {
    const analytics = yield* AnalyticsService;

    const { actor, agentKind, mode, toolCallId } = context.run.options;
    const conversationId = Option.fromNullable(context.run.options.conversationId);
    const callKey = `${toolCallId}-${context.index}`;

    yield* analytics.forSubject(actor).capture("composio_tool_call_completed", {
      toolkit: item.toolkit,
      tool_slug: ref.slug,
      ...Option.match(conversationId, {
        onNone: () => ({}),
        onSome: (conversation_id) => ({ conversation_id }),
      }),
      tool_call_id: toolCallId,
      item_index: context.index,
      agent_kind: agentKind,
      status,
      blocked,
      read_only: ref.readOnly,
      attended: mode === "attended",
      $insert_id: Option.match(conversationId, {
        onNone: () => `composio-tool-call-${callKey}`,
        onSome: (id) => `composio-tool-call-${id}-${callKey}`,
      }),
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not record a Composio tool call", { cause }),
  ),
);

const settledComposioItem = (options: SettledComposioItemOptions) =>
  captureComposioToolCall(options).pipe(Effect.as(settledItem(options)));

const composioRun = (
  context: ExecuteItemContext,
  ref: ComposioToolRef,
  item: ConnectorExecuteItem,
) => {
  const call = { context, ref, item, blocked: false };

  return Stream.concat(
    Stream.make(item),
    Stream.fromEffect(
      executeComposioItem({
        ref,
        actor: context.run.catalogActor,
        arguments: context.input.arguments,
        auth: context.input.auth,
        connections: context.run.composioConnections,
        timeout: EXECUTE_ITEM_TIMEOUT,
      }).pipe(
        Effect.timeoutOption(EXECUTE_ITEM_TIMEOUT),
        Effect.flatMap(
          Option.match({
            onNone: () =>
              settledComposioItem({
                ...call,
                status: "timed-out",
                response: timedOutResponse({
                  readOnly: ref.readOnly,
                  appName: item.toolkitName,
                }),
              }),
            onSome: ({ status, response }) => settledComposioItem({ ...call, status, response }),
          }),
        ),
      ),
    ),
  );
};

const namedItemStream = (
  context: ExecuteItemContext,
  ref: ComposioToolRef,
  toolkitName: string,
) => {
  const item: ConnectorExecuteItem = {
    index: context.index,
    tool_slug: ref.slug,
    source: "composio",
    toolkit: publicToolkitSlug(ref.toolkit),
    toolkitName,
    status: "running",
  };

  return context.run.options.codingToolsActive && isGuardedGithubMutation(ref.slug)
    ? Stream.fromEffect(
        settledComposioItem({
          context,
          ref,
          item,
          status: "failed",
          response: failedResponse(GITHUB_MUTATION_REJECTION),
          blocked: true,
        }),
      )
    : composioRun(context, ref, item);
};

export const composioItemStream = (context: ExecuteItemContext, ref: ComposioToolRef) =>
  Stream.unwrap(
    Effect.map(toolkitNameOf(ref), (toolkitName) => namedItemStream(context, ref, toolkitName)),
  );
