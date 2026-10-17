import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { Discord, DiscordTransport, RedisClientService } from "@reintersect/effect/services";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer } from "effect";
import { Paid } from "#middleware/paid/definition";

export const DISCORD_TEST_API = "https://discord.com/api/v10";

export const discordAdmin = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "owner",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

export const pglitePrismaLayer = () =>
  PrismaService.Default.pipe(
    Layer.provide(
      createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
    ),
  );

export const memoryRedisLayer = () => {
  const values = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => values.get(key) ?? null),
    set: (key: string, value: string | object) =>
      Effect.sync(() => {
        values.set(key, typeof value === "string" ? value : JSON.stringify(value));
        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (values.delete(key) ? 1 : 0)),
  } as unknown as RedisClientService);
};

export interface SentDiscordRequest {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
}

export const discordReply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "content-type": "application/json" },
  });

export const stubDiscord = (replies: ReadonlyArray<() => Response>) => {
  const sent: Array<SentDiscordRequest> = [];
  const queue = [...replies];

  const makeRequest: DiscordTransport["makeRequest"] = (url, init) => {
    sent.push({ url, method: init.method ?? "GET", body: init.body });
    const next = queue.shift();

    if (next === undefined) return Promise.reject(new Error("No stubbed Discord response left"));

    const response = next();

    return Promise.resolve({
      body: null,
      bodyUsed: false,
      headers: response.headers,
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      arrayBuffer: () => response.arrayBuffer(),
      json: () => response.json(),
      text: () => response.text(),
    });
  };

  const layer = Discord.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["DISCORD_IMPORT_CLIENT_ID", "client-1"],
            ["DISCORD_IMPORT_CLIENT_SECRET", "client-secret"],
            ["DISCORD_IMPORT_BOT_TOKEN", "bot-token"],
          ]),
        ),
      ),
    ),
  );

  return { sent, layer };
};

export const exchangeReplies = (guild = { id: "G1", name: "Acme", icon: "icon-hash" }) => [
  () =>
    discordReply(200, {
      access_token: "user-token",
      token_type: "Bearer",
      expires_in: 604_800,
      refresh_token: "refresh-token",
      scope: "bot identify",
      guild: { ...guild, owner_id: "U9", roles: [] },
    }),
  () => discordReply(200, { id: "U1", username: "ada", global_name: null }),
  () => discordReply(200, {}),
];

export const seedDiscordImport = (data: Partial<Prisma.ChatImportUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        createdByMemberId: AUSTIN_MEMBER_ID,
        provider: "discord",
        source: "oauth",
        ...data,
      },
    }),
  );
