import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import {
  CodingEnvironmentVariables,
  type EffectiveEnvironment,
  withSystemEnvironment,
} from "./codingEnvironmentVariables";

const variables = [
  {
    id: "workspace-shared",
    key: "SHARED_TOKEN",
    memberId: null,
    organizationId: "organization-1",
    createdAt: new Date(1),
    secret: { encryptedValue: "workspace-value" },
  },
  {
    id: "workspace-only",
    key: "WORKSPACE_TOKEN",
    memberId: null,
    organizationId: "organization-1",
    createdAt: new Date(2),
    secret: { encryptedValue: "workspace-only-value" },
  },
  {
    id: "personal-shared",
    key: "SHARED_TOKEN",
    memberId: "member-1",
    organizationId: null,
    createdAt: new Date(3),
    secret: { encryptedValue: "personal-value" },
  },
];

const TestLayer = CodingEnvironmentVariables.Default.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(PrismaService, {
        agentEnvironmentVariable: {
          findMany: ({ where }: { where: { OR?: unknown } }) =>
            Effect.succeed(where.OR === undefined ? variables.slice(0, 2) : variables),
        },
        memberAgentConversation: {
          findUnique: ({ where: { id } }: { where: { id: string } }) =>
            Effect.succeed({
              memberId: "member-1",
              hasMultipleParticipants: id === "multiple-participants",
              _count: {
                sharedWithMembers: id === "shared-with-member" ? 1 : 0,
                sharedWithCircles: id === "shared-with-circle" ? 1 : 0,
              },
            }),
        },
        memberAgentConversationCodingCommandEnvironment: {
          findUnique: () => Effect.succeed({ encryptedEnvironment: "command-environment" }),
        },
      } as unknown as PrismaService),
      Layer.succeed(AgentEnvironmentEncryption, {
        decrypt: ({ envelope }: { envelope: string }) => Effect.succeed(Redacted.make(envelope)),
        encryptCommandEnvironment: ({ commandId }: { commandId: string }) =>
          Effect.succeed(`encrypted:${commandId}`),
        decryptCommandEnvironment: () =>
          Effect.succeed(Redacted.make({ SHARED_TOKEN: "original-value", EMPTY_VALUE: "" })),
      } as unknown as AgentEnvironmentEncryption),
    ),
  ),
);
const RuntimeLayer = Layer.merge(
  TestLayer,
  Layer.succeed(CurrentUser, {
    memberId: "member-1",
    orgId: "organization-1",
    userId: "user-1",
  }),
);

const run = <A, E>(effect: Effect.Effect<A, E, CodingEnvironmentVariables | CurrentUser>) =>
  effect.pipe(Effect.provide(RuntimeLayer));

describe("CodingEnvironmentVariables", () => {
  it.effect("redacts configured values and only secret-looking supplied ones", () =>
    run(
      Effect.gen(function* () {
        const service = yield* CodingEnvironmentVariables;
        const environment = yield* service.effective({
          SHARED_TOKEN: "model-value",
          TOOL_VALUE: "tool-value",
          IN_PLAYWRIGHT: "1",
          API_KEY: "short",
          MY_COOKIE: "abcdefgh",
        });

        expect(environment).toStrictEqual({
          names: ["SHARED_TOKEN", "WORKSPACE_TOKEN"],
          personalIncluded: true,
          sensitiveEnvironment: {
            SHARED_TOKEN: "model-value",
            WORKSPACE_TOKEN: "workspace-only-value",
            MY_COOKIE: "abcdefgh",
          },
          sensitiveValues: ["model-value", "workspace-only-value", "abcdefgh"],
          values: {
            SHARED_TOKEN: "model-value",
            WORKSPACE_TOKEN: "workspace-only-value",
            TOOL_VALUE: "tool-value",
            IN_PLAYWRIGHT: "1",
            API_KEY: "short",
            MY_COOKIE: "abcdefgh",
          },
        });
      }),
    ),
  );

  it.effect("returns names without loading values", () =>
    run(
      Effect.gen(function* () {
        const service = yield* CodingEnvironmentVariables;

        expect(yield* service.listNames()).toStrictEqual(["SHARED_TOKEN", "WORKSPACE_TOKEN"]);
      }),
    ),
  );

  it.effect("excludes personal names and values from shared conversations", () =>
    run(
      Effect.gen(function* () {
        const service = yield* CodingEnvironmentVariables;

        expect(yield* service.personalAvailable("shared-with-member")).toBe(false);
        expect(yield* service.personalAvailable("shared-with-circle")).toBe(false);
        expect(yield* service.personalAvailable("multiple-participants")).toBe(false);
        expect(yield* service.listNames(false)).toStrictEqual(["SHARED_TOKEN", "WORKSPACE_TOKEN"]);
        expect(yield* service.effective({}, false)).toMatchObject({
          personalIncluded: false,
          sensitiveEnvironment: {
            SHARED_TOKEN: "workspace-value",
            WORKSPACE_TOKEN: "workspace-only-value",
          },
        });
      }),
    ),
  );

  it.effect("recovers the launch values from a command snapshot", () =>
    run(
      Effect.gen(function* () {
        const service = yield* CodingEnvironmentVariables;

        expect(yield* service.commandSensitiveValues("command-1")).toStrictEqual([
          "original-value",
          "",
        ]);
      }),
    ),
  );
});

const configuredEnvironment: EffectiveEnvironment = {
  names: ["GH_TOKEN", "SHARED_TOKEN"],
  personalIncluded: true,
  sensitiveEnvironment: { GH_TOKEN: "configured-token", SHARED_TOKEN: "supplied-value" },
  sensitiveValues: ["configured-token", "supplied-value"],
  values: { GH_TOKEN: "configured-token", SHARED_TOKEN: "supplied-value" },
};

const unrelatedEnvironment: EffectiveEnvironment = {
  names: ["SHARED_TOKEN"],
  personalIncluded: true,
  sensitiveEnvironment: { SHARED_TOKEN: "supplied-value" },
  sensitiveValues: ["supplied-value"],
  values: { SHARED_TOKEN: "supplied-value" },
};

describe("withSystemEnvironment", () => {
  it("keeps every system key out when a configured value already owns one of them", () => {
    expect(
      withSystemEnvironment(configuredEnvironment, {
        GH_TOKEN: "system-token",
        GITHUB_TOKEN: "system-token",
      }),
    ).toStrictEqual(configuredEnvironment);
  });

  it("injects the system credential when no configured key collides", () => {
    const merged = withSystemEnvironment(unrelatedEnvironment, {
      GH_TOKEN: "system-token",
      GITHUB_TOKEN: "system-token",
    });

    expect(merged.values).toStrictEqual({
      GH_TOKEN: "system-token",
      GITHUB_TOKEN: "system-token",
      SHARED_TOKEN: "supplied-value",
    });
    expect(merged.sensitiveEnvironment).toStrictEqual({
      GH_TOKEN: "system-token",
      GITHUB_TOKEN: "system-token",
      SHARED_TOKEN: "supplied-value",
    });
    expect(merged.sensitiveValues).toStrictEqual(["supplied-value", "system-token"]);
    expect(merged.names).toStrictEqual(["SHARED_TOKEN"]);
    expect(merged.personalIncluded).toBe(true);
  });

  it("returns an equal environment when there is no system credential", () => {
    expect(withSystemEnvironment(configuredEnvironment, {})).toStrictEqual(configuredEnvironment);
  });
});
