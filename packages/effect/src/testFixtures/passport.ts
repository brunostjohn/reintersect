import type { Passport } from "#types/passport";

const JOINED_AT = Date.UTC(2026, 0, 5);

const SEEN_AT = Date.UTC(2026, 1, 2);

export const PASSPORT_SHARE_NAMES = {
  bearer: "Bea Bearer",
  bearerFirstName: "Bea",
  workspace: "Northwind",
  member: "Mina Member",
  outsider: "Olive Outsider",
  entity: "Project Kestrel",
  secondEntity: "Harbour Pricing",
  territory: "Kestrel launch",
  secondTerritory: "Pricing review",
  relation: "kestrel_owns_harbour",
} as const;

export interface PassportShareFixtureOptions {
  readonly bearerMemberId: string;
  readonly memberId: string;
  readonly workspaceName?: string;
}

export const passportShareFixture = ({
  bearerMemberId,
  memberId,
  workspaceName = PASSPORT_SHARE_NAMES.workspace,
}: PassportShareFixtureOptions) =>
  ({
    bearer: {
      memberId: bearerMemberId,
      name: PASSPORT_SHARE_NAMES.bearer,
      firstName: PASSPORT_SHARE_NAMES.bearerFirstName,
      avatar: { image: "userProfiles/bea.png", imageTransformedAt: JOINED_AT },
      joinedAt: JOINED_AT,
      workspace: {
        name: workspaceName,
        logo: { image: "orgLogos/northwind.png", imageTransformedAt: null },
      },
    },
    timeline: { startAt: JOINED_AT, endAt: Date.UTC(2026, 9, 7) },
    readout: { circles: 2, circleJoinedAt: [JOINED_AT, SEEN_AT], people: 2, things: 2 },
    territories: [
      {
        id: 0,
        kind: "cluster",
        name: PASSPORT_SHARE_NAMES.territory,
        angleStart: -1.7,
        angleEnd: 1.2,
        size: 3,
        affinity: 0.8,
      },
      {
        id: 1,
        kind: "scattered",
        name: PASSPORT_SHARE_NAMES.secondTerritory,
        angleStart: 1.2,
        angleEnd: 4.5,
        size: 2,
        affinity: 0.2,
      },
    ],
    nodes: [
      {
        id: "self0000000000000000",
        name: PASSPORT_SHARE_NAMES.bearer,
        type: "person",
        band: "self",
        angle: 1.4,
        radius: 0,
        span: 0,
        salience: 1,
        territory: 0,
        firstSeenAt: JOINED_AT,
        memberId: bearerMemberId,
        avatar: { image: "userProfiles/bea.png", imageTransformedAt: JOINED_AT },
      },
      {
        id: "kestrel0000000000000",
        name: PASSPORT_SHARE_NAMES.entity,
        type: "project",
        band: "mine",
        angle: -0.7854,
        radius: 0.2,
        span: 0.054,
        salience: 0.9,
        territory: 0,
        firstSeenAt: SEEN_AT,
        memberId: null,
        avatar: null,
      },
      {
        id: "mina0000000000000000",
        name: PASSPORT_SHARE_NAMES.member,
        type: "person",
        band: "mine",
        angle: 0.4,
        radius: 0.3,
        span: 0.02,
        salience: 0.7,
        territory: 0,
        firstSeenAt: SEEN_AT,
        memberId,
        avatar: { image: "userProfiles/mina.png", imageTransformedAt: null },
      },
      {
        id: "olive000000000000000",
        name: PASSPORT_SHARE_NAMES.outsider,
        type: "person",
        band: "circles",
        angle: 2.1,
        radius: 0.5,
        span: 0.01,
        salience: 0.4,
        territory: 1,
        firstSeenAt: SEEN_AT,
        memberId: null,
        avatar: null,
      },
      {
        id: "harbour0000000000000",
        name: PASSPORT_SHARE_NAMES.secondEntity,
        type: "product",
        band: "unexplored",
        angle: 3.3,
        radius: 0.8,
        span: 0.01,
        salience: 0.2,
        territory: 1,
        firstSeenAt: SEEN_AT,
        memberId: null,
        avatar: null,
      },
    ],
    edges: [
      { source: 0, target: 1, relation: "works_on", firstSeenAt: SEEN_AT },
      { source: 1, target: 4, relation: PASSPORT_SHARE_NAMES.relation, firstSeenAt: SEEN_AT },
      { source: 0, target: 2, relation: "works_with", firstSeenAt: SEEN_AT },
    ],
    chapters: {
      people: [
        {
          memberId,
          node: 2,
          name: PASSPORT_SHARE_NAMES.member,
          avatar: { image: "userProfiles/mina.png", imageTransformedAt: null },
          score: 6.5,
          sharedConversations: 3,
          sharedDecisions: 1,
          sharedCalls: 1,
          directMessages: 0,
        },
      ],
      territory: [0, 1],
      decisions: { shaped: 2, owned: 1, kept: 1, weekly: [] },
    },
  }) satisfies Passport;
