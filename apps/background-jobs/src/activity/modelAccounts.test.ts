import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { modelAccountLapsedSignals } from "#activity/signals/integrations";
import { clearReconnectedModelAccounts } from "./modelAccounts";

const LAPSED_AT = new Date("2026-10-20T09:00:00.000Z");

const LAPSED_ON = "2026-10-20";

const lapsedWorkspaceAccount = Effect.flatMap(PrismaService, (db) =>
  db.thirdPartyModelAuth.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "AnthropicClaudeCode",
      providerAccountId: createId(),
      refreshFailedAt: LAPSED_AT,
    },
    select: { id: true },
  }),
);

const fabiasRow = (authId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: { memberId: FABIA_MEMBER_ID, subjectKey: `modelAccount:${authId}` },
      },
      select: { hasOpenRequest: true, reason: true },
    }),
  );

describe("lapsed model accounts in Activity", () => {
  it.effect(
    "asks admins to reconnect until the sweep sees the account working again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { id: authId } = yield* lapsedWorkspaceAccount;
        const signals = yield* modelAccountLapsedSignals({
          payload: { organizationId: REINTERSECT_ORG_ID, authId, lapsedOn: LAPSED_ON },
          context: {},
          memberIds: [FABIA_MEMBER_ID],
        });

        yield* recordNotificationSignals(signals);
        const asked = yield* fabiasRow(authId);

        yield* clearReconnectedModelAccounts;
        const stillLapsed = yield* fabiasRow(authId);

        yield* db.thirdPartyModelAuth.update({
          where: { id: authId },
          data: { refreshFailedAt: null },
        });
        yield* clearReconnectedModelAccounts;

        expect(signals).toMatchObject([
          {
            subject: { kind: "modelAccount", id: authId },
            occurredAt: LAPSED_AT.getTime(),
            audience: [{ verb: "reconnect", target: "workspace", tier: "needsYou" }],
          },
        ]);
        expect(asked).toEqual({ hasOpenRequest: true, reason: "modelAccountLapsed" });
        expect(stillLapsed.hasOpenRequest).toBe(true);
        expect((yield* fabiasRow(authId)).hasOpenRequest).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
