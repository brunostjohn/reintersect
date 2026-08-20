import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { McpWorkspace } from "#mcp/services/workspace";

interface Member {
  id: string;
  userId: string;
  organizationId: string;
  deactivated: boolean;
  organization: { name: string };
}

interface World {
  members: Member[];
  selection: { organizationId: string } | null;
  lastOrg: string | null;
  cache: Map<string, string>;
  upserts: Array<{ create: { organizationId: string } }>;
}

const makeMember = (options: {
  id: string;
  organizationId: string;
  deactivated?: boolean;
}): Member => ({
  id: options.id,
  userId: "user_1",
  organizationId: options.organizationId,
  deactivated: options.deactivated ?? false,
  organization: { name: `Org ${options.organizationId}` },
});

const makeWorld = (overrides: Partial<World>): World => ({
  members: [],
  selection: null,
  lastOrg: null,
  cache: new Map(),
  upserts: [],
  ...overrides,
});

const workspaceLayer = (world: World) => {
  const prisma = Layer.succeed(PrismaService, {
    member: {
      findFirst: (args: {
        where: { userId: string; organizationId?: string; deactivated?: boolean };
      }) =>
        Effect.succeed(
          world.members.find(
            (member) =>
              member.userId === args.where.userId &&
              (args.where.organizationId === undefined ||
                member.organizationId === args.where.organizationId) &&
              (args.where.deactivated === undefined ||
                member.deactivated === args.where.deactivated),
          ) ?? null,
        ),
    },
    mcpWorkspaceSelection: {
      findUnique: () => Effect.succeed(world.selection),
      upsert: (args: { create: { organizationId: string } }) =>
        Effect.sync(() => {
          world.upserts.push(args);

          return args.create;
        }),
    },
  } as unknown as PrismaService);
  const redis = Layer.succeed(RedisClientService, {
    get: (key: string) =>
      Effect.succeed(key.includes("lastOrg") ? world.lastOrg : (world.cache.get(key) ?? null)),
    set: (key: string, value: string) =>
      Effect.sync(() => {
        world.cache.set(key, value);
      }),
  } as unknown as RedisClientService);

  return McpWorkspace.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(prisma, redis, RedisKeyValueStoreLayer.pipe(Layer.provide(redis))),
    ),
  );
};

const resolveWith = (world: World) =>
  McpWorkspace.pipe(
    Effect.flatMap((workspace) => workspace.resolve("user_1", "client_1")),
    Effect.provide(workspaceLayer(world)),
  );

describe("McpWorkspace", () => {
  it.effect("resolves the persisted selection when the membership is still active", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [makeMember({ id: "member_2", organizationId: "org_2" })],
        selection: { organizationId: "org_2" },
      });

      const binding = yield* resolveWith(world);

      expect(Option.getOrNull(binding)).toEqual({
        userId: "user_1",
        memberId: "member_2",
        orgId: "org_2",
      });
      expect(world.upserts).toHaveLength(0);
    }),
  );

  it.effect("falls back to the lastOrg hint when the selection is stale", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [makeMember({ id: "member_3", organizationId: "org_3" })],
        selection: { organizationId: "org_gone" },
        lastOrg: "org_3",
      });

      const binding = yield* resolveWith(world);

      expect(Option.getOrNull(binding)).toEqual({
        userId: "user_1",
        memberId: "member_3",
        orgId: "org_3",
      });
      expect(world.upserts).toHaveLength(1);
      expect(world.upserts[0]?.create.organizationId).toBe("org_3");
    }),
  );

  it.effect("seeds from the first membership when no selection or hint exists", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [
          makeMember({ id: "member_1", organizationId: "org_1" }),
          makeMember({ id: "member_2", organizationId: "org_2" }),
        ],
      });

      const binding = yield* resolveWith(world);

      expect(Option.getOrNull(binding)).toEqual({
        userId: "user_1",
        memberId: "member_1",
        orgId: "org_1",
      });
      expect(world.upserts).toHaveLength(1);
    }),
  );

  it.effect("resolves to none when the user has no active memberships", () =>
    Effect.gen(function* () {
      const world = makeWorld({ lastOrg: "org_1" });

      const binding = yield* resolveWith(world);

      expect(Option.isNone(binding)).toBe(true);
      expect(world.upserts).toHaveLength(0);
    }),
  );

  it.effect("skips deactivated memberships across the whole resolution cascade", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [makeMember({ id: "member_1", organizationId: "org_1", deactivated: true })],
        selection: { organizationId: "org_1" },
        lastOrg: "org_1",
      });

      const binding = yield* resolveWith(world);

      expect(Option.isNone(binding)).toBe(true);
      expect(world.upserts).toHaveLength(0);
      expect(world.cache.size).toBe(0);
    }),
  );

  it.effect("reads the binding a previous resolve cached under the same key", () =>
    Effect.gen(function* () {
      const cache = new Map<string, string>();
      const warm = makeWorld({
        cache,
        members: [makeMember({ id: "member_2", organizationId: "org_2" })],
        selection: { organizationId: "org_2" },
      });

      yield* resolveWith(warm);

      expect(cache.size).toBe(1);

      const cold = makeWorld({ cache });
      const binding = yield* resolveWith(cold);

      expect(Option.getOrNull(binding)).toEqual({
        userId: "user_1",
        memberId: "member_2",
        orgId: "org_2",
      });
      expect(cold.upserts).toHaveLength(0);
    }),
  );

  it.effect("set rejects workspaces the user is not an active member of", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [makeMember({ id: "member_1", organizationId: "org_1" })],
      });

      const exit = yield* McpWorkspace.pipe(
        Effect.flatMap((workspace) =>
          workspace.set({ userId: "user_1", clientId: "client_1", organizationId: "org_2" }),
        ),
        Effect.provide(workspaceLayer(world)),
        Effect.exit,
      );

      const failure = Exit.isFailure(exit)
        ? Option.getOrNull(Cause.failureOption(exit.cause))
        : null;

      expect(failure?._tag).toBe("UnauthorizedError");
      expect(world.upserts).toHaveLength(0);
    }),
  );

  it.effect("set persists the new binding for active members", () =>
    Effect.gen(function* () {
      const world = makeWorld({
        members: [makeMember({ id: "member_1", organizationId: "org_1" })],
      });

      const binding = yield* McpWorkspace.pipe(
        Effect.flatMap((workspace) =>
          workspace.set({ userId: "user_1", clientId: "client_1", organizationId: "org_1" }),
        ),
        Effect.provide(workspaceLayer(world)),
      );

      expect(binding).toEqual({
        userId: "user_1",
        memberId: "member_1",
        orgId: "org_1",
        orgName: "Org org_1",
      });
      expect(world.upserts).toHaveLength(1);
    }),
  );
});
