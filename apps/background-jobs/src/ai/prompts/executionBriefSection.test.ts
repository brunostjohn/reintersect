import type { ExecutionBriefResource } from "./executionBriefSection";
import { describe, expect, it } from "vitest";
import { EXECUTION_BRIEF_INSTRUCTION, executionBriefSection } from "./executionBriefSection";

const resource = (overrides: Partial<ExecutionBriefResource>): ExecutionBriefResource => ({
  provider: "Github",
  kind: "pull request",
  title: "Rewrite onboarding",
  state: "open",
  status: "Open",
  gone: false,
  url: "https://github.com/acme/app/pull/12",
  author: "ada",
  description: null,
  relationship: "linked",
  reason: null,
  ...overrides,
});

describe("EXECUTION_BRIEF_INSTRUCTION", () => {
  it("reads the ledger through the urls and the linked Conversations", () => {
    expect(EXECUTION_BRIEF_INSTRUCTION).toContain("Open every url above with your tools");
    expect(EXECUTION_BRIEF_INSTRUCTION).toContain(
      "Read\nevery Conversation listed here with ReadConversation",
    );
    expect(EXECUTION_BRIEF_INSTRUCTION).toContain('position { kind: "around", messageId }');
    expect(EXECUTION_BRIEF_INSTRUCTION).toContain("continue with previous or next");
  });

  it("forbids working from a record the provider no longer serves", () => {
    const instruction = EXECUTION_BRIEF_INSTRUCTION.replaceAll(/\s+/g, " ");

    expect(instruction).toContain(
      "A resource marked removed at the provider is gone: never open it or work from it",
    );
    expect(instruction).toContain("report it as a finding of its own");
  });

  it("stays task-unaware because those reads need no checkout", () => {
    expect(EXECUTION_BRIEF_INSTRUCTION).not.toContain("AwaitTasks");
    expect(EXECUTION_BRIEF_INSTRUCTION).not.toContain("OpenRepository");
    expect(EXECUTION_BRIEF_INSTRUCTION.toLowerCase()).not.toContain("setup");
  });
});

describe("executionBriefSection", () => {
  it("opens each line with the kind and carries the status in the details", () => {
    const section = executionBriefSection({
      linkedPosts: [],
      resources: [resource({ description: "Drops members on step three." })],
    });

    expect(section).toContain(
      '- pull request "Rewrite onboarding" (Github, linked, Open, by ada) https://github.com/acme/app/pull/12\n  Drops members on step three.',
    );
    expect(section).toContain("Granola notes, and Linear projects and cycles bound to it");
  });

  it("leaves the details without a status the record never synced", () => {
    const section = executionBriefSection({
      linkedPosts: [],
      resources: [resource({ kind: "run", state: null, status: null, title: "Deploy" })],
    });

    expect(section).toContain('- run "Deploy" (Github, linked, by ada)');
  });

  it("folds a note that kept its line structure onto one indented line", () => {
    const section = executionBriefSection({
      linkedPosts: [],
      resources: [
        resource({
          kind: "note",
          provider: "Granola",
          title: "Weekly product sync",
          description: "## Rollout\n\n- Mobile drafts land first\n  - Desktop follows next week",
        }),
      ],
    });

    expect(section).toContain(
      "\n  ## Rollout - Mobile drafts land first - Desktop follows next week",
    );
    expect(section.split("\n").filter((line) => line.startsWith("  "))).toHaveLength(1);
  });

  it("marks a record the provider no longer serves", () => {
    const section = executionBriefSection({
      linkedPosts: [],
      resources: [resource({ gone: true, kind: "repository", title: "Retired service" })],
    });

    expect(section).toContain(
      '- repository "Retired service" (Github, linked, Open, by ada, removed at the provider)',
    );
  });
});
