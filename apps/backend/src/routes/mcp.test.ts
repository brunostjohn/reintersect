import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { CurrentSessionAndUser, SessionAndUser } from "#middleware/auth/definition";
import { McpRPCLive } from "#routes/mcp";
import { McpRPC } from "#rpc";

const NOW = new Date("2026-08-21T12:00:00.000Z");

interface StoredSelection {
  readonly id: string;
  readonly userId: string;
  readonly clientId: string;
  readonly clientName: string | null;
  readonly clientVersion: string | null;
  readonly lastUsedAt: Date | null;
  readonly createdAt: Date;
  readonly client: { readonly name: string; readonly icon: string | null };
}

interface StoredToken {
  readonly userId: string;
  readonly clientId: string;
  readonly refreshTokenExpiresAt: Date;
}

interface World {
  selections: StoredSelection[];
  tokens: StoredToken[];
  consents: Array<{ userId: string; clientId: string }>;
  clearedBindings: string[];
}

const storedSelection = (overrides: Partial<StoredSelection> = {}): StoredSelection => ({
  id: "sel_claude",
  userId: "user_1",
  clientId: "client_claude",
  clientName: "claude-code",
  clientVersion: "2.1.4",
  lastUsedAt: new Date(NOW.getTime() - 60_000),
  createdAt: new Date(NOW.getTime() - 86_400_000),
  client: { name: "Claude Code", icon: null },
  ...overrides,
});

const makeWorld = (overrides: Partial<World> = {}): World => ({
  selections: [storedSelection()],
  tokens: [
    {
      userId: "user_1",
      clientId: "client_claude",
      refreshTokenExpiresAt: new Date(NOW.getTime() + 86_400_000),
    },
  ],
  consents: [{ userId: "user_1", clientId: "client_claude" }],
  clearedBindings: [],
  ...overrides,
});

interface ScopedWhere {
  readonly userId?: string;
  readonly clientId?: string | { readonly in: string[] };
}

const matchesScope = (row: { userId: string; clientId: string }, where: ScopedWhere) => {
  if (where.userId !== undefined && row.userId !== where.userId) return false;
  if (where.clientId === undefined) return true;
  if (typeof where.clientId === "string") return row.clientId === where.clientId;

  return where.clientId.in.includes(row.clientId);
};

const prismaStub = (world: World) =>
  Layer.succeed(PrismaService, {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    mcpWorkspaceSelection: {
      findMany: ({ where }: { where: ScopedWhere }) =>
        Effect.succeed(world.selections.filter((row) => matchesScope(row, where))),
      findUnique: ({
        where: { userId_clientId },
      }: {
        where: { userId_clientId: { userId: string; clientId: string } };
      }) =>
        Effect.succeed(world.selections.find((row) => matchesScope(row, userId_clientId)) ?? null),
      delete: ({ where: { id } }: { where: { id: string } }) =>
        Effect.sync(() => {
          world.selections = world.selections.filter((row) => row.id !== id);

          return { id };
        }),
    },
    oAuthAccessToken: {
      findMany: ({ where }: { where: ScopedWhere }) =>
        Effect.succeed(world.tokens.filter((row) => matchesScope(row, where))),
      deleteMany: ({ where }: { where: ScopedWhere }) =>
        Effect.sync(() => {
          world.tokens = world.tokens.filter((row) => !matchesScope(row, where));

          return { count: 0 };
        }),
    },
    oAuthConsent: {
      deleteMany: ({ where }: { where: ScopedWhere }) =>
        Effect.sync(() => {
          world.consents = world.consents.filter((row) => !matchesScope(row, where));

          return { count: 0 };
        }),
    },
  } as unknown as PrismaService);

const sessionFor = (userId: string) =>
  new SessionAndUser({
    session: { userId },
    user: { id: userId, email: `${userId}@example.com` },
  });

const redisStub = (world: World) =>
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.void,
    delete: (key: string) =>
      Effect.sync(() => {
        world.clearedBindings.push(key);

        return 1;
      }),
  } as unknown as RedisClientService);

const infraStub = (world: World) => {
  const redis = redisStub(world);

  return Layer.mergeAll(
    prismaStub(world),
    redis,
    RedisKeyValueStoreLayer.pipe(Layer.provide(redis)),
    AnalyticsTestLayer,
  );
};

const runHandler = <A, E>(
  name: "ListMcpConnections" | "DisconnectMcpClient",
  world: World,
  use: (handler: never) => Effect.Effect<A, E, never>,
) =>
  McpRPC.accessHandler(name).pipe(
    Effect.flatMap((handler) => use(handler as never)),
    Effect.provide(McpRPCLive.pipe(Layer.provide(infraStub(world)))),
  );

const listFor = (world: World, userId: string) =>
  runHandler("ListMcpConnections", world, (handler) =>
    (handler as unknown as () => Effect.Effect<ReadonlyArray<Record<string, unknown>>>)(),
  ).pipe(Effect.provideService(CurrentSessionAndUser, sessionFor(userId)));

const disconnectFor = (world: World, userId: string, clientId: string) =>
  runHandler("DisconnectMcpClient", world, (handler) =>
    (
      handler as unknown as (payload: {
        clientId: string;
      }) => Effect.Effect<void, { readonly _tag: string }>
    )({ clientId }),
  ).pipe(Effect.provideService(CurrentSessionAndUser, sessionFor(userId)));

describe("McpRPC connections", () => {
  it.effect(
    "lists the caller's own connections without any token material",
    Effect.fn(function* () {
      const [connection, ...rest] = yield* listFor(makeWorld(), "user_1");

      expect(rest).toHaveLength(0);
      expect(connection).toStrictEqual({
        clientId: "client_claude",
        name: "Claude Code",
        icon: null,
        clientName: "claude-code",
        clientVersion: "2.1.4",
        connectedAt: new Date(NOW.getTime() - 86_400_000),
        lastUsedAt: new Date(NOW.getTime() - 60_000),
        status: "connected",
      });
    }),
  );

  it.effect(
    "hides connections that belong to another user",
    Effect.fn(function* () {
      expect(yield* listFor(makeWorld(), "user_intruder")).toStrictEqual([]);
    }),
  );

  it.effect(
    "reports a client whose refresh token has lapsed as expired",
    Effect.fn(function* () {
      const world = makeWorld({ tokens: [] });

      const [connection] = yield* listFor(world, "user_1");

      expect(connection?.status).toBe("expired");
    }),
  );

  it.effect(
    "clears tokens, consent, the selection, and the cached binding on disconnect",
    Effect.fn(function* () {
      const world = makeWorld();

      yield* disconnectFor(world, "user_1", "client_claude");

      expect(world.tokens).toStrictEqual([]);
      expect(world.consents).toStrictEqual([]);
      expect(world.selections).toStrictEqual([]);
      expect(world.clearedBindings).toStrictEqual([
        expect.stringContaining("user_1::client_claude"),
      ]);
    }),
  );

  it.effect(
    "refuses to disconnect a client the caller has not connected",
    Effect.fn(function* () {
      const world = makeWorld();

      const error = yield* disconnectFor(world, "user_intruder", "client_claude").pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
      expect(world.tokens).toHaveLength(1);
      expect(world.selections).toHaveLength(1);
    }),
  );
});
