import { describe, expect, it } from "@effect/vitest";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { mergeBadgeCounts, resolveBadgeCounts } from "#lib/notifications/badge";

describe("mergeBadgeCounts", () => {
  it("sums unread notification and DM counts per user, keyed by the notified member", () => {
    const badges = mergeBadgeCounts(
      [
        { memberId: "member-1", userId: "user-1" },
        { memberId: "member-2", userId: "user-2" },
      ],
      [
        { memberId: "member-1", userId: "user-1" },
        { memberId: "member-2", userId: "user-2" },
      ],
      [
        { count: 3, memberId: "member-1" },
        { count: 1, memberId: "member-2" },
      ],
      [{ count: 2, memberId: "member-1" }],
    );

    expect(badges.get("member-1")).toBe(5);
    expect(badges.get("member-2")).toBe(1);
  });

  it("aggregates counts from every member row of a user into the notified member's badge", () => {
    const badges = mergeBadgeCounts(
      [{ memberId: "member-org-a", userId: "user-1" }],
      [
        { memberId: "member-org-a", userId: "user-1" },
        { memberId: "member-org-b", userId: "user-1" },
      ],
      [{ count: 12, memberId: "member-org-b" }],
      [{ count: 1, memberId: "member-org-a" }],
    );

    expect(badges.get("member-org-a")).toBe(13);
  });

  it("gives every notified member of the same user the full user total", () => {
    const badges = mergeBadgeCounts(
      [
        { memberId: "member-org-a", userId: "user-1" },
        { memberId: "member-org-b", userId: "user-1" },
      ],
      [
        { memberId: "member-org-a", userId: "user-1" },
        { memberId: "member-org-b", userId: "user-1" },
      ],
      [{ count: 2, memberId: "member-org-a" }],
      [{ count: 3, memberId: "member-org-b" }],
    );

    expect(badges.get("member-org-a")).toBe(5);
    expect(badges.get("member-org-b")).toBe(5);
  });

  it("zero-fills members with nothing unread so stale device badges get corrected", () => {
    const badges = mergeBadgeCounts(
      [{ memberId: "member-1", userId: "user-1" }],
      [{ memberId: "member-1", userId: "user-1" }],
      [],
      [],
    );

    expect(badges.get("member-1")).toBe(0);
  });

  it("ignores counts for members outside the counted set", () => {
    const badges = mergeBadgeCounts(
      [{ memberId: "member-1", userId: "user-1" }],
      [{ memberId: "member-1", userId: "user-1" }],
      [{ count: 7, memberId: "member-other" }],
      [{ count: 4, memberId: "member-other" }],
    );

    expect(badges.size).toBe(1);
    expect(badges.get("member-1")).toBe(0);
    expect(badges.has("member-other")).toBe(false);
  });
});

interface MemberRow {
  id: string;
  userId: string;
}

interface NotificationGroup {
  memberId: string;
  _count: { _all: number };
}

interface DmGroup {
  toMemberId: string;
  _sum: { unreadCount: number | null };
}

interface PrismaStub {
  notifiedMembers: MemberRow[];
  countedMembers: MemberRow[];
  notificationGroups: NotificationGroup[];
  dmGroups: DmGroup[];
}

const prismaStubLayer = ({
  notifiedMembers,
  countedMembers,
  notificationGroups,
  dmGroups,
}: PrismaStub) =>
  PrismaService.Default.pipe(
    Layer.provide(
      Layer.succeed(PrismaClientService, {
        member: {
          findMany: ({ where }: { where: { id?: unknown } }) =>
            Promise.resolve(where.id === undefined ? countedMembers : notifiedMembers),
        },
        memberChatConversation: { groupBy: () => Promise.resolve(dmGroups) },
        notification: { groupBy: () => Promise.resolve(notificationGroups) },
      } as unknown as PrismaClient),
    ),
  );

describe("resolveBadgeCounts", () => {
  it.effect(
    "combines unread in-app notifications with summed DM unreadCounts",
    Effect.fn(
      function* () {
        const badges = yield* resolveBadgeCounts(["member-1", "member-2", "member-3"]);

        expect(badges.get("member-1")).toBe(4);
        expect(badges.get("member-2")).toBe(2);
        expect(badges.get("member-3")).toBe(0);
      },
      Effect.provide(
        prismaStubLayer({
          countedMembers: [
            { id: "member-1", userId: "user-1" },
            { id: "member-2", userId: "user-2" },
            { id: "member-3", userId: "user-3" },
          ],
          dmGroups: [{ _sum: { unreadCount: 3 }, toMemberId: "member-1" }],
          notificationGroups: [
            { _count: { _all: 1 }, memberId: "member-1" },
            { _count: { _all: 2 }, memberId: "member-2" },
          ],
          notifiedMembers: [
            { id: "member-1", userId: "user-1" },
            { id: "member-2", userId: "user-2" },
            { id: "member-3", userId: "user-3" },
          ],
        }),
      ),
    ),
  );

  it.effect(
    "sums unread across every org of the recipient's user, keyed by the notified member",
    Effect.fn(
      function* () {
        const badges = yield* resolveBadgeCounts(["member-org-a"]);

        expect(badges.size).toBe(1);
        expect(badges.get("member-org-a")).toBe(13);
      },
      Effect.provide(
        prismaStubLayer({
          countedMembers: [
            { id: "member-org-a", userId: "user-1" },
            { id: "member-org-b", userId: "user-1" },
          ],
          dmGroups: [{ _sum: { unreadCount: 1 }, toMemberId: "member-org-a" }],
          notificationGroups: [{ _count: { _all: 12 }, memberId: "member-org-b" }],
          notifiedMembers: [{ id: "member-org-a", userId: "user-1" }],
        }),
      ),
    ),
  );

  it.effect(
    "treats null DM sums as zero",
    Effect.fn(
      function* () {
        const badges = yield* resolveBadgeCounts(["member-1"]);

        expect(badges.get("member-1")).toBe(0);
      },
      Effect.provide(
        prismaStubLayer({
          countedMembers: [{ id: "member-1", userId: "user-1" }],
          dmGroups: [{ _sum: { unreadCount: null }, toMemberId: "member-1" }],
          notificationGroups: [],
          notifiedMembers: [{ id: "member-1", userId: "user-1" }],
        }),
      ),
    ),
  );

  it.effect(
    "short-circuits to an empty map without querying when no members are given",
    Effect.fn(
      function* () {
        const badges = yield* resolveBadgeCounts([]);

        expect(badges.size).toBe(0);
      },
      Effect.provide(
        PrismaService.Default.pipe(
          Layer.provide(
            Layer.succeed(PrismaClientService, {
              member: {
                findMany: () => Promise.reject(new Error("should not query")),
              },
              memberChatConversation: {
                groupBy: () => Promise.reject(new Error("should not query")),
              },
              notification: {
                groupBy: () => Promise.reject(new Error("should not query")),
              },
            } as unknown as PrismaClient),
          ),
        ),
      ),
    ),
  );

  it.effect(
    "returns an empty map without counting when no notified member rows exist",
    Effect.fn(
      function* () {
        const badges = yield* resolveBadgeCounts(["member-gone"]);

        expect(badges.size).toBe(0);
      },
      Effect.provide(
        PrismaService.Default.pipe(
          Layer.provide(
            Layer.succeed(PrismaClientService, {
              member: { findMany: () => Promise.resolve([]) },
              memberChatConversation: {
                groupBy: () => Promise.reject(new Error("should not query")),
              },
              notification: {
                groupBy: () => Promise.reject(new Error("should not query")),
              },
            } as unknown as PrismaClient),
          ),
        ),
      ),
    ),
  );
});
