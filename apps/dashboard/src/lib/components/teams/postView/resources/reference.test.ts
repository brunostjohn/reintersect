import { describe, expect, it } from "vitest";
import { externalReference, githubFilePath } from "./reference";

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

  it("shows a GitHub file by a short commit and its repository", () => {
    expect(
      externalReference(
        "github:file:reintersect/reintersect:18b4a776e2a51d1cd7368cb73fc3510b4843a994:apps/background-jobs/src/memory/profile.ts",
      ),
    ).toStrictEqual({ primary: "18b4a77", repository: "reintersect/reintersect" });
    expect(externalReference("github:file:reintersect/reintersect:main:README.md")).toStrictEqual({
      primary: "main",
      repository: "reintersect/reintersect",
    });
  });

  it("hands the ledger the full path of a GitHub file and nothing else", () => {
    expect(githubFilePath("github:file:reintersect/reintersect:main:apps/README.md")).toBe(
      "apps/README.md",
    );
    expect(githubFilePath("github:pr:reintersect/dashboard#1612")).toBeNull();
  });

  it("leaves GitHub runs, jobs, workflows and repositories to their titles", () => {
    for (const reference of [
      "github:run:reintersect/dashboard:1612:2",
      "github:job:reintersect/dashboard:1612:987",
      "github:workflow:reintersect/dashboard:ci.yml",
      "github:repo:reintersect/dashboard",
    ]) {
      expect(externalReference(reference)).toStrictEqual({
        primary: null,
        repository: "reintersect/dashboard",
      });
    }
  });
});
