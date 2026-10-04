import type { SuggestionMember, SuggestionPerson } from "#chatImport/memberSuggestions/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { buildMatchRequests } from "#chatImport/memberSuggestions/shortlist";

const MAYA: SuggestionMember = { memberId: "m1", name: "Maya Ortiz", emailLocalPart: "maya.ortiz" };

const person = (personId: string, displayName: string, username: string | null = null) =>
  ({
    personId,
    displayName,
    realName: "",
    username,
    emailLocalPart: null,
  }) satisfies SuggestionPerson;

const shortlistOf = (
  members: ReadonlyArray<SuggestionMember>,
  people: ReadonlyArray<SuggestionPerson>,
) =>
  Array.map(buildMatchRequests({ provider: "discord", members, people }), (request) => ({
    memberId: request.member.memberId,
    personIds: Array.map(request.candidates, (candidate) => candidate.person.personId),
    alsoLooksLike: Array.map(request.candidates, (candidate) => candidate.alsoLooksLike),
  }));

describe("buildMatchRequests", () => {
  it("ranks a decorated full name above a first name alone and drops unrelated people", () => {
    const [maya] = shortlistOf(
      [MAYA],
      [
        person("u1", "maya ✿", "mayabee"),
        person("u2", "[TTV] 𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃", "xx_gamer"),
        person("u3", "nightowl", "nightowl_"),
      ],
    );

    expect(maya?.personIds).toEqual(["u2", "u1"]);
  });

  it("finds handles built from the name or the email local part", () => {
    const [maya] = shortlistOf(
      [MAYA],
      [
        person("u1", "potato", "mortiz"),
        person("u2", "dragon", "maya.ortiz"),
        person("u3", "Ortiz Maya", "ortizm"),
      ],
    );

    expect(maya?.personIds).toEqual(expect.arrayContaining(["u1", "u2", "u3"]));
  });

  it("matches nicknames, one-letter typos and Cyrillic spellings", () => {
    const [michael, dmitry, katherine] = shortlistOf(
      [
        { memberId: "m1", name: "Michael Brown", emailLocalPart: null },
        { memberId: "m2", name: "Dmitry Volkov", emailLocalPart: null },
        { memberId: "m3", name: "Katherine Nguyen", emailLocalPart: null },
      ],
      [
        person("u1", "Mike Brown", "mikeyb"),
        person("u2", "Дмитрий Волков", "dvolkov"),
        person("u3", "ᴋᴀᴛɪᴇ ɴɢᴜʏᴇɴ", "katien"),
        person("u4", "Michael Browne", "mbrowne"),
      ],
    );

    expect(michael?.personIds).toEqual(expect.arrayContaining(["u1", "u4"]));
    expect(dmitry?.personIds).toEqual(["u2"]);
    expect(katherine?.personIds).toEqual(["u3"]);
  });

  it("keeps at most five candidates", () => {
    const [maya] = shortlistOf(
      [MAYA],
      Array.makeBy(8, (index) => person(`u${index}`, "Maya", `maya_${index}x`)),
    );

    expect(maya?.personIds).toHaveLength(5);
  });

  it("names the other members a candidate could also be", () => {
    const [ortiz, chen] = shortlistOf(
      [MAYA, { memberId: "m2", name: "Maya Chen", emailLocalPart: "maya.chen" }],
      [person("u1", "Maya", "maya_")],
    );

    expect(ortiz?.alsoLooksLike).toEqual([["Maya Chen"]]);
    expect(chen?.alsoLooksLike).toEqual([["Maya Ortiz"]]);
  });

  it("gives a member with no plausible person an empty shortlist", () => {
    const [maya] = shortlistOf([MAYA], [person("u1", "田中優", "skyline_99")]);

    expect(maya?.personIds).toEqual([]);
  });
});
