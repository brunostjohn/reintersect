import type { RedisClientService } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { APIError } from "better-auth";
import { Effect, Layer, ManagedRuntime } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  memoryRedisLayer,
  pglitePrismaLayer,
  seedDiscordImport,
} from "#chatImport/discord/testing";
import { discordSocialProvider, enforceDiscordSignup } from "./discordSignup";
import { startDiscordJoin } from "./intent";

type JoinEffect = Effect.Effect<unknown, unknown, PrismaService | RedisClientService>;

const harness = vi.hoisted(() => ({
  open: new Set<string>(),
  pending: [] as string[],
  oauthState: null as Record<string, unknown> | null,
  run: (_effect: unknown): Promise<unknown> => Promise.reject(new Error("No test runtime")),
}));

vi.mock("#auth/waitlist", () => ({
  canCreateUserWithEmail: (email: string) => Promise.resolve(harness.open.has(email)),
  addPendingWaitlistEmail: (email: string) => {
    harness.pending.push(email);

    return Promise.resolve();
  },
}));

vi.mock("#effects", () => ({
  ReintersectRuntime: { runPromise: (effect: unknown) => harness.run(effect) },
}));

vi.mock("better-auth/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/api")>()),
  getOAuthState: () => Promise.resolve(harness.oauthState),
}));

const DISCORD_CALLBACK = { path: "/callback/:id", params: { id: "discord" } };

const TOKEN = "join-token";

const EMAIL = "ada@example.com";

const makeRuntime = () =>
  ManagedRuntime.make(Layer.mergeAll(pglitePrismaLayer(), memoryRedisLayer()));

const runtimes: Array<ReturnType<typeof makeRuntime>> = [];

const startJoin = async () => {
  const runtime = makeRuntime();

  runtimes.push(runtime);
  harness.run = (effect) => runtime.runPromise(effect as JoinEffect);

  const { intent } = await runtime.runPromise(
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({ joinToken: TOKEN, sourceWorkspaceId: "G1" });

      yield* db.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: "D1",
          displayName: "Ada",
          inviteDecision: "invite",
        },
      });

      return yield* startDiscordJoin(TOKEN);
    }),
  );

  return intent;
};

const discordUser = (discordUserId: string) => ({
  email: EMAIL,
  emailVerified: true,
  discordUserId,
});

beforeEach(() => {
  harness.open.clear();
  harness.pending.length = 0;
  harness.oauthState = null;
});

afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
});

describe("discordSocialProvider", () => {
  it("stays off until both the client id and secret are configured", () => {
    expect(discordSocialProvider({})).toStrictEqual({});
    expect(discordSocialProvider({ DISCORD_IMPORT_CLIENT_ID: "client-1" })).toStrictEqual({});
    expect(
      discordSocialProvider({
        DISCORD_IMPORT_CLIENT_ID: "",
        DISCORD_IMPORT_CLIENT_SECRET: "secret",
      }),
    ).toStrictEqual({});
  });

  it("asks Discord for the identity and email only and keeps the Discord id for sign-up", () => {
    const provider = discordSocialProvider({
      DISCORD_IMPORT_CLIENT_ID: "client-1",
      DISCORD_IMPORT_CLIENT_SECRET: "secret",
    });

    expect(provider).toStrictEqual({
      discord: {
        clientId: "client-1",
        clientSecret: "secret",
        disableDefaultScope: true,
        scope: ["identify", "email"],
        mapProfileToUser: expect.any(Function),
      },
    });
    expect("discord" in provider && provider.discord.mapProfileToUser({ id: "D1" })).toStrictEqual({
      discordUserId: "D1",
    });
  });
});

describe("enforceDiscordSignup", () => {
  it("lets a person on an open join list sign up through their join intent", async () => {
    harness.oauthState = { discordJoinIntent: await startJoin() };

    await expect(
      enforceDiscordSignup(discordUser("D1"), DISCORD_CALLBACK),
    ).resolves.toBeUndefined();
    expect(harness.pending).toStrictEqual([]);
  });

  it("waitlists someone who has the link but is not on the list", async () => {
    harness.oauthState = { discordJoinIntent: await startJoin() };

    await expect(enforceDiscordSignup(discordUser("D2"), DISCORD_CALLBACK)).rejects.toMatchObject({
      body: { message: "waitlist_required" },
    });
    expect(harness.pending).toStrictEqual([EMAIL]);
  });

  it("falls back to the waitlist rule without a join intent", async () => {
    await startJoin();

    await expect(enforceDiscordSignup(discordUser("D1"), DISCORD_CALLBACK)).rejects.toThrow(
      APIError,
    );
    expect(harness.pending).toStrictEqual([EMAIL]);

    harness.open.add(EMAIL);

    await expect(
      enforceDiscordSignup(discordUser("D1"), DISCORD_CALLBACK),
    ).resolves.toBeUndefined();
  });

  it("refuses an unverified Discord email and ignores every other sign-in method", async () => {
    await expect(
      enforceDiscordSignup({ email: EMAIL, emailVerified: false }, DISCORD_CALLBACK),
    ).rejects.toMatchObject({ body: { message: "unverified_discord_email" } });
    await expect(
      enforceDiscordSignup(
        { email: EMAIL, emailVerified: false },
        { path: "/callback/:id", params: { id: "google" } },
      ),
    ).resolves.toBeUndefined();
    await expect(
      enforceDiscordSignup({ email: EMAIL, emailVerified: true }, { path: "/sign-in/email-otp" }),
    ).resolves.toBeUndefined();
    expect(harness.pending).toStrictEqual([]);
  });
});
