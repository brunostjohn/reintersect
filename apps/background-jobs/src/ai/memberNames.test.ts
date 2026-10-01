import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  loadActiveMemberNames,
  matchMemberNamesInText,
  resolveUniqueMemberName,
} from "#ai/memberNames";

const candidates = [
  { memberId: "tim", displayName: "Tim" },
  { memberId: "timothy", displayName: "Timothy Jones" },
  { memberId: "fabia", displayName: "Fabia" },
  { memberId: "fabia-smith", displayName: "Fabia Smith" },
  { memberId: "fabia-jones", displayName: "Fabia Jones" },
];

describe("member name resolution", () => {
  it("returns no matches for an empty active directory", () => {
    expect(matchMemberNamesInText(["Tim owns the work."], [])).toEqual({
      members: [],
      ambiguousNames: [],
      memberNameMatches: [],
    });
  });

  it.effect("loads every active member from the requested organization", () => {
    const rows = Array.from({ length: 201 }, (_, index) => ({
      id: `member-${index}`,
      user: { name: `Person ${index}`, firstName: null, lastName: null },
    }));
    const findMany = vi.fn(() => Effect.succeed(rows));
    const layer = Layer.succeed(PrismaService, { member: { findMany } } as never);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveMemberNames({ organizationId: "organization-1" });

      expect(loaded).toHaveLength(201);
      expect(findMany).toHaveBeenCalledWith({
        where: { organizationId: "organization-1", deactivated: false },
        orderBy: { id: "asc" },
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      });
    }).pipe(Effect.provide(layer));
  });

  it("matches whole names without treating a name as a prefix", () => {
    const mentions = matchMemberNamesInText(
      ["Timothy owns the work. Tim will review it."],
      candidates,
    );

    expect(mentions.members.map(({ memberId }) => memberId)).toEqual(["timothy", "tim"]);
    expect(mentions.ambiguousNames).toEqual([]);
    expect(mentions.memberNameMatches).toEqual([
      { name: "Timothy", memberId: "timothy" },
      { name: "Tim", memberId: "tim" },
    ]);
  });

  it("treats sentence dashes as punctuation around a name", () => {
    const tim = { memberId: "tim", displayName: "Tim" };

    expect(matchMemberNamesInText(["Tim—please review. Tim–check this."], [tim])).toEqual({
      members: [tim],
      ambiguousNames: [],
      memberNameMatches: [{ name: "Tim", memberId: "tim" }],
    });
  });

  it("preserves exact display-name priority before first-token fallback", () => {
    expect(resolveUniqueMemberName("Fabia", candidates)).toBe("fabia");
    expect(matchMemberNamesInText(["Fabia's notes"], candidates)).toEqual({
      members: [candidates[2]],
      ambiguousNames: [],
      memberNameMatches: [{ name: "Fabia", memberId: "fabia" }],
    });
  });

  it.each([
    ["Σοφός", "σοφόσ"],
    ["Sven", "ſven"],
    ["Μira", "µira"],
    ["Kelvin", "Kelvin"],
    ["O'Connor", "O’Connor"],
    ["O’Connor", "O'Connor"],
    ["O'Connor Smith", "O’Connor\tSMITH"],
    ["Ari (Ops)", "ARI (Ops)"],
  ])("resolves %s from authored %s without changing the source name", (displayName, name) => {
    const member = { memberId: "owner", displayName };

    expect(resolveUniqueMemberName(name, [member])).toBe(member.memberId);
    expect(matchMemberNamesInText([`🙂 ${name} owns the task.`], [member])).toEqual({
      members: [member],
      ambiguousNames: [],
      memberNameMatches: [{ name, memberId: member.memberId }],
    });
  });

  it.each([
    ["İpek", "i\u0307pek"],
    ["Straße", "Strasse"],
    ["A.*", "Alice"],
  ])("does not broaden %s into %s", (displayName, name) => {
    const member = { memberId: "owner", displayName };

    expect(resolveUniqueMemberName(name, [member])).toBeNull();
    expect(matchMemberNamesInText([`${name} owns the task.`], [member])).toEqual({
      members: [],
      ambiguousNames: [],
      memberNameMatches: [],
    });
  });

  it.each([
    ["Σοφός", "σοφόσ"],
    ["Sven", "ſven"],
    ["Μira", "µira"],
    ["O'Connor", "O’Connor"],
  ])("keeps equivalent directory names %s and %s ambiguous", (left, right) => {
    const members = [
      { memberId: "left", displayName: left },
      { memberId: "right", displayName: right },
    ];

    expect(resolveUniqueMemberName(left, members)).toBeNull();
    expect(matchMemberNamesInText([`${left} and ${right} own the task.`], members)).toEqual({
      members: [],
      ambiguousNames: [left],
      memberNameMatches: [],
    });
  });

  it.each(["Chris'", "Chris’", "Chris's", "Chris’s"])(
    "matches the possessive %s without including its suffix",
    (possessive) => {
      const member = { memberId: "chris", displayName: "Chris" };

      expect(matchMemberNamesInText([`${possessive} notes are ready.`], [member])).toEqual({
        members: [member],
        ambiguousNames: [],
        memberNameMatches: [{ name: "Chris", memberId: "chris" }],
      });
      expect(matchMemberNamesInText([`${possessive}worth owns it.`], [member]).members).toEqual([]);
    },
  );

  it("reports ambiguous first names while resolving an authored full name", () => {
    const fabias = candidates.filter(({ memberId }) => memberId.startsWith("fabia-"));

    expect(matchMemberNamesInText(["Fabia is coordinating."], fabias)).toEqual({
      members: [],
      ambiguousNames: ["Fabia"],
      memberNameMatches: [],
    });
    expect(matchMemberNamesInText(["Fabia Smith owns the review."], fabias)).toEqual({
      members: [fabias[0]],
      ambiguousNames: [],
      memberNameMatches: [{ name: "Fabia Smith", memberId: "fabia-smith" }],
    });
  });

  it("reports duplicate exact full names as ambiguous", () => {
    expect(
      matchMemberNamesInText(
        ["Mira Holt will review this."],
        [
          { memberId: "mira-1", displayName: "Mira Holt" },
          { memberId: "mira-2", displayName: "Mira Holt" },
        ],
      ),
    ).toEqual({ members: [], ambiguousNames: ["Mira Holt"], memberNameMatches: [] });
  });
});
