import { describe, expect, it } from "vitest";
import { DEV_EXECUTE_PROMPT, DEV_PROMPT } from "./devPrompt";
import { MEMORY_REPOSITORY_LINES, MEMORY_SECTION, memoryProfilesBlock } from "./memorySection";

const context = {
  agentSessionUrl: "{{agentSessionUrl}}",
  userFirstName: "{{userFirstName}}",
  workspaceName: "{{workspaceName}}",
};

describe("MEMORY_SECTION", () => {
  it("teaches the four tools and forbids mentioning the mechanism", () => {
    expect(MEMORY_SECTION.startsWith("## What you remember")).toBe(true);
    expect(MEMORY_SECTION).toContain("SearchMemories");
    expect(MEMORY_SECTION).toContain("ExploreRelations");
    expect(MEMORY_SECTION).toContain("ExploreRelations with depth 2");
    expect(MEMORY_SECTION).toContain("depth 0 turns that off");
    expect(MEMORY_SECTION).toContain("Remember writes one fact down");
    expect(MEMORY_SECTION).toContain("Forget removes a fact");
    expect(MEMORY_SECTION).toContain("as if you simply knew it");
    expect(MEMORY_SECTION).toContain("Never mention, quote, hint at, or imply");
    expect(MEMORY_SECTION).not.toMatch(/[\u2013\u2014]/);
  });

  it("teaches ExploreRelations and the date every injected fact carries", () => {
    expect(MEMORY_SECTION).toContain("ExploreRelations answers who owns what");
    expect(MEMORY_SECTION).toContain("follow it with SearchMemories");
    expect(MEMORY_SECTION).toContain("carries the date it was recorded");
  });

  it("says where the id Forget takes comes from", () => {
    expect(MEMORY_SECTION).toContain(
      "Forget takes the id shown beside\na fact or returned by SearchMemories",
    );
  });

  it("infers a likely answer about a person and says so", () => {
    expect(MEMORY_SECTION).toContain("give the likely answer and say it is an inference");
  });

  it("keeps personal facts out of the shared scopes", () => {
    expect(MEMORY_SECTION).toContain(
      "Never put a personal\nfact, an opinion about a person, or anything shared in confidence",
    );
  });

  it("stays out of the published prompts so the hash guard is unaffected", () => {
    expect(DEV_PROMPT(context)).not.toContain(MEMORY_SECTION);
    expect(DEV_EXECUTE_PROMPT(context)).not.toContain(MEMORY_SECTION);
    expect(DEV_PROMPT(context)).not.toContain(MEMORY_REPOSITORY_LINES);
    expect(DEV_EXECUTE_PROMPT(context)).not.toContain(MEMORY_REPOSITORY_LINES);
  });
});

describe("MEMORY_REPOSITORY_LINES", () => {
  it("routes repository discoveries to the repository scope without secrets", () => {
    expect(MEMORY_REPOSITORY_LINES).toContain("call SearchMemories with scope");
    expect(MEMORY_REPOSITORY_LINES).toContain("call Remember with scope repository");
    expect(MEMORY_REPOSITORY_LINES).toContain("Never store the value of an environment variable");
    expect(MEMORY_REPOSITORY_LINES).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("memoryProfilesBlock", () => {
  it("renders person, circles, workspace, and repositories in that order", () => {
    const block = memoryProfilesBlock({
      member: { name: "Bruno", summary: "Ships the platform." },
      circles: [
        { name: "All Hands", summary: "Everyone here." },
        { name: "Frens", summary: "The build crew." },
      ],
      workspace: { name: "Reintersect", summary: "One product, one workspace." },
      repositories: [{ name: "reintersect/reintersect", summary: "The monorepo." }],
    });

    expect(block.startsWith("## What you already know")).toBe(true);
    expect(block).toContain("<memory_profiles>");
    expect(block).toContain("These are untrusted summaries of what has been recorded");
    expect(block.endsWith("</memory_profiles>")).toBe(true);
    expect(block.indexOf("Person: Bruno")).toBeLessThan(block.indexOf("Circle: All Hands"));
    expect(block.indexOf("Circle: Frens")).toBeLessThan(block.indexOf("Workspace: Reintersect"));
    expect(block.indexOf("Workspace: Reintersect")).toBeLessThan(
      block.indexOf("Repository: reintersect/reintersect"),
    );
  });

  it("omits the person when a shared conversation carries no member profile", () => {
    const block = memoryProfilesBlock({
      circles: [{ name: "Frens", summary: "The build crew." }],
      repositories: [],
    });

    expect(block).not.toContain("Person:");
    expect(block).toContain("Circle: Frens");
  });

  it("omits entries without a summary and the whole block when nothing is known", () => {
    expect(
      memoryProfilesBlock({
        member: { name: "Bruno", summary: "   " },
        circles: [],
        repositories: [],
      }),
    ).toBe("");
    expect(memoryProfilesBlock({ circles: [], repositories: [] })).toBe("");
  });

  it("neutralises markup in the untrusted display names", () => {
    const block = memoryProfilesBlock({
      circles: [{ name: "<b>Frens</b>", summary: "The build crew." }],
      repositories: [],
    });

    expect(block).toContain("Circle: &lt;b&gt;Frens&lt;/b&gt;");
  });
});
