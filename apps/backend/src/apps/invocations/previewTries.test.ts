import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  createAppInvocation,
  deferAppInvocation,
  mintAppInvocationToken,
} from "@reintersect/effect/services";
import { Duration, Effect, TestClock } from "effect";
import { respondToAppInvocation } from "#public/apps/invocationRespond";
import { updateAppInvocation } from "#public/apps/invocationUpdate";
import {
  DEPLOY_COMMAND,
  InvocationsTestLayer,
  paragraphDocument,
  seedInvocationApp,
} from "./testFixtures";

const startDeferredTry = Effect.gen(function* () {
  const { appId, installId } = yield* seedInvocationApp();
  const { token, tokenHash } = yield* mintAppInvocationToken;
  const { id: invocationId } = yield* createAppInvocation({
    data: {
      kind: "Command",
      name: DEPLOY_COMMAND.name,
      appId,
      installId,
      organizationId: REINTERSECT_ORG_ID,
      invokerMemberId: BRUNO_MEMBER_ID,
      teamId: null,
      partnerMemberId: null,
    },
    tokenHash,
  });

  yield* deferAppInvocation({ invocationId, visibility: "Private" });

  const principal = {
    kind: "install" as const,
    installId,
    appId,
    workspaceId: REINTERSECT_ORG_ID,
    scopes: ["replies:write" as const, "blocks:write" as const],
  };

  return { invocationId, token, principal };
});

const loadTry = (invocationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInvocation.findUniqueOrThrow({
      where: { id: invocationId },
      select: {
        status: true,
        visibility: true,
        privateContent: true,
        resultCommentId: true,
        resultMessageId: true,
      },
    }),
  );

describe("an agent's preview try", () => {
  it.effect("keeps a public answer and its streamed updates private to the runner", () =>
    Effect.gen(function* () {
      const { invocationId, token, principal } = yield* startDeferredTry;

      yield* respondToAppInvocation({
        principal,
        payload: {
          interactionToken: token,
          answer: { visibility: "public", content: paragraphDocument("Step 1"), streaming: true },
        },
      });

      const answered = yield* loadTry(invocationId);

      yield* TestClock.adjust(Duration.seconds(1));

      const updated = yield* updateAppInvocation({
        principal,
        payload: {
          interactionToken: token,
          answer: { visibility: "public", content: paragraphDocument("Step 2") },
          final: true,
        },
      });
      const final = yield* loadTry(invocationId);

      expect(answered).toMatchObject({
        status: "Answered",
        visibility: "Private",
        resultCommentId: null,
        resultMessageId: null,
      });
      expect(JSON.stringify(answered.privateContent)).toContain("Step 1");
      expect(updated).toEqual({ invocationId, final: true });
      expect(JSON.stringify(final.privateContent)).toContain("Step 2");
      expect(final.resultCommentId).toBeNull();
    }).pipe(Effect.provide(InvocationsTestLayer)),
  );
});
