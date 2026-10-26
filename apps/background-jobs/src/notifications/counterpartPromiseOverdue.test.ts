import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, TestClock } from "effect";
import { vi } from "vitest";
import { CounterpartPromiseOverdueNotification } from "#notifications/counterpartPromiseOverdue";
import {
  CALL_CREATOR_ID,
  CALL_ID,
  CALL_POST_ID,
  CALL_TEAM_ID,
  callNotificationTestLayer,
  callRecord,
  type RunnableCallNotification,
} from "#testFixtures/calls";

vi.mock("#activity/signals/dmExtras", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

interface OverdueTestPayload {
  callId: string;
  memoryId: string;
}

const notification =
  CounterpartPromiseOverdueNotification as unknown as RunnableCallNotification<OverdueTestPayload>;

const PAYLOAD: OverdueTestPayload = { callId: CALL_ID, memoryId: "mem_promise" };

const PROMISE_TEXT = "Alex (Northwind) will send the SOC 2 Type II report";

const MORNING_AFTER = Date.parse("2026-10-03T16:00:00.000Z");

const CREATED_AT = new Date("2026-10-03T16:00:00.000Z");

interface OverduePrismaOptions {
  readonly open?: boolean;
  readonly organizer?: boolean;
}

const overduePrisma = ({ open = true, organizer = true }: OverduePrismaOptions = {}) => ({
  agentMemory: {
    findFirst: vi.fn(() =>
      Effect.succeed(
        open
          ? {
              text: PROMISE_TEXT,
              dueAt: new Date("2026-10-02T00:00:00.000Z"),
              teamId: CALL_TEAM_ID,
              entities: [
                { name: "Alex Chen", type: "person" },
                { name: "Northwind", type: "organisation" },
              ],
            }
          : null,
      ),
    ),
  },
  teamMember: {
    findFirst: vi.fn(() => Effect.succeed(organizer ? { memberId: CALL_CREATOR_ID } : null)),
  },
  call: { findUnique: () => Effect.succeed(callRecord({ status: "ended" })) },
  member: {
    findUnique: () =>
      Effect.succeed({ id: CALL_CREATOR_ID, organizationId: "org-1", userId: "user-creator" }),
    findMany: () =>
      Effect.succeed([
        {
          id: CALL_CREATOR_ID,
          userId: "user-creator",
          organizationId: "org-1",
          user: { id: "user-creator", userWebPushSubscriptions: [] },
        },
      ]),
  },
  notification: {
    createManyAndReturn: vi.fn(({ data }: { data: Record<string, unknown>[] }) =>
      Effect.succeed(
        data.map((row, index) => ({
          ...row,
          id: `notification-${index}`,
          richSubject: null,
          richBody: null,
          isRead: false,
          isArchived: false,
          isSnoozed: false,
          deliveredAt: [],
          createdAt: CREATED_AT,
          updatedAt: CREATED_AT,
        })),
      ),
    ),
  },
});

describe("CounterpartPromiseOverdueNotification", () => {
  it.effect("reaches only the organiser, while the promise is still open", () =>
    Effect.gen(function* () {
      const prisma = overduePrisma();

      expect(
        yield* notification
          .membersToNotify(PAYLOAD, {})
          .pipe(Effect.provide(callNotificationTestLayer(prisma))),
      ).toStrictEqual([CALL_CREATOR_ID]);
      expect(prisma.teamMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            teamId: CALL_TEAM_ID,
            member: { createdCalls: { some: { id: CALL_ID } } },
          }),
        }),
      );
      expect(
        yield* notification
          .membersToNotify(PAYLOAD, {})
          .pipe(Effect.provide(callNotificationTestLayer(overduePrisma({ open: false })))),
      ).toStrictEqual([]);
      expect(
        yield* notification
          .membersToNotify(PAYLOAD, {})
          .pipe(Effect.provide(callNotificationTestLayer(overduePrisma({ organizer: false })))),
      ).toStrictEqual([]);
    }),
  );

  it.effect("says whose promise was due yesterday and opens the recap", () => {
    const prisma = overduePrisma();

    return Effect.gen(function* () {
      yield* TestClock.setTime(MORNING_AFTER);
      yield* notification.run(PAYLOAD, {});

      expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            memberId: CALL_CREATOR_ID,
            notificationType: "counterpart-promise-overdue",
            subject: "Northwind’s promise was due yesterday",
            body: PROMISE_TEXT,
            deleteKeys: [
              NotificationKeys.team(CALL_TEAM_ID),
              NotificationKeys.post(CALL_POST_ID),
              NotificationKeys.call(CALL_ID),
            ],
            readKeys: [NotificationKeys.post(CALL_POST_ID)],
            redirectUrl: expect.stringContaining(`call=${CALL_ID}`),
            data: expect.objectContaining({
              callId: CALL_ID,
              memoryId: "mem_promise",
              workflow: "counterpart-promise-overdue",
            }),
          }),
        ],
      });

      const events = yield* PosthogTest.pipe(
        Effect.flatMap((posthog) => posthog.getCapturedEvents),
        Effect.map((captured) =>
          captured.filter(({ event }) => event === "counterpart_promise_overdue_notified"),
        ),
      );

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        $insert_id: "counterpart-promise-overdue-mem_promise",
        call_id: CALL_ID,
      });
      expect(events[0]?.distinctId).toBe("user-creator");
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });
});
