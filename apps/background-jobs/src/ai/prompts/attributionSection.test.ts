import { describe, expect, it } from "vitest";
import { CODING_AGENT_PROMPT } from "#ai/codingPrompt";
import { attributionSection } from "./sections";

const section = attributionSection({
  agentSessionUrl: "https://example.com/session",
  userFirstName: "Alice",
  workspaceName: "Acme",
});

describe("managed commit attribution instructions", () => {
  it("delegates authorship to managed tools and permits only their identity metadata", () => {
    expect(CODING_AGENT_PROMPT).toContain("Use `CommitChanges` to create commits");
    expect(CODING_AGENT_PROMPT).toContain("Steering changes the author of subsequent commits");
    expect(CODING_AGENT_PROMPT).toContain("do not invent authors or add attribution trailers");
    expect(CODING_AGENT_PROMPT).toContain(
      "tools may export author and co-author names and email addresses",
    );
    expect(CODING_AGENT_PROMPT).toContain("does not authorize exporting other profile data");
    expect(section).toContain("https://example.com/session");
    expect(CODING_AGENT_PROMPT).toContain("overrides the earlier Attribution restriction");
  });
});
