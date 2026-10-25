import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { loadOrgPeople, personOwners } from "./people.ts";
import { makePseudonymiser } from "./pseudonymise.ts";

const WINDOW = "team-1:2026-10-08";

describe("personOwners", () => {
  it("follows merges to the root and gives a member's person the member id", () => {
    expect(
      personOwners([
        { id: "p-member", memberId: "m-1", name: "Ada Lovelace", mergedIntoId: null },
        { id: "p-old", memberId: null, name: "Ada L", mergedIntoId: "p-member" },
        { id: "p-sam", memberId: null, name: "Sam Lee", mergedIntoId: null },
        { id: "p-sammy", memberId: null, name: "Sammy Lee", mergedIntoId: "p-sam" },
        { id: "p-loop", memberId: null, name: "Loop", mergedIntoId: "p-loop" },
      ]),
    ).toEqual(
      new Map([
        ["p-member", "m-1"],
        ["p-old", "m-1"],
        ["p-sam", "p-sam"],
        ["p-sammy", "p-sam"],
        ["p-loop", "p-loop"],
      ]),
    );
  });
});

describe("loadOrgPeople", () => {
  it.effect("pseudonymises outside people and the names merged into them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.person.create({
        data: {
          id: "person-sam-lee",
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Sam Lee",
          normalizedName: "sam lee",
        },
      });
      yield* db.person.create({
        data: {
          id: "person-sammy",
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Sammy Leeson",
          normalizedName: "sammy leeson",
          mergedIntoId: "person-sam-lee",
        },
      });

      const people = yield* loadOrgPeople(REINTERSECT_ORG_ID);
      const pseudonymiser = makePseudonymiser({ secret: "secret", people, windows: [WINDOW] });
      const text = pseudonymiser.text(
        WINDOW,
        "[0:41] Sam Lee (external): Fine by us. Sammy Leeson sends the form",
      );

      expect(people.ownerIds).toContain("person-sam-lee");
      expect(people.ownerIds).not.toContain("person-sammy");
      expect(people.ownerOf.get("person-sammy")).toBe("person-sam-lee");
      expect(people.names).toEqual(
        expect.arrayContaining([
          { ownerId: "person-sam-lee", variant: "Sam Lee" },
          { ownerId: "person-sam-lee", variant: "Sammy Leeson" },
        ]),
      );
      expect(text).toMatch(
        /^\[0:41\] Person \d+ \(external\): Fine by us\. Person \d+ sends the form$/u,
      );
      expect(text).not.toMatch(/sam|lee/iu);
      expect(pseudonymiser.person("person-sammy")).toBe(pseudonymiser.person("person-sam-lee"));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
