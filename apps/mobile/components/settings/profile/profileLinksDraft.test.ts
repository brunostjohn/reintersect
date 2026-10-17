/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { checkLinkDrafts, linkDraftKind, linksKey, toLinkDrafts } from "./profileLinksDraft";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/memberProfile"),
);

describe("checkLinkDrafts", () => {
  it("normalises links, adds https and drops blanks and repeats", () => {
    expect(
      checkLinkDrafts([
        { id: "a", value: " github.com/ada " },
        { id: "b", value: "" },
        { id: "c", value: "https://github.com/ada" },
        { id: "d", value: "http://ada.dev" },
      ]),
    ).toEqual({
      invalidIds: [],
      links: ["https://github.com/ada", "http://ada.dev/"],
    });
  });

  it("flags drafts that aren't web addresses", () => {
    expect(
      checkLinkDrafts([
        { id: "a", value: "ftp://files.example.com" },
        { id: "b", value: "not a link" },
        { id: "c", value: "x.com/ada" },
      ]).invalidIds,
    ).toEqual(["a", "b"]);
  });
});

describe("linkDraftKind", () => {
  it("shows the brand glyph as soon as the draft reads as that site", () => {
    expect(linkDraftKind("github.com/ada")).toBe("github");
    expect(linkDraftKind("linkedin.com/in/ada")).toBe("linkedin");
    expect(linkDraftKind("twitter.com/ada")).toBe("x");
  });

  it("falls back to the globe for anything else, including half-typed drafts", () => {
    expect(linkDraftKind("ada.dev")).toBe("website");
    expect(linkDraftKind("htt")).toBe("website");
    expect(linkDraftKind("")).toBe("website");
  });
});

describe("toLinkDrafts and linksKey", () => {
  it("gives each saved link a draft id from the serial", () => {
    expect(toLinkDrafts({ links: ["https://a.dev/", "https://b.dev/"], serial: 3 })).toEqual([
      { id: "link-3", value: "https://a.dev/" },
      { id: "link-4", value: "https://b.dev/" },
    ]);
  });

  it("keys a list of links by its contents and order", () => {
    expect(linksKey(["https://a.dev/", "https://b.dev/"])).not.toBe(
      linksKey(["https://b.dev/", "https://a.dev/"]),
    );
    expect(linksKey([])).toBe("");
  });
});
