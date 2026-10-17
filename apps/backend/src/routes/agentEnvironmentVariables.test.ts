import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { createAllDbsLayer, PgliteTestService } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Exit, Layer, Redacted } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { AgentEnvironmentVariablesRPC } from "#rpc";
import { AgentEnvironmentVariablesRPCLive } from "./agentEnvironmentVariables";

const encryptionKey = Buffer.alloc(32, 7).toString("base64");

interface ContextOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly role: string;
}

type TestHandler<A> = (input: A) => Effect.Effect<unknown, never>;

const context = (options: ContextOptions) =>
  Layer.succeed(CurrentOrgAndMember, {
    member: {
      id: options.memberId,
      userId: options.userId,
      organizationId: options.orgId,
      role: options.role,
    },
    org: { id: options.orgId, name: "Test" },
    user: { id: options.userId, email: "test@example.com" },
    session: { userId: options.userId, activeOrganizationId: options.orgId },
  } as never);

const run = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  current: Layer.Layer<CurrentOrgAndMember>,
) => {
  const databases = createAllDbsLayer({ seed: true });
  const handlers = AgentEnvironmentVariablesRPCLive.pipe(Layer.provide(databases));

  return effect.pipe(
    Effect.provide(
      Layer.mergeAll(handlers, databases, AgentEnvironmentEncryption.Default, current),
    ),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", encryptionKey]])),
    ),
  );
};

const call = <A>(
  name: Parameters<typeof AgentEnvironmentVariablesRPC.accessHandler>[0],
  payload: A,
) =>
  AgentEnvironmentVariablesRPC.accessHandler(name).pipe(
    Effect.flatMap((handler) => (handler as never as TestHandler<A>)(payload)),
  );

const admin = context({
  memberId: AUSTIN_MEMBER_ID,
  userId: AUSTIN_USER_ID,
  orgId: REINTERSECT_ORG_ID,
  role: "admin",
});

describe("AgentEnvironmentVariablesRPC", () => {
  it.effect("enforces exactly one metadata owner in the database", () =>
    run(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const { pglite } = yield* PgliteTestService;

        yield* Effect.promise(() =>
          pglite.exec(
            'ALTER TABLE "AgentEnvironmentVariable" ADD CONSTRAINT "AgentEnvironmentVariable_owner_check" CHECK (("memberId" IS NOT NULL) <> ("organizationId" IS NOT NULL))',
          ),
        );
        const neither = yield* db.agentEnvironmentVariable
          .create({ data: { key: "NEITHER" } })
          .pipe(Effect.exit);
        const both = yield* db.agentEnvironmentVariable
          .create({
            data: {
              key: "BOTH",
              memberId: BRUNO_MEMBER_ID,
              organizationId: SANDBOX_ORG_ID,
            },
          })
          .pipe(Effect.exit);

        expect(Exit.isFailure(neither)).toBe(true);
        expect(Exit.isFailure(both)).toBe(true);
      }),
      context({
        memberId: BRUNO_MEMBER_ID,
        userId: BRUNO_USER_ID,
        orgId: SANDBOX_ORG_ID,
        role: "owner",
      }),
    ),
  );

  it.effect("creates, preserves, replaces, and deletes a personal value", () =>
    run(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const encryption = yield* AgentEnvironmentEncryption;

        const created = yield* call("CreateAgentEnvironmentVariable", {
          scope: "personal",
          key: "TOKEN",
          value: "first",
        });
        const renamed = yield* call("UpdateAgentEnvironmentVariable", {
          id: (created as { id: string }).id,
          key: "RENAMED_TOKEN",
        });
        const preserved = yield* db.agentEnvironmentVariable.findUniqueOrThrow({
          where: { id: (renamed as { id: string }).id },
          include: { secret: true },
        });
        const preservedValue = yield* encryption.decrypt({
          variableId: preserved.id,
          scope: { type: "member", id: BRUNO_MEMBER_ID },
          key: preserved.key,
          envelope: preserved.secret?.encryptedValue ?? "",
        });

        yield* call("UpdateAgentEnvironmentVariable", {
          id: preserved.id,
          key: preserved.key,
          replacementValue: "second",
        });
        const replaced = yield* db.agentEnvironmentVariable.findUniqueOrThrow({
          where: { id: preserved.id },
          include: { secret: true },
        });
        const replacedValue = yield* encryption.decrypt({
          variableId: replaced.id,
          scope: { type: "member", id: BRUNO_MEMBER_ID },
          key: replaced.key,
          envelope: replaced.secret?.encryptedValue ?? "",
        });
        yield* call("DeleteAgentEnvironmentVariable", { id: replaced.id });

        expect(Redacted.value(preservedValue)).toBe("first");
        expect(Redacted.value(replacedValue)).toBe("second");
        expect(yield* db.agentEnvironmentVariable.count({ where: { id: replaced.id } })).toBe(0);
      }),
      context({
        memberId: BRUNO_MEMBER_ID,
        userId: BRUNO_USER_ID,
        orgId: SANDBOX_ORG_ID,
        role: "owner",
      }),
    ),
  );

  it.effect("rejects duplicates and the per-scope limit", () =>
    run(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        yield* call("CreateAgentEnvironmentVariable", {
          scope: "personal",
          key: "DUPLICATE",
          value: "first",
        });
        const duplicate = yield* call("CreateAgentEnvironmentVariable", {
          scope: "personal",
          key: "DUPLICATE",
          value: "second",
        }).pipe(Effect.flip);

        yield* db.agentEnvironmentVariable.createMany({
          data: Array.from({ length: 99 }, (_, index) => ({
            key: `LIMIT_${index}`,
            memberId: BRUNO_MEMBER_ID,
          })),
        });
        const limited = yield* call("CreateAgentEnvironmentVariable", {
          scope: "personal",
          key: "ONE_TOO_MANY",
          value: "value",
        }).pipe(Effect.flip);

        expect((duplicate as { _tag: string })._tag).toBe("AgentEnvironmentVariableDuplicateError");
        expect((limited as { _tag: string })._tag).toBe("AgentEnvironmentVariableLimitError");
      }),
      context({
        memberId: BRUNO_MEMBER_ID,
        userId: BRUNO_USER_ID,
        orgId: SANDBOX_ORG_ID,
        role: "owner",
      }),
    ),
  );

  it.effect("does not let a personal scope target another user", () =>
    run(
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const foreign = yield* db.agentEnvironmentVariable.create({
          data: { key: "FOREIGN", memberId: FABIA_MEMBER_ID },
        });
        const error = yield* call("UpdateAgentEnvironmentVariable", {
          id: foreign.id,
          key: "STOLEN",
        }).pipe(Effect.flip);

        expect((error as { _tag: string })._tag).toBe("AgentEnvironmentVariableNotFoundError");
      }),
      context({
        memberId: BRUNO_MEMBER_ID,
        userId: BRUNO_USER_ID,
        orgId: SANDBOX_ORG_ID,
        role: "owner",
      }),
    ),
  );

  it.effect("rejects workspace writes from members and foreign workspaces", () =>
    run(
      Effect.gen(function* () {
        const nonAdmin = yield* call("CreateAgentEnvironmentVariable", {
          scope: "workspace",
          key: "WORKSPACE_TOKEN",
          value: "value",
        }).pipe(
          Effect.provide(
            context({
              memberId: FABIA_MEMBER_ID,
              userId: FABIA_USER_ID,
              orgId: REINTERSECT_ORG_ID,
              role: "member",
            }),
          ),
          Effect.flip,
        );
        const created = yield* call("CreateAgentEnvironmentVariable", {
          scope: "workspace",
          key: "WORKSPACE_TOKEN",
          value: "value",
        });
        const nonAdminUpdate = yield* call("UpdateAgentEnvironmentVariable", {
          id: (created as { id: string }).id,
          key: "WORKSPACE_TOKEN_RENAMED",
        }).pipe(
          Effect.provide(
            context({
              memberId: FABIA_MEMBER_ID,
              userId: FABIA_USER_ID,
              orgId: REINTERSECT_ORG_ID,
              role: "member",
            }),
          ),
          Effect.flip,
        );
        const foreign = yield* call("DeleteAgentEnvironmentVariable", {
          id: (created as { id: string }).id,
        }).pipe(
          Effect.provide(
            context({
              memberId: BRUNO_MEMBER_ID,
              userId: BRUNO_USER_ID,
              orgId: SANDBOX_ORG_ID,
              role: "owner",
            }),
          ),
          Effect.flip,
        );

        expect((nonAdmin as { _tag: string })._tag).toBe("UnauthorizedError");
        expect((nonAdminUpdate as { _tag: string })._tag).toBe("UnauthorizedError");
        expect((foreign as { _tag: string })._tag).toBe("AgentEnvironmentVariableNotFoundError");
      }),
      admin,
    ),
  );
});
