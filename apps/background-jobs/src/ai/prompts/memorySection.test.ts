import { describe, expect, it } from "vitest";
import { DEV_EXECUTE_PROMPT, DEV_PROMPT } from "./devPrompt";
import {
  MEMORY_CONVERSATION_SEARCH_LINES,
  MEMORY_REPOSITORY_LINES,
  MEMORY_SECTION,
  memoryProfilesBlock,
} from "./memorySection";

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

  it("keeps a private conversation's writes in the person's own memory unless they share", () => {
    expect(MEMORY_SECTION).toContain(
      "In a private conversation what you write stays in that person's own memory",
    );
    expect(MEMORY_SECTION).toContain("pass share when they asked for a Circle");
    expect(MEMORY_SECTION).toContain("A shared conversation writes where you ask");
    expect(MEMORY_SECTION).toContain(
      "leave aboutMemberId out and the subject is filled in for you",
    );
  });

  it("offers to share a shared-shaped fact once, through multiChoice and PromoteMemory", () => {
    expect(MEMORY_SECTION).toContain("Remember hands\nback an offer");
    expect(MEMORY_SECTION).toContain("in one multiChoice");
    expect(MEMORY_SECTION).toContain("keep it private, share with each Circle listed");
    expect(MEMORY_SECTION).toContain("call PromoteMemory with that id and what they picked");
    expect(MEMORY_SECTION).toContain("Never ask twice about the same fact");
    expect(MEMORY_SECTION).toContain("never ask about a commitment or anything personal");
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

  it("searches while the setup task runs and stores the discovery once it settles", () => {
    expect(MEMORY_REPOSITORY_LINES).toContain("OpenRepository returns before setup finishes");
    expect(MEMORY_REPOSITORY_LINES).toContain(
      "search repository memory while the setup task\nruns",
    );
    expect(MEMORY_REPOSITORY_LINES).toContain(
      "Remember a setup discovery only after the task has settled",
    );
    expect(MEMORY_REPOSITORY_LINES).toContain("the command that\nfailed or passed");
  });
});

describe("MEMORY_CONVERSATION_SEARCH_LINES", () => {
  it("separates what was said from what was learned and keeps the search quiet", () => {
    expect(MEMORY_CONVERSATION_SEARCH_LINES).toContain(
      "SearchConversations finds what was actually said",
    );
    expect(MEMORY_CONVERSATION_SEARCH_LINES).toContain(
      "Mention the earlier conversation so they can go back to it",
    );
    expect(MEMORY_CONVERSATION_SEARCH_LINES).toContain(
      "ReadConversation when you need the exact words",
    );
    expect(MEMORY_CONVERSATION_SEARCH_LINES).toContain('position { kind: "around", messageId }');
    expect(MEMORY_CONVERSATION_SEARCH_LINES).toContain("Never tell them you searched");
    expect(MEMORY_CONVERSATION_SEARCH_LINES).not.toMatch(/[\u2013\u2014]/);
  });

  it("stays out of the memory section so the extras gate keeps it back", () => {
    expect(MEMORY_SECTION).not.toContain("SearchConversations");
    expect(MEMORY_SECTION).not.toContain("ReadConversation");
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

  it("renders the workspace know-how between the workspace and the repositories", () => {
    const block = memoryProfilesBlock({
      circles: [],
      workspace: { name: "Reintersect", summary: "One product, one workspace." },
      knowHow: { name: "Reintersect", summary: "The team ships from the release branch." },
      repositories: [{ name: "reintersect/reintersect", summary: "The monorepo." }],
    });

    expect(block).toContain(
      "Workspace know-how: Reintersect\nThe team ships from the release branch.",
    );
    expect(block.indexOf("Workspace: Reintersect")).toBeLessThan(
      block.indexOf("Workspace know-how: Reintersect"),
    );
    expect(block.indexOf("Workspace know-how: Reintersect")).toBeLessThan(
      block.indexOf("Repository: reintersect/reintersect"),
    );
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
