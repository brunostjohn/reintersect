import type { ConnectViewTarget } from "#connect/viewContext";
import type { ViewerChatPeer } from "./types";
import { RateLimiter } from "@effect/experimental";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect, DiscordTransport } from "@reintersect/effect/services";
import {
  SlackEmulator,
  type SlackEmulatorPersonName,
  SlackEmulatorTestLayer,
} from "@reintersect/effect/test/slackEmulator";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { beginViewerSignIn } from "./begin";
import { completeViewerSignIn } from "./callback";
import { createViewerSession } from "./session";

export const ROSTER_SYNCED_AT = new Date("2026-09-01T12:00:00.000Z");

export const TEST_BROWSER_BINDING = hashSecret("viewer-browser-nonce");

export const ViewAuthServerLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

export interface DiscordSignInUser {
  readonly id: string;
  readonly username: string;
  readonly global_name: string | null;
  readonly avatar: string | null;
}

const discordReply = (body: unknown) => {
  const response = new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

  return {
    body: null,
    bodyUsed: false,
    headers: response.headers,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    arrayBuffer: () => response.arrayBuffer(),
    json: () => response.json(),
    text: () => response.text(),
  };
};

export const discordSignInLayer = (user: DiscordSignInUser) => {
  const makeRequest: DiscordTransport["makeRequest"] = (url) =>
    Promise.resolve(
      discordReply(
        url.endsWith("/users/@me")
          ? user
          : { access_token: "discord-user-token", token_type: "Bearer", scope: "identify" },
      ),
    );

  return DiscordConnect.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["DISCORD_CONNECT_CLIENT_ID", "connect-app"],
            ["DISCORD_CONNECT_CLIENT_SECRET", "connect-secret"],
          ]),
        ),
      ),
    ),
  );
};

export const ViewAuthEmulatedLayer = Layer.mergeAll(
  ViewAuthServerLayer,
  SlackEmulatorTestLayer,
  discordSignInLayer({ id: "D_ADA", username: "ada", global_name: "Ada", avatar: null }),
);

export interface SeedRosterMemberOptions {
  readonly peerId: string;
  readonly externalUserId: string;
  readonly state?: "present" | "left";
}

export const seedRosterMember = ({
  peerId,
  externalUserId,
  state = "present",
}: SeedRosterMemberOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember.create({
      data: { peerId, externalUserId, displayName: externalUserId, state },
    }),
  );

export const markRosterSynced = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.update({
      where: { id: peerId },
      data: { rosterSyncedAt: ROSTER_SYNCED_AT },
    }),
  );

export interface SeedViewerSessionOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly peerId: string;
  readonly externalUserId: string;
}

export const seedViewerSession = ({
  connectionId,
  linkNonce,
  peerId,
  externalUserId,
}: SeedViewerSessionOptions) =>
  createViewerSession({
    connectionId,
    linkNonce,
    peer: {
      id: peerId,
      provider: "slack",
      rosterSyncedAt: ROSTER_SYNCED_AT,
    } satisfies ViewerChatPeer,
    identity: { externalUserId, displayName: "Aaron", avatarUrl: null },
  }).pipe(Effect.map(({ token }) => ({ token, authorization: `Bearer ${token}` })));

export interface SignInWithSlackOptions extends ConnectViewTarget {
  readonly person: SlackEmulatorPersonName;
}

export const signInWithSlack = Effect.fn("test.connect.viewAuth.signInWithSlack")(function* ({
  connectionId,
  key,
  person,
}: SignInWithSlackOptions) {
  const emulator = yield* SlackEmulator;

  const { redirectUrl: authorizeUrl } = yield* beginViewerSignIn({
    connectionId,
    key,
    binding: TEST_BROWSER_BINDING,
  });
  const consent = yield* emulator.signIn({ authorizeUrl, person });
  const { redirectUrl } = yield* completeViewerSignIn({
    provider: "slack",
    state: Option.some(consent.state),
    code: Option.some(consent.code),
    error: Option.none(),
  });

  return { url: new URL(redirectUrl), consent };
});
