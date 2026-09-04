import { expect, test, vi } from "vitest";
import { agentAttachmentContentUrl } from "./agentAttachments";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.test" }));

test("final image handoff cannot reuse a cached draft redirect", () => {
  const provisional = agentAttachmentContentUrl("file-one");
  const final = agentAttachmentContentUrl("file-one", "final");

  expect(provisional).toBe("https://api.test/agent-attachments/file-one/content");
  expect(final).toBe("https://api.test/agent-attachments/file-one/content?final=true");
  expect(final).not.toBe(provisional);
});
