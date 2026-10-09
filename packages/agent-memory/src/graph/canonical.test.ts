import type { GraphAliasRow, GraphEntityRow } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { canonicalNodes } from "./canonical";

const MEMBER_ID = "membergraphcanonical001";
const OTHER_MEMBER_ID = "membergraphcanonical002";
const THIRD_MEMBER_ID = "membergraphcanonical003";

type EntityOverrides = Partial<GraphEntityRow> & Pick<GraphEntityRow, "normalizedName">;

const entity = (overrides: EntityOverrides): GraphEntityRow => ({
  name: overrides.normalizedName,
  type: "other",
  memberId: null,
  count: 1,
  firstSeenAt: 1000,
  ...overrides,
});

const alias = (aliasNormalized: string, canonicalNormalized: string): GraphAliasRow => ({
  aliasNormalized,
  canonicalNormalized,
  canonicalName: canonicalNormalized,
});

const keysOf = (entities: ReadonlyArray<GraphEntityRow>, aliases: ReadonlyArray<GraphAliasRow>) =>
  canonicalNodes({ aliases, entities, inCircle: [], touched: [] });

describe("canonicalNodes", () => {
  it("resolves an alias to the canonical most rows agree on, then the smaller name", () => {
    const { keyOf, nodes } = keysOf(
      ["bru", "bruno", "brunos", "zr", "zero", "zer0"].map((normalizedName) =>
        entity({ normalizedName }),
      ),
      [
        alias("bru", "bruno"),
        alias("bru", "bruno"),
        alias("bru", "brunos"),
        alias("zr", "zero"),
        alias("zr", "zer0"),
      ],
    );

    expect(keyOf("bru")).toStrictEqual(Option.some("name:bruno"));
    expect(keyOf("zr")).toStrictEqual(Option.some("name:zer0"));
    expect(nodes.map(({ key, mentions }) => [key, mentions])).toStrictEqual([
      ["name:bruno", 2],
      ["name:brunos", 1],
      ["name:zer0", 2],
      ["name:zero", 1],
    ]);
  });

  it("follows chains for at most four hops, settles cycles on the smallest name, and ignores self maps", () => {
    const { keyOf } = keysOf(
      ["a", "c", "p1", "p5", "p6", "x", "y", "s"].map((normalizedName) =>
        entity({ normalizedName }),
      ),
      [
        alias("a", "b"),
        alias("b", "c"),
        alias("p1", "p2"),
        alias("p2", "p3"),
        alias("p3", "p4"),
        alias("p4", "p5"),
        alias("p5", "p6"),
        alias("y", "x"),
        alias("x", "y"),
        alias("s", "s"),
      ],
    );

    expect(keyOf("a")).toStrictEqual(Option.some("name:c"));
    expect(keyOf("b")).toStrictEqual(Option.some("name:c"));
    expect(keyOf("p1")).toStrictEqual(Option.some("name:p5"));
    expect(keyOf("p2")).toStrictEqual(Option.some("name:p6"));
    expect(keyOf("x")).toStrictEqual(Option.some("name:x"));
    expect(keyOf("y")).toStrictEqual(Option.some("name:x"));
    expect(keyOf("s")).toStrictEqual(Option.some("name:s"));
    expect(keyOf("unknown")).toStrictEqual(Option.none());
  });

  it("merges every name linked to one member under the member's dominant link", () => {
    const { keyOf, nodes } = keysOf(
      [
        entity({
          normalizedName: "bruno st john",
          name: "Bruno St John",
          memberId: MEMBER_ID,
          count: 3,
        }),
        entity({ normalizedName: "bruno", name: "Bruno", memberId: MEMBER_ID, count: 2 }),
        entity({ normalizedName: "bruno", name: "Bruno", count: 4 }),
        entity({ normalizedName: "sam", memberId: THIRD_MEMBER_ID }),
        entity({ normalizedName: "sam", memberId: OTHER_MEMBER_ID }),
        entity({ normalizedName: "devin", memberId: OTHER_MEMBER_ID }),
        entity({ normalizedName: "devin", memberId: THIRD_MEMBER_ID, count: 3 }),
      ],
      [],
    );

    expect(keyOf("bruno st john")).toStrictEqual(Option.some(`member:${MEMBER_ID}`));
    expect(keyOf("bruno")).toStrictEqual(Option.some(`member:${MEMBER_ID}`));
    expect(
      nodes.map(({ key, memberId, mentions, name }) => [key, memberId, mentions, name]),
    ).toStrictEqual([
      [`member:${MEMBER_ID}`, MEMBER_ID, 9, "Bruno"],
      [`member:${OTHER_MEMBER_ID}`, OTHER_MEMBER_ID, 2, "sam"],
      [`member:${THIRD_MEMBER_ID}`, THIRD_MEMBER_ID, 4, "devin"],
    ]);
  });

  it("names a node by weight then first sighting, types it by weight then literal order", () => {
    const { nodes } = keysOf(
      [
        entity({
          normalizedName: "zero",
          name: "Zero",
          type: "system",
          count: 2,
          firstSeenAt: 300,
        }),
        entity({
          normalizedName: "zero",
          name: "ZERO",
          type: "product",
          count: 2,
          firstSeenAt: 100,
        }),
        entity({ normalizedName: "z", name: "Z", type: "system", count: 10, firstSeenAt: 50 }),
        entity({ normalizedName: "lisbon", name: "Lisbon", type: "place" }),
        entity({ normalizedName: "lisbon", name: "Lisbon", type: "project" }),
      ],
      [alias("z", "zero")],
    );

    expect(nodes).toStrictEqual([
      {
        key: "name:lisbon",
        name: "Lisbon",
        type: "project",
        memberId: null,
        mentions: 2,
        firstSeenAt: new Date(1000),
        touched: false,
        inCircle: false,
      },
      {
        key: "name:zero",
        name: "ZERO",
        type: "system",
        memberId: null,
        mentions: 14,
        firstSeenAt: new Date(50),
        touched: false,
        inCircle: false,
      },
    ]);
  });

  it("falls back to the alias canonical name when only alias spellings are mentioned", () => {
    const { nodes } = keysOf(
      [entity({ normalizedName: "rx", name: "RX" })],
      [{ aliasNormalized: "rx", canonicalNormalized: "reintersect", canonicalName: "Reintersect" }],
    );

    expect(nodes.map(({ key, name }) => [key, name])).toStrictEqual([
      ["name:reintersect", "Reintersect"],
    ]);
  });

  it("marks a node touched or in a circle when any merged spelling is", () => {
    const { nodes } = canonicalNodes({
      aliases: [alias("z", "zero")],
      entities: ["zero", "z", "lisbon"].map((normalizedName) => entity({ normalizedName })),
      inCircle: ["lisbon"],
      touched: ["z"],
    });

    expect(nodes.map(({ inCircle, key, touched }) => [key, touched, inCircle])).toStrictEqual([
      ["name:lisbon", false, true],
      ["name:zero", true, false],
    ]);
  });
});
