import type { GraphRelationRow } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashMap } from "effect";
import { coMentionPairs, relationEdges } from "./edges";

const MEMBER_KEY = "member:membergraphedges0001";

const KEYS = HashMap.fromIterable([
  ["reintersect", "name:reintersect"],
  ["zero", "name:zero"],
  ["z", "name:zero"],
  ["bruno", MEMBER_KEY],
  ["bruno st john", MEMBER_KEY],
  ["lisbon", "name:lisbon"],
]);

const keyOf = (normalizedName: string) => HashMap.get(KEYS, normalizedName);

interface RelationOptions {
  readonly count?: number;
  readonly firstSeenAt?: number;
  readonly object: string;
  readonly relation: string;
  readonly subject: string;
}

const relation = ({
  count = 1,
  firstSeenAt = 1000,
  object,
  relation: name,
  subject,
}: RelationOptions): GraphRelationRow => ({
  subjectNormalized: subject,
  objectNormalized: object,
  relation: name,
  count,
  firstSeenAt,
});

describe("relationEdges", () => {
  it("drops a relation with an unknown end or one that collapses onto a single node", () => {
    const edges = relationEdges({
      keyOf,
      relations: [
        relation({ subject: "reintersect", relation: "uses", object: "ghost" }),
        relation({ subject: "z", relation: "is_alias_of", object: "zero" }),
        relation({ subject: "bruno", relation: "is", object: "bruno st john" }),
        relation({ subject: "reintersect", relation: "uses", object: "zero" }),
      ],
    });

    expect(edges).toStrictEqual([
      {
        source: "name:reintersect",
        target: "name:zero",
        relation: "uses",
        count: 1,
        firstSeenAt: new Date(1000),
      },
    ]);
  });

  it("keeps one edge per pair, labelled by its heaviest relation and oriented by that label's first row", () => {
    const edges = relationEdges({
      keyOf,
      relations: [
        relation({
          subject: "zero",
          relation: "powers",
          object: "reintersect",
          count: 2,
          firstSeenAt: 500,
        }),
        relation({
          subject: "reintersect",
          relation: "uses",
          object: "z",
          count: 2,
          firstSeenAt: 300,
        }),
        relation({ subject: "zero", relation: "uses", object: "reintersect", firstSeenAt: 400 }),
        relation({
          subject: "reintersect",
          relation: "built_on",
          object: "zero",
          count: 2,
          firstSeenAt: 50,
        }),
        relation({ subject: "lisbon", relation: "visited_by", object: "bruno", firstSeenAt: 5 }),
        relation({ subject: "bruno", relation: "lives_in", object: "lisbon", firstSeenAt: 10 }),
      ],
    });

    expect(edges).toStrictEqual([
      {
        source: MEMBER_KEY,
        target: "name:lisbon",
        relation: "lives_in",
        count: 2,
        firstSeenAt: new Date(5),
      },
      {
        source: "name:reintersect",
        target: "name:zero",
        relation: "uses",
        count: 7,
        firstSeenAt: new Date(50),
      },
    ]);
  });
});

describe("coMentionPairs", () => {
  it("counts each pair of known names once per memory that mentions both", () => {
    const pairs = coMentionPairs({
      keyOf,
      mentions: [
        { memoryId: "m1", normalizedName: "reintersect" },
        { memoryId: "m1", normalizedName: "zero" },
        { memoryId: "m1", normalizedName: "lisbon" },
        { memoryId: "m2", normalizedName: "zero" },
        { memoryId: "m2", normalizedName: "reintersect" },
        { memoryId: "m2", normalizedName: "z" },
        { memoryId: "m3", normalizedName: "ghost" },
        { memoryId: "m3", normalizedName: "bruno" },
        { memoryId: "m4", normalizedName: "bruno st john" },
        { memoryId: "m4", normalizedName: "lisbon" },
        { memoryId: "m4", normalizedName: "bruno" },
      ],
    });

    expect(pairs).toStrictEqual([
      { left: MEMBER_KEY, right: "name:lisbon", count: 1 },
      { left: "name:lisbon", right: "name:reintersect", count: 1 },
      { left: "name:lisbon", right: "name:zero", count: 1 },
      { left: "name:reintersect", right: "name:zero", count: 2 },
    ]);
  });
});
