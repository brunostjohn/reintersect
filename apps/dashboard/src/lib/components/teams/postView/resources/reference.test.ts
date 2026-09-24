import { describe, expect, it } from "vitest";
import { externalReference } from "./reference";

describe("externalReference", () => {
  it("names a Granola meeting by the day it happened", () => {
    expect(externalReference("granola:meeting:not_789rW52nBkwW6k:2026-09-10")).toStrictEqual({
      primary: "10 Sept 2026",
      repository: null,
    });
  });

  it("names every other Granola reference a meeting", () => {
    expect(externalReference("granola:note:not_789rW52nBkwW6k")).toStrictEqual({
      primary: "Meeting",
      repository: null,
    });
    expect(externalReference("granola:doc:76a445dd-02aa-4c11-8b6c-f329655ef0a8")).toStrictEqual({
      primary: "Meeting",
      repository: null,
    });
    expect(externalReference("granola:meeting:not_789rW52nBkwW6k:not-a-day")).toStrictEqual({
      primary: "Meeting",
      repository: null,
    });
  });

  it("never shows a Granola note id", () => {
    const references = [
      "granola:meeting:not_789rW52nBkwW6k:2026-09-10",
      "granola:note:not_789rW52nBkwW6k",
      "granola:doc:76a445dd-02aa-4c11-8b6c-f329655ef0a8",
      "granola:meeting:not_789rW52nBkwW6k:not-a-day",
    ];

    for (const reference of references) {
      const { primary, repository } = externalReference(reference);

      expect(primary).not.toContain("not_");
      expect(repository).toBeNull();
    }
  });

  it("keeps a pull request on its number and repository", () => {
    expect(externalReference("github:pr:reintersect/dashboard#1612")).toStrictEqual({
      primary: "#1612",
      repository: "reintersect/dashboard",
    });
  });

  it("keeps a Linear issue on its identifier", () => {
    expect(externalReference("linear:issue:PLT-418")).toStrictEqual({
      primary: "PLT-418",
      repository: null,
    });
  });

  it("never shows the id Linear gives a project", () => {
    expect(externalReference("linear:project:d7a104593844")).toStrictEqual({
      primary: null,
      repository: null,
    });
  });

  it("keeps a Linear comment on the issue it belongs to, never the comment id", () => {
    expect(externalReference("linear:comment:PLT-418:cmt_9f3a2b1c")).toStrictEqual({
      primary: "PLT-418",
      repository: null,
    });
  });

  it("leaves a Linear cycle to the name it already carries", () => {
    expect(externalReference("linear:cycle:ENG-12")).toStrictEqual({
      primary: null,
      repository: null,
    });
  });

  it("keeps a GitHub run and job on the reference that addresses them", () => {
    expect(externalReference("github:run:reintersect/dashboard:1612:2")).toStrictEqual({
      primary: "reintersect/dashboard:1612:2",
      repository: null,
    });
    expect(externalReference("github:job:reintersect/dashboard:1612:987")).toStrictEqual({
      primary: "reintersect/dashboard:1612:987",
      repository: null,
    });
  });
});
