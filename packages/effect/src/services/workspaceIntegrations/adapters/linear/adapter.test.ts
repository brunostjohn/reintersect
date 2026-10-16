import type { WorkspaceIntegrationRow } from "#types/workspaceIntegrations";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { LinearWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/linear/adapter";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const ORG_ID = "org-reintersect";
const EXPIRED_AT = new Date(0);
const FAILED_AT = new Date("2026-10-02T09:00:00.000Z");

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["LINEAR_CLIENT_ID", "linear-client"],
    ["LINEAR_CLIENT_SECRET", "linear-secret"],
  ]),
);

const linearRow = (refreshFailedAt: Date | null): WorkspaceIntegrationRow => ({
  id: "integration-linear",
  organizationId: ORG_ID,
  provider: "Linear",
  installedByMemberId: "member-bruno",
  status: "Active",
  composioConnectedAccountId: null,
  accountLabel: "Reintersect",
  accountExternalId: "lin_org",
  tokenExpiresAt: EXPIRED_AT,
  refreshFailedAt,
  createdAt: EXPIRED_AT,
  updatedAt: EXPIRED_AT,
  metadata: null,
  githubProviderSpecifics: null,
  granolaProviderSpecifics: null,
  linearProviderSpecifics: {
    accessToken: "lin_access",
    refreshToken: "lin_refresh",
    expiresAt: EXPIRED_AT,
    scope: "read",
    tokenType: "Bearer",
    revokedAt: null,
  },
});

interface Capture {
  readonly event: string;
  readonly properties: Record<string, unknown>;
}

interface Recorded {
  readonly captures: Array<Capture>;
  readonly stamps: Array<unknown>;
  readonly tokenRequests: Array<string>;
}

interface StubOptions {
  readonly recorded: Recorded;
  readonly reply: () => Response;
  readonly row: WorkspaceIntegrationRow;
}

const stubLayer = ({ recorded, reply, row }: StubOptions) =>
  Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findUnique: () => Effect.succeed(row),
        updateMany: (call: unknown) =>
          Effect.sync(() => {
            recorded.stamps.push(call);

            return { count: 1 };
          }),
      },
      member: { findFirst: () => Effect.succeed({ id: "member-bruno", userId: "user-bruno" }) },
    } as unknown as PrismaService),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          Effect.sync(() => {
            recorded.captures.push({ event, properties });
          }),
      }),
    } as never),
    Layer.succeed(Composio, {} as never),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.sync(() => {
          recorded.tokenRequests.push(request.url);

          return HttpClientResponse.fromWeb(request, reply());
        }),
      ),
    ),
  );

const emptyRecord = (): Recorded => ({ captures: [], stamps: [], tokenRequests: [] });

const refresh = (options: StubOptions) =>
  LinearWorkspaceAdapter.refreshUnderLock({ orgId: ORG_ID }).pipe(
    Effect.provide(stubLayer(options)),
    Effect.withConfigProvider(CONFIG),
  );

const rejectedGrant = () =>
  new Response(JSON.stringify({ error: "invalid_grant", error_description: "Grant revoked" }), {
    status: 400,
    headers: { "content-type": "application/json" },
  });

const badGateway = () =>
  new Response("<html>Bad gateway</html>", {
    status: 502,
    headers: { "content-type": "text/html" },
  });

describe("LinearWorkspaceAdapter refresh", () => {
  it.effect("marks the connection for reconnection when Linear rejects the refresh grant", () =>
    Effect.gen(function* () {
      const recorded = emptyRecord();

      const error = yield* refresh({ recorded, reply: rejectedGrant, row: linearRow(null) }).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "IntegrationAdapterError",
        cause: { _tag: "IntegrationRefreshRejectedCause" },
      });
      expect(recorded.stamps).toMatchObject([
        {
          where: { organizationId: ORG_ID, provider: "Linear", refreshFailedAt: null },
          data: { refreshFailedAt: expect.any(Date) },
        },
      ]);
      expect(recorded.captures).toStrictEqual([
        {
          event: "connection_refresh_failed",
          properties: {
            toolkit_slug: "linear",
            scope: "workspace",
            reason: "reauthentication_required",
          },
        },
      ]);
    }),
  );

  it.effect("stops asking Linear for a token once the connection needs reconnecting", () =>
    Effect.gen(function* () {
      const recorded = emptyRecord();
      const row = linearRow(FAILED_AT);

      const due = yield* LinearWorkspaceAdapter.needsRefresh(row);
      const outcome = yield* refresh({ recorded, reply: rejectedGrant, row });

      expect(due).toBe(false);
      expect(outcome).toMatchObject({ integrationId: "integration-linear", refreshed: false });
      expect(recorded.tokenRequests).toStrictEqual([]);
      expect(recorded.stamps).toStrictEqual([]);
    }),
  );

  it.effect("keeps retrying a refresh that failed for a transient reason", () =>
    Effect.gen(function* () {
      const recorded = emptyRecord();
      const row = linearRow(null);

      const first = yield* refresh({ recorded, reply: badGateway, row }).pipe(Effect.flip);
      const stillDue = yield* LinearWorkspaceAdapter.needsRefresh(row);
      const second = yield* refresh({ recorded, reply: badGateway, row }).pipe(Effect.flip);

      expect(first).toMatchObject({
        _tag: "IntegrationAdapterError",
        cause: { _tag: "IntegrationFailedToExecuteRequestCause" },
      });
      expect(second).toMatchObject({ _tag: "IntegrationAdapterError" });
      expect(stillDue).toBe(true);
      expect(recorded.tokenRequests).toStrictEqual([
        "https://api.linear.app/oauth/token",
        "https://api.linear.app/oauth/token",
      ]);
      expect(recorded.stamps).toStrictEqual([]);
      expect(recorded.captures).toStrictEqual([]);
    }),
  );
});
