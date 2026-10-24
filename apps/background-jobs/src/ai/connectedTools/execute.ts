import type { ConversationType } from "@reintersect/database/browser";
import type {
  ConnectorCatalogComposio,
  McpToolAgentKind,
  RedisClientService,
} from "@reintersect/effect/services";
import type { ToolApprovalTurn } from "#ai/approvals/index";
import type { McpInputTurn } from "#ai/tools/integrations/mcpInput";
import type { ExecuteConnectorToolsOptions, ExecuteRun } from "./executeTypes";
import { PrismaService } from "@reintersect/database";
import {
  clientConnectorOf,
  MCP_CONNECTOR_SELECT,
  McpAppClients,
  makeMcpAgentTools,
  readComposioConnections,
} from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, pipe, Ref, Scope, Stream } from "effect";
import { abortedBy } from "#ai/approvals/index";
import {
  EXECUTE_CONCURRENCY,
  EXECUTE_MAX_ITEMS,
  EXECUTE_SNAPSHOT_BATCH,
  EXECUTE_SNAPSHOT_WINDOW,
} from "./executeConstants";
import { envelopeOf, queuedItem, rejectedEnvelope, snapshotOf } from "./executeEnvelope";
import { McpConnectorLoadError } from "./executeErrors";
import { connectedToolItemStream } from "./executeItem";
import { cappedSnapshot } from "./executeTruncation";

type ConnectionServices = ConnectorCatalogComposio | RedisClientService;

const isConversationAgent = (kind: McpToolAgentKind): kind is ConversationType =>
  kind !== "circle_agent";

const attendedConversation = ({ mode, conversationId }: ExecuteConnectorToolsOptions) =>
  Option.filter(Option.fromNullable(conversationId), () => mode === "attended");

const approvalTurnOf = (options: ExecuteConnectorToolsOptions) =>
  pipe(
    attendedConversation(options),
    Option.flatMap((conversationId) =>
      Option.map(
        Option.liftPredicate(options.agentKind, isConversationAgent),
        (agentKind): ToolApprovalTurn => ({ conversationId, user: options.actor, agentKind }),
      ),
    ),
  );

const inputTurnOf = (options: ExecuteConnectorToolsOptions) =>
  Option.map(
    attendedConversation(options),
    (conversationId): McpInputTurn => ({ conversationId, user: options.actor }),
  );

const itemEnvelopes = (options: ExecuteConnectorToolsOptions) =>
  Stream.unwrapScoped(
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const clients = yield* McpAppClients;
      const connectionServices = yield* Effect.context<ConnectionServices>();

      const scope = yield* Effect.scope;
      const catalogActor = {
        memberId: options.actor.memberId,
        orgId: options.actor.orgId,
        personalConnections: options.personalConnections !== false,
        personalAllowlist: options.personalAllowlist,
        readOnly: options.readOnly === true,
        mcpConnectors: options.mcpConnectors !== false,
      };
      const session = yield* Effect.cached(
        Scope.extend(
          clients.session(
            options.conversationId === undefined
              ? {}
              : { agentConversationId: options.conversationId },
          ),
          scope,
        ),
      );
      const composioConnections = yield* Effect.cached(
        readComposioConnections(catalogActor).pipe(Effect.provide(connectionServices)),
      );
      const mcpConnector = yield* Effect.cachedFunction((connectorId: string) =>
        db.mcpConnector
          .findFirst({
            where: {
              id: connectorId,
              organizationId: options.actor.orgId,
              status: { not: "Disabled" },
            },
            select: MCP_CONNECTOR_SELECT,
          })
          .pipe(
            Effect.tapError((cause) =>
              Effect.logWarning("Could not load an MCP connector for a tool call", { cause }),
            ),
            Effect.mapError(() => new McpConnectorLoadError({ connectorId })),
            Effect.flatMap((row) =>
              Option.match(Option.fromNullable(row), {
                onNone: () => Effect.succeedNone,
                onSome: (connector) =>
                  Effect.flatMap(session, (opened) =>
                    makeMcpAgentTools({
                      session: opened,
                      memberId: options.actor.memberId,
                      connectors: [clientConnectorOf(connector)],
                    }),
                  ).pipe(
                    Effect.map((tools) =>
                      Option.some({
                        id: connector.id,
                        name: connector.name,
                        slug: connector.slug,
                        tools,
                      }),
                    ),
                  ),
              }),
            ),
          ),
      );

      const run: ExecuteRun = {
        options,
        catalogActor,
        approvalTurn: approvalTurnOf(options),
        inputTurn: inputTurnOf(options),
        composioConnections,
        mcpConnector,
      };
      const initial = Array.map(options.items, (input, index) =>
        snapshotOf(queuedItem(index, input.tool_slug)),
      );
      const latest = yield* Ref.make(initial);

      const preliminary = Stream.mergeAll(
        Array.map(options.items, (input, index) => connectedToolItemStream({ run, index, input })),
        { concurrency: EXECUTE_CONCURRENCY },
      ).pipe(
        Stream.map((item) => cappedSnapshot({ toolCallId: options.toolCallId, item })),
        Stream.scan(initial, (snapshots, snapshot) =>
          Array.replace(snapshots, snapshot.item.index, snapshot),
        ),
        Stream.tap((snapshots) => Ref.set(latest, snapshots)),
        Stream.groupedWithin(EXECUTE_SNAPSHOT_BATCH, EXECUTE_SNAPSHOT_WINDOW),
        Stream.filterMap(Chunk.last),
        Stream.map((snapshots) => envelopeOf({ snapshots, final: false })),
      );

      return Stream.concat(
        preliminary,
        Stream.fromEffect(
          Effect.map(Ref.get(latest), (snapshots) => envelopeOf({ snapshots, final: true })),
        ),
      );
    }),
  );

export const executeConnectorTools = (options: ExecuteConnectorToolsOptions) =>
  Array.isNonEmptyReadonlyArray(options.items) && options.items.length <= EXECUTE_MAX_ITEMS
    ? itemEnvelopes(options).pipe(
        Stream.interruptWhen(abortedBy(options.abortSignal)),
        Stream.withSpan("ai.connectedTools.execute", {
          attributes: {
            "connected_tools.item_count": options.items.length,
            "connected_tools.slugs": Array.join(
              Array.map(options.items, ({ tool_slug }) => tool_slug),
              ",",
            ),
            "connected_tools.mode": options.mode,
          },
        }),
      )
    : Stream.make(
        rejectedEnvelope(
          `ExecuteConnectorTools runs 1 to ${EXECUTE_MAX_ITEMS} tools per call, and this call passed ${options.items.length}. Split it into smaller calls.`,
        ),
      );
