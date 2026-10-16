import type { AddMcpConnectorPayload } from "./schemas";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  McpConnect,
  McpOAuthRegistrationError,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { requireConnectorAdmin } from "./access";
import { CONNECTOR_ROW_SELECT, connectorSummaryOf } from "./dto";
import { McpConnectorDuplicateError } from "./errors";
import { availableConnectorSlug } from "./slug";

const REGISTRATION_TO_ANALYTICS = { Static: "static", Cimd: "cimd", Dcr: "dcr" } as const;

export const addMcpConnector = Effect.fn("mcpConnectors.add")(function* (
  payload: typeof AddMcpConnectorPayload.Type,
) {
  const db = yield* PrismaService;
  const connect = yield* McpConnect;
  const analytics = yield* AnalyticsService;

  const current = yield* requireConnectorAdmin;
  const url = new URL(payload.url).href;
  const organizationId = current.org.id;

  const duplicate = yield* db.mcpConnector
    .findFirst({ where: { organizationId, url }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to check existing MCP servers")));

  if (duplicate !== null)
    return yield* new McpConnectorDuplicateError({ connectorId: duplicate.id });

  const inspection = yield* connect.inspectAuthorization(url);
  const staticClient = Option.fromNullable(payload.staticClient);
  const registrationMode = yield* Option.match(staticClient, {
    onSome: () => Effect.succeed("Static" as const),
    onNone: () =>
      Option.match(inspection.registrationMode, {
        onNone: () => Effect.fail(new McpOAuthRegistrationError({ reason: "Unsupported" })),
        onSome: (mode) => Effect.succeed(mode),
      }),
  });
  const connectorId = createId();
  const name = payload.name ?? new URL(url).hostname;
  const slug = yield* availableConnectorSlug({ organizationId, name });
  const secretEnvelope = yield* Effect.transposeMapOption(
    Option.flatMapNullable(staticClient, ({ clientSecret }) => clientSecret),
    (clientSecret) => connect.sealStaticClientSecret({ connectorId, clientSecret }),
  );

  const connector = yield* db.mcpConnector
    .create({
      data: {
        id: connectorId,
        organizationId,
        slug,
        name,
        url,
        resource: inspection.resource,
        issuer: inspection.issuer,
        registrationMode,
        staticClientId: Option.getOrNull(Option.map(staticClient, ({ clientId }) => clientId)),
        scopesSupported: [...inspection.scopesSupported],
        createdByMemberId: current.member.id,
        ...Option.match(secretEnvelope, {
          onNone: () => ({}),
          onSome: (staticClientSecretEnvelope) => ({
            secret: { create: { staticClientSecretEnvelope } },
          }),
        }),
      },
      select: CONNECTOR_ROW_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to add the MCP server")));

  yield* analytics.sessionFromAuth(current).capture("mcp_connector_added", {
    connector_id: connector.id,
    connector_kind: "custom",
    registration_mode: REGISTRATION_TO_ANALYTICS[registrationMode],
  });
  yield* scheduleMcpConnectorToolsSync([connector.id]);

  return connectorSummaryOf(connector);
});
