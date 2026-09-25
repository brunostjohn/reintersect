import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

interface OrgMembersContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const queryOrgMembers = (ctx: OrgMembersContext) =>
  runZQL(orgQueries.orgMembers.fn({ args: {}, ctx }));

const queryMyOrgs = (ctx: OrgMembersContext) =>
  runZQL(orgQueries.myOrgs.fn({ args: undefined, ctx }));

const queryPendingInvitations = (ctx: OrgMembersContext) =>
  runZQL(orgQueries.pendingInvitations.fn({ args: {}, ctx }));

describe("orgs.myOrgs", () => {
  it.effect(
    "includes the requesting user's active membership for every workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const joinedAt = new Date("2026-01-15T00:00:00.000Z");
        const organization = yield* db.organization.create({
          data: { name: "Another workspace" },
        });
        const member = yield* db.member.create({
          data: {
            organizationId: organization.id,
            userId: FABIA_USER_ID,
            role: "member",
            createdAt: joinedAt,
          },
        });
        yield* db.actor.create({ data: { id: member.id, kind: "member", memberId: member.id } });
        yield* db.notification.createMany({
          data: [
            {
              id: "newest-actionable-unread",
              memberId: member.id,
              subject: "Newest unread",
              body: "Newest unread notification",
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              deliveredAt: [],
              createdAt: new Date("2026-01-16T05:00:00.000Z"),
              tags: [],
              deleteKeys: [],
              readKeys: [],
              data: {},
              notificationType: "test",
            },
            {
              id: "actionable-unread",
              memberId: member.id,
              subject: "Unread",
              body: "Unread notification",
              isRead: false,
              isArchived: false,
              isSnoozed: false,
              deliveredAt: [],
              createdAt: new Date("2026-01-16T04:00:00.000Z"),
              tags: [],
              deleteKeys: [],
              readKeys: [],
              data: {},
              notificationType: "test",
            },
            {
              id: "read-notification",
              memberId: member.id,
              subject: "Read",
              body: "Read notification",
              isRead: true,
              isArchived: false,
              isSnoozed: false,
              deliveredAt: [],
              createdAt: new Date("2026-01-16T03:00:00.000Z"),
              tags: [],
              deleteKeys: [],
              readKeys: [],
              data: {},
              notificationType: "test",
            },
            {
              id: "archived-notification",
              memberId: member.id,
              subject: "Archived",
              body: "Archived notification",
              isRead: false,
              isArchived: true,
              isSnoozed: false,
              deliveredAt: [],
              createdAt: new Date("2026-01-16T02:00:00.000Z"),
              tags: [],
              deleteKeys: [],
              readKeys: [],
              data: {},
              notificationType: "test",
            },
            {
              id: "snoozed-notification",
              memberId: member.id,
              subject: "Snoozed",
              body: "Snoozed notification",
              isRead: false,
              isArchived: false,
              isSnoozed: true,
              deliveredAt: [],
              createdAt: new Date("2026-01-16T01:00:00.000Z"),
              tags: [],
              deleteKeys: [],
              readKeys: [],
              data: {},
              notificationType: "test",
            },
          ],
        });

        const organizations = yield* queryMyOrgs({
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        });
        const result = organizations.find(({ id }) => id === organization.id);

        expect(result?.members?.id).toBe(member.id);
        expect(result?.members?.createdAt).toBe(joinedAt.getTime());
        expect(result?.members?.notifications.map(({ id }) => id)).toEqual([
          "newest-actionable-unread",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("orgs.orgMembers", () => {
  it.effect(
    "allows active workspace members and rejects invalid requester contexts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fabiaCtx = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };

        const members = yield* queryOrgMembers(fabiaCtx);
        const mismatchedIdentity = yield* queryOrgMembers({
          ...fabiaCtx,
          userId: BRUNO_USER_ID,
        });
        const wrongWorkspace = yield* queryOrgMembers({
          ...fabiaCtx,
          orgId: "wrong-workspace-id",
        });

        expect(members.some(({ id }) => id === AUSTIN_MEMBER_ID)).toBe(true);
        expect(mismatchedIdentity).toHaveLength(0);
        expect(wrongWorkspace).toHaveLength(0);

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { deactivated: true },
        });

        const deactivatedRequester = yield* queryOrgMembers(fabiaCtx);

        expect(deactivatedRequester).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const LIVE_INVITATION_ID = "invitation-pending-live";
const EXPIRED_INVITATION_ID = "invitation-pending-expired";
const ACCEPTED_INVITATION_ID = "invitation-accepted-live";
const CANCELED_INVITATION_ID = "invitation-canceled-live";

const seedInvitations = Effect.fn("test.seedInvitations")(function* () {
  const db = yield* PrismaService;

  yield* db.invitation.createMany({
    data: [
      {
        id: LIVE_INVITATION_ID,
        organizationId: REINTERSECT_ORG_ID,
        email: "live@example.com",
        status: "pending",
        expiresAt: new Date("2200-01-01T00:00:00.000Z"),
        inviterId: BRUNO_USER_ID,
      },
      {
        id: EXPIRED_INVITATION_ID,
        organizationId: REINTERSECT_ORG_ID,
        email: "expired@example.com",
        status: "pending",
        expiresAt: new Date("2000-01-01T00:00:00.000Z"),
        inviterId: BRUNO_USER_ID,
      },
      {
        id: ACCEPTED_INVITATION_ID,
        organizationId: REINTERSECT_ORG_ID,
        email: "accepted@example.com",
        status: "accepted",
        expiresAt: new Date("2200-01-01T00:00:00.000Z"),
        inviterId: BRUNO_USER_ID,
      },
      {
        id: CANCELED_INVITATION_ID,
        organizationId: REINTERSECT_ORG_ID,
        email: "canceled@example.com",
        status: "canceled",
        expiresAt: new Date("2200-01-01T00:00:00.000Z"),
        inviterId: BRUNO_USER_ID,
      },
    ],
  });
});

const brunoOwnerCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("orgs.pendingInvitations", () => {
  it.effect(
    "returns only unexpired pending invitations for an owner",
    () =>
      Effect.gen(function* () {
        yield* seedInvitations();

        const invitations = yield* queryPendingInvitations(brunoOwnerCtx);
        const invitationIds = invitations.map(({ id }) => id);

        expect(invitationIds).toContain(LIVE_INVITATION_ID);
        expect(invitationIds).not.toContain(EXPIRED_INVITATION_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "omits accepted and canceled invitations that have not expired",
    () =>
      Effect.gen(function* () {
        yield* seedInvitations();

        const invitationIds = (yield* queryPendingInvitations(brunoOwnerCtx)).map(({ id }) => id);

        expect(invitationIds).not.toContain(ACCEPTED_INVITATION_ID);
        expect(invitationIds).not.toContain(CANCELED_INVITATION_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for a plain workspace member",
    () =>
      Effect.gen(function* () {
        yield* seedInvitations();

        const invitations = yield* queryPendingInvitations({
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        });

        expect(invitations).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for an admin of another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedInvitations();
        const organization = yield* db.organization.create({
          data: { name: "Outsider workspace" },
        });
        const outsider = yield* db.member.create({
          data: { organizationId: organization.id, userId: FABIA_USER_ID, role: "admin" },
        });
        yield* db.actor.create({
          data: { id: outsider.id, kind: "member", memberId: outsider.id },
        });

        const invitations = yield* queryPendingInvitations({
          memberId: outsider.id,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        });

        expect(invitations).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
