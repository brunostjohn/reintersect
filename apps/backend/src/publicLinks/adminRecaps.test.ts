import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { NotAllowedError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, DateTime, Effect, Exit, Order } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { CurrentOrgAndMember, OrgAndMember } from "#middleware/org/definition";
import { seedCall, seedDmCall } from "#routes/calls/callTestFixtures";
import {
  countWorkspacePublicLinks,
  listWorkspacePublicRecaps,
  stopWorkspacePublicRecap,
} from "./adminRecaps";
import { createPublicLinksTestLayer } from "./testFixtures";

const EARLIER = new Date("2026-10-01T10:00:00.000Z");

const MIDDLE = new Date("2026-10-01T22:00:00.000Z");

const LATER = new Date("2026-10-02T10:00:00.000Z");

const NOT_ADMIN = Exit.fail(
  new NotAllowedError({ message: "Only workspace owners and admins can manage public recaps" }),
);

const identity = (memberId: string, userId: string) =>
  new OrgAndMember({
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: memberId,
      role: "member",
      userId,
      organizationId: REINTERSECT_ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
    user: { id: userId, email: "person@reintersect.com" },
  });

const asAdmin = Effect.provideService(
  CurrentOrgAndMember,
  identity(AUSTIN_MEMBER_ID, AUSTIN_USER_ID),
);

const asMember = Effect.provideService(
  CurrentOrgAndMember,
  identity(FABIA_MEMBER_ID, FABIA_USER_ID),
);

interface SeedSharedRecapOptions {
  readonly teamId: string;
  readonly sharedById: string;
  readonly sharedAt: Date;
}

const seedSharedRecap = Effect.fn("test.seedSharedRecap")(function* ({
  teamId,
  sharedById,
  sharedAt,
}: SeedSharedRecapOptions) {
  const db = yield* PrismaService;

  const callId = createId();
  const token = createId();

  yield* seedCall({ callId, status: "ended", teamId });
  yield* db.call.update({
    where: { id: callId },
    data: { recapShareToken: token, recapSharedAt: sharedAt, recapSharedById: sharedById },
  });

  return { callId, token };
});

describe("workspace public recaps", () => {
  it.scoped(
    "lists every shared recap for an admin, naming only the circles they belong to",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const privateTeamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateRecap = yield* seedSharedRecap({
        teamId: privateTeamId,
        sharedById: FABIA_MEMBER_ID,
        sharedAt: EARLIER,
      });
      const openRecap = yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: AUSTIN_MEMBER_ID,
        sharedAt: LATER,
      });
      yield* seedCall({ callId: createId(), status: "ended" });
      yield* db.user.update({
        where: { id: FABIA_USER_ID },
        data: { image: "avatars/fabia.png", imageTransformedAt: EARLIER },
      });

      const austin = yield* db.user.findUniqueOrThrow({ where: { id: AUSTIN_USER_ID } });
      const allHands = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
      const listed = yield* asAdmin(listWorkspacePublicRecaps({}));

      expect(listed.nextCursor).toBeNull();
      expect(listed.recaps).toStrictEqual([
        {
          callId: openRecap.callId,
          token: openRecap.token,
          title: null,
          sharedAt: DateTime.unsafeFromDate(LATER),
          sharedBy: {
            memberId: AUSTIN_MEMBER_ID,
            name: "Austin Powers",
            image: austin.image,
            imageTransformedAt: austin.imageTransformedAt?.getTime() ?? null,
          },
          circle: { name: allHands.name, emoji: allHands.emoji },
        },
        {
          callId: privateRecap.callId,
          token: privateRecap.token,
          title: null,
          sharedAt: DateTime.unsafeFromDate(EARLIER),
          sharedBy: {
            memberId: FABIA_MEMBER_ID,
            name: "Fabia Becaus",
            image: "avatars/fabia.png",
            imageTransformedAt: EARLIER.getTime(),
          },
          circle: null,
        },
      ]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "lists and stops a shared recap of a 1:1 call, with no circle to name",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const token = createId();

      yield* seedDmCall({
        callId,
        status: "ended",
        callerId: FABIA_MEMBER_ID,
        calleeId: AUSTIN_MEMBER_ID,
        ringOutcome: "answered",
      });
      yield* db.call.update({
        where: { id: callId },
        data: { recapShareToken: token, recapSharedAt: EARLIER, recapSharedById: FABIA_MEMBER_ID },
      });

      const listed = yield* asAdmin(listWorkspacePublicRecaps({}));

      expect(listed.recaps).toMatchObject([{ callId, token, title: null, circle: null }]);

      yield* asAdmin(stopWorkspacePublicRecap(callId));

      const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

      expect(call.recapShareToken).toBeNull();
      expect((yield* asAdmin(listWorkspacePublicRecaps({}))).recaps).toStrictEqual([]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "pages recaps newest share first, breaking ties on the call id",
    Effect.fn(function* () {
      const newest = yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: AUSTIN_MEMBER_ID,
        sharedAt: LATER,
      });
      const tied = yield* Effect.forEach([0, 1], () =>
        seedSharedRecap({
          teamId: ALL_HANDS_TEAM_ID,
          sharedById: AUSTIN_MEMBER_ID,
          sharedAt: MIDDLE,
        }),
      );
      const oldest = yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: AUSTIN_MEMBER_ID,
        sharedAt: EARLIER,
      });
      const [higher, lower] = Array.sort(
        Array.map(tied, ({ callId }) => callId),
        Order.reverse(Order.string),
      );

      const first = yield* asAdmin(listWorkspacePublicRecaps({ limit: 2 }));
      const second = yield* asAdmin(
        listWorkspacePublicRecaps({ limit: 2, cursor: first.nextCursor ?? undefined }),
      );

      expect(Array.map(first.recaps, ({ callId }) => callId)).toStrictEqual([
        newest.callId,
        higher,
      ]);
      expect(first.nextCursor).toBe(`${MIDDLE.getTime()}.${higher}`);
      expect(Array.map(second.recaps, ({ callId }) => callId)).toStrictEqual([
        lower,
        oldest.callId,
      ]);
      expect(second.nextCursor).toBeNull();
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "counts the workspace's public links and shared recaps for an admin",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const seedLink = (organizationId: string) =>
        db.publicLink.create({
          data: {
            organizationId,
            kind: "post",
            token: createId(),
            title: "Launch plan",
            createdById: FABIA_MEMBER_ID,
            snapshotAt: EARLIER,
          },
        });

      yield* Effect.forEach([REINTERSECT_ORG_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID], seedLink);
      yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: FABIA_MEMBER_ID,
        sharedAt: EARLIER,
      });
      yield* seedCall({ callId: createId(), status: "ended" });

      const counted = yield* asAdmin(countWorkspacePublicLinks);

      expect(counted).toStrictEqual({ links: 2, recaps: 1 });
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "refuses a member who is not a workspace admin",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { callId } = yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: FABIA_MEMBER_ID,
        sharedAt: EARLIER,
      });
      const listed = yield* asMember(listWorkspacePublicRecaps({})).pipe(Effect.exit);
      const counted = yield* asMember(countWorkspacePublicLinks).pipe(Effect.exit);
      const stopped = yield* asMember(stopWorkspacePublicRecap(callId)).pipe(Effect.exit);
      const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

      expect(listed).toStrictEqual(NOT_ADMIN);
      expect(counted).toStrictEqual(NOT_ADMIN);
      expect(stopped).toStrictEqual(NOT_ADMIN);
      expect(call.recapShareToken).not.toBeNull();
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops a recap once: clears the share, revalidates the public page and records it",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const privateTeamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const { callId } = yield* seedSharedRecap({
        teamId: privateTeamId,
        sharedById: FABIA_MEMBER_ID,
        sharedAt: EARLIER,
      });
      const { callId: elsewhereCallId } = yield* seedSharedRecap({
        teamId: ALL_HANDS_TEAM_ID,
        sharedById: FABIA_MEMBER_ID,
        sharedAt: EARLIER,
      });

      yield* db.call.update({
        where: { id: elsewhereCallId },
        data: { organizationId: SANDBOX_ORG_ID },
      });
      yield* asAdmin(stopWorkspacePublicRecap(callId));
      yield* asAdmin(stopWorkspacePublicRecap(callId));
      yield* asAdmin(stopWorkspacePublicRecap(elsewhereCallId));

      const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
      const elsewhere = yield* db.call.findUniqueOrThrow({ where: { id: elsewhereCallId } });
      const revalidations = Array.filter(
        yield* jobs.getScheduledJobs,
        ({ jobId }) => jobId === "revalidate-public-recaps",
      );
      const unshared = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "call_recap_unshared",
      );

      expect(call).toMatchObject({
        recapShareToken: null,
        recapSharedAt: null,
        recapSharedById: null,
      });
      expect(elsewhere.recapShareToken).not.toBeNull();
      expect(revalidations).toMatchObject([{ payload: { callIds: [callId] } }]);
      expect(unshared).toMatchObject([
        { distinctId: AUSTIN_USER_ID, properties: { call_id: callId } },
      ]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
