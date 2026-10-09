import type { Passport } from "#schema/passport";
import type { PassportSubject, PassportViewer } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect } from "effect";

interface SeedPassportPersonOptions {
  readonly name: string;
  readonly firstName?: string;
  readonly image?: string;
  readonly deactivated?: boolean;
  readonly joinedAt?: Date;
}

export const seedPassportPerson = Effect.fn("test.passport.seedPerson")(function* ({
  name,
  firstName,
  image,
  deactivated = false,
  joinedAt,
}: SeedPassportPersonOptions) {
  const db = yield* PrismaService;

  const userId = createId();
  const memberId = createId();

  yield* db.user.create({
    data: {
      id: userId,
      name,
      firstName,
      email: `${userId}@example.com`,
      emailVerified: true,
      image,
    },
  });
  yield* db.member.create({
    data: {
      id: memberId,
      organizationId: REINTERSECT_ORG_ID,
      userId,
      role: "member",
      deactivated,
      createdAt: joinedAt,
    },
  });
  yield* db.actor.create({ data: { id: memberId, kind: "member", memberId } });

  return { memberId, orgId: REINTERSECT_ORG_ID, userId } satisfies PassportSubject;
});

interface PassportCircleSeat {
  readonly memberId: string;
  readonly joinedAt?: Date;
  readonly disabled?: boolean;
}

export const seedPassportCircle = Effect.fn("test.passport.seedCircle")(function* (
  seats: ReadonlyArray<PassportCircleSeat>,
) {
  const db = yield* PrismaService;

  const teamId = createId();

  yield* db.team.create({
    data: {
      id: teamId,
      name: "Launch",
      emoji: "L",
      slug: teamId,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: Array.map(seats, ({ memberId, joinedAt, disabled = false }) => ({
          memberId,
          disabled,
          createdAt: joinedAt,
          role: "member" as const,
        })),
      },
    },
  });

  return teamId;
});

export const PASSPORT_VIEWER = {
  org: { id: "org_passport" },
  member: { id: "member_passport" },
  user: { id: "user_passport", email: "bea@example.com" },
} satisfies PassportViewer;

const JOINED_AT = Date.UTC(2026, 0, 5);

const FIRST_SEEN_AT = Date.UTC(2026, 1, 2);

export const PASSPORT_FIXTURE = {
  bearer: {
    memberId: PASSPORT_VIEWER.member.id,
    name: "Bea Bearer",
    firstName: "Bea",
    avatar: { image: "userProfiles/bea.png", imageTransformedAt: null },
    joinedAt: JOINED_AT,
    workspace: { name: "Reintersect", logo: null },
  },
  timeline: { startAt: JOINED_AT, endAt: Date.UTC(2026, 9, 7) },
  readout: { circles: 1, circleJoinedAt: [JOINED_AT], people: 0, things: 1 },
  territories: [
    {
      id: 0,
      kind: "cluster",
      name: "Zero",
      angleStart: -1.7,
      angleEnd: 4.5,
      size: 1,
      affinity: 1,
    },
  ],
  nodes: [
    {
      id: "self0000000000000000",
      name: "Bea Bearer",
      type: "person",
      band: "self",
      angle: 1.4,
      radius: 0,
      span: 0,
      salience: 1,
      territory: 0,
      firstSeenAt: JOINED_AT,
      memberId: PASSPORT_VIEWER.member.id,
      avatar: null,
    },
    {
      id: "zero0000000000000000",
      name: "Zero",
      type: "system",
      band: "mine",
      angle: -0.7854,
      radius: 0.2,
      span: 0.054,
      salience: 1,
      territory: 0,
      firstSeenAt: FIRST_SEEN_AT,
      memberId: null,
      avatar: null,
    },
  ],
  edges: [{ source: 0, target: 1, relation: "uses", firstSeenAt: FIRST_SEEN_AT }],
  chapters: { people: null, territory: [0], decisions: null },
} satisfies Passport;
