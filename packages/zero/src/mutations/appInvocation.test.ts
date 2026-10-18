import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  seedApp,
  seedAppInstall,
} from "#__test__/index";
import { AppCommandRejectedException } from "#effect/errors";
import { appInvocationClientMutators } from "#mutations/appInvocation";

const DEPLOY_MANIFEST = {
  schemaVersion: 1,
  commands: [
    {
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
        { name: "reviewer", description: "Reviewer", type: "member", required: false },
      ],
    },
  ],
};

const CIRCLE_SURFACE = {
  kind: "circle" as const,
  circleId: ALL_HANDS_TEAM_ID,
  conversationId: null,
};

const seedFailedInvocation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const app = yield* seedApp();
  const installId = yield* seedAppInstall(app);
  const id = createId();

  yield* db.appInvocation.create({
    data: {
      id,
      kind: "Command",
      name: "deploy",
      appId: app.appId,
      installId,
      organizationId: REINTERSECT_ORG_ID,
      invokerMemberId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      status: "Failed",
      failureReason: "timeout",
    },
  });

  return id;
});

const dismissedAt = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInvocation.findUniqueOrThrow({ where: { id }, select: { dismissedAt: true } }),
  ).pipe(Effect.map(({ dismissedAt }) => dismissedAt));

describe("[zero.client] appInvocation.dismiss", () => {
  it.effect(
    "lets the invoker dismiss and refuses everyone else",
    () =>
      Effect.gen(function* () {
        const invocationId = yield* seedFailedInvocation;

        const refused = yield* runMutator(appInvocationClientMutators.dismiss, {
          args: { invocationId },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(refused)).toBe(true);
        expect(yield* dismissedAt(invocationId)).toBeNull();

        const dismissed = yield* runMutator(appInvocationClientMutators.dismiss, {
          args: { invocationId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(dismissed).toStrictEqual(Exit.succeed(undefined));
        expect(yield* dismissedAt(invocationId)).toBeInstanceOf(Date);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] appInvocation.runCommand", () => {
  it.effect(
    "records a running command for the invoker with the declared summary, and refuses an undeclared one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const app = yield* seedApp({ manifest: DEPLOY_MANIFEST });
        const installId = yield* seedAppInstall(app);
        const id = createId();
        const options = {
          env: "prod",
          service: "api",
          reviewer: { kind: "member" as const, memberId: BRUNO_MEMBER_ID, name: "Bruno" },
        };

        const ran = yield* runMutator(appInvocationClientMutators.runCommand, {
          args: { id, installId, command: "deploy", options, surface: CIRCLE_SURFACE },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const undeclared = yield* runMutator(appInvocationClientMutators.runCommand, {
          args: {
            id: createId(),
            installId,
            command: "rollback",
            options: {},
            surface: CIRCLE_SURFACE,
          },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(ran).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.appInvocation.findUniqueOrThrow({
            where: { id },
            select: {
              kind: true,
              name: true,
              appId: true,
              status: true,
              invokerMemberId: true,
              teamId: true,
              postId: true,
              partnerMemberId: true,
              options: true,
              optionsSummary: true,
            },
          }),
        ).toEqual({
          kind: "Command",
          name: "deploy",
          appId: app.appId,
          status: "Running",
          invokerMemberId: FABIA_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          partnerMemberId: null,
          options,
          optionsSummary: "api · Production · Bruno",
        });
        expect(undeclared).toStrictEqual(
          Exit.fail(
            new AppCommandRejectedException({
              message: "This command isn't available here",
              reason: "unavailable",
            }),
          ),
        );
        expect(yield* db.appInvocation.count({ where: { installId } })).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
