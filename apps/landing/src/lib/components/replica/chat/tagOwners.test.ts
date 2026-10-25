import type { ChatEntry } from "$lib/components/replica/types";
import type { StoryMessage } from "$lib/story/types";
import { describe, expect, it } from "vitest";
import { SETTLED_MESSAGE } from "./entries";
import { tagOwners } from "./tagOwners";

const message = (id: string, conversation: string | null): ChatEntry => ({
  kind: "message",
  id,
  message: { id, conversation } as unknown as StoryMessage,
  display: SETTLED_MESSAGE,
});

const day = (id: string): ChatEntry => ({ kind: "day", id, label: id, progress: 1 });

describe("tagOwners", () => {
  it("tags the first message of a run and lets the rest of the run point at it", () => {
    const owners = tagOwners([
      message("a", "checklist"),
      message("b", "checklist"),
      message("c", "checklist"),
    ]);

    expect([...owners]).toEqual([
      ["a", "a"],
      ["b", "a"],
      ["c", "a"],
    ]);
  });

  it("tags again when the conversation switches", () => {
    const owners = tagOwners([
      message("a", "checklist"),
      message("b", "intercom"),
      message("c", "checklist"),
    ]);

    expect(owners.get("b")).toBe("b");
    expect(owners.get("c")).toBe("c");
  });

  it("skips unfiled messages without breaking the run", () => {
    const owners = tagOwners([
      message("a", "checklist"),
      message("lunch", null),
      message("b", "checklist"),
    ]);

    expect(owners.has("lunch")).toBe(false);
    expect(owners.get("b")).toBe("a");
  });

  it("tags again after a day separator", () => {
    const owners = tagOwners([message("a", "checklist"), day("today"), message("b", "checklist")]);

    expect(owners.get("b")).toBe("b");
  });
});
