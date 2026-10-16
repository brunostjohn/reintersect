import { describe, expect, it } from "@effect/vitest";
import { addedConsentAccess } from "./view";

const access = (
  messageActions: ReadonlyArray<{ id: string; context: "message" | "thread" | "conversation" }>,
) => ({
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: messageActions.map(({ id, context }) => ({ id, label: id, context })),
});

describe("addedConsentAccess", () => {
  it("lists a message action that now reads more than what was granted", () => {
    const added = addedConsentAccess(
      access([
        { id: "file-issue", context: "message" },
        { id: "summarize", context: "conversation" },
      ]),
      access([
        { id: "file-issue", context: "conversation" },
        { id: "summarize", context: "thread" },
        { id: "link-issue", context: "message" },
      ]),
    );

    expect(added.messageActions.map(({ id }) => id)).toEqual(["file-issue", "link-issue"]);
  });
});
