import type { Passport, PassportNode } from "@reintersect/effect/types/passport";
import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Encoding } from "effect";
import { passportOgMap } from "./passportOgMap";

const DATA_URI_PREFIX = "data:image/svg+xml;base64,";

const START = Date.UTC(2026, 0, 5);

const THIRD = (Math.PI * 2) / 3;

const PATH = /<path d="([^"]*)" ([^/]*)\/>/gu;

type NodePlacement = Pick<PassportNode, "band" | "territory" | "angle">;

const node = (placement: NodePlacement): PassportNode => ({
  id: `${placement.band}-${placement.territory}-${placement.angle}`,
  name: "",
  type: "project",
  radius: placement.band === "self" ? 0 : 0.5,
  span: 0,
  salience: 0,
  firstSeenAt: START,
  memberId: null,
  avatar: null,
  ...placement,
});

const territory = (id: number) => ({
  id,
  kind: "cluster" as const,
  name: "",
  angleStart: id * THIRD,
  angleEnd: (id + 1) * THIRD,
  size: 1,
  affinity: 0,
});

const passportOf = (others: readonly NodePlacement[]): Passport => ({
  bearer: {
    memberId: "member_bearer",
    name: "Bearer",
    firstName: "Bearer",
    avatar: null,
    joinedAt: START,
    workspace: { name: "Acme", logo: null },
  },
  timeline: { startAt: START, endAt: START + 86_400_000 },
  readout: { circles: 1, circleJoinedAt: [START], people: 0, things: others.length },
  territories: [territory(0), territory(1), territory(2)],
  nodes: [node({ band: "self", territory: 0, angle: 0 }), ...Array.map(others, node)],
  edges: [],
  chapters: { people: null, territory: null, decisions: null },
});

const svgOf = (uri: string) =>
  Either.getOrThrow(Encoding.decodeBase64String(uri.slice(DATA_URI_PREFIX.length)));

const pathsOf = (svg: string) =>
  Array.map(Array.fromIterable(svg.matchAll(PATH)), ([, d = "", paint = ""]) => ({ d, paint }));

const subpaths = (d: string) => d.split("M").length - 1;

const MIXED = passportOf([
  { band: "mine", territory: 0, angle: 0.4 },
  { band: "mine", territory: 0, angle: 1.2 },
  { band: "mine", territory: 1, angle: 2.6 },
  { band: "circles", territory: 1, angle: 3.4 },
  { band: "unexplored", territory: 2, angle: 5 },
]);

describe("passportOgMap", () => {
  it("is an SVG data URI the card renderer can take as an image", () => {
    const uri = passportOgMap(MIXED);

    expect(uri.startsWith(DATA_URI_PREFIX)).toBe(true);
    expect(svgOf(uri)).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="500"/u);
  });

  it("paints your dots violet over grey circles and fainter unexplored ones, leaving you out", () => {
    const fills = Array.filter(pathsOf(svgOf(passportOgMap(MIXED))), ({ paint }) =>
      paint.startsWith('fill="#'),
    );

    expect(Array.map(fills, ({ d, paint }) => [paint, subpaths(d)])).toEqual([
      ['fill="#3a3a40"', 1],
      ['fill="#5b5b63"', 1],
      ['fill="#9068f7"', 3],
    ]);
  });

  it("draws a hairline ring with one violet arc per territory you hold, thicker for a larger share", () => {
    const strokes = Array.filter(pathsOf(svgOf(passportOgMap(MIXED))), ({ paint }) =>
      paint.startsWith('fill="none"'),
    );

    expect(Array.map(strokes, ({ d, paint }) => [paint, subpaths(d)])).toEqual([
      ['fill="none" stroke="#3f3f46" stroke-width="2"', 3],
      ['fill="none" stroke="#9068f7" stroke-width="32"', 1],
      ['fill="none" stroke="#9068f7" stroke-width="17.5"', 1],
    ]);
  });

  it("keeps the ring a bare hairline when nothing on the map is yours", () => {
    const svg = svgOf(
      passportOgMap(
        passportOf([
          { band: "circles", territory: 0, angle: 0.4 },
          { band: "unexplored", territory: 2, angle: 5 },
        ]),
      ),
    );

    expect(svg).not.toContain("#9068f7");
    expect(svg).toContain('stroke="#3f3f46"');
  });
});
