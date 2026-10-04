import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallStartedNotification } from "#notifications/callStarted";
import {
  CALL_CREATOR_ID,
  CALL_ID,
  CALL_POST_ID,
  CALL_TEAM_ID,
  callNotificationTestLayer,
  callRecord,
  type RunnableCallNotification,
} from "#testFixtures/calls";

const notification = CallStartedNotification as unknown as RunnableCallNotification<{
  callId: string;
  startedByMemberId?: string;
  startedByActorId?: string;
  excludedMemberIds: string[];
  invitedMemberIds?: string[];
}>;

describe("CallStartedNotification", () => {
  it.effect("notifies conversation followers except the starter and excluded members", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        { memberId: CALL_CREATOR_ID },
        { memberId: "member-2" },
        { memberId: "member-3" },
      ]),
    );

    return Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID, startedByMemberId: CALL_CREATOR_ID, excludedMemberIds: ["member-3"] },
        { actorId: CALL_CREATOR_ID },
      );

      expect(members).toStrictEqual(["member-2"]);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ team: { calls: { some: { id: CALL_ID } } } }),
        }),
      );
    }).pipe(Effect.provide(callNotificationTestLayer({ teamMember: { findMany } })));
  });

  it.effect("names the member who started the call, not the organiser", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-3" }]) },
      call: { findUnique: () => Effect.succeed(callRecord()) },
      member: {
        findUnique: () => Effect.succeed({ user: { firstName: "Grace", image: null } }),
      },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, startedByMemberId: "member-2", excludedMemberIds: [] },
        { actorId: "member-2" },
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [expect.objectContaining({ subject: "Grace started a call in 🚀Product." })],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("falls back to the organiser and links to the call in the conversation", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: { findUnique: () => Effect.succeed(callRecord()) },
      member: { findUnique: () => Effect.succeed(null) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, startedByMemberId: "member-gone", excludedMemberIds: [] },
        { actorId: CALL_CREATOR_ID },
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            memberId: "member-2",
            notificationType: "call-started",
            subject: "Ada started a call in 🚀Product.",
            body: "Pricing page",
            deleteKeys: [
              NotificationKeys.team(CALL_TEAM_ID),
              NotificationKeys.post(CALL_POST_ID),
              NotificationKeys.call(CALL_ID),
            ],
            readKeys: [NotificationKeys.post(CALL_POST_ID), NotificationKeys.call(CALL_ID)],
            redirectUrl: expect.stringContaining(`?call=${CALL_ID}`),
            data: expect.objectContaining({ workflow: "call-started", callId: CALL_ID }),
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("names a person from a connected workspace by name and workspace", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const memberLookup = vi.fn(() => Effect.succeed(null));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: { findUnique: () => Effect.succeed(callRecord()) },
      member: { findUnique: memberLookup },
      actor: {
        findUnique: () =>
          Effect.succeed({ displayName: "Dana Reyes", externalWorkspaceName: "Rocicorp" }),
      },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID, startedByActorId: "actor-dana", excludedMemberIds: [] },
        {},
      );

      yield* notification.run(
        { callId: CALL_ID, startedByActorId: "actor-dana", excludedMemberIds: [] },
        {},
      );

      expect(members).toStrictEqual(["member-2"]);
      expect(memberLookup).not.toHaveBeenCalled();
      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            memberId: "member-2",
            subject: "Dana Reyes · Rocicorp started a call in 🚀Product.",
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("skips a call that already ended", () => {
    const createManyAndReturn = vi.fn();
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: { findUnique: () => Effect.succeed(callRecord({ status: "ended" })) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, startedByMemberId: CALL_CREATOR_ID, excludedMemberIds: [] },
        {},
      );

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("names the call title and keeps the conversation as the body", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: { findUnique: () => Effect.succeed(callRecord({ title: "Churn review" })) },
      member: { findUnique: () => Effect.succeed(null) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, startedByMemberId: CALL_CREATOR_ID, excludedMemberIds: [] },
        {},
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "Ada started “Churn review” in 🚀Product.",
            body: "Pricing page",
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect(
    "tells only the newly invited members that someone invited them to the live call",
    () => {
      const createManyAndReturn = vi.fn(() => Effect.succeed([]));
      const liveCall = callRecord({
        participants: [
          { memberId: "member-2" },
          { memberId: "member-3" },
          { memberId: "member-4" },
        ],
      });
      const prisma = {
        call: { findUnique: () => Effect.succeed(liveCall) },
        member: {
          findUnique: () => Effect.succeed({ user: { firstName: "Grace", image: null } }),
        },
        notification: { createManyAndReturn },
      };
      const payload = {
        callId: CALL_ID,
        startedByMemberId: "member-4",
        excludedMemberIds: [],
        invitedMemberIds: ["member-3", "member-4"],
      };

      return Effect.gen(function* () {
        const members = yield* notification.membersToNotify(payload, { actorId: "member-4" });

        yield* notification.run(payload, { actorId: "member-4" });

        expect(members).toStrictEqual(["member-3"]);
        expect(createManyAndReturn).toHaveBeenCalledWith({
          data: [
            expect.objectContaining({
              memberId: "member-3",
              subject: "Grace invited you to a call happening now",
              data: expect.objectContaining({ workflow: "call-started" }),
            }),
          ],
        });
      }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
    },
  );
});
