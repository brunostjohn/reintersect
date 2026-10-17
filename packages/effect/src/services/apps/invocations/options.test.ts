import type { AppCommandDeclaration, AppCommandOptionValues } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { AppInvocationRejectedError } from "./errors";
import { declaredAppCommand, declaredAppMessageAction } from "./manifest";
import { resolveCommandOptions } from "./options";

const DEPLOY: AppCommandDeclaration = {
  name: "deploy",
  description: "Deploy a service",
  options: [
    { name: "service", description: "Service", type: "string", required: true },
    {
      name: "env",
      description: "Environment",
      type: "choice",
      required: true,
      choices: [
        { value: "prod", label: "Production" },
        { value: "staging", label: "Staging" },
      ],
    },
    { name: "replicas", description: "Replicas", type: "integer", required: false },
    { name: "reviewer", description: "Reviewer", type: "member", required: false },
    { name: "notify", description: "Circle", type: "circle", required: false },
  ],
};

interface IdWhere {
  readonly where: { readonly id: string };
}

const FakePrisma = Layer.succeed(PrismaService, {
  member: {
    findFirst: ({ where }: IdWhere) =>
      Effect.succeed(where.id === "member_1" ? { id: "member_1", user: { name: "Fabia" } } : null),
  },
  team: {
    findFirst: ({ where }: IdWhere) =>
      Effect.succeed(where.id === "circle_1" ? { id: "circle_1", name: "Ops" } : null),
  },
} as never);

const resolve = (submitted: AppCommandOptionValues) =>
  resolveCommandOptions({
    command: DEPLOY,
    submitted,
    organizationId: "org_1",
    invokerMemberId: "member_2",
  }).pipe(Effect.exit, Effect.provide(FakePrisma));

const rejected = (reason: "missing" | "invalid", option: string) =>
  Exit.fail(new AppInvocationRejectedError({ reason, option }));

describe("resolveCommandOptions", () => {
  it.effect("resolves typed values in declared order and summarises them", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        env: "prod",
        service: " api ",
        reviewer: { kind: "member", memberId: "member_1", name: "Spoofed" },
        notify: { kind: "circle", circleId: "circle_1", name: "Spoofed" },
      });

      expect(resolved).toStrictEqual(
        Exit.succeed({
          values: {
            service: "api",
            env: "prod",
            reviewer: { kind: "member", memberId: "member_1", name: "Fabia" },
            notify: { kind: "circle", circleId: "circle_1", name: "Ops" },
          },
          summary: "api · Production · Fabia · Ops",
        }),
      );
    }),
  );

  it.effect("rejects missing, unknown and mistyped options with the option name", () =>
    Effect.gen(function* () {
      expect(yield* resolve({ service: "api" })).toStrictEqual(rejected("missing", "env"));
      expect(yield* resolve({ service: "api", env: "prod", force: true })).toStrictEqual(
        rejected("invalid", "force"),
      );
      expect(yield* resolve({ service: "api", env: "qa" })).toStrictEqual(
        rejected("invalid", "env"),
      );
      expect(yield* resolve({ service: "api", env: "prod", replicas: 1.5 })).toStrictEqual(
        rejected("invalid", "replicas"),
      );
      expect(yield* resolve({ service: "  ", env: "prod" })).toStrictEqual(
        rejected("invalid", "service"),
      );
      expect(
        yield* resolve({
          service: "api",
          env: "prod",
          reviewer: { kind: "member", memberId: "member_9", name: "Ghost" },
        }),
      ).toStrictEqual(rejected("invalid", "reviewer"));
    }),
  );
});

describe("declared invocations", () => {
  const manifest = {
    commands: [DEPLOY],
    messageActions: [
      { id: "summarize", label: "Summarize" },
      { id: "triage", label: "Triage", context: "thread" },
    ],
  };

  it("finds a declared command and defaults message action context to the message", () => {
    expect(declaredAppCommand(manifest, "deploy")).toMatchObject({ value: { name: "deploy" } });
    expect(declaredAppCommand({ messageActions: [] }, "deploy")._tag).toBe("None");
    expect(declaredAppMessageAction(manifest, "summarize")).toMatchObject({
      value: { id: "summarize", label: "Summarize", context: "message" },
    });
    expect(declaredAppMessageAction(manifest, "triage")).toMatchObject({
      value: { id: "triage", label: "Triage", context: "thread" },
    });
  });
});
