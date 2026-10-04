import type { SuggestionMember, SuggestionPerson } from "#chatImport/memberSuggestions/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { guardContext, guardFor } from "#chatImport/memberSuggestions/guards";
import { buildMatchRequests } from "#chatImport/memberSuggestions/shortlist";

type Row = readonly [personId: string, displayName: string, username: string, realName?: string];

interface Scenario {
  readonly members: ReadonlyArray<readonly [memberId: string, name: string, email: string]>;
  readonly people: ReadonlyArray<Row>;
  readonly pick: readonly [memberId: string, personId: string];
}

const guardOf = ({ members, people, pick: [memberId, personId] }: Scenario) => {
  const requests = buildMatchRequests({
    provider: "discord",
    members: Array.map(
      members,
      ([id, name, email]) =>
        ({ memberId: id, name, emailLocalPart: email }) satisfies SuggestionMember,
    ),
    people: Array.map(
      people,
      ([id, displayName, username, realName = ""]) =>
        ({
          personId: id,
          displayName,
          realName,
          username,
          emailLocalPart: null,
        }) satisfies SuggestionPerson,
    ),
  });

  return Option.getOrNull(guardFor(guardContext(requests), { memberId, personId }));
};

describe("guardFor", () => {
  it("drops a pick whose only link is the first name", () => {
    expect(
      guardOf({
        members: [["m1", "Omar Haddad", "omar.haddad"]],
        people: [["p1", "𝕆𝕞𝕒𝕣", "omarrr"]],
        pick: ["m1", "p1"],
      }),
    ).toBe("weakEvidence");
  });

  it("does not count an email name that is only the first name", () => {
    expect(
      guardOf({
        members: [["m1", "Elias Berg", "elias"]],
        people: [["p1", "ᴇʟɪᴀꜱ", "eli4s_"]],
        pick: ["m1", "p1"],
      }),
    ).toBe("weakEvidence");
  });

  it("keeps a single-word member whose handle is their email name", () => {
    expect(
      guardOf({
        members: [["m1", "Bashir", "bashir"]],
        people: [["p1", "Bashir", "bashir_"]],
        pick: ["m1", "p1"],
      }),
    ).toBeNull();
  });

  it("keeps a nickname fused with the surname initial", () => {
    expect(
      guardOf({
        members: [["m1", "Michael Brown", "michael.brown"]],
        people: [["p1", "Mike", "mikeb_"]],
        pick: ["m1", "p1"],
      }),
    ).toBeNull();
  });

  it("drops a pick whose handle belongs to another member", () => {
    expect(
      guardOf({
        members: [
          ["m1", "David Cohen", "david.cohen"],
          ["m2", "Daniel Kim", "dkim"],
        ],
        people: [["p1", "David Cohen", "dkim"]],
        pick: ["m1", "p1"],
      }),
    ).toBe("handlePointsElsewhere");
  });

  it("drops a pick whose name fields name someone else", () => {
    expect(
      guardOf({
        members: [
          ["m1", "Nina Patel", "nina.patel"],
          ["m2", "Ryan Cole", "ryan.cole"],
        ],
        people: [["p1", "Ryan Cole", "ninapatel"]],
        pick: ["m1", "p1"],
      }),
    ).toBe("conflictingName");
  });

  it("keeps a joke display name when the real name supports the member", () => {
    expect(
      guardOf({
        members: [["m1", "Benjamin Hall", "bhall"]],
        people: [["p1", "pizza guy", "snackattack", "Ben Hall"]],
        pick: ["m1", "p1"],
      }),
    ).toBeNull();
  });

  it("drops a person who fits two members", () => {
    expect(
      guardOf({
        members: [
          ["m1", "Samuel Lee", "samuel.lee"],
          ["m2", "Samantha Lee", "samantha.lee"],
        ],
        people: [["p1", "Sam Lee", "samlee"]],
        pick: ["m1", "p1"],
      }),
    ).toBe("fitsAnotherMember");
  });

  it("drops a pick when another candidate fits the member as well", () => {
    expect(
      guardOf({
        members: [["m1", "Lucas Silva", "lucas.silva"]],
        people: [
          ["p1", "Lucas Silva", "lsilva"],
          ["p2", "𝐋𝐮𝐜𝐚𝐬 𝐒𝐢𝐥𝐯𝐚", "lucas_silva_br"],
        ],
        pick: ["m1", "p1"],
      }),
    ).toBe("anotherCandidateFits");
  });

  it("ignores a rival candidate that another member explains", () => {
    expect(
      guardOf({
        members: [
          ["m1", "Samuel Lee", "samuel.lee"],
          ["m2", "Samantha Lee", "samantha.lee"],
        ],
        people: [
          ["p1", "Sam Lee", "samlee"],
          ["p2", "Samantha", "samantha.lee"],
        ],
        pick: ["m2", "p2"],
      }),
    ).toBeNull();
  });
});
