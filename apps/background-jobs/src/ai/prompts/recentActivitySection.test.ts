import { describe, expect, it } from "vitest";
import { DEV_EXECUTE_PROMPT, DEV_PROMPT } from "./devPrompt";
import { RECENT_ACTIVITY_SECTION } from "./sections";

const context = {
  agentSessionUrl: "{{agentSessionUrl}}",
  userFirstName: "{{userFirstName}}",
  workspaceName: "{{workspaceName}}",
};

describe("RECENT_ACTIVITY_SECTION", () => {
  it("teaches the tool and forbids mentioning it", () => {
    expect(RECENT_ACTIVITY_SECTION.startsWith("## Recent activity")).toBe(true);
    expect(RECENT_ACTIVITY_SECTION).toContain("GetRecentActivity");
    expect(RECENT_ACTIVITY_SECTION).toContain("as if you simply knew it");
    expect(RECENT_ACTIVITY_SECTION).toContain("Never mention, quote, hint at, or imply");
    expect(RECENT_ACTIVITY_SECTION).toContain("circle chats and circle views");
    expect(RECENT_ACTIVITY_SECTION).not.toMatch(/[–—]/);
  });

  it("stays out of the published prompts so the hash guard is unaffected", () => {
    expect(DEV_PROMPT(context)).not.toContain(RECENT_ACTIVITY_SECTION);
    expect(DEV_EXECUTE_PROMPT(context)).not.toContain(RECENT_ACTIVITY_SECTION);
  });
});
