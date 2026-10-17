import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectInviteInvalidError } from "@reintersect/effect/errors";
import {
  AgentEnvironmentEncryptionError,
  connectJoinPath,
  connectJoinUrl,
} from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { revokeChatInstallation } from "@reintersect/effect/services/connect";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { Array, Effect, Exit, Layer, Option, Redacted } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { chatInstallHandoffStore, chatInstallStateStore } from "#connect/chat/installSession";
import { readOneTime, takeOneTime } from "#connect/oneTimeStore";
import { beginSlackInstall, completeSlackInstall } from "./slackOAuth";
import {
  EncryptionTestLayer,
  installSlackFromInvite,
  makeSlackFake,
  SLACK_BOT_TOKEN,
  SLACK_GRANT,
  SLACK_TEAM_ICON_URL,
  seedSlackInvite,
} from "./slackTestFixtures";

const ServerLayer = createServerTestLayer({ seed: true });

const REINSTALLED_BOT_TOKEN = "xoxb-connect-reinstalled";

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(ServerLayer, EncryptionTestLayer, slack.layer);

const SealingFailsLayer = Layer.effect(
  AgentEnvironmentEncryption,
  Effect.map(AgentEnvironmentEncryption, (live) =>
    AgentEnvironmentEncryption.make({
      ...live,
      encryptSlackConnectBotToken: () =>
        Effect.fail(new AgentEnvironmentEncryptionError({ message: "Sealing failed" })),
    }),
  ),
).pipe(Layer.provide(EncryptionTestLayer));

describe("beginSlackInstall", () => {
  it.effect("stores a single-use state that points back at the invite", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const { connectionId, token } = yield* seedSlackInvite;

      const { authorizeUrl } = yield* beginSlackInstall({ token });

      const url = new URL(authorizeUrl);
      const state = url.searchParams.get("state") ?? "";

      expect(url.searchParams.get("redirect_uri")).toMatch(/\/connect\/slack\/oauth\/callback$/);
      expect(state).toMatch(/^[\w-]{43}$/);
      expect(
        yield* takeOneTime({ store: chatInstallStateStore("slack"), id: state }),
      ).toStrictEqual(Option.some({ inviteToken: token, connectionId }));
      expect(
        yield* takeOneTime({ store: chatInstallStateStore("slack"), id: state }),
      ).toStrictEqual(Option.none());
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("rejects an unknown invite", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(beginSlackInstall({ token: "missing" }));

      expect(exit).toStrictEqual(Exit.fail(new ConnectInviteInvalidError({ reason: "unknown" })));
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("counts the Slack path under an anonymous id that never carries the token", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, token } = yield* seedSlackInvite;

      yield* beginSlackInstall({ token });

      const chosen = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_join_path_chosen",
      );

      expect(chosen).toMatchObject([
        {
          distinctId: expect.stringMatching(/^connect-join:[0-9a-f]{64}$/u),
          properties: { target_connection_id: connectionId, path: "slack" },
        },
      ]);
      expect(JSON.stringify(chosen)).not.toContain(token);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("still starts the install when analytics fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { token } = yield* seedSlackInvite;

      yield* posthog.failCaptures;

      const { authorizeUrl } = yield* beginSlackInstall({ token });

      expect(new URL(authorizeUrl).searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("counts nothing when the invite can't start an install", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* Effect.exit(beginSlackInstall({ token: "missing" }));

      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_join_path_chosen",
        ),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});

describe("completeSlackInstall", () => {
  it.effect(
    "exchanges the code, stores the encrypted bot token and redirects to the picker",
    () => {
      const slack = makeSlackFake();

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const encryption = yield* AgentEnvironmentEncryption;

        const { token } = yield* seedSlackInvite;

        const { redirectUrl, nonce } = yield* installSlackFromInvite(token);

        const handoff = yield* readOneTime({ store: chatInstallHandoffStore("slack"), id: nonce });
        const installation = yield* db.connectChatInstallation.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID, externalWorkspaceId: "T0ACME" },
          include: { secret: true },
        });
        const envelope = installation.secret?.tokenEnvelope ?? "";
        const decrypted = yield* encryption.decryptSlackConnectBotToken({
          installationId: installation.id,
          envelope,
        });

        expect(redirectUrl).toBe(
          new URL(
            `${connectJoinPath(token)}/slack?install=${encodeURIComponent(nonce)}`,
            appUrl,
          ).toString(),
        );
        expect(handoff).toStrictEqual(
          Option.some({
            installationId: installation.id,
            inviteToken: token,
            installerUserId: "U0INSTALLER",
          }),
        );
        expect(installation).toMatchObject({
          provider: "slack",
          externalWorkspaceName: "Acme",
          externalWorkspaceDomain: "acme",
          externalWorkspaceIconUrl: SLACK_TEAM_ICON_URL,
          slackEnterpriseId: null,
          appId: "A0CONNECT",
          botId: "U0BOT",
          botUserId: "U0BOT",
          scopes: ["channels:read", "chat:write", "pins:write"],
          status: "pendingChannel",
          installedByExternalUserId: "U0INSTALLER",
        });
        expect(envelope).not.toBe("");
        expect(envelope).not.toContain(SLACK_BOT_TOKEN);
        expect(Redacted.value(decrypted)).toBe(SLACK_BOT_TOKEN);
        expect(slack.calls.map(({ method }) => method)).toStrictEqual(["connectExchangeCode"]);
      }).pipe(Effect.provide(withSlack(slack)));
    },
  );

  it.effect("reuses the installation for a second connection in the same workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const first = yield* seedSlackInvite;
      const second = yield* seedSlackInvite;

      yield* installSlackFromInvite(first.token);
      yield* installSlackFromInvite(second.token);

      expect(
        yield* db.connectChatInstallation.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
      ).toBe(1);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("reactivates a revoked installation with the new bot token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;

      const { token } = yield* seedSlackInvite;

      yield* installSlackFromInvite(token);

      const { id: installationId } = yield* db.connectChatInstallation.findFirstOrThrow({
        where: { organizationId: REINTERSECT_ORG_ID, externalWorkspaceId: "T0ACME" },
      });

      yield* revokeChatInstallation({ installationId, reason: "app_uninstalled" });
      yield* installSlackFromInvite(token).pipe(
        Effect.provide(
          makeSlackFake({
            connectExchangeCode: () =>
              Effect.succeed({ ...SLACK_GRANT, accessToken: Redacted.make(REINSTALLED_BOT_TOKEN) }),
          }).layer,
        ),
      );

      const installation = yield* db.connectChatInstallation.findUniqueOrThrow({
        where: { id: installationId },
        include: { secret: true },
      });
      const decrypted = yield* encryption.decryptSlackConnectBotToken({
        installationId,
        envelope: installation.secret?.tokenEnvelope ?? "",
      });

      expect(
        yield* db.connectChatInstallation.count({ where: { externalWorkspaceId: "T0ACME" } }),
      ).toBe(1);
      expect(installation).toMatchObject({ status: "pendingChannel", revokedAt: null });
      expect(Redacted.value(decrypted)).toBe(REINSTALLED_BOT_TOKEN);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("keeps the granted token when storing the installation fails", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedSlackInvite;

      const { redirectUrl } = yield* installSlackFromInvite(token);

      expect(redirectUrl).toBe(`${connectJoinUrl({ shareUrl, token })}?slack=failed`);
      expect(slack.calls.map(({ method }) => method)).toStrictEqual(["connectExchangeCode"]);
      expect(yield* db.connectChatInstallation.count({})).toBe(0);
    }).pipe(Effect.provide(Layer.mergeAll(ServerLayer, SealingFailsLayer, slack.layer)));
  });

  it.effect("sends a denied install back to the join page without exchanging", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedSlackInvite;
      const { authorizeUrl } = yield* beginSlackInstall({ token });

      const { redirectUrl } = yield* completeSlackInstall({
        state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
        code: Option.none(),
        error: Option.some("access_denied"),
      });

      expect(redirectUrl).toBe(`${connectJoinUrl({ shareUrl, token })}?slack=denied`);
      expect(slack.calls).toStrictEqual([]);
      expect(yield* db.connectChatInstallation.count({})).toBe(0);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("sends an unknown or replayed state to the expired landing", () =>
    Effect.gen(function* () {
      const { redirectUrl } = yield* completeSlackInstall({
        state: Option.some("not-a-state"),
        code: Option.some("code-1"),
        error: Option.none(),
      });

      expect(redirectUrl).toBe(new URL("/connect/join?slack=expired", shareUrl).toString());
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});
