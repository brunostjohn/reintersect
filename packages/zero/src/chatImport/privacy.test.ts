import { describe, expect, it } from "vitest";
import {
  importedCircleAdmits,
  importedCirclePrivacy,
  isPrivateThreadKind,
  privateCircleAudience,
} from "#chatImport/privacy";

const sources = [
  { id: "general", isPrivate: false, memberSourceIds: ["fabia", "ada"] },
  { id: "leads", isPrivate: true, memberSourceIds: ["bruno", "ada"] },
  { id: "hiring", isPrivate: true, memberSourceIds: ["bruno"] },
];

const open = [
  { id: "general", isPrivate: false, memberSourceIds: ["fabia", "ada"] },
  { id: "random", isPrivate: false, memberSourceIds: ["grace", "ada"] },
];

describe("importedCirclePrivacy", () => {
  it("creates a group private with the people in every unwidened private source", () => {
    expect(
      importedCirclePrivacy({ createVisibility: "public", widenedChannelIds: [], sources }),
    ).toStrictEqual({ visibility: "private", memberSourceIds: ["bruno"] });
  });

  it("creates a fully widened group public", () => {
    expect(
      importedCirclePrivacy({
        createVisibility: "public",
        widenedChannelIds: ["leads", "hiring"],
        sources,
      }),
    ).toStrictEqual({ visibility: "public", memberSourceIds: [] });
  });

  it("gives a private circle of public channels everyone who could read those channels", () => {
    expect(
      importedCirclePrivacy({ createVisibility: "private", widenedChannelIds: [], sources: open }),
    ).toStrictEqual({ visibility: "private", memberSourceIds: ["ada", "fabia", "grace"] });
    expect(
      importedCirclePrivacy({ createVisibility: null, widenedChannelIds: [], sources: open }),
    ).toStrictEqual({ visibility: "private", memberSourceIds: ["ada", "fabia", "grace"] });
  });
});

describe("importedCircleAdmits", () => {
  it("admits to a private circle exactly the people its creation added", () => {
    const privateCircle = { visibility: "private" as const, widenedChannelIds: [], sources };

    expect(privateCircleAudience(privateCircle)).toStrictEqual(["bruno"]);
    expect(importedCircleAdmits({ ...privateCircle, sourceUserId: "bruno" })).toBe(true);
    expect(importedCircleAdmits({ ...privateCircle, sourceUserId: "ada" })).toBe(false);
    expect(importedCircleAdmits({ ...privateCircle, sourceUserId: "fabia" })).toBe(false);
  });

  it("admits a private-by-choice circle's readers and nobody else", () => {
    const chosen = { visibility: "private" as const, widenedChannelIds: [], sources: open };

    expect(importedCircleAdmits({ ...chosen, sourceUserId: "grace" })).toBe(true);
    expect(importedCircleAdmits({ ...chosen, sourceUserId: "bruno" })).toBe(false);
  });

  it("admits anyone in one of a public circle's channels", () => {
    const widened = {
      visibility: "public" as const,
      widenedChannelIds: ["leads", "hiring"],
      sources,
    };

    expect(importedCircleAdmits({ ...widened, sourceUserId: "fabia" })).toBe(true);
    expect(importedCircleAdmits({ ...widened, sourceUserId: "grace" })).toBe(false);
  });

  it("treats a public team that still holds an unwidened private source as private", () => {
    const leaky = { visibility: "public" as const, widenedChannelIds: [], sources };

    expect(importedCircleAdmits({ ...leaky, sourceUserId: "fabia" })).toBe(false);
    expect(importedCircleAdmits({ ...leaky, sourceUserId: "bruno" })).toBe(true);
  });
});

describe("isPrivateThreadKind", () => {
  it("matches only the private thread kind", () => {
    expect(isPrivateThreadKind("privateThread")).toBe(true);
    expect(isPrivateThreadKind("text")).toBe(false);
  });
});
