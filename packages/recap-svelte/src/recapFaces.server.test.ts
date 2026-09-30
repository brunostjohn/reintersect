import { Facehash } from "@reintersect/facehash";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { recapFace, recapFaceSeeds, recapInitials } from "./recapFaces";
import { RECAP_PEOPLE } from "./recapFixtures";

const SEEDS = ["ada", "sam", "priya", "cm1x9x0k20000abcd", "member-42", "j9y3afajhyyfqpa0uonhsdfg"];

const facehashMarkup = (seed: string) =>
  render(Facehash, { props: { id: seed, initials: "AB", intensity3d: "medium", size: "100%" } })
    .body;

describe("recap faces", () => {
  it.each(SEEDS)("draws the same face plane as Facehash for %s", (seed) => {
    const markup = facehashMarkup(seed);
    const face = recapFace({ seed, initials: "AB" });
    const transforms = Array.from(
      markup.matchAll(/<g transform="([^"]+)"/gu),
      ([, value]) => value,
    );
    const clips = Array.from(
      markup.matchAll(/<clipPath[^>]*><rect x="([^"]+)" y="([^"]+)" width="([^"]+)"/gu),
      ([, x, y, size]) => ({ x: Number(x), y: Number(y), size: Number(size) }),
    );

    expect(transforms).toEqual(face.tiles.map(({ transform }) => transform));
    expect(clips).toEqual(face.tiles.map(({ clip }) => clip));
    expect(markup).toContain(`stdDeviation="${face.soft}"`);
    expect(markup).toContain(`background-color: ${face.color}`);
    expect(markup).toContain(` y="${face.textBaseline}"`);
    expect(markup).toContain(` y="${face.faceY}" width="${face.faceWidth}"`);
  });

  it("takes up to two initials from a name", () => {
    expect(recapInitials("Ada Lovelace")).toBe("AL");
    expect(recapInitials("  priya  ")).toBe("P");
    expect(recapInitials("Anna Maria Garcia")).toBe("AM");
  });

  it("gives each face one prefixed id and drops repeated seeds", () => {
    const [ada] = RECAP_PEOPLE;
    const people = ada === undefined ? RECAP_PEOPLE : [...RECAP_PEOPLE, { ...ada, id: "other" }];

    expect(recapFaceSeeds({ people, prefix: "rf-s1" })).toEqual([
      { id: "rf-s1-0", seed: "member-ada", initials: "AL" },
      { id: "rf-s1-1", seed: "member-sam", initials: "SO" },
      { id: "rf-s1-2", seed: "priya", initials: "PS" },
    ]);
  });
});
