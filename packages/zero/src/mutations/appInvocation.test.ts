import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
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
import { appInvocationClientMutators } from "#mutations/appInvocation";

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
