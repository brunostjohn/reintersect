import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { type Passport, PassportEligibilitySchema, PassportSchema } from "#schema/passport";

const JOINED_AT = Date.UTC(2026, 0, 5);

const passport = {
  bearer: {
    memberId: "member-bruno",
    name: "Bruno St John",
    firstName: "Bruno",
    avatar: { image: "avatars/bruno.png", imageTransformedAt: Date.UTC(2026, 0, 6) },
    joinedAt: JOINED_AT,
    workspace: { name: "Reintersect", logo: null },
  },
  timeline: { startAt: Date.UTC(2025, 11, 1), endAt: Date.UTC(2026, 9, 7) },
  readout: {
    circles: 2,
    circleJoinedAt: [JOINED_AT, Date.UTC(2026, 2, 1)],
    people: 1,
    things: 1,
  },
  territories: [
    {
      id: 0,
      kind: "cluster",
      name: "Passport",
      angleStart: -1.1781,
      angleEnd: -0.3927,
      size: 2,
      affinity: 1,
    },
    {
      id: 1,
      kind: "scattered",
      name: "Lisbon",
      angleStart: -0.3807,
      angleEnd: 4.8931,
      size: 1,
      affinity: 0,
    },
  ],
  nodes: [
    {
      id: "a1b2c3d4e5f60718293a",
      name: "Bruno St John",
      type: "person",
      band: "self",
      angle: -0.7854,
      radius: 0,
      span: 0,
      salience: 1,
      territory: 0,
      firstSeenAt: JOINED_AT,
      memberId: "member-bruno",
      avatar: { image: "avatars/bruno.png", imageTransformedAt: null },
    },
    {
      id: "0f1e2d3c4b5a69788796",
      name: "Fabia",
      type: "person",
      band: "mine",
      angle: -0.9,
      radius: 0.2311,
      span: 0.0312,
      salience: 0.8123,
      territory: 0,
      firstSeenAt: Date.UTC(2025, 11, 3),
      memberId: "member-fabia",
      avatar: null,
    },
    {
      id: "9a8b7c6d5e4f30211203",
      name: "Lisbon",
      type: "place",
      band: "unexplored",
      angle: 1.2,
      radius: 0.8402,
      span: 0.004,
      salience: 0.1,
      territory: 1,
      firstSeenAt: Date.UTC(2026, 4, 2),
      memberId: null,
      avatar: null,
    },
  ],
  edges: [{ source: 0, target: 1, relation: "works_with", firstSeenAt: Date.UTC(2025, 11, 3) }],
  chapters: {
    people: [
      {
        memberId: "member-fabia",
        node: 1,
        name: "Fabia",
        avatar: null,
        score: 4.2,
        sharedConversations: 12,
        sharedDecisions: 3,
        sharedCalls: 2,
        directMessages: 40,
      },
      {
        memberId: "member-ada",
        node: null,
        name: "Ada",
        avatar: { image: "https://lh3.googleusercontent.com/ada", imageTransformedAt: null },
        score: 1.1,
        sharedConversations: 2,
        sharedDecisions: 0,
        sharedCalls: 0,
        directMessages: 0,
      },
    ],
    territory: [0],
    decisions: {
      shaped: 3,
      owned: 1,
      kept: 2,
      weekly: [
        { weekStart: Date.UTC(2025, 11, 1), shaped: 1, owned: 0, kept: 1 },
        { weekStart: Date.UTC(2025, 11, 8), shaped: 2, owned: 1, kept: 1 },
      ],
    },
  },
} satisfies Passport;

const PassportJsonSchema = Schema.parseJson(PassportSchema);

describe("PassportSchema", () => {
  it("round trips a passport through its JSON encoding", () => {
    const encoded = Schema.encodeEither(PassportJsonSchema)(passport);

    expect(Either.flatMap(encoded, Schema.decodeUnknownEither(PassportJsonSchema))).toEqual(
      Either.right(passport),
    );
  });

  it("accepts dropped chapters", () => {
    const thin = { ...passport, chapters: { people: null, territory: null, decisions: null } };

    expect(Schema.decodeUnknownEither(PassportSchema)(thin)).toEqual(Either.right(thin));
  });

  it("rejects an empty people chapter", () => {
    const empty = { ...passport, chapters: { ...passport.chapters, people: [] } };

    expect(Either.isLeft(Schema.decodeUnknownEither(PassportSchema)(empty))).toBe(true);
  });

  it("rejects a passport without nodes", () => {
    expect(
      Either.isLeft(Schema.decodeUnknownEither(PassportSchema)({ ...passport, nodes: [] })),
    ).toBe(true);
  });

  it("rejects fractional epoch milliseconds", () => {
    const fractional = { ...passport, timeline: { ...passport.timeline, endAt: 1.5 } };

    expect(Either.isLeft(Schema.decodeUnknownEither(PassportSchema)(fractional))).toBe(true);
  });
});

describe("PassportEligibilitySchema", () => {
  it("decodes the eligibility verdict", () => {
    expect(Schema.decodeUnknownEither(PassportEligibilitySchema)({ eligible: true })).toEqual(
      Either.right({ eligible: true }),
    );
  });
});
