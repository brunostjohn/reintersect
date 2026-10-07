import type {
  SlackBotGrant,
  SlackConversation,
  SlackResponseMessage,
  SlackTeamInfo,
} from "@reintersect/effect/services";
import type { Paid } from "#middleware/paid/definition";
import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { SlackApiError, SlackPlatformCause } from "@reintersect/effect/errors";
import {
  AgentEnvironmentEncryption,
  DiscordConnect,
  DiscordTransport,
  Slack,
  SlackEventVerifier,
} from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Stream } from "effect";
import { createHostConnection } from "./peers";
import { chooseChannel } from "./slackChannels";
import { beginSlackInstall, completeSlackInstall } from "./slackOAuth";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
} from "./testFixtures";

type SlackService = Parameters<typeof Slack.make>[0];

export const SLACK_BOT_TOKEN = "xoxb-connect-secret";

export const SLACK_TEAM_ICON_URL = "https://avatars.slack-edge.com/acme_132.png";

export const slackPostTs = (index: number) =>
  `1790000000.${String((index + 1) * 100).padStart(6, "0")}`;

export const SLACK_NOTICE_TS = slackPostTs(0);

export const SLACK_GRANT = {
  accessToken: Redacted.make(SLACK_BOT_TOKEN),
  botUserId: "U0BOT",
  appId: "A0CONNECT",
  teamId: "T0ACME",
  teamName: "",
  enterpriseId: Option.none(),
  scopes: ["channels:read", "chat:write", "pins:write"],
  installedBySlackUserId: "U0INSTALLER",
} satisfies SlackBotGrant;

const SLACK_TEAM = {
  id: "T0ACME",
  name: "Acme",
  domain: "acme",
  emailDomain: Option.none(),
  iconUrl: Option.some(SLACK_TEAM_ICON_URL),
} satisfies SlackTeamInfo;

interface ConversationFixture {
  readonly id: string;
  readonly name: string;
  readonly isPrivate?: boolean;
  readonly isArchived?: boolean;
  readonly isMember?: boolean;
  readonly memberCount?: number;
}

const conversation = ({
  id,
  name,
  isPrivate = false,
  isArchived = false,
  isMember = false,
  memberCount,
}: ConversationFixture) =>
  ({
    id,
    name,
    isPrivate,
    isArchived,
    isGeneral: false,
    isMember,
    memberCount: Option.fromNullable(memberCount),
    topic: "",
    purpose: "",
    createdAt: Option.none(),
    sharedTeamIds: [],
  }) satisfies SlackConversation;

export const SLACK_CONVERSATIONS = [
  conversation({ id: "G0SECRET", name: "secret", isPrivate: true, isMember: true }),
  conversation({ id: "C0RANDOM", name: "random" }),
  conversation({ id: "C0OLD", name: "old", isArchived: true, isMember: true }),
  conversation({ id: "G0HIDDEN", name: "hidden", isPrivate: true }),
  conversation({ id: "C0GENERAL", name: "general", isMember: true, memberCount: 12 }),
];

export interface SlackCall {
  readonly method: string;
  readonly channelId?: string;
  readonly text?: string;
  readonly ts?: string;
  readonly token?: string;
  readonly responseUrl?: string;
  readonly message?: SlackResponseMessage;
}

const channelNotFound = () =>
  Effect.fail(
    new SlackApiError({
      operation: "conversationsInfo",
      cause: new SlackPlatformCause({ code: "channel_not_found" }),
    }),
  );

export const makeSlackFake = (overrides: Partial<SlackService> = {}) => {
  const calls: Array<SlackCall> = [];

  const record = (call: SlackCall) =>
    Effect.sync(() => {
      calls.push(call);
    });

  const service = Slack.make({
    ...makeSlackStub(),
    connectAuthorizeUrl: ({ state, redirectUri }) =>
      Effect.succeed(
        `https://slack.test/oauth/v2/authorize?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirectUri)}`,
      ),
    connectExchangeCode: () =>
      record({ method: "connectExchangeCode" }).pipe(Effect.as(SLACK_GRANT)),
    teamInfo: () => Effect.succeed(SLACK_TEAM),
    revokeToken: (token) => record({ method: "revokeToken", token: Redacted.value(token) }),
    listBotConversations: () => Stream.fromIterable(SLACK_CONVERSATIONS),
    conversationInfo: ({ channelId }) =>
      Option.match(
        Array.findFirst(SLACK_CONVERSATIONS, ({ id }) => id === channelId),
        {
          onNone: channelNotFound,
          onSome: (found) =>
            Effect.succeed({
              id: found.id,
              name: found.name,
              isPrivate: found.isPrivate,
              isArchived: found.isArchived,
              isExtShared: false,
              isMember: found.isMember,
              teamId: Option.none(),
            }),
        },
      ),
    joinConversation: ({ channelId }) =>
      record({ method: "joinConversation", channelId }).pipe(
        Effect.as({ channelId, name: channelId, isPrivate: false }),
      ),
    postBotMessage: ({ channelId, text, token }) =>
      Effect.suspend(() => {
        const ts = slackPostTs(calls.filter(({ method }) => method === "postBotMessage").length);

        return record({
          method: "postBotMessage",
          channelId,
          text,
          token: Redacted.value(token),
        }).pipe(Effect.as({ ts, channel: channelId }));
      }),
    pinMessage: ({ channelId, ts }) =>
      record({ method: "pinMessage", channelId, ts }).pipe(Effect.asVoid),
    unpinMessage: ({ channelId, ts }) =>
      record({ method: "unpinMessage", channelId, ts }).pipe(Effect.asVoid),
    updateMessage: ({ channelId, ts, text, token }) =>
      record({ method: "updateMessage", channelId, ts, text, token: Redacted.value(token) }).pipe(
        Effect.as({ ts }),
      ),
    respond: ({ responseUrl, message }) => record({ method: "respond", responseUrl, message }),
    ...overrides,
  });

  return { calls, layer: Layer.succeed(Slack, service) };
};

const SLACK_SIGNING_SECRET = "slack-connect-signing-secret-fixture";

export const SlackSigningConfigLayer = Layer.setConfigProvider(
  ConfigProvider.fromMap(new Map([["SLACK_CONNECT_SIGNING_SECRET", SLACK_SIGNING_SECRET]])),
);

export const SlackVerifierTestLayer = SlackEventVerifier.Default.pipe(
  Layer.provide(SlackSigningConfigLayer),
);

export interface SignedSlackFormOptions {
  readonly path: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly nowMs: number;
  readonly secret?: string;
}

export const signedSlackFormRequest = ({
  path,
  fields,
  nowMs,
  secret = SLACK_SIGNING_SECRET,
}: SignedSlackFormOptions) => {
  const body = new URLSearchParams(fields).toString();
  const timestamp = String(Math.floor(nowMs / 1000));
  const signature = createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex");

  return new Request(`https://api.reintersect.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": `v0=${signature}`,
    },
    body,
  });
};

export const signedSlackForm = (options: SignedSlackFormOptions) =>
  HttpServerRequest.fromWeb(signedSlackFormRequest(options));

export const EncryptionTestLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const OfflineDiscordConnectLayer = DiscordConnect.DefaultWithoutDependencies.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(
        DiscordTransport,
        DiscordTransport.make({
          makeRequest: () => Promise.reject(new Error("Slack tests never reach Discord")),
        }),
      ),
      Layer.setConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  ),
);

export const SlackConnectTestLayer = Layer.mergeAll(
  EncryptionTestLayer,
  OfflineDiscordConnectLayer,
);

interface HostSlackInviteOptions {
  readonly paid: Paid;
  readonly teamId: string;
}

const hostSlackInvite = ({ paid, teamId }: HostSlackInviteOptions) =>
  createHostConnection({ paid, teamId, backfill: "days30" }).pipe(
    Effect.map((created) => ({
      teamId,
      connectionId: created.connection.id,
      hostPeerId: created.hostPeerId,
      linkNonce: created.connection.secret.linkNonce,
      token: created.invite.token,
    })),
  );

export const seedSlackInvite = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  return yield* hostSlackInvite({ paid: BRUNO_PAID, teamId });
});

export const seedSandboxSlackInvite = Effect.gen(function* () {
  const paid = yield* sandboxBrunoPaid;

  const teamId = yield* seedHostCircle([{ memberId: paid.member.id, role: "owner" }], paid.org.id);

  return yield* hostSlackInvite({ paid, teamId });
});

export const installSlackFromInvite = (token: string) =>
  Effect.gen(function* () {
    const { authorizeUrl } = yield* beginSlackInstall({ token });

    const state = new URL(authorizeUrl).searchParams.get("state") ?? "";
    const { redirectUrl } = yield* completeSlackInstall({
      state: Option.some(state),
      code: Option.some("code-1"),
      error: Option.none(),
    });

    return { redirectUrl, nonce: new URL(redirectUrl).searchParams.get("install") ?? "" };
  });

type SlackInvite = Effect.Effect.Success<ReturnType<typeof hostSlackInvite>>;

export const connectSlackChannel = <E, R>(
  channelId: string,
  seed: Effect.Effect<SlackInvite, E, R>,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const seeded = yield* seed;
    const { nonce } = yield* installSlackFromInvite(seeded.token);

    yield* chooseChannel({ nonce, channelId });

    const peer = yield* db.teamConnectionPeer.findFirstOrThrow({
      where: { connectionId: seeded.connectionId, kind: "slack" },
    });

    return { ...seeded, peer, installationId: peer.chatInstallationId ?? "" };
  });

export interface SeedPendingDeliveryOptions {
  readonly connectionId: string;
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
}

export const seedPendingDelivery = ({
  connectionId,
  sourcePeerId,
  targetPeerId,
}: SeedPendingDeliveryOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.create({
      data: {
        connectionId,
        sourcePeerId,
        targetPeerId,
        objectKind: "post",
        op: "insert",
        sourceRowId: "queued-while-paused",
        sourceRootId: "queued-while-paused",
      },
    }),
  );
