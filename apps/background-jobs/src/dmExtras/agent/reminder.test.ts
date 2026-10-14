import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { followUpId } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Either, Layer } from "effect";
import { DmAgentToolTurn, reminderDue, SetReminderLive } from "./reminder.ts";

const TEST_TIMEOUT = { timeout: 30_000 };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const SOURCE_MESSAGE_ID = "dm-reminder-source";

const NOW = Date.parse("2026-10-12T09:00:00.000Z");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedSourceMessage = Effect.flatMap(PrismaService, (db) =>
  db.memberChatMessage.create({
    data: {
      id: SOURCE_MESSAGE_ID,
      content: doc("@Reintersect remind us about the contract on Friday"),
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
    },
  }),
);

const asBrunoInTheDm = Layer.mergeAll(
  Layer.succeed(CurrentUser, BRUNO),
  Layer.succeed(DmAgentToolTurn, { sourceMessageId: SOURCE_MESSAGE_ID, timeZone: null }),
);

describe("reminderDue", () => {
  it("reads a local time in the asker's time zone", () => {
    expect(
      reminderDue({ at: "2026-10-16T09:00", timeZone: "America/New_York", now: NOW }),
    ).toStrictEqual(Either.right(new Date("2026-10-16T13:00:00.000Z")));
  });

  it("refuses a time it cannot read, one too close and one more than a year away", () => {
    const refused = (at: string) => Either.isLeft(reminderDue({ at, timeZone: null, now: NOW }));

    expect(refused("next Friday")).toBe(true);
    expect(refused("2026-10-12T09:04")).toBe(true);
    expect(refused("2027-10-13T09:00")).toBe(true);
    expect(refused("2026-10-12T09:05")).toBe(false);
  });
});

describe("SetReminder", () => {
  it.effect(
    "sets a follow-up for the asker on the message that asked, and replaces it when set again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedSourceMessage;

        const first = yield* SetReminderLive({ at: "1970-01-02T09:00" }).pipe(
          Effect.provide(asBrunoInTheDm),
        );
        const id = followUpId(BRUNO_MEMBER_ID, SOURCE_MESSAGE_ID);
        const stored = yield* db.followUp.findUniqueOrThrow({ where: { id } });

        yield* SetReminderLive({ at: "1970-01-03T15:30" }).pipe(Effect.provide(asBrunoInTheDm));

        const replaced = yield* db.followUp.findMany({ where: { dmMessageId: SOURCE_MESSAGE_ID } });
        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "follow_up_set",
        );

        expect(first.set).toBe(true);
        expect(stored).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          kind: "remindMe",
          dmMessageId: SOURCE_MESSAGE_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          status: "pending",
          dueAt: new Date("1970-01-02T09:00:00.000Z"),
        });
        expect(replaced).toHaveLength(1);
        expect(replaced[0]?.dueAt).toStrictEqual(new Date("1970-01-03T15:30:00.000Z"));
        expect(captured).toHaveLength(2);
        expect(captured[0]?.properties).toMatchObject({
          follow_up_id: id,
          kind: "remindMe",
          message_kind: "dm",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a time less than five minutes away without writing anything",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSourceMessage;

        const refused = yield* Effect.flip(
          SetReminderLive({ at: "1970-01-01T00:04" }).pipe(Effect.provide(asBrunoInTheDm)),
        );

        expect(refused._tag).toBe("ToolExecutionFailedError");
        expect(refused.message).toContain("less than 5 minutes away");
        expect(yield* db.followUp.count({ where: { dmMessageId: SOURCE_MESSAGE_ID } })).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
