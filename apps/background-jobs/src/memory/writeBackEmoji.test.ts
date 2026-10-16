import type { WorkspaceLinearIntegrationState } from "@reintersect/database";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer } from "effect";
import { writeBackTitlePrefix } from "#memory/writeBackEmoji";
import {
  linearIssueEvent as issueEvent,
  githubPullRequestEvent as pullRequestEvent,
} from "#testFixtures/connectorEvents";

const PROVISIONED: WorkspaceLinearIntegrationState = {
  emojiId: "emoji-1",
  emojiProvisionedAt: "2026-09-22T10:00:00.000Z",
};

const EMOJI = {
  id: "emoji-1",
  name: "reintersect",
  url: "https://uploads.linear.app/emoji/reintersect.png",
};

interface ClientLayerOptions {
  readonly payload: unknown;
  readonly requests: Array<HttpClientRequest.HttpClientRequest>;
  readonly status?: number;
}

const clientLayer = ({ payload, requests, status = 200 }: ClientLayerOptions) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      requests.push(request);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(payload), {
            status,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }),
  );

const integrationsLayer = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const emojiLayer = (options: ClientLayerOptions) =>
  Layer.mergeAll(
    clientLayer(options),
    integrationsLayer,
    AppSecretsEncryptionTestLayer,
    createAllDbsLayer({ seed: true }),
  );

const inProduction = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["APP_STAGE", "production"]])),
);

const GITHUB_MARK =
  '<img src="https://app.reintersect.com/brand/reintersect-emoji.png" height="16" alt="" align="absmiddle">';

const seedLinearIntegration = Effect.fn("test.seedLinearIntegration")(function* (
  linear: WorkspaceLinearIntegrationState | null,
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "write-back-emoji-linear",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      installedByMemberId: BRUNO_MEMBER_ID,
      metadata: linear === null ? {} : { linear },
      linearProviderSpecifics: {
        create: {
          accessToken: "workspace-token",
          refreshToken: "refresh-token",
          scope: "read,write,comments:create",
        },
      },
    },
  });
});

describe("writeBackTitlePrefix", () => {
  it.effect("marks a GitHub pull request with the served asset and looks nothing up", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* seedLinearIntegration(PROVISIONED);

      const prefix = yield* writeBackTitlePrefix({
        event: pullRequestEvent,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(prefix).toBe(GITHUB_MARK);
      expect(requests).toHaveLength(0);
    }).pipe(inProduction, Effect.provide(emojiLayer({ payload: {}, requests })));
  });

  it.effect("prefixes the heading while the provisioned emoji is still in the workspace", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* seedLinearIntegration(PROVISIONED);

      const prefix = yield* writeBackTitlePrefix({
        event: issueEvent,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(prefix).toBe(":reintersect:");
      expect(requests).toHaveLength(1);
    }).pipe(
      Effect.provide(emojiLayer({ payload: { data: { emojis: { nodes: [EMOJI] } } }, requests })),
    );
  });

  it.effect("drops the prefix once someone deletes the emoji in Linear", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* seedLinearIntegration(PROVISIONED);

      const prefix = yield* writeBackTitlePrefix({
        event: issueEvent,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(prefix).toBe("");
    }).pipe(Effect.provide(emojiLayer({ payload: { data: { emojis: { nodes: [] } } }, requests })));
  });

  it.effect("skips the lookup for a workspace that never provisioned the emoji", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* seedLinearIntegration(null);

      const prefix = yield* writeBackTitlePrefix({
        event: issueEvent,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(prefix).toBe("");
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(emojiLayer({ payload: {}, requests })));
  });

  it.effect("keeps the prefix when the lookup itself fails", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* seedLinearIntegration(PROVISIONED);

      const prefix = yield* writeBackTitlePrefix({
        event: issueEvent,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(prefix).toBe(":reintersect:");
    }).pipe(
      Effect.provide(
        emojiLayer({ payload: { errors: [{ message: "Access denied" }] }, requests, status: 500 }),
      ),
    );
  });
});
